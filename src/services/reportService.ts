import { and, asc, eq, inArray, isNull, lte } from 'drizzle-orm';
import { getDb, type SpendlyDb } from '@/db/client';
import { accounts, transactions } from '@/db/schema';
import { enumerateMonthKeys } from '@/lib/date';
import { addPaise, subtractPaise } from '@/lib/money';
import { err, ok } from '@/lib/result';
import {
  getAllTimeSummaryInputSchema,
  getDashboardSummaryInputSchema,
  getMonthlyTotalsInputSchema,
  getMonthSummaryInputSchema,
  getYearReportInputSchema,
} from '@/lib/validators';
import { listAccounts } from '@/services/accountService';
import { listByMonth, listRecent } from '@/services/transactionService';
import type { Account, Result, Transaction } from '@/types';

type AccountRow = typeof accounts.$inferSelect;
type TxnSummaryRow = {
  accountId: string;
  kind: 'ADD' | 'WITHDRAW';
  source: 'MANUAL' | 'SAVINGS_TRANSFER' | 'SAVINGS_RELEASE';
  amountPaise: number;
  monthKey: string;
};

export interface DashboardSummary {
  totalAvailablePaise: number;
  totalSavingsPaise: number;
  totalTrackedPaise: number;
  monthIncomePaise: number;
  monthExpensePaise: number;
  monthNetCashFlowPaise: number;
  monthSavedPaise: number;
  monthReleasedPaise: number;
  recentTransactions: Transaction[];
  accounts: Account[];
}

export interface MonthlyTotalPoint {
  monthKey: string;
  incomePaise: number;
  expensePaise: number;
  netCashFlowPaise: number;
  savedPaise: number;
  releasedPaise: number;
  netSavingsChangePaise: number;
  endBalancePaise: number;
  endSavingsPaise: number;
}

export interface ReportAccountBreakdown {
  accountId: string;
  accountName: string;
  archivedAt: string | null;
  openingBalancePaise: number;
  incomePaise: number;
  expensePaise: number;
  netCashFlowPaise: number;
  savedPaise: number;
  releasedPaise: number;
  netSavingsChangePaise: number;
  availableBalancePaise: number;
  savingsBalancePaise: number;
  totalTrackedPaise: number;
  endBalancePaise: number;
  endSavingsPaise: number;
}

export interface MonthReportSummary {
  accountId: string;
  monthKey: string;
  includeArchived: boolean;
  incomePaise: number;
  expensePaise: number;
  netCashFlowPaise: number;
  savedPaise: number;
  releasedPaise: number;
  netSavingsChangePaise: number;
  endBalancePaise: number;
  endSavingsPaise: number;
  ordinaryTransactionCount: number;
  savingsTransferCount: number;
  accountBreakdown: ReportAccountBreakdown[];
}

export interface YearReportSummary {
  accountId: string;
  year: string;
  includeArchived: boolean;
  totalIncomePaise: number;
  totalExpensePaise: number;
  netCashFlowPaise: number;
  totalSavedPaise: number;
  totalReleasedPaise: number;
  netSavingsChangePaise: number;
  endBalancePaise: number;
  endSavingsPaise: number;
  ordinaryTransactionCount: number;
  savingsTransferCount: number;
  monthlySeries: MonthlyTotalPoint[];
  accountBreakdown: ReportAccountBreakdown[];
}

export interface AllTimeReportSummary {
  accountId: string;
  includeArchived: boolean;
  totalIncomePaise: number;
  totalExpensePaise: number;
  netCashFlowPaise: number;
  totalSavedPaise: number;
  totalReleasedPaise: number;
  netSavingsChangePaise: number;
  activeBalancePaise: number;
  activeSavingsPaise: number;
  activeTrackedPaise: number;
  overallBalancePaise: number;
  overallSavingsPaise: number;
  overallTrackedPaise: number;
  ordinaryTransactionCount: number;
  savingsTransferCount: number;
  monthlySeries: MonthlyTotalPoint[];
  accountBreakdown: ReportAccountBreakdown[];
}

interface PeriodBucket {
  incomePaise: number;
  expensePaise: number;
  savedPaise: number;
  releasedPaise: number;
  ordinaryCount: number;
  savingsCount: number;
}

function firstZodMessage(issues: readonly { message: string }[]): string {
  return issues[0]?.message ?? 'Invalid input.';
}

function emptyBucket(): PeriodBucket {
  return {
    incomePaise: 0,
    expensePaise: 0,
    savedPaise: 0,
    releasedPaise: 0,
    ordinaryCount: 0,
    savingsCount: 0,
  };
}

function accumulateRow(bucket: PeriodBucket, row: TxnSummaryRow): void {
  if (row.source === 'MANUAL') {
    if (row.kind === 'ADD') {
      bucket.incomePaise = addPaise(bucket.incomePaise, row.amountPaise);
    } else {
      bucket.expensePaise = addPaise(bucket.expensePaise, row.amountPaise);
    }
    bucket.ordinaryCount += 1;
    return;
  }

  if (row.source === 'SAVINGS_TRANSFER') {
    bucket.savedPaise = addPaise(bucket.savedPaise, row.amountPaise);
    bucket.savingsCount += 1;
    return;
  }

  if (row.source === 'SAVINGS_RELEASE') {
    bucket.releasedPaise = addPaise(bucket.releasedPaise, row.amountPaise);
    bucket.savingsCount += 1;
  }
}

function applyLedgerDelta(
  balancePaise: number,
  savingsPaise: number,
  row: TxnSummaryRow,
): { balancePaise: number; savingsPaise: number } {
  const nextBalance =
    row.kind === 'ADD'
      ? addPaise(balancePaise, row.amountPaise)
      : subtractPaise(balancePaise, row.amountPaise);

  let nextSavings = savingsPaise;
  if (row.source === 'SAVINGS_TRANSFER') {
    nextSavings = addPaise(savingsPaise, row.amountPaise);
  } else if (row.source === 'SAVINGS_RELEASE') {
    nextSavings = subtractPaise(savingsPaise, row.amountPaise);
  }

  return { balancePaise: nextBalance, savingsPaise: nextSavings };
}

function resolveScopedAccounts(
  db: SpendlyDb,
  accountId: string,
  includeArchived: boolean,
): Result<AccountRow[]> {
  if (accountId === 'ALL') {
    const query = db.select().from(accounts);
    const rows = (includeArchived ? query : query.where(isNull(accounts.archivedAt)))
      .orderBy(asc(accounts.createdAt), asc(accounts.name), asc(accounts.id))
      .all();
    return ok(rows);
  }

  const row = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (!row || (!includeArchived && row.archivedAt !== null)) {
    return err('ACCOUNT_NOT_FOUND');
  }
  return ok([row]);
}

function fetchScopedTransactionRows(
  db: SpendlyDb,
  accountIds: readonly string[],
  maxMonthKey?: string,
): TxnSummaryRow[] {
  if (accountIds.length === 0) {
    return [];
  }

  const conditions = [
    inArray(transactions.accountId, [...accountIds]),
    isNull(transactions.deletedAt),
  ];
  if (maxMonthKey !== undefined) {
    conditions.push(lte(transactions.monthKey, maxMonthKey));
  }

  return db
    .select({
      accountId: transactions.accountId,
      kind: transactions.kind,
      source: transactions.source,
      amountPaise: transactions.amountPaise,
      monthKey: transactions.monthKey,
    })
    .from(transactions)
    .where(and(...conditions))
    .orderBy(asc(transactions.monthKey), asc(transactions.occurredAt), asc(transactions.createdAt))
    .all();
}

function buildRangeReport(
  scopedAccounts: readonly AccountRow[],
  rowsUpToEnd: readonly TxnSummaryRow[],
  monthKeys: readonly string[],
  periodStartMonthKey: string | null,
  periodEndMonthKey: string | null,
): {
  totals: PeriodBucket;
  endBalancePaise: number;
  endSavingsPaise: number;
  monthlySeries: MonthlyTotalPoint[];
  accountBreakdown: ReportAccountBreakdown[];
} {
  let openingSum = 0;
  const perAccountPeriod = new Map<string, PeriodBucket>();
  const perAccountEnd = new Map<string, { balancePaise: number; savingsPaise: number }>();

  for (const acct of scopedAccounts) {
    openingSum = addPaise(openingSum, acct.openingBalancePaise);
    perAccountPeriod.set(acct.id, emptyBucket());
    perAccountEnd.set(acct.id, {
      balancePaise: acct.openingBalancePaise,
      savingsPaise: 0,
    });
  }

  const monthBuckets = new Map<string, PeriodBucket>();
  for (const mk of monthKeys) {
    monthBuckets.set(mk, emptyBucket());
  }

  const periodTotals = emptyBucket();
  let runningBeforePeriodBalance = openingSum;
  let runningBeforePeriodSavings = 0;

  for (const row of rowsUpToEnd) {
    const endState = perAccountEnd.get(row.accountId);
    if (endState) {
      perAccountEnd.set(
        row.accountId,
        applyLedgerDelta(endState.balancePaise, endState.savingsPaise, row),
      );
    }

    const inPeriod =
      (periodStartMonthKey === null || row.monthKey >= periodStartMonthKey) &&
      (periodEndMonthKey === null || row.monthKey <= periodEndMonthKey);

    if (inPeriod) {
      accumulateRow(periodTotals, row);
      const acctBucket = perAccountPeriod.get(row.accountId);
      if (acctBucket) {
        accumulateRow(acctBucket, row);
      }
    }

    const firstChartMonth = monthKeys[0];
    if (firstChartMonth !== undefined && row.monthKey < firstChartMonth) {
      const shifted = applyLedgerDelta(runningBeforePeriodBalance, runningBeforePeriodSavings, row);
      runningBeforePeriodBalance = shifted.balancePaise;
      runningBeforePeriodSavings = shifted.savingsPaise;
    } else if (monthBuckets.has(row.monthKey)) {
      const mBucket = monthBuckets.get(row.monthKey);
      if (mBucket) {
        accumulateRow(mBucket, row);
      }
    }
  }

  let rollingBalance = runningBeforePeriodBalance;
  let rollingSavings = runningBeforePeriodSavings;
  const monthlySeries: MonthlyTotalPoint[] = [];

  for (const mk of monthKeys) {
    const bucket = monthBuckets.get(mk) ?? emptyBucket();
    const netCashFlowPaise = subtractPaise(bucket.incomePaise, bucket.expensePaise);
    const netSavingsChangePaise = subtractPaise(bucket.savedPaise, bucket.releasedPaise);
    rollingBalance = addPaise(
      rollingBalance,
      subtractPaise(netCashFlowPaise, netSavingsChangePaise),
    );
    rollingSavings = addPaise(rollingSavings, netSavingsChangePaise);

    monthlySeries.push({
      monthKey: mk,
      incomePaise: bucket.incomePaise,
      expensePaise: bucket.expensePaise,
      netCashFlowPaise,
      savedPaise: bucket.savedPaise,
      releasedPaise: bucket.releasedPaise,
      netSavingsChangePaise,
      endBalancePaise: rollingBalance,
      endSavingsPaise: rollingSavings,
    });
  }

  let endBalancePaise = 0;
  let endSavingsPaise = 0;
  const accountBreakdown: ReportAccountBreakdown[] = [];

  for (const acct of scopedAccounts) {
    const period = perAccountPeriod.get(acct.id) ?? emptyBucket();
    const endState = perAccountEnd.get(acct.id) ?? {
      balancePaise: acct.openingBalancePaise,
      savingsPaise: 0,
    };

    endBalancePaise = addPaise(endBalancePaise, endState.balancePaise);
    endSavingsPaise = addPaise(endSavingsPaise, endState.savingsPaise);

    accountBreakdown.push({
      accountId: acct.id,
      accountName: acct.name,
      archivedAt: acct.archivedAt ?? null,
      openingBalancePaise: acct.openingBalancePaise,
      incomePaise: period.incomePaise,
      expensePaise: period.expensePaise,
      netCashFlowPaise: subtractPaise(period.incomePaise, period.expensePaise),
      savedPaise: period.savedPaise,
      releasedPaise: period.releasedPaise,
      netSavingsChangePaise: subtractPaise(period.savedPaise, period.releasedPaise),
      availableBalancePaise: acct.balancePaise,
      savingsBalancePaise: acct.savingsPaise,
      totalTrackedPaise: addPaise(acct.balancePaise, acct.savingsPaise),
      endBalancePaise: endState.balancePaise,
      endSavingsPaise: endState.savingsPaise,
    });
  }

  return {
    totals: periodTotals,
    endBalancePaise,
    endSavingsPaise,
    monthlySeries,
    accountBreakdown,
  };
}

/**
 * Returns Dashboard summary metrics guaranteed to agree with Ledger and Reports calculations.
 */
export function getDashboardSummary(
  input: { monthKey: string },
  db: SpendlyDb = getDb(),
): Result<DashboardSummary> {
  const parsed = getDashboardSummaryInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const accountsRes = listAccounts({ includeArchived: false }, db);
  if (!accountsRes.ok) {
    return accountsRes;
  }

  const monthRes = listByMonth({ accountId: 'ALL', monthKey: parsed.data.monthKey }, db);
  if (!monthRes.ok) {
    return monthRes;
  }

  const recentRes = listRecent({ accountId: 'ALL', limit: 8 }, db);
  if (!recentRes.ok) {
    return recentRes;
  }

  try {
    let totalAvailablePaise = 0;
    let totalSavingsPaise = 0;
    for (const account of accountsRes.data) {
      totalAvailablePaise = addPaise(totalAvailablePaise, account.balancePaise);
      totalSavingsPaise = addPaise(totalSavingsPaise, account.savingsPaise);
    }

    const totalTrackedPaise = addPaise(totalAvailablePaise, totalSavingsPaise);
    const monthNetCashFlowPaise = subtractPaise(
      monthRes.data.totals.incomePaise,
      monthRes.data.totals.expensePaise,
    );

    return ok({
      totalAvailablePaise,
      totalSavingsPaise,
      totalTrackedPaise,
      monthIncomePaise: monthRes.data.totals.incomePaise,
      monthExpensePaise: monthRes.data.totals.expensePaise,
      monthNetCashFlowPaise,
      monthSavedPaise: monthRes.data.totals.savedPaise,
      monthReleasedPaise: monthRes.data.totals.releasedPaise,
      recentTransactions: recentRes.data,
      accounts: accountsRes.data,
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Dashboard summary exceeds safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to calculate dashboard summary.');
  }
}

/**
 * Computes monthly income, expenses, net cash flow, savings deposits/releases, and cumulative
 * month-end available & savings balances for one account or 'ALL'.
 */
export function getMonthSummary(
  input: { accountId?: string; monthKey: string; includeArchived?: boolean },
  db: SpendlyDb = getDb(),
): Result<MonthReportSummary> {
  const parsed = getMonthSummaryInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    const accountsRes = resolveScopedAccounts(
      db,
      parsed.data.accountId,
      parsed.data.includeArchived,
    );
    if (!accountsRes.ok) {
      return accountsRes;
    }

    const rows = fetchScopedTransactionRows(
      db,
      accountsRes.data.map((a) => a.id),
      parsed.data.monthKey,
    );

    const built = buildRangeReport(
      accountsRes.data,
      rows,
      [parsed.data.monthKey],
      parsed.data.monthKey,
      parsed.data.monthKey,
    );

    return ok({
      accountId: parsed.data.accountId,
      monthKey: parsed.data.monthKey,
      includeArchived: parsed.data.includeArchived,
      incomePaise: built.totals.incomePaise,
      expensePaise: built.totals.expensePaise,
      netCashFlowPaise: subtractPaise(built.totals.incomePaise, built.totals.expensePaise),
      savedPaise: built.totals.savedPaise,
      releasedPaise: built.totals.releasedPaise,
      netSavingsChangePaise: subtractPaise(built.totals.savedPaise, built.totals.releasedPaise),
      endBalancePaise: built.endBalancePaise,
      endSavingsPaise: built.endSavingsPaise,
      ordinaryTransactionCount: built.totals.ordinaryCount,
      savingsTransferCount: built.totals.savingsCount,
      accountBreakdown: built.accountBreakdown,
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Monthly report calculations exceed safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to generate monthly report.');
  }
}

/**
 * Returns zero-filled month-by-month income, expense, net cash flow, and savings series
 * between fromMonthKey and toMonthKey (inclusive).
 */
export function getMonthlyTotals(
  input: {
    accountId?: string;
    fromMonthKey: string;
    toMonthKey: string;
    includeArchived?: boolean;
  },
  db: SpendlyDb = getDb(),
): Result<MonthlyTotalPoint[]> {
  const parsed = getMonthlyTotalsInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const keysRes = enumerateMonthKeys(parsed.data.fromMonthKey, parsed.data.toMonthKey);
  if (!keysRes.ok) {
    return keysRes;
  }

  try {
    const accountsRes = resolveScopedAccounts(
      db,
      parsed.data.accountId,
      parsed.data.includeArchived,
    );
    if (!accountsRes.ok) {
      return accountsRes;
    }

    const rows = fetchScopedTransactionRows(
      db,
      accountsRes.data.map((a) => a.id),
      parsed.data.toMonthKey,
    );

    const built = buildRangeReport(
      accountsRes.data,
      rows,
      keysRes.data,
      parsed.data.fromMonthKey,
      parsed.data.toMonthKey,
    );

    return ok(built.monthlySeries);
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Monthly totals exceed safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to calculate monthly totals.');
  }
}

/**
 * Generates a full calendar-year (YYYY-01..YYYY-12) report with 12-month trend series
 * and per-account breakdown.
 */
export function getYearReport(
  input: { accountId?: string; year: string; includeArchived?: boolean },
  db: SpendlyDb = getDb(),
): Result<YearReportSummary> {
  const parsed = getYearReportInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const fromMonthKey = `${parsed.data.year}-01`;
  const toMonthKey = `${parsed.data.year}-12`;
  const keysRes = enumerateMonthKeys(fromMonthKey, toMonthKey);
  if (!keysRes.ok) {
    return keysRes;
  }

  try {
    const accountsRes = resolveScopedAccounts(
      db,
      parsed.data.accountId,
      parsed.data.includeArchived,
    );
    if (!accountsRes.ok) {
      return accountsRes;
    }

    const rows = fetchScopedTransactionRows(
      db,
      accountsRes.data.map((a) => a.id),
      toMonthKey,
    );

    const built = buildRangeReport(accountsRes.data, rows, keysRes.data, fromMonthKey, toMonthKey);

    return ok({
      accountId: parsed.data.accountId,
      year: parsed.data.year,
      includeArchived: parsed.data.includeArchived,
      totalIncomePaise: built.totals.incomePaise,
      totalExpensePaise: built.totals.expensePaise,
      netCashFlowPaise: subtractPaise(built.totals.incomePaise, built.totals.expensePaise),
      totalSavedPaise: built.totals.savedPaise,
      totalReleasedPaise: built.totals.releasedPaise,
      netSavingsChangePaise: subtractPaise(built.totals.savedPaise, built.totals.releasedPaise),
      endBalancePaise: built.endBalancePaise,
      endSavingsPaise: built.endSavingsPaise,
      ordinaryTransactionCount: built.totals.ordinaryCount,
      savingsTransferCount: built.totals.savingsCount,
      monthlySeries: built.monthlySeries,
      accountBreakdown: built.accountBreakdown,
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Yearly report calculations exceed safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to generate yearly report.');
  }
}

/**
 * Generates an all-time report preserving historical totals for archived accounts by default
 * (when includeArchived = true), while separately reporting active vs overall tracked balances.
 */
export function getAllTimeSummary(
  input?: { accountId?: string; includeArchived?: boolean },
  db: SpendlyDb = getDb(),
): Result<AllTimeReportSummary> {
  const parsed = getAllTimeSummaryInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    const accountsRes = resolveScopedAccounts(
      db,
      parsed.data.accountId,
      parsed.data.includeArchived,
    );
    if (!accountsRes.ok) {
      return accountsRes;
    }

    const rows = fetchScopedTransactionRows(
      db,
      accountsRes.data.map((a) => a.id),
    );

    let monthKeys: string[] = [];
    if (rows.length > 0) {
      const firstMonth = rows[0]?.monthKey;
      const lastMonth = rows[rows.length - 1]?.monthKey;
      if (firstMonth && lastMonth) {
        const rangeRes = enumerateMonthKeys(firstMonth, lastMonth, 24);
        if (rangeRes.ok) {
          monthKeys = rangeRes.data;
        } else {
          const seen = new Set<string>();
          for (const row of rows) {
            if (!seen.has(row.monthKey)) {
              seen.add(row.monthKey);
              monthKeys.push(row.monthKey);
            }
          }
        }
      }
    }

    const built = buildRangeReport(accountsRes.data, rows, monthKeys, null, null);

    let activeBalancePaise = 0;
    let activeSavingsPaise = 0;
    let overallBalancePaise = 0;
    let overallSavingsPaise = 0;

    for (const acct of accountsRes.data) {
      overallBalancePaise = addPaise(overallBalancePaise, acct.balancePaise);
      overallSavingsPaise = addPaise(overallSavingsPaise, acct.savingsPaise);
      if (acct.archivedAt === null) {
        activeBalancePaise = addPaise(activeBalancePaise, acct.balancePaise);
        activeSavingsPaise = addPaise(activeSavingsPaise, acct.savingsPaise);
      }
    }

    return ok({
      accountId: parsed.data.accountId,
      includeArchived: parsed.data.includeArchived,
      totalIncomePaise: built.totals.incomePaise,
      totalExpensePaise: built.totals.expensePaise,
      netCashFlowPaise: subtractPaise(built.totals.incomePaise, built.totals.expensePaise),
      totalSavedPaise: built.totals.savedPaise,
      totalReleasedPaise: built.totals.releasedPaise,
      netSavingsChangePaise: subtractPaise(built.totals.savedPaise, built.totals.releasedPaise),
      activeBalancePaise,
      activeSavingsPaise,
      activeTrackedPaise: addPaise(activeBalancePaise, activeSavingsPaise),
      overallBalancePaise,
      overallSavingsPaise,
      overallTrackedPaise: addPaise(overallBalancePaise, overallSavingsPaise),
      ordinaryTransactionCount: built.totals.ordinaryCount,
      savingsTransferCount: built.totals.savingsCount,
      monthlySeries: built.monthlySeries,
      accountBreakdown: built.accountBreakdown,
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'All-time report calculations exceed safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to generate all-time summary.');
  }
}
