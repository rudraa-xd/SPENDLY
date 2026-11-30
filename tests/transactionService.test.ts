import { eq, sql } from 'drizzle-orm';
import { accounts, transactions } from '@/db/schema';
import { MAX_SINGLE_AMOUNT_PAISE } from '@/lib/money';
import { archiveAccount, createAccount, getAccount } from '@/services/accountService';
import {
  addMoney,
  deleteTransaction,
  listByMonth,
  listRecent,
  updateTransaction,
  withdrawMoney,
} from '@/services/transactionService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

const ACCT_A = '11111111-1111-4111-8111-111111111111';
const ACCT_B = '22222222-2222-4222-8222-222222222222';
const MISSING_ID = '99999999-9999-4999-8999-999999999999';

function computeSqlLedgerBalance(handle: TestDatabaseHandle, accountId: string): number {
  const acct = handle.db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (!acct) {
    throw new Error(`Account missing: ${accountId}`);
  }

  const row = handle.db
    .select({
      delta: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.kind} = 'ADD' THEN ${transactions.amountPaise} ELSE -${transactions.amountPaise} END), 0)`,
    })
    .from(transactions)
    .where(sql`${transactions.accountId} = ${accountId} AND ${transactions.deletedAt} IS NULL`)
    .get();

  return acct.openingBalancePaise + (row?.delta ?? 0);
}

describe('transactionService (real SQLite integration)', () => {
  let handle: TestDatabaseHandle;

  beforeEach(async () => {
    handle = await createMigratedTestDb();
    createAccount({ name: 'SBI', openingBalancePaise: 100000 }, handle.db, {
      id: ACCT_A,
      now: new Date('2026-11-01T00:00:00.000Z'),
    });
    createAccount({ name: 'Cash', openingBalancePaise: 50000 }, handle.db, {
      id: ACCT_B,
      now: new Date('2026-11-01T01:00:00.000Z'),
    });
  });

  afterEach(() => {
    try {
      handle.close();
    } catch {
      // Closed explicitly in failure tests.
    }
  });

  it('records addMoney and withdrawMoney with immediate atomic balance updates', () => {
    const addRes = addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 25050,
        reason: '  Pocket money  ',
        occurredAt: '2026-11-10T10:00:00.000Z',
      },
      handle.db,
      { now: new Date('2026-11-10T10:00:00.000Z') },
    );

    expect(addRes.ok).toBe(true);
    if (addRes.ok) {
      expect(addRes.data.balancePaise).toBe(125050);
      expect(addRes.data.transaction.kind).toBe('ADD');
      expect(addRes.data.transaction.source).toBe('MANUAL');
      expect(addRes.data.transaction.reason).toBe('Pocket money');
      expect(addRes.data.transaction.monthKey).toBe('2026-11');
    }

    const withdrawRes = withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 25000,
        reason: 'Lunch',
        occurredAt: '2026-11-11T12:00:00.000Z',
      },
      handle.db,
    );

    expect(withdrawRes.ok).toBe(true);
    if (withdrawRes.ok) {
      expect(withdrawRes.data.balancePaise).toBe(100050);
      expect(withdrawRes.data.transaction.kind).toBe('WITHDRAW');
    }

    expect(computeSqlLedgerBalance(handle, ACCT_A)).toBe(100050);
  });

  it('rejects zero, negative, fractional, oversized amounts, and invalid IDs', () => {
    expect(
      addMoney({ accountId: ACCT_A, amountPaise: 0, reason: 'Zero' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(
      withdrawMoney({ accountId: ACCT_A, amountPaise: -100, reason: 'Neg' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(
      addMoney({ accountId: ACCT_A, amountPaise: 12.5, reason: 'Float' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(
      addMoney(
        { accountId: ACCT_A, amountPaise: MAX_SINGLE_AMOUNT_PAISE + 1, reason: 'Huge' },
        handle.db,
      ),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(
      addMoney({ accountId: ACCT_A, amountPaise: 100, reason: '   ' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(
      addMoney({ accountId: 'bad-uuid', amountPaise: 100, reason: 'Test' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(
      addMoney({ accountId: MISSING_ID, amountPaise: 100, reason: 'Missing' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'ACCOUNT_NOT_FOUND' } });
  });

  it('rejects direct insufficient balance and backdated withdrawals causing intermediate negative balance', () => {
    // Immediate insufficient balance (balance = 100000).
    expect(
      withdrawMoney(
        {
          accountId: ACCT_A,
          amountPaise: 100001,
          reason: 'Too much',
          occurredAt: '2026-11-05T10:00:00.000Z',
        },
        handle.db,
      ),
    ).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_BALANCE' } });

    // Add ₹2,000.00 on Nov 10 -> current balance = ₹3,000.00 (300000).
    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 200000,
        reason: 'Salary',
        occurredAt: '2026-11-10T10:00:00.000Z',
      },
      handle.db,
    );

    // Backdated withdrawal of ₹1,500.00 (150000) on Nov 05:
    // Opening on Nov 01 was ₹1,000.00 -> Nov 05 would dip to -₹500.00 even though Nov 10 ends +₹1,500.00!
    const backdatedFail = withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 150000,
        reason: 'Backdated overdraft',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(backdatedFail).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_BALANCE' } });

    // Balance remains untouched at 300000.
    const acct = getAccount({ accountId: ACCT_A }, handle.db);
    expect(acct.ok && acct.data.balancePaise).toBe(300000);
    expect(computeSqlLedgerBalance(handle, ACCT_A)).toBe(300000);
  });

  it('lists monthly transactions (single account and ALL) without counting savings as income/expenses', () => {
    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 50000,
        reason: 'Freelance',
        occurredAt: '2026-11-10T10:00:00.000Z',
      },
      handle.db,
    );
    withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 15000,
        reason: 'Dinner',
        occurredAt: '2026-11-12T10:00:00.000Z',
      },
      handle.db,
    );
    addMoney(
      {
        accountId: ACCT_B,
        amountPaise: 20000,
        reason: 'Cash bonus',
        occurredAt: '2026-11-14T10:00:00.000Z',
      },
      handle.db,
    );

    // Seed savings-linked rows directly in DB to verify listByMonth column & reporting separation.
    handle.db
      .insert(transactions)
      .values([
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          accountId: ACCT_A,
          kind: 'WITHDRAW',
          source: 'SAVINGS_TRANSFER',
          amountPaise: 30000,
          reason: 'Withdraw to Savings',
          occurredAt: '2026-11-15T10:00:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-15T10:00:00.000Z',
          updatedAt: '2026-11-15T10:00:00.000Z',
          deletedAt: null,
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
          accountId: ACCT_A,
          kind: 'ADD',
          source: 'SAVINGS_RELEASE',
          amountPaise: 10000,
          reason: 'Released from Savings',
          occurredAt: '2026-11-16T10:00:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-16T10:00:00.000Z',
          updatedAt: '2026-11-16T10:00:00.000Z',
          deletedAt: null,
        },
      ])
      .run();

    const single = listByMonth({ accountId: ACCT_A, monthKey: '2026-11' }, handle.db);
    expect(single.ok).toBe(true);
    if (single.ok) {
      expect(single.data.additions).toHaveLength(2);
      expect(single.data.withdrawals).toHaveLength(2);
      expect(single.data.totals).toEqual({
        addedPaise: 60000,
        withdrawnPaise: 45000,
        incomePaise: 50000, // Excludes SAVINGS_RELEASE
        expensePaise: 15000, // Excludes SAVINGS_TRANSFER
        savedPaise: 30000,
        releasedPaise: 10000,
      });
    }

    const all = listByMonth({ accountId: 'ALL', monthKey: '2026-11' }, handle.db);
    expect(all.ok).toBe(true);
    if (all.ok) {
      expect(all.data.totals).toEqual({
        addedPaise: 80000,
        withdrawnPaise: 45000,
        incomePaise: 70000,
        expensePaise: 15000,
        savedPaise: 30000,
        releasedPaise: 10000,
      });
    }

    const recent = listRecent({ limit: 3 }, handle.db);
    expect(recent.ok).toBe(true);
    if (recent.ok) {
      expect(recent.data.map((t) => t.reason)).toEqual([
        'Released from Savings',
        'Withdraw to Savings',
        'Cash bonus',
      ]);
    }
  });

  it('edits amount, reason, date (with local monthKey recompute), and account while preserving id & createdAt', () => {
    const createdAt = new Date('2026-11-10T08:00:00.000Z');
    const created = withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 20000,
        reason: 'Groceries',
        occurredAt: '2026-11-10T08:00:00.000Z',
      },
      handle.db,
      { now: createdAt },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const txnId = created.data.transaction.id;

    // Move to ACCT_B, change amount, reason, and occurredAt to October.
    const edited = updateTransaction(
      {
        id: txnId,
        accountId: ACCT_B,
        amountPaise: 15000,
        reason: 'Market supplies',
        occurredAt: '2026-10-25T10:00:00.000Z',
      },
      handle.db,
      { now: new Date('2026-11-12T09:00:00.000Z') },
    );

    expect(edited.ok).toBe(true);
    if (edited.ok) {
      expect(edited.data.transaction.id).toBe(txnId);
      expect(edited.data.transaction.createdAt).toBe('2026-11-10T08:00:00.000Z');
      expect(edited.data.transaction.updatedAt).toBe('2026-11-12T09:00:00.000Z');
      expect(edited.data.transaction.accountId).toBe(ACCT_B);
      expect(edited.data.transaction.amountPaise).toBe(15000);
      expect(edited.data.transaction.reason).toBe('Market supplies');
      expect(edited.data.transaction.monthKey).toBe('2026-10');
      expect(edited.data.balancePaise).toBe(35000);
    }

    // ACCT_A restored back to 100000, ACCT_B reduced to 35000.
    expect(computeSqlLedgerBalance(handle, ACCT_A)).toBe(100000);
    expect(computeSqlLedgerBalance(handle, ACCT_B)).toBe(35000);
  });

  it('protects savings-linked transactions from edit/delete via transactionService', () => {
    const savTxnId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    handle.db
      .insert(transactions)
      .values({
        id: savTxnId,
        accountId: ACCT_A,
        kind: 'WITHDRAW',
        source: 'SAVINGS_TRANSFER',
        amountPaise: 10000,
        reason: 'Withdraw to Savings',
        occurredAt: '2026-11-05T10:00:00.000Z',
        monthKey: '2026-11',
        createdAt: '2026-11-05T10:00:00.000Z',
        updatedAt: '2026-11-05T10:00:00.000Z',
        deletedAt: null,
      })
      .run();

    expect(updateTransaction({ id: savTxnId, reason: 'Tamper' }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'SAVINGS_LINKED' },
    });
    expect(deleteTransaction({ id: savTxnId }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'SAVINGS_LINKED' },
    });
  });

  it('soft-deletes transactions, recalculates balances, and blocks deletions that break chronological history', () => {
    // Opening: 100000
    const addRes = addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 50000,
        reason: 'Bonus',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(addRes.ok).toBe(true);
    if (!addRes.ok) return;

    const withdrawRes = withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 120000,
        reason: 'Laptop',
        occurredAt: '2026-11-06T10:00:00.000Z',
      },
      handle.db,
    );
    expect(withdrawRes.ok).toBe(true);
    if (!withdrawRes.ok) return;

    // Deleting the Nov 05 +50000 addition would make Nov 06 (opening 100000 - 120000) = -20000!
    expect(deleteTransaction({ id: addRes.data.transaction.id }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'INSUFFICIENT_BALANCE' },
    });

    // Delete the withdrawal first -> balance returns to 150000.
    const delWithdraw = deleteTransaction({ id: withdrawRes.data.transaction.id }, handle.db);
    expect(delWithdraw).toEqual({ ok: true, data: { balancePaise: 150000 } });

    // Deleting again returns TXN_NOT_FOUND.
    expect(deleteTransaction({ id: withdrawRes.data.transaction.id }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'TXN_NOT_FOUND' },
    });

    // Now deleting the addition succeeds -> balance returns to 100000.
    const delAdd = deleteTransaction({ id: addRes.data.transaction.id }, handle.db);
    expect(delAdd).toEqual({ ok: true, data: { balancePaise: 100000 } });
    expect(computeSqlLedgerBalance(handle, ACCT_A)).toBe(100000);
  });

  it('blocks mutations on archived accounts and hides archived accounts from default queries', () => {
    const txn = addMoney(
      {
        accountId: ACCT_B,
        amountPaise: 10000,
        reason: 'Initial add',
        occurredAt: '2026-11-02T10:00:00.000Z',
      },
      handle.db,
    );
    expect(txn.ok).toBe(true);
    if (!txn.ok) return;

    archiveAccount({ accountId: ACCT_B }, handle.db);

    expect(
      addMoney({ accountId: ACCT_B, amountPaise: 1000, reason: 'Blocked' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'ACCOUNT_ARCHIVED' } });
    expect(
      withdrawMoney({ accountId: ACCT_B, amountPaise: 1000, reason: 'Blocked' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'ACCOUNT_ARCHIVED' } });
    expect(
      updateTransaction({ id: txn.data.transaction.id, reason: 'Blocked' }, handle.db),
    ).toMatchObject({ ok: false, error: { code: 'ACCOUNT_ARCHIVED' } });
    expect(deleteTransaction({ id: txn.data.transaction.id }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'ACCOUNT_ARCHIVED' },
    });
    expect(listByMonth({ accountId: ACCT_B, monthKey: '2026-11' }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'ACCOUNT_NOT_FOUND' },
    });

    // Moving an active account's txn into an archived account is also blocked.
    const activeTxn = addMoney(
      { accountId: ACCT_A, amountPaise: 5000, reason: 'Active' },
      handle.db,
    );
    expect(activeTxn.ok).toBe(true);
    if (activeTxn.ok) {
      expect(
        updateTransaction({ id: activeTxn.data.transaction.id, accountId: ACCT_B }, handle.db),
      ).toMatchObject({ ok: false, error: { code: 'ACCOUNT_ARCHIVED' } });
    }
  });

  it('rejects safe-integer overflow and rolls back atomically on mid-transaction DB failure', () => {
    // Seed large ledger row near Number.MAX_SAFE_INTEGER.
    handle.nativeDb.exec(`
      INSERT INTO transactions (
        id, account_id, kind, source, amount_paise, reason, occurred_at, month_key, created_at, updated_at, deleted_at
      ) VALUES (
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        '${ACCT_A}',
        'ADD',
        'MANUAL',
        9007199254640990,
        'Max seed',
        '2026-11-01T00:00:00.000Z',
        '2026-11',
        '2026-11-01T00:00:00.000Z',
        '2026-11-01T00:00:00.000Z',
        NULL
      );
    `);

    const overflowRes = addMoney(
      { accountId: ACCT_A, amountPaise: 500, reason: 'Overflow' },
      handle.db,
    );
    expect(overflowRes).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });

    // Trigger mid-transaction DB failure during account update via temporary SQLite trigger
    // so we prove transactions INSERT is rolled back cleanly when accounts UPDATE aborts.
    handle.nativeDb.exec(`
      CREATE TRIGGER fail_acct_b_update
      BEFORE UPDATE ON accounts
      WHEN NEW.id = '${ACCT_B}'
      BEGIN
        SELECT RAISE(ABORT, 'simulated failure');
      END;
    `);

    const beforeRows = handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, ACCT_B))
      .all();
    expect(beforeRows).toHaveLength(0);

    const failed = addMoney(
      { accountId: ACCT_B, amountPaise: 10000, reason: 'Should roll back' },
      handle.db,
    );
    expect(failed).toMatchObject({ ok: false, error: { code: 'DB_ERROR' } });

    // Both transactions table and accounts.balance_paise rolled back completely.
    const afterRows = handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, ACCT_B))
      .all();
    expect(afterRows).toHaveLength(0);
    expect(computeSqlLedgerBalance(handle, ACCT_B)).toBe(50000);
  });
});
