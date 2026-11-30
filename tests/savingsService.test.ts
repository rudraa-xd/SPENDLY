import { eq, sql } from 'drizzle-orm';
import { accounts, savingsEntries, transactions } from '@/db/schema';
import { MAX_SINGLE_AMOUNT_PAISE } from '@/lib/money';
import {
  archiveAccount,
  createAccount,
  getAccount,
  unarchiveAccount,
} from '@/services/accountService';
import {
  deleteSavingsEntry,
  getSavingsSummary,
  listSavingsEntries,
  releaseToMain,
  saveFromMain,
  updateSavingsEntry,
} from '@/services/savingsService';
import {
  addMoney,
  deleteTransaction,
  listByMonth,
  updateTransaction,
  withdrawMoney,
} from '@/services/transactionService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

const ACCT_A = '11111111-1111-4111-8111-111111111111';
const ACCT_B = '22222222-2222-4222-8222-222222222222';
const MISSING_ID = '99999999-9999-4999-8999-999999999999';

function computeSqlAvailableBalance(handle: TestDatabaseHandle, accountId: string): number {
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

function computeSqlSavingsBalance(handle: TestDatabaseHandle, accountId: string): number {
  const row = handle.db
    .select({
      delta: sql<number>`COALESCE(SUM(CASE WHEN ${savingsEntries.kind} = 'DEPOSIT' THEN ${savingsEntries.amountPaise} ELSE -${savingsEntries.amountPaise} END), 0)`,
    })
    .from(savingsEntries)
    .where(sql`${savingsEntries.accountId} = ${accountId} AND ${savingsEntries.deletedAt} IS NULL`)
    .get();
  return row?.delta ?? 0;
}

describe('savingsService (real SQLite integration)', () => {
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
      // Closed intentionally in failure tests.
    }
  });

  it('deposits from available balance to savings and releases back while preserving total tracked money', () => {
    const dep = saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 40000,
        note: 'Emergency fund',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(dep.ok).toBe(true);
    if (dep.ok) {
      expect(dep.data.balancePaise).toBe(60000);
      expect(dep.data.savingsPaise).toBe(40000);
      expect(dep.data.balancePaise + dep.data.savingsPaise).toBe(100000);
      expect(dep.data.entry.kind).toBe('DEPOSIT');
      expect(dep.data.entry.note).toBe('Emergency fund');
      expect(dep.data.transaction.source).toBe('SAVINGS_TRANSFER');
      expect(dep.data.transaction.kind).toBe('WITHDRAW');
      expect(dep.data.transaction.reason).toBe('Withdraw to Savings');
      expect(dep.data.entry.transactionId).toBe(dep.data.transaction.id);
    }

    const rel = releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 15000,
        note: 'Medical buffer',
        occurredAt: '2026-11-06T10:00:00.000Z',
      },
      handle.db,
    );
    expect(rel.ok).toBe(true);
    if (rel.ok) {
      expect(rel.data.balancePaise).toBe(75000);
      expect(rel.data.savingsPaise).toBe(25000);
      expect(rel.data.balancePaise + rel.data.savingsPaise).toBe(100000);
      expect(rel.data.entry.kind).toBe('RELEASE');
      expect(rel.data.transaction.source).toBe('SAVINGS_RELEASE');
      expect(rel.data.transaction.kind).toBe('ADD');
      expect(rel.data.transaction.reason).toBe('Released from Savings');
    }

    expect(computeSqlAvailableBalance(handle, ACCT_A)).toBe(75000);
    expect(computeSqlSavingsBalance(handle, ACCT_A)).toBe(25000);

    // Account B remains untouched.
    const acctB = getAccount({ accountId: ACCT_B }, handle.db);
    expect(acctB.ok && acctB.data.balancePaise).toBe(50000);
    expect(acctB.ok && acctB.data.savingsPaise).toBe(0);
  });

  it('never classifies savings transfers or releases as ordinary income or expenses', () => {
    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 25000,
        reason: 'Salary',
        occurredAt: '2026-11-02T10:00:00.000Z',
      },
      handle.db,
    );
    withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 5000,
        reason: 'Groceries',
        occurredAt: '2026-11-03T10:00:00.000Z',
      },
      handle.db,
    );
    saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 30000,
        note: 'Goal',
        occurredAt: '2026-11-04T10:00:00.000Z',
      },
      handle.db,
    );
    releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 10000,
        note: 'Urgent',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );

    const ledger = listByMonth({ accountId: ACCT_A, monthKey: '2026-11' }, handle.db);
    expect(ledger.ok).toBe(true);
    if (ledger.ok) {
      expect(ledger.data.totals.incomePaise).toBe(25000);
      expect(ledger.data.totals.expensePaise).toBe(5000);
      expect(ledger.data.totals.savedPaise).toBe(30000);
      expect(ledger.data.totals.releasedPaise).toBe(10000);
      expect(ledger.data.totals.addedPaise).toBe(35000);
      expect(ledger.data.totals.withdrawnPaise).toBe(35000);
    }
  });

  it('rejects insufficient available balance, insufficient savings, and historical negative balances', () => {
    const overAvailable = saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 100001,
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(overAvailable.ok).toBe(false);
    if (!overAvailable.ok) {
      expect(overAvailable.error.code).toBe('INSUFFICIENT_BALANCE');
    }

    const noSavingsYet = releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 100,
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(noSavingsYet.ok).toBe(false);
    if (!noSavingsYet.ok) {
      expect(noSavingsYet.error.code).toBe('INSUFFICIENT_SAVINGS');
    }

    // Backdated deposit before an existing salary + withdrawal would dip available balance below 0 mid-month.
    withdrawMoney(
      {
        accountId: ACCT_B,
        amountPaise: 40000,
        reason: 'Rent',
        occurredAt: '2026-11-04T10:00:00.000Z',
      },
      handle.db,
    );
    addMoney(
      {
        accountId: ACCT_B,
        amountPaise: 60000,
        reason: 'Freelance',
        occurredAt: '2026-11-08T10:00:00.000Z',
      },
      handle.db,
    );
    const backdatedDep = saveFromMain(
      {
        accountId: ACCT_B,
        amountPaise: 20000,
        occurredAt: '2026-11-02T10:00:00.000Z',
      },
      handle.db,
    );
    expect(backdatedDep.ok).toBe(false);
    if (!backdatedDep.ok) {
      expect(backdatedDep.error.code).toBe('INSUFFICIENT_BALANCE');
    }

    // Backdated release earlier than the deposit that funded savings must also fail chronologically.
    const goodDep = saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 20000,
        occurredAt: '2026-11-10T10:00:00.000Z',
      },
      handle.db,
    );
    expect(goodDep.ok).toBe(true);
    const earlyRelease = releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 5000,
        occurredAt: '2026-11-09T10:00:00.000Z',
      },
      handle.db,
    );
    expect(earlyRelease.ok).toBe(false);
    if (!earlyRelease.ok) {
      expect(earlyRelease.error.code).toBe('INSUFFICIENT_SAVINGS');
    }
  });

  it('rejects zero, negative, non-integer, oversized amounts, and MAX_SAFE_INTEGER overflow', () => {
    for (const badAmount of [0, -100, 12.5, MAX_SINGLE_AMOUNT_PAISE + 1]) {
      const res = saveFromMain({ accountId: ACCT_A, amountPaise: badAmount }, handle.db);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('VALIDATION_ERROR');
      }
    }

    // Seed an account safely with savings at Number.MAX_SAFE_INTEGER - 500 while keeping
    // main ledger running balance valid (>= 0 and <= MAX_SAFE_INTEGER) across two chunks.
    const HUGE_ACCT = '33333333-3333-4333-8333-333333333333';
    const nearMax = Number.MAX_SAFE_INTEGER - 500;
    const chunk1 = Math.floor(nearMax / 2);
    const chunk2 = nearMax - chunk1;
    createAccount({ name: 'Huge', openingBalancePaise: 0 }, handle.db, { id: HUGE_ACCT });
    handle.db
      .update(accounts)
      .set({ savingsPaise: nearMax, balancePaise: 2000, openingBalancePaise: 0 })
      .where(eq(accounts.id, HUGE_ACCT))
      .run();
    handle.db
      .insert(transactions)
      .values([
        {
          id: '44444444-4444-4444-8444-444444444441',
          accountId: HUGE_ACCT,
          kind: 'ADD',
          source: 'MANUAL',
          amountPaise: chunk1,
          reason: 'Chunk 1',
          occurredAt: '2026-11-01T09:00:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-01T09:00:00.000Z',
          updatedAt: '2026-11-01T09:00:00.000Z',
        },
        {
          id: '44444444-4444-4444-8444-444444444442',
          accountId: HUGE_ACCT,
          kind: 'WITHDRAW',
          source: 'SAVINGS_TRANSFER',
          amountPaise: chunk1,
          reason: 'Withdraw to Savings',
          occurredAt: '2026-11-01T09:05:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-01T09:05:00.000Z',
          updatedAt: '2026-11-01T09:05:00.000Z',
        },
        {
          id: '44444444-4444-4444-8444-444444444443',
          accountId: HUGE_ACCT,
          kind: 'ADD',
          source: 'MANUAL',
          amountPaise: chunk2 + 2000,
          reason: 'Chunk 2',
          occurredAt: '2026-11-01T09:10:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-01T09:10:00.000Z',
          updatedAt: '2026-11-01T09:10:00.000Z',
        },
        {
          id: '44444444-4444-4444-8444-444444444444',
          accountId: HUGE_ACCT,
          kind: 'WITHDRAW',
          source: 'SAVINGS_TRANSFER',
          amountPaise: chunk2,
          reason: 'Withdraw to Savings',
          occurredAt: '2026-11-01T09:15:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-01T09:15:00.000Z',
          updatedAt: '2026-11-01T09:15:00.000Z',
        },
      ])
      .run();
    handle.db
      .insert(savingsEntries)
      .values([
        {
          id: '55555555-5555-4555-8555-555555555551',
          accountId: HUGE_ACCT,
          kind: 'DEPOSIT',
          amountPaise: chunk1,
          note: null,
          transactionId: '44444444-4444-4444-8444-444444444442',
          occurredAt: '2026-11-01T09:05:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-01T09:05:00.000Z',
          updatedAt: '2026-11-01T09:05:00.000Z',
        },
        {
          id: '55555555-5555-4555-8555-555555555552',
          accountId: HUGE_ACCT,
          kind: 'DEPOSIT',
          amountPaise: chunk2,
          note: null,
          transactionId: '44444444-4444-4444-8444-444444444444',
          occurredAt: '2026-11-01T09:15:00.000Z',
          monthKey: '2026-11',
          createdAt: '2026-11-01T09:15:00.000Z',
          updatedAt: '2026-11-01T09:15:00.000Z',
        },
      ])
      .run();

    const overflowRes = saveFromMain(
      {
        accountId: HUGE_ACCT,
        amountPaise: 1000,
        occurredAt: '2026-11-02T10:00:00.000Z',
      },
      handle.db,
    );
    expect(overflowRes.ok).toBe(false);
    if (!overflowRes.ok) {
      expect(overflowRes.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rolls back completely when a mid-transaction DB failure occurs', () => {
    // Install a temporary SQLite trigger that aborts AFTER inserting into savings_entries,
    // proving the transaction rolls back the earlier transactions insert and account update.
    handle.nativeDb.exec(`
      CREATE TRIGGER fail_savings_insert
      BEFORE INSERT ON savings_entries
      BEGIN
        SELECT RAISE(ABORT, 'simulated failure');
      END;
    `);

    const failed = saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 25000,
        note: 'Should rollback',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error.code).toBe('DB_ERROR');
    }

    const acct = getAccount({ accountId: ACCT_A }, handle.db);
    expect(acct.ok).toBe(true);
    if (acct.ok) {
      expect(acct.data.balancePaise).toBe(100000);
      expect(acct.data.savingsPaise).toBe(0);
    }

    const txnRows = handle.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, ACCT_A))
      .all();
    expect(txnRows).toHaveLength(0);

    const savRows = handle.db
      .select()
      .from(savingsEntries)
      .where(eq(savingsEntries.accountId, ACCT_A))
      .all();
    expect(savRows).toHaveLength(0);
  });

  it('updates and soft-deletes savings entries atomically and enforces dual-ledger invariants', () => {
    const dep = saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 40000,
        note: 'Initial',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(dep.ok).toBe(true);
    if (!dep.ok) {
      return;
    }

    const rel = releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 25000,
        note: 'Partial use',
        occurredAt: '2026-11-06T10:00:00.000Z',
      },
      handle.db,
    );
    expect(rel.ok).toBe(true);
    if (!rel.ok) {
      return;
    }

    // Linked ledger transactions cannot be edited or deleted via transactionService.
    const directTxnEdit = updateTransaction(
      { id: dep.data.transaction.id, reason: 'Tampered' },
      handle.db,
    );
    expect(directTxnEdit.ok).toBe(false);
    if (!directTxnEdit.ok) {
      expect(directTxnEdit.error.code).toBe('SAVINGS_LINKED');
    }

    const directTxnDel = deleteTransaction({ id: dep.data.transaction.id }, handle.db);
    expect(directTxnDel.ok).toBe(false);
    if (!directTxnDel.ok) {
      expect(directTxnDel.error.code).toBe('SAVINGS_LINKED');
    }

    // Reducing deposit below the subsequent 25000 release must fail.
    const unsafeReduce = updateSavingsEntry(
      { id: dep.data.entry.id, amountPaise: 20000 },
      handle.db,
    );
    expect(unsafeReduce.ok).toBe(false);
    if (!unsafeReduce.ok) {
      expect(unsafeReduce.error.code).toBe('INSUFFICIENT_SAVINGS');
    }

    // Deleting the deposit while release still depends on it must fail too.
    const unsafeDelete = deleteSavingsEntry({ id: dep.data.entry.id }, handle.db);
    expect(unsafeDelete.ok).toBe(false);
    if (!unsafeDelete.ok) {
      expect(unsafeDelete.error.code).toBe('INSUFFICIENT_SAVINGS');
    }

    // Valid edit on deposit increases savings and decreases available equally.
    const edited = updateSavingsEntry(
      {
        id: dep.data.entry.id,
        amountPaise: 50000,
        note: 'Updated goal',
        occurredAt: '2026-11-04T12:00:00.000Z',
      },
      handle.db,
    );
    expect(edited.ok).toBe(true);
    if (edited.ok) {
      expect(edited.data.balancePaise).toBe(75000);
      expect(edited.data.savingsPaise).toBe(25000);
      expect(edited.data.balancePaise + edited.data.savingsPaise).toBe(100000);
      expect(edited.data.entry.note).toBe('Updated goal');
      expect(edited.data.transaction.amountPaise).toBe(50000);
    }

    // Delete release safely.
    const delRel = deleteSavingsEntry({ id: rel.data.entry.id }, handle.db);
    expect(delRel.ok).toBe(true);
    if (delRel.ok) {
      expect(delRel.data.balancePaise).toBe(50000);
      expect(delRel.data.savingsPaise).toBe(50000);
    }

    // Now deposit can be deleted too.
    const delDep = deleteSavingsEntry({ id: dep.data.entry.id }, handle.db);
    expect(delDep.ok).toBe(true);
    if (delDep.ok) {
      expect(delDep.data.balancePaise).toBe(100000);
      expect(delDep.data.savingsPaise).toBe(0);
    }
  });

  it('enforces archived account locks while preserving historical queries', () => {
    const dep = saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 20000,
        note: 'Before archive',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    expect(dep.ok).toBe(true);
    if (!dep.ok) {
      return;
    }

    archiveAccount({ accountId: ACCT_A }, handle.db);

    const blockedDep = saveFromMain({ accountId: ACCT_A, amountPaise: 5000 }, handle.db);
    expect(blockedDep.ok).toBe(false);
    if (!blockedDep.ok) {
      expect(blockedDep.error.code).toBe('ACCOUNT_ARCHIVED');
    }

    const blockedRel = releaseToMain({ accountId: ACCT_A, amountPaise: 5000 }, handle.db);
    expect(blockedRel.ok).toBe(false);
    if (!blockedRel.ok) {
      expect(blockedRel.error.code).toBe('ACCOUNT_ARCHIVED');
    }

    const blockedUpdate = updateSavingsEntry({ id: dep.data.entry.id, note: 'New' }, handle.db);
    expect(blockedUpdate.ok).toBe(false);
    if (!blockedUpdate.ok) {
      expect(blockedUpdate.error.code).toBe('ACCOUNT_ARCHIVED');
    }

    const blockedDelete = deleteSavingsEntry({ id: dep.data.entry.id }, handle.db);
    expect(blockedDelete.ok).toBe(false);
    if (!blockedDelete.ok) {
      expect(blockedDelete.error.code).toBe('ACCOUNT_ARCHIVED');
    }

    // Default savings queries exclude archived accounts while historical data stays intact.
    const summaryAll = getSavingsSummary({ accountId: 'ALL' }, handle.db);
    expect(summaryAll.ok).toBe(true);
    if (summaryAll.ok) {
      expect(summaryAll.data.byAccount).toHaveLength(1);
    }

    const archivedList = listSavingsEntries({ accountId: ACCT_A }, handle.db);
    expect(archivedList.ok).toBe(false);
    if (!archivedList.ok) {
      expect(archivedList.error.code).toBe('ACCOUNT_NOT_FOUND');
    }

    const archivedAcct = getAccount({ accountId: ACCT_A, includeArchived: true }, handle.db);
    expect(archivedAcct.ok).toBe(true);
    if (archivedAcct.ok) {
      expect(archivedAcct.data.savingsPaise).toBe(20000);
    }

    unarchiveAccount({ accountId: ACCT_A }, handle.db);
    const restoredList = listSavingsEntries({ accountId: ACCT_A }, handle.db);
    expect(restoredList.ok).toBe(true);
    if (restoredList.ok) {
      expect(restoredList.data).toHaveLength(1);
    }

    const missing = listSavingsEntries({ accountId: MISSING_ID }, handle.db);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe('ACCOUNT_NOT_FOUND');
    }
  });

  it('computes accurate multi-account and monthly savings summaries', () => {
    saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 30000,
        note: 'Nov Save A',
        occurredAt: '2026-10-15T10:00:00.000Z',
      },
      handle.db,
    );
    saveFromMain(
      {
        accountId: ACCT_B,
        amountPaise: 15000,
        note: 'Nov Save B',
        occurredAt: '2026-11-10T10:00:00.000Z',
      },
      handle.db,
    );
    releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 10000,
        note: 'Nov Rel A',
        occurredAt: '2026-11-12T10:00:00.000Z',
      },
      handle.db,
    );

    const summary = getSavingsSummary({ accountId: 'ALL' }, handle.db);
    expect(summary.ok).toBe(true);
    if (summary.ok) {
      expect(summary.data.totalSavingsPaise).toBe(35000);
      expect(summary.data.totalDepositedPaise).toBe(45000);
      expect(summary.data.totalReleasedPaise).toBe(10000);
      expect(summary.data.byAccount).toHaveLength(2);
      expect(summary.data.byMonth).toHaveLength(2);
    }

    const octEntries = listSavingsEntries({ accountId: 'ALL', monthKey: '2026-10' }, handle.db);
    expect(octEntries.ok).toBe(true);
    if (octEntries.ok) {
      expect(octEntries.data).toHaveLength(1);
      expect(octEntries.data[0]?.note).toBe('Nov Save A');
    }
  });
});
