import { useMemo } from 'react';
import { getDb, type SpendlyDb } from '@/db/client';
import { useDbRefresh } from '@/hooks/useDbRefresh';
import { addPaise } from '@/lib/money';
import { err, ok } from '@/lib/result';
import { listAccounts } from '@/services/accountService';
import type { Account, Result } from '@/types';

export interface AccountsSnapshot {
  accounts: Account[];
  activeAccounts: Account[];
  totalAvailablePaise: number;
  totalSavingsPaise: number;
  totalTrackedPaise: number;
}

/**
 * Loads active (and optionally archived) accounts and active-account totals via accountService.
 */
export function loadAccountsSnapshot(
  includeArchived = false,
  db: SpendlyDb = getDb(),
): Result<AccountsSnapshot> {
  const listRes = listAccounts({ includeArchived }, db);
  if (!listRes.ok) {
    return listRes;
  }

  const activeRes = includeArchived ? listAccounts({ includeArchived: false }, db) : listRes;
  if (!activeRes.ok) {
    return activeRes;
  }

  let totalAvailablePaise = 0;
  let totalSavingsPaise = 0;

  try {
    for (const account of activeRes.data) {
      totalAvailablePaise = addPaise(totalAvailablePaise, account.balancePaise);
      totalSavingsPaise = addPaise(totalSavingsPaise, account.savingsPaise);
    }
    const totalTrackedPaise = addPaise(totalAvailablePaise, totalSavingsPaise);

    return ok({
      accounts: listRes.data,
      activeAccounts: activeRes.data,
      totalAvailablePaise,
      totalSavingsPaise,
      totalTrackedPaise,
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Combined account balances exceed safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to calculate account totals.');
  }
}

export interface UseAccountsState {
  data: AccountsSnapshot;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

const EMPTY_SNAPSHOT: AccountsSnapshot = {
  accounts: [],
  activeAccounts: [],
  totalAvailablePaise: 0,
  totalSavingsPaise: 0,
  totalTrackedPaise: 0,
};

/**
 * Reactive hook for virtual accounts and active aggregate totals.
 */
export function useAccounts(includeArchived = false, db?: SpendlyDb): UseAccountsState {
  const { revision, refresh } = useDbRefresh(['accounts']);

  const state = useMemo(() => {
    void revision;
    const res = loadAccountsSnapshot(includeArchived, db);
    if (res.ok) {
      return { data: res.data, loading: false, error: null };
    }
    return { data: EMPTY_SNAPSHOT, loading: false, error: res.error.message };
  }, [includeArchived, db, revision]);

  return { ...state, refresh };
}
