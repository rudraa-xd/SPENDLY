import { useMemo } from 'react';
import { getDb, type SpendlyDb } from '@/db/client';
import { loadAccountsSnapshot } from '@/hooks/useAccounts';
import { useDbRefresh } from '@/hooks/useDbRefresh';
import { ok } from '@/lib/result';
import { listByMonth, listRecent } from '@/services/transactionService';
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
 * Aggregates Dashboard metrics from accountService and transactionService.
 */
export function loadDashboardSnapshot(
  currentMonthKey: string,
  db: SpendlyDb = getDb(),
): Result<DashboardSnapshot> {
  const accountsRes = loadAccountsSnapshot(false, db);
  if (!accountsRes.ok) {
    return accountsRes;
  }

  const monthRes = listByMonth({ accountId: 'ALL', monthKey: currentMonthKey }, db);
  if (!monthRes.ok) {
    return monthRes;
  }

  const recentRes = listRecent({ accountId: 'ALL', limit: 8 }, db);
  if (!recentRes.ok) {
    return recentRes;
  }

  const accountNames: Record<string, string> = {};
  for (const account of accountsRes.data.activeAccounts) {
    accountNames[account.id] = account.name;
  }

  return ok({
    accounts: accountsRes.data.activeAccounts,
    accountNames,
    totalAvailablePaise: accountsRes.data.totalAvailablePaise,
    totalSavingsPaise: accountsRes.data.totalSavingsPaise,
    totalTrackedPaise: accountsRes.data.totalTrackedPaise,
    monthAddedPaise: monthRes.data.totals.incomePaise,
    monthWithdrawnPaise: monthRes.data.totals.expensePaise,
    recentTransactions: recentRes.data,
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
