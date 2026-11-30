import { and, asc, eq, isNull } from 'drizzle-orm';
import { accounts, transactions } from '@/db/schema';
import { validateChronologicalBalances } from '@/lib/balance';
import { createAccount, updateAccount } from '@/services/accountService';
import {
  addMoney,
  deleteTransaction,
  updateTransaction,
  withdrawMoney,
} from '@/services/transactionService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

const ACCT_ID = '11111111-1111-4111-8111-111111111111';

function assertAccountInvariants(handle: TestDatabaseHandle, accountId: string): void {
  const acct = handle.db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  expect(acct).toBeDefined();
  if (!acct) return;

  const rows = handle.db
    .select()
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), isNull(transactions.deletedAt)))
    .orderBy(asc(transactions.occurredAt), asc(transactions.createdAt), asc(transactions.id))
    .all();

  const sim = validateChronologicalBalances(
    acct.openingBalancePaise,
    rows.map((r) => ({
      id: r.id,
      occurredAt: r.occurredAt,
      createdAt: r.createdAt,
      deltaPaise: r.kind === 'ADD' ? r.amountPaise : -r.amountPaise,
    })),
  );

  expect(sim.ok).toBe(true);
  if (sim.ok) {
    expect(acct.balancePaise).toBe(sim.finalBalancePaise);
    expect(acct.balancePaise).toBeGreaterThanOrEqual(0);
  }
}

describe('financial & chronological ledger invariants', () => {
  let handle: TestDatabaseHandle;

  beforeEach(async () => {
    handle = await createMigratedTestDb();
  });

  afterEach(() => {
    handle.close();
  });

  it('maintains stored balance == chronological ledger balance across edits, backdated inserts, and deletes', () => {
    createAccount({ name: 'Main', openingBalancePaise: 10000 }, handle.db, { id: ACCT_ID });
    assertAccountInvariants(handle, ACCT_ID);

    // Day 2: +20,000 -> 30,000
    const tAdd = addMoney(
      {
        accountId: ACCT_ID,
        amountPaise: 20000,
        reason: 'Paycheck',
        occurredAt: '2026-11-02T10:00:00.000Z',
      },
      handle.db,
    );
    expect(tAdd.ok).toBe(true);
    assertAccountInvariants(handle, ACCT_ID);

    // Day 3: -25,000 -> 5,000
    const tSpend = withdrawMoney(
      {
        accountId: ACCT_ID,
        amountPaise: 25000,
        reason: 'Rent',
        occurredAt: '2026-11-03T10:00:00.000Z',
      },
      handle.db,
    );
    expect(tSpend.ok).toBe(true);
    assertAccountInvariants(handle, ACCT_ID);

    if (!tAdd.ok || !tSpend.ok) return;

    // Attempt to move the +20,000 paycheck AFTER the -25,000 rent (Day 4):
    // Day 1 (10,000) -> Day 3 (-25,000) = -15,000 -> MUST be rejected!
    const badDateEdit = updateTransaction(
      {
        id: tAdd.data.transaction.id,
        occurredAt: '2026-11-04T10:00:00.000Z',
      },
      handle.db,
    );
    expect(badDateEdit).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_BALANCE' } });
    assertAccountInvariants(handle, ACCT_ID);

    // Attempt to reduce paycheck to 10,000 (Day 2 would be 20,000, Day 3 -25,000 = -5,000) -> rejected!
    const badAmountEdit = updateTransaction(
      {
        id: tAdd.data.transaction.id,
        amountPaise: 10000,
      },
      handle.db,
    );
    expect(badAmountEdit).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_BALANCE' } });
    assertAccountInvariants(handle, ACCT_ID);

    // Increase opening balance to 20,000 -> balance becomes 15,000.
    const openUp = updateAccount({ accountId: ACCT_ID, openingBalancePaise: 20000 }, handle.db);
    expect(openUp.ok).toBe(true);
    assertAccountInvariants(handle, ACCT_ID);

    // Now reducing paycheck to 10,000 succeeds (Day 2 = 30,000, Day 3 = 5,000)!
    const goodAmountEdit = updateTransaction(
      {
        id: tAdd.data.transaction.id,
        amountPaise: 10000,
      },
      handle.db,
    );
    expect(goodAmountEdit.ok).toBe(true);
    assertAccountInvariants(handle, ACCT_ID);

    // Backdated valid withdrawal on Day 1.5 of 5,000 -> Day 1.5 = 15,000, Day 2 = 25,000, Day 3 = 0.
    const exactZeroWithdraw = withdrawMoney(
      {
        accountId: ACCT_ID,
        amountPaise: 5000,
        reason: 'Coffee',
        occurredAt: '2026-11-01T12:00:00.000Z',
      },
      handle.db,
    );
    expect(exactZeroWithdraw.ok).toBe(true);
    assertAccountInvariants(handle, ACCT_ID);

    // Delete Rent (-25,000) -> balance becomes 25,000.
    const delRent = deleteTransaction({ id: tSpend.data.transaction.id }, handle.db);
    expect(delRent).toEqual({ ok: true, data: { balancePaise: 25000 } });
    assertAccountInvariants(handle, ACCT_ID);
  });
});
