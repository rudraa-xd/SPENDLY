import { eq, sql } from 'drizzle-orm';
import { accounts, savingsEntries, transactions } from '@/db/schema';
import { MAX_SINGLE_AMOUNT_PAISE } from '@/lib/money';
import {
  archiveAccount,
  createAccount,
  getAccount,
  listAccounts,
  unarchiveAccount,
  updateAccount,
} from '@/services/accountService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

const FIXED_ID_1 = '11111111-1111-4111-8111-111111111111';
const FIXED_ID_2 = '22222222-2222-4222-8222-222222222222';
const MISSING_ID = '99999999-9999-4999-8999-999999999999';

function computeLedgerBalanceFromSql(handle: TestDatabaseHandle, accountId: string): number {
  const acct = handle.db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (!acct) {
    throw new Error(`Missing account ${accountId}`);
  }
  const agg = handle.db
    .select({
      netDelta: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.kind} = 'ADD' THEN ${transactions.amountPaise} ELSE -${transactions.amountPaise} END), 0)`,
    })
    .from(transactions)
    .where(sql`${transactions.accountId} = ${accountId} AND ${transactions.deletedAt} IS NULL`)
    .get();

  return acct.openingBalancePaise + (agg?.netDelta ?? 0);
}

describe('accountService (real SQLite integration)', () => {
  let handle: TestDatabaseHandle;

  beforeEach(async () => {
    handle = await createMigratedTestDb();
  });

  afterEach(() => {
    try {
      handle.close();
    } catch {
      // Some failure-mode tests close the handle explicitly.
    }
  });

  it('creates accounts with valid integer paise and zero opening balance', () => {
    const res1 = createAccount({ name: '  SBI  ', openingBalancePaise: 1250000 }, handle.db, {
      id: FIXED_ID_1,
      now: new Date('2026-11-29T10:00:00.000Z'),
    });
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.data).toEqual({
        id: FIXED_ID_1,
        name: 'SBI',
        openingBalancePaise: 1250000,
        balancePaise: 1250000,
        savingsPaise: 0,
        currency: 'INR',
        createdAt: '2026-11-29T10:00:00.000Z',
        updatedAt: '2026-11-29T10:00:00.000Z',
        archivedAt: null,
      });
    }

    const resZero = createAccount({ name: 'Cash', openingBalancePaise: 0 }, handle.db);
    expect(resZero.ok).toBe(true);
    if (resZero.ok) {
      expect(resZero.data.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
      expect(resZero.data.openingBalancePaise).toBe(0);
      expect(resZero.data.balancePaise).toBe(0);
    }
  });

  it('rejects invalid inputs via Zod without touching the database', () => {
    expect(createAccount({ name: '   ', openingBalancePaise: 100 }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
    expect(
      createAccount({ name: 'A'.repeat(61), openingBalancePaise: 100 }, handle.db),
    ).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
    expect(createAccount({ name: 'SBI', openingBalancePaise: -1 }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
    expect(createAccount({ name: 'SBI', openingBalancePaise: 12.5 }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
    expect(
      createAccount({ name: 'SBI', openingBalancePaise: MAX_SINGLE_AMOUNT_PAISE + 1 }, handle.db),
    ).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
    expect(getAccount({ accountId: 'not-a-uuid' }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
    expect(updateAccount({ accountId: FIXED_ID_1 }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });

    const listed = listAccounts({}, handle.db);
    expect(listed).toEqual({ ok: true, data: [] });
  });

  it('handles duplicate account IDs and database failures with typed DB_ERROR', () => {
    const first = createAccount({ name: 'Primary', openingBalancePaise: 50000 }, handle.db, {
      id: FIXED_ID_1,
    });
    expect(first.ok).toBe(true);

    const dup = createAccount({ name: 'Duplicate', openingBalancePaise: 90000 }, handle.db, {
      id: FIXED_ID_1,
    });
    expect(dup).toMatchObject({
      ok: false,
      error: { code: 'DB_ERROR' },
    });

    // Original account remains intact.
    const fetched = getAccount({ accountId: FIXED_ID_1 }, handle.db);
    expect(fetched.ok).toBe(true);
    if (fetched.ok) {
      expect(fetched.data.name).toBe('Primary');
      expect(fetched.data.balancePaise).toBe(50000);
    }

    // Closed SQLite connection returns typed DB_ERROR instead of throwing.
    handle.close();
    const closedResult = listAccounts({}, handle.db);
    expect(closedResult).toMatchObject({
      ok: false,
      error: { code: 'DB_ERROR' },
    });
  });

  it('lists and retrieves active vs archived accounts accurately', () => {
    createAccount({ name: 'Account A', openingBalancePaise: 10000 }, handle.db, {
      id: FIXED_ID_1,
      now: new Date('2026-11-01T00:00:00.000Z'),
    });
    createAccount({ name: 'Account B', openingBalancePaise: 20000 }, handle.db, {
      id: FIXED_ID_2,
      now: new Date('2026-11-02T00:00:00.000Z'),
    });

    expect(getAccount({ accountId: MISSING_ID }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'ACCOUNT_NOT_FOUND' },
    });

    const arch = archiveAccount({ accountId: FIXED_ID_2 }, handle.db, {
      now: new Date('2026-11-05T00:00:00.000Z'),
    });
    expect(arch.ok).toBe(true);
    if (arch.ok) {
      expect(arch.data.archivedAt).toBe('2026-11-05T00:00:00.000Z');
    }

    const activeOnly = listAccounts(undefined, handle.db);
    expect(activeOnly.ok).toBe(true);
    if (activeOnly.ok) {
      expect(activeOnly.data.map((a) => a.id)).toEqual([FIXED_ID_1]);
    }

    const withArchived = listAccounts({ includeArchived: true }, handle.db);
    expect(withArchived.ok).toBe(true);
    if (withArchived.ok) {
      expect(withArchived.data.map((a) => a.id)).toEqual([FIXED_ID_1, FIXED_ID_2]);
    }

    expect(getAccount({ accountId: FIXED_ID_2 }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'ACCOUNT_NOT_FOUND' },
    });
    expect(getAccount({ accountId: FIXED_ID_2, includeArchived: true }, handle.db).ok).toBe(true);
  });

  it('recalculates balance on opening-balance edits and enforces chronological non-negative invariants', () => {
    // Opening: ₹100.00 (10000 paise)
    createAccount({ name: 'SBI', openingBalancePaise: 10000 }, handle.db, {
      id: FIXED_ID_1,
      now: new Date('2026-11-01T00:00:00.000Z'),
    });

    // Nov 05: Withdraw ₹80.00 (8000) -> running: ₹20.00
    // Nov 10: Add ₹200.00 (20000) -> running: ₹220.00
    // Nov 12: Soft-deleted withdraw ₹500.00 (must be ignored by recalculation!)
    handle.db
      .insert(transactions)
      .values([
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          accountId: FIXED_ID_1,
          kind: 'WITHDRAW',
          source: 'MANUAL',
          amountPaise: 8000,
          reason: 'Groceries',
          occurredAt: '2026-11-05T10:00:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-05T10:00:00.000Z',
          updatedAt: '2026-11-05T10:00:00.000Z',
          deletedAt: null,
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
          accountId: FIXED_ID_1,
          kind: 'ADD',
          source: 'MANUAL',
          amountPaise: 20000,
          reason: 'Refund',
          occurredAt: '2026-11-10T10:00:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-10T10:00:00.000Z',
          updatedAt: '2026-11-10T10:00:00.000Z',
          deletedAt: null,
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
          accountId: FIXED_ID_1,
          kind: 'WITHDRAW',
          source: 'MANUAL',
          amountPaise: 50000,
          reason: 'Mistake deleted',
          occurredAt: '2026-11-12T10:00:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-12T10:00:00.000Z',
          updatedAt: '2026-11-12T10:00:00.000Z',
          deletedAt: '2026-11-12T11:00:00.000Z',
        },
      ])
      .run();

    // Update opening balance to ₹90.00 (9000): Nov 05 running = 1000 >= 0, final = 21000.
    const validUpdate = updateAccount(
      { accountId: FIXED_ID_1, name: 'SBI Main', openingBalancePaise: 9000 },
      handle.db,
      { now: new Date('2026-11-15T00:00:00.000Z') },
    );
    expect(validUpdate.ok).toBe(true);
    if (validUpdate.ok) {
      expect(validUpdate.data.name).toBe('SBI Main');
      expect(validUpdate.data.openingBalancePaise).toBe(9000);
      expect(validUpdate.data.balancePaise).toBe(21000);
      expect(validUpdate.data.balancePaise).toBe(computeLedgerBalanceFromSql(handle, FIXED_ID_1));
    }

    // Attempt to lower opening balance to ₹50.00 (5000):
    // Even though final net balance would be 5000 - 8000 + 20000 = 17000 >= 0,
    // Nov 05 intermediate running balance would be -3000 < 0 -> MUST reject!
    const invalidUpdate = updateAccount(
      { accountId: FIXED_ID_1, openingBalancePaise: 5000 },
      handle.db,
    );
    expect(invalidUpdate).toMatchObject({
      ok: false,
      error: { code: 'INSUFFICIENT_BALANCE' },
    });

    // Verify stored account state rolled back / stayed untouched.
    const afterReject = getAccount({ accountId: FIXED_ID_1 }, handle.db);
    expect(afterReject.ok).toBe(true);
    if (afterReject.ok) {
      expect(afterReject.data.openingBalancePaise).toBe(9000);
      expect(afterReject.data.balancePaise).toBe(21000);
    }
  });

  it('rejects opening-balance update if cumulative balance would overflow Number.MAX_SAFE_INTEGER', () => {
    createAccount({ name: 'High', openingBalancePaise: 0 }, handle.db, { id: FIXED_ID_1 });

    // Directly seed ledger rows totaling near MAX_SAFE_INTEGER in SQLite 64-bit integer.
    handle.nativeDb.exec(`
      INSERT INTO transactions (
        id, account_id, kind, source, amount_paise, reason, occurred_at, month_key, created_at, updated_at, deleted_at
      ) VALUES (
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        '${FIXED_ID_1}',
        'ADD',
        'MANUAL',
        9007199254740990,
        'Max boundary seed',
        '2026-11-01T00:00:00.000Z',
        '2026-11',
        '2026-11-01T00:00:00.000Z',
        '2026-11-01T00:00:00.000Z',
        NULL
      );
    `);

    const overflowRes = updateAccount(
      { accountId: FIXED_ID_1, openingBalancePaise: 100 },
      handle.db,
    );
    expect(overflowRes).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('preserves transactions and savings history across archive and unarchive', () => {
    createAccount({ name: 'Vault', openingBalancePaise: 50000 }, handle.db, { id: FIXED_ID_1 });

    const txnId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const savId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

    handle.db
      .insert(transactions)
      .values({
        id: txnId,
        accountId: FIXED_ID_1,
        kind: 'WITHDRAW',
        source: 'SAVINGS_TRANSFER',
        amountPaise: 10000,
        reason: 'Withdraw to Savings',
        occurredAt: '2026-11-03T10:00:00.000Z',
        monthKey: '2026-11',
        createdAt: '2026-11-03T10:00:00.000Z',
        updatedAt: '2026-11-03T10:00:00.000Z',
        deletedAt: null,
      })
      .run();

    handle.db
      .insert(savingsEntries)
      .values({
        id: savId,
        accountId: FIXED_ID_1,
        kind: 'DEPOSIT',
        amountPaise: 10000,
        note: 'Emergency',
        transactionId: txnId,
        occurredAt: '2026-11-03T10:00:00.000Z',
        monthKey: '2026-11',
        createdAt: '2026-11-03T10:00:00.000Z',
        updatedAt: '2026-11-03T10:00:00.000Z',
        deletedAt: null,
      })
      .run();

    const archived = archiveAccount({ accountId: FIXED_ID_1 }, handle.db);
    expect(archived.ok).toBe(true);

    // Idempotent second archive.
    expect(archiveAccount({ accountId: FIXED_ID_1 }, handle.db).ok).toBe(true);

    // Mutating archived account is blocked.
    expect(updateAccount({ accountId: FIXED_ID_1, name: 'Renamed' }, handle.db)).toMatchObject({
      ok: false,
      error: { code: 'ACCOUNT_ARCHIVED' },
    });

    // Historical records remain completely intact in SQLite.
    const txnRows = handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, FIXED_ID_1))
      .all();
    const savRows = handle.db
      .select()
      .from(savingsEntries)
      .where(eq(savingsEntries.accountId, FIXED_ID_1))
      .all();
    expect(txnRows).toHaveLength(1);
    expect(savRows).toHaveLength(1);

    // Unarchive restores active mutability.
    const unarchived = unarchiveAccount({ accountId: FIXED_ID_1 }, handle.db);
    expect(unarchived.ok).toBe(true);
    if (unarchived.ok) {
      expect(unarchived.data.archivedAt).toBeNull();
    }

    // Idempotent second unarchive.
    expect(unarchiveAccount({ accountId: FIXED_ID_1 }, handle.db).ok).toBe(true);

    const renamed = updateAccount({ accountId: FIXED_ID_1, name: 'Vault Restored' }, handle.db);
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.data.name).toBe('Vault Restored');
    }
  });
});
