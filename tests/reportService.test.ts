import { eq } from 'drizzle-orm';
import { accounts, transactions } from '@/db/schema';
import { parseLocalDateTimeToUtcIso } from '@/lib/date';
import { MAX_SINGLE_AMOUNT_PAISE } from '@/lib/money';
import { archiveAccount, createAccount } from '@/services/accountService';
import {
  getAllTimeSummary,
  getDashboardSummary,
  getMonthlyTotals,
  getMonthSummary,
  getYearReport,
} from '@/services/reportService';
import { releaseToMain, saveFromMain } from '@/services/savingsService';
import { addMoney, deleteTransaction, withdrawMoney } from '@/services/transactionService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

const ACCT_A = '11111111-1111-4111-8111-111111111111';
const ACCT_B = '22222222-2222-4222-8222-222222222222';
const MISSING_ID = '99999999-9999-4999-8999-999999999999';

function localIso(dateStr: string, timeStr: string): string {
  const res = parseLocalDateTimeToUtcIso(dateStr, timeStr);
  if (!res.ok) {
    throw new Error(`Invalid test local date: ${dateStr} ${timeStr}`);
  }
  return res.data;
}

describe('reportService (real SQLite integration)', () => {
  let handle: TestDatabaseHandle;

  beforeEach(async () => {
    handle = await createMigratedTestDb();
  });

  afterEach(() => {
    handle.close();
  });

  it('handles empty periods cleanly when no accounts or no transactions exist', () => {
    const dashEmpty = getDashboardSummary({ monthKey: '2026-11' }, handle.db);
    expect(dashEmpty.ok).toBe(true);
    if (dashEmpty.ok) {
      expect(dashEmpty.data.totalAvailablePaise).toBe(0);
      expect(dashEmpty.data.totalSavingsPaise).toBe(0);
      expect(dashEmpty.data.totalTrackedPaise).toBe(0);
      expect(dashEmpty.data.monthIncomePaise).toBe(0);
      expect(dashEmpty.data.monthExpensePaise).toBe(0);
      expect(dashEmpty.data.monthNetCashFlowPaise).toBe(0);
    }

    const monthEmpty = getMonthSummary({ monthKey: '2026-11' }, handle.db);
    expect(monthEmpty.ok).toBe(true);
    if (monthEmpty.ok) {
      expect(monthEmpty.data.incomePaise).toBe(0);
      expect(monthEmpty.data.expensePaise).toBe(0);
      expect(monthEmpty.data.netCashFlowPaise).toBe(0);
      expect(monthEmpty.data.endBalancePaise).toBe(0);
      expect(monthEmpty.data.endSavingsPaise).toBe(0);
      expect(monthEmpty.data.accountBreakdown).toEqual([]);
    }

    const yearEmpty = getYearReport({ year: '2026' }, handle.db);
    expect(yearEmpty.ok).toBe(true);
    if (yearEmpty.ok) {
      expect(yearEmpty.data.monthlySeries).toHaveLength(12);
      expect(yearEmpty.data.totalIncomePaise).toBe(0);
      expect(yearEmpty.data.totalExpensePaise).toBe(0);
    }

    const allEmpty = getAllTimeSummary({}, handle.db);
    expect(allEmpty.ok).toBe(true);
    if (allEmpty.ok) {
      expect(allEmpty.data.monthlySeries).toEqual([]);
      expect(allEmpty.data.totalIncomePaise).toBe(0);
    }

    // With an account that has opening balance but zero transactions in the target month.
    createAccount({ name: 'SBI', openingBalancePaise: 50000 }, handle.db, { id: ACCT_A });
    const withOpeningOnly = getMonthSummary({ monthKey: '2026-11' }, handle.db);
    expect(withOpeningOnly.ok).toBe(true);
    if (withOpeningOnly.ok) {
      expect(withOpeningOnly.data.incomePaise).toBe(0);
      expect(withOpeningOnly.data.expensePaise).toBe(0);
      expect(withOpeningOnly.data.endBalancePaise).toBe(50000);
      expect(withOpeningOnly.data.endSavingsPaise).toBe(0);
      expect(withOpeningOnly.data.ordinaryTransactionCount).toBe(0);
    }
  });

  it('computes monthly, yearly, all-time, and dashboard reports while excluding savings transfers', () => {
    createAccount({ name: 'SBI', openingBalancePaise: 100000 }, handle.db, { id: ACCT_A });
    createAccount({ name: 'Cash', openingBalancePaise: 40000 }, handle.db, { id: ACCT_B });

    // October 2026
    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 50000,
        reason: 'Oct Salary',
        occurredAt: localIso('2026-10-15', '10:00'),
      },
      handle.db,
    );
    withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 20000,
        reason: 'Oct Rent',
        occurredAt: localIso('2026-10-16', '12:00'),
      },
      handle.db,
    );
    saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 30000,
        note: 'Oct Save',
        occurredAt: localIso('2026-10-18', '15:00'),
      },
      handle.db,
    );

    // November 2026 (net cash flow negative on Cash: expense > income, covered by opening balance)
    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 60000,
        reason: 'Nov Bonus',
        occurredAt: localIso('2026-11-05', '09:00'),
      },
      handle.db,
    );
    withdrawMoney(
      {
        accountId: ACCT_B,
        amountPaise: 25000,
        reason: 'Nov Travel',
        occurredAt: localIso('2026-11-08', '14:00'),
      },
      handle.db,
    );
    saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 40000,
        note: 'Nov Goal',
        occurredAt: localIso('2026-11-10', '16:00'),
      },
      handle.db,
    );
    releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 15000,
        note: 'Nov Release',
        occurredAt: localIso('2026-11-12', '18:00'),
      },
      handle.db,
    );

    // Dashboard and Month summary for November must agree 100%.
    const dash = getDashboardSummary({ monthKey: '2026-11' }, handle.db);
    const novSummary = getMonthSummary({ accountId: 'ALL', monthKey: '2026-11' }, handle.db);
    expect(dash.ok && novSummary.ok).toBe(true);
    if (dash.ok && novSummary.ok) {
      expect(novSummary.data.incomePaise).toBe(60000);
      expect(novSummary.data.expensePaise).toBe(25000);
      expect(novSummary.data.netCashFlowPaise).toBe(35000);
      expect(novSummary.data.savedPaise).toBe(40000);
      expect(novSummary.data.releasedPaise).toBe(15000);
      expect(novSummary.data.netSavingsChangePaise).toBe(25000);

      expect(dash.data.monthIncomePaise).toBe(novSummary.data.incomePaise);
      expect(dash.data.monthExpensePaise).toBe(novSummary.data.expensePaise);
      expect(dash.data.monthNetCashFlowPaise).toBe(novSummary.data.netCashFlowPaise);
      expect(dash.data.monthSavedPaise).toBe(novSummary.data.savedPaise);
      expect(dash.data.monthReleasedPaise).toBe(novSummary.data.releasedPaise);

      // End-of-November cumulative balances match live balances since no future entries exist.
      expect(novSummary.data.endBalancePaise).toBe(dash.data.totalAvailablePaise);
      expect(novSummary.data.endSavingsPaise).toBe(dash.data.totalSavingsPaise);
      expect(dash.data.totalSavingsPaise).toBe(55000); // 30000 + 40000 - 15000
      expect(dash.data.totalAvailablePaise).toBe(150000); // 100000+40000 + 50000-20000+60000-25000 - 55000
    }

    // Account-wise filtering (Cash has negative net cash flow in Nov: 0 - 25000 = -25000).
    const novCash = getMonthSummary({ accountId: ACCT_B, monthKey: '2026-11' }, handle.db);
    expect(novCash.ok).toBe(true);
    if (novCash.ok) {
      expect(novCash.data.incomePaise).toBe(0);
      expect(novCash.data.expensePaise).toBe(25000);
      expect(novCash.data.netCashFlowPaise).toBe(-25000);
      expect(novCash.data.endBalancePaise).toBe(15000);
      expect(novCash.data.accountBreakdown).toHaveLength(1);
    }

    // Cumulative endBalance through October ignores November activity.
    const octSummary = getMonthSummary({ accountId: 'ALL', monthKey: '2026-10' }, handle.db);
    expect(octSummary.ok).toBe(true);
    if (octSummary.ok) {
      expect(octSummary.data.incomePaise).toBe(50000);
      expect(octSummary.data.expensePaise).toBe(20000);
      expect(octSummary.data.endBalancePaise).toBe(140000); // 100k+40k+50k-20k-30k
      expect(octSummary.data.endSavingsPaise).toBe(30000);
    }

    // Yearly report (2026).
    const year2026 = getYearReport({ accountId: 'ALL', year: '2026' }, handle.db);
    expect(year2026.ok).toBe(true);
    if (year2026.ok) {
      expect(year2026.data.totalIncomePaise).toBe(110000);
      expect(year2026.data.totalExpensePaise).toBe(45000);
      expect(year2026.data.netCashFlowPaise).toBe(65000);
      expect(year2026.data.totalSavedPaise).toBe(70000);
      expect(year2026.data.totalReleasedPaise).toBe(15000);
      expect(year2026.data.monthlySeries).toHaveLength(12);

      const octPoint = year2026.data.monthlySeries.find((m) => m.monthKey === '2026-10');
      const novPoint = year2026.data.monthlySeries.find((m) => m.monthKey === '2026-11');
      expect(octPoint?.endSavingsPaise).toBe(30000);
      expect(novPoint?.endSavingsPaise).toBe(55000);
    }

    // All-Time summary.
    const allTime = getAllTimeSummary({ accountId: 'ALL' }, handle.db);
    expect(allTime.ok).toBe(true);
    if (allTime.ok) {
      expect(allTime.data.totalIncomePaise).toBe(110000);
      expect(allTime.data.totalExpensePaise).toBe(45000);
      expect(allTime.data.netCashFlowPaise).toBe(65000);
      expect(allTime.data.totalSavedPaise).toBe(70000);
      expect(allTime.data.totalReleasedPaise).toBe(15000);
      expect(allTime.data.activeBalancePaise).toBe(150000);
      expect(allTime.data.activeSavingsPaise).toBe(55000);
      expect(allTime.data.activeTrackedPaise).toBe(205000);
      expect(allTime.data.accountBreakdown).toHaveLength(2);
    }
  });

  it('respects local month-key date boundaries and excludes soft-deleted transactions', () => {
    createAccount({ name: 'SBI', openingBalancePaise: 100000 }, handle.db, { id: ACCT_A });

    const endOfOct = localIso('2026-10-31', '23:59');
    const startOfNov = localIso('2026-11-01', '00:00');

    const octAdd = addMoney(
      { accountId: ACCT_A, amountPaise: 10000, reason: 'Oct Edge', occurredAt: endOfOct },
      handle.db,
    );
    const novAdd = addMoney(
      { accountId: ACCT_A, amountPaise: 20000, reason: 'Nov Edge', occurredAt: startOfNov },
      handle.db,
    );
    const deletedWithdraw = withdrawMoney(
      {
        accountId: ACCT_A,
        amountPaise: 5000,
        reason: 'Mistake',
        occurredAt: localIso('2026-11-02', '12:00'),
      },
      handle.db,
    );
    expect(octAdd.ok && novAdd.ok && deletedWithdraw.ok).toBe(true);

    if (deletedWithdraw.ok) {
      deleteTransaction({ id: deletedWithdraw.data.transaction.id }, handle.db);
    }

    const octReport = getMonthSummary({ accountId: ACCT_A, monthKey: '2026-10' }, handle.db);
    const novReport = getMonthSummary({ accountId: ACCT_A, monthKey: '2026-11' }, handle.db);
    expect(octReport.ok && novReport.ok).toBe(true);
    if (octReport.ok && novReport.ok) {
      expect(octReport.data.incomePaise).toBe(10000);
      expect(novReport.data.incomePaise).toBe(20000);
      expect(novReport.data.expensePaise).toBe(0);
      expect(novReport.data.endBalancePaise).toBe(130000);
    }
  });

  it('follows archived account rules for monthly vs all-time reports', () => {
    createAccount({ name: 'SBI', openingBalancePaise: 100000 }, handle.db, { id: ACCT_A });
    createAccount({ name: 'Old Card', openingBalancePaise: 30000 }, handle.db, { id: ACCT_B });

    addMoney(
      {
        accountId: ACCT_B,
        amountPaise: 15000,
        reason: 'Old Refund',
        occurredAt: localIso('2026-11-03', '10:00'),
      },
      handle.db,
    );
    saveFromMain(
      {
        accountId: ACCT_B,
        amountPaise: 10000,
        note: 'Old Save',
        occurredAt: localIso('2026-11-04', '10:00'),
      },
      handle.db,
    );

    archiveAccount({ accountId: ACCT_B }, handle.db);

    // Default month summary hides archived accounts.
    const monthActiveOnly = getMonthSummary({ accountId: 'ALL', monthKey: '2026-11' }, handle.db);
    expect(monthActiveOnly.ok).toBe(true);
    if (monthActiveOnly.ok) {
      expect(monthActiveOnly.data.incomePaise).toBe(0);
      expect(monthActiveOnly.data.savedPaise).toBe(0);
      expect(monthActiveOnly.data.accountBreakdown).toHaveLength(1);
    }

    const targetedHidden = getMonthSummary({ accountId: ACCT_B, monthKey: '2026-11' }, handle.db);
    expect(targetedHidden.ok).toBe(false);
    if (!targetedHidden.ok) {
      expect(targetedHidden.error.code).toBe('ACCOUNT_NOT_FOUND');
    }

    const missingAcct = getAllTimeSummary({ accountId: MISSING_ID }, handle.db);
    expect(missingAcct.ok).toBe(false);
    if (!missingAcct.ok) {
      expect(missingAcct.error.code).toBe('ACCOUNT_NOT_FOUND');
    }

    // All-time defaults includeArchived = true, preserving historical income/savings while separating active vs overall tracked.
    const allTime = getAllTimeSummary({ accountId: 'ALL' }, handle.db);
    expect(allTime.ok).toBe(true);
    if (allTime.ok) {
      expect(allTime.data.totalIncomePaise).toBe(15000);
      expect(allTime.data.totalSavedPaise).toBe(10000);
      expect(allTime.data.activeBalancePaise).toBe(100000);
      expect(allTime.data.activeSavingsPaise).toBe(0);
      expect(allTime.data.activeTrackedPaise).toBe(100000);
      expect(allTime.data.overallBalancePaise).toBe(135000);
      expect(allTime.data.overallSavingsPaise).toBe(10000);
      expect(allTime.data.overallTrackedPaise).toBe(145000);
      expect(allTime.data.accountBreakdown).toHaveLength(2);
    }
  });

  it('handles large monetary values accurately and catches safe integer overflow cleanly', () => {
    const nearMax = Number.MAX_SAFE_INTEGER - 500;
    createAccount({ name: 'Big', openingBalancePaise: 0 }, handle.db, { id: ACCT_A });
    createAccount({ name: 'Second', openingBalancePaise: 0 }, handle.db, { id: ACCT_B });

    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: MAX_SINGLE_AMOUNT_PAISE,
        reason: 'Large Txn 1',
        occurredAt: localIso('2026-11-05', '10:00'),
      },
      handle.db,
    );
    addMoney(
      {
        accountId: ACCT_B,
        amountPaise: MAX_SINGLE_AMOUNT_PAISE,
        reason: 'Large Txn 2',
        occurredAt: localIso('2026-11-06', '10:00'),
      },
      handle.db,
    );

    const largeRes = getMonthSummary({ accountId: 'ALL', monthKey: '2026-11' }, handle.db);
    expect(largeRes.ok).toBe(true);
    if (largeRes.ok) {
      expect(largeRes.data.incomePaise).toBe(MAX_SINGLE_AMOUNT_PAISE * 2);
      expect(largeRes.data.endBalancePaise).toBe(MAX_SINGLE_AMOUNT_PAISE * 2);
    }

    // Force an extreme sum above Number.MAX_SAFE_INTEGER to verify RangeError handling.
    handle.db
      .insert(transactions)
      .values({
        id: '77777777-7777-4777-8777-777777777777',
        accountId: ACCT_A,
        kind: 'ADD',
        source: 'MANUAL',
        amountPaise: nearMax,
        reason: 'Overflow trigger',
        occurredAt: localIso('2026-11-07', '10:00'),
        monthKey: '2026-11',
        createdAt: localIso('2026-11-07', '10:00'),
        updatedAt: localIso('2026-11-07', '10:00'),
      })
      .run();
    handle.db.update(accounts).set({ balancePaise: nearMax }).where(eq(accounts.id, ACCT_A)).run();

    const overflowMonth = getMonthSummary({ accountId: 'ALL', monthKey: '2026-11' }, handle.db);
    expect(overflowMonth.ok).toBe(false);
    if (!overflowMonth.ok) {
      expect(overflowMonth.error.code).toBe('VALIDATION_ERROR');
    }

    const seriesValidation = getMonthlyTotals(
      { accountId: 'ALL', fromMonthKey: '2026-12', toMonthKey: '2026-01' },
      handle.db,
    );
    expect(seriesValidation.ok).toBe(false);
    if (!seriesValidation.ok) {
      expect(seriesValidation.error.code).toBe('VALIDATION_ERROR');
    }
  });
});
