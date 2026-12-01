import { useMemo } from 'react';
import { getDb, type SpendlyDb } from '@/db/client';
import { useDbRefresh } from '@/hooks/useDbRefresh';
import { ok } from '@/lib/result';
import { getDashboardSummary } from '@/services/reportService';
import type { Account, Result, Transaction } from '@/types';

export interface DashboardSnapshot {
  accounts: Account[];
  accountNames: Record<string, string>;
  totalAvailablePaise: number;
  totalSavingsPaise: number;
  totalTrackedPaise: number;
  monthAddedPaise: number;
  monthWithdrawnPaise: number;
  recentTransactions: Transaction[];
}

/**
 * Aggregates Dashboard metrics via reportService.getDashboardSummary so Dashboard and Reports agree.
 */
export function loadDashboardSnapshot(
  currentMonthKey: string,
  db: SpendlyDb = getDb(),
): Result<DashboardSnapshot> {
  const summaryRes = getDashboardSummary({ monthKey: currentMonthKey }, db);
  if (!summaryRes.ok) {
    return summaryRes;
  }

  const accountNames: Record<string, string> = {};
  for (const account of summaryRes.data.accounts) {
    accountNames[account.id] = account.name;
  }

  return ok({
    accounts: summaryRes.data.accounts,
    accountNames,
    totalAvailablePaise: summaryRes.data.totalAvailablePaise,
    totalSavingsPaise: summaryRes.data.totalSavingsPaise,
    totalTrackedPaise: summaryRes.data.totalTrackedPaise,
    monthAddedPaise: summaryRes.data.monthIncomePaise,
    monthWithdrawnPaise: summaryRes.data.monthExpensePaise,
    recentTransactions: summaryRes.data.recentTransactions,
  });
}

export interface UseDashboardState {
  data: DashboardSnapshot;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

const EMPTY_DASHBOARD: DashboardSnapshot = {
  accounts: [],
  accountNames: {},
  totalAvailablePaise: 0,
  totalSavingsPaise: 0,
  totalTrackedPaise: 0,
  monthAddedPaise: 0,
  monthWithdrawnPaise: 0,
  recentTransactions: [],
};

/**
 * Reactive hook for the SPENDLY Dashboard.
 */
export function useDashboard(currentMonthKey: string, db?: SpendlyDb): UseDashboardState {
  const { revision, refresh } = useDbRefresh(['accounts', 'transactions', 'savings_entries']);

  const state = useMemo(() => {
    void revision;
    const res = loadDashboardSnapshot(currentMonthKey, db);
    if (res.ok) {
      return { data: res.data, loading: false, error: null };
    }
    return { data: EMPTY_DASHBOARD, loading: false, error: res.error.message };
  }, [currentMonthKey, db, revision]);

  return { ...state, refresh };
}
