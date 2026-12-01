import { useMemo } from 'react';
import { getDb, type SpendlyDb } from '@/db/client';
import { useDbRefresh } from '@/hooks/useDbRefresh';
import { shiftMonthKey } from '@/lib/date';
import { ok } from '@/lib/result';
import { listAccounts } from '@/services/accountService';
import {
  getAllTimeSummary,
  getMonthlyTotals,
  getMonthSummary,
  getYearReport,
  type MonthlyTotalPoint,
  type ReportAccountBreakdown,
} from '@/services/reportService';
import type { Account, Result } from '@/types';

export type ReportPeriodMode = 'month' | 'year' | 'all';

export interface LoadReportInput {
  periodMode: ReportPeriodMode;
  accountScope: string;
  monthKey: string;
  year: string;
  includeArchived: boolean;
}

export interface ReportSnapshot {
  periodMode: ReportPeriodMode;
  effectiveScope: string;
  includeArchived: boolean;
  accounts: Account[];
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
  trendSeries: MonthlyTotalPoint[];
  accountBreakdown: ReportAccountBreakdown[];
  allTimeActiveTrackedPaise: number | null;
  allTimeOverallTrackedPaise: number | null;
}

const EMPTY_SNAPSHOT: ReportSnapshot = {
  periodMode: 'month',
  effectiveScope: 'ALL',
  includeArchived: false,
  accounts: [],
  incomePaise: 0,
  expensePaise: 0,
  netCashFlowPaise: 0,
  savedPaise: 0,
  releasedPaise: 0,
  netSavingsChangePaise: 0,
  endBalancePaise: 0,
  endSavingsPaise: 0,
  ordinaryTransactionCount: 0,
  savingsTransferCount: 0,
  trendSeries: [],
  accountBreakdown: [],
  allTimeActiveTrackedPaise: null,
  allTimeOverallTrackedPaise: null,
};

/**
 * Loads normalized Monthly, Yearly, or All-Time financial report data via services only.
 */
export function loadReportSnapshot(
  input: LoadReportInput,
  db: SpendlyDb = getDb(),
): Result<ReportSnapshot> {
  const accountsRes = listAccounts({ includeArchived: input.includeArchived }, db);
  if (!accountsRes.ok) {
    return accountsRes;
  }

  const effectiveScope =
    input.accountScope === 'ALL' || accountsRes.data.some((a) => a.id === input.accountScope)
      ? input.accountScope
      : 'ALL';

  if (input.periodMode === 'month') {
    const monthRes = getMonthSummary(
      {
        accountId: effectiveScope,
        monthKey: input.monthKey,
        includeArchived: input.includeArchived,
      },
      db,
    );
    if (!monthRes.ok) {
      return monthRes;
    }

    const fromRes = shiftMonthKey(input.monthKey, -5);
    const fromMonthKey = fromRes.ok ? fromRes.data : input.monthKey;
    const trendRes = getMonthlyTotals(
      {
        accountId: effectiveScope,
        fromMonthKey,
        toMonthKey: input.monthKey,
        includeArchived: input.includeArchived,
      },
      db,
    );
    if (!trendRes.ok) {
      return trendRes;
    }

    return ok({
      periodMode: 'month',
      effectiveScope,
      includeArchived: input.includeArchived,
      accounts: accountsRes.data,
      incomePaise: monthRes.data.incomePaise,
      expensePaise: monthRes.data.expensePaise,
      netCashFlowPaise: monthRes.data.netCashFlowPaise,
      savedPaise: monthRes.data.savedPaise,
      releasedPaise: monthRes.data.releasedPaise,
      netSavingsChangePaise: monthRes.data.netSavingsChangePaise,
      endBalancePaise: monthRes.data.endBalancePaise,
      endSavingsPaise: monthRes.data.endSavingsPaise,
      ordinaryTransactionCount: monthRes.data.ordinaryTransactionCount,
      savingsTransferCount: monthRes.data.savingsTransferCount,
      trendSeries: trendRes.data,
      accountBreakdown: monthRes.data.accountBreakdown,
      allTimeActiveTrackedPaise: null,
      allTimeOverallTrackedPaise: null,
    });
  }

  if (input.periodMode === 'year') {
    const yearRes = getYearReport(
      {
        accountId: effectiveScope,
        year: input.year,
        includeArchived: input.includeArchived,
      },
      db,
    );
    if (!yearRes.ok) {
      return yearRes;
    }

    return ok({
      periodMode: 'year',
      effectiveScope,
      includeArchived: input.includeArchived,
      accounts: accountsRes.data,
      incomePaise: yearRes.data.totalIncomePaise,
      expensePaise: yearRes.data.totalExpensePaise,
      netCashFlowPaise: yearRes.data.netCashFlowPaise,
      savedPaise: yearRes.data.totalSavedPaise,
      releasedPaise: yearRes.data.totalReleasedPaise,
      netSavingsChangePaise: yearRes.data.netSavingsChangePaise,
      endBalancePaise: yearRes.data.endBalancePaise,
      endSavingsPaise: yearRes.data.endSavingsPaise,
      ordinaryTransactionCount: yearRes.data.ordinaryTransactionCount,
      savingsTransferCount: yearRes.data.savingsTransferCount,
      trendSeries: yearRes.data.monthlySeries,
      accountBreakdown: yearRes.data.accountBreakdown,
      allTimeActiveTrackedPaise: null,
      allTimeOverallTrackedPaise: null,
    });
  }

  const allTimeRes = getAllTimeSummary(
    {
      accountId: effectiveScope,
      includeArchived: input.includeArchived,
    },
    db,
  );
  if (!allTimeRes.ok) {
    return allTimeRes;
  }

  return ok({
    periodMode: 'all',
    effectiveScope,
    includeArchived: input.includeArchived,
    accounts: accountsRes.data,
    incomePaise: allTimeRes.data.totalIncomePaise,
    expensePaise: allTimeRes.data.totalExpensePaise,
    netCashFlowPaise: allTimeRes.data.netCashFlowPaise,
    savedPaise: allTimeRes.data.totalSavedPaise,
    releasedPaise: allTimeRes.data.totalReleasedPaise,
    netSavingsChangePaise: allTimeRes.data.netSavingsChangePaise,
    endBalancePaise: allTimeRes.data.overallBalancePaise,
    endSavingsPaise: allTimeRes.data.overallSavingsPaise,
    ordinaryTransactionCount: allTimeRes.data.ordinaryTransactionCount,
    savingsTransferCount: allTimeRes.data.savingsTransferCount,
    trendSeries: allTimeRes.data.monthlySeries,
    accountBreakdown: allTimeRes.data.accountBreakdown,
    allTimeActiveTrackedPaise: allTimeRes.data.activeTrackedPaise,
    allTimeOverallTrackedPaise: allTimeRes.data.overallTrackedPaise,
  });
}

export interface UseReportsState {
  data: ReportSnapshot;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Reactive hook for the SPENDLY Reports & Analytics screen.
 */
export function useReports(input: LoadReportInput, db?: SpendlyDb): UseReportsState {
  const { periodMode, accountScope, monthKey, year, includeArchived } = input;
  const { revision, refresh } = useDbRefresh(['accounts', 'transactions', 'savings_entries']);

  const state = useMemo(() => {
    void revision;
    const res = loadReportSnapshot(
      { periodMode, accountScope, monthKey, year, includeArchived },
      db,
    );
    if (res.ok) {
      return { data: res.data, loading: false, error: null };
    }
    return { data: EMPTY_SNAPSHOT, loading: false, error: res.error.message };
  }, [periodMode, accountScope, monthKey, year, includeArchived, db, revision]);

  return { ...state, refresh };
}
