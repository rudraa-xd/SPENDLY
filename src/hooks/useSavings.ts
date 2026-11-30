import { useMemo } from 'react';
import { getDb, type SpendlyDb } from '@/db/client';
import { useDbRefresh } from '@/hooks/useDbRefresh';
import { ok } from '@/lib/result';
import { listAccounts } from '@/services/accountService';
import {
  getSavingsSummary,
  listSavingsEntries,
  type SavingsSummary,
} from '@/services/savingsService';
import type { Account, Result, SavingsEntry } from '@/types';

export interface SavingsSnapshot {
  accounts: Account[];
  accountNames: Record<string, string>;
  summary: SavingsSummary;
  entries: SavingsEntry[];
}

const EMPTY_SUMMARY: SavingsSummary = {
  totalSavingsPaise: 0,
  totalDepositedPaise: 0,
  totalReleasedPaise: 0,
  byAccount: [],
  byMonth: [],
};

const EMPTY_SNAPSHOT: SavingsSnapshot = {
  accounts: [],
  accountNames: {},
  summary: EMPTY_SUMMARY,
  entries: [],
};

/**
 * Loads active accounts, savings summary, and savings history via accountService and savingsService.
 */
export function loadSavingsSnapshot(
  accountScope: string,
  monthKey?: string,
  db: SpendlyDb = getDb(),
): Result<SavingsSnapshot> {
  const accountsRes = listAccounts({ includeArchived: false }, db);
  if (!accountsRes.ok) {
    return accountsRes;
  }

  const effectiveScope =
    accountScope === 'ALL' || accountsRes.data.some((a) => a.id === accountScope)
      ? accountScope
      : 'ALL';

  const summaryRes = getSavingsSummary({ accountId: effectiveScope }, db);
  if (!summaryRes.ok) {
    return summaryRes;
  }

  const entriesRes = listSavingsEntries(
    monthKey ? { accountId: effectiveScope, monthKey } : { accountId: effectiveScope },
    db,
  );
  if (!entriesRes.ok) {
    return entriesRes;
  }

  const accountNames: Record<string, string> = {};
  for (const acct of accountsRes.data) {
    accountNames[acct.id] = acct.name;
  }

  return ok({
    accounts: accountsRes.data,
    accountNames,
    summary: summaryRes.data,
    entries: entriesRes.data,
  });
}

export interface UseSavingsState {
  data: SavingsSnapshot;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Reactive hook for Savings overview, per-account breakdown, and history.
 */
export function useSavings(
  accountScope: string,
  monthKey?: string,
  db?: SpendlyDb,
): UseSavingsState {
  const { revision, refresh } = useDbRefresh(['accounts', 'transactions', 'savings_entries']);

  const state = useMemo(() => {
    void revision;
    const res = loadSavingsSnapshot(accountScope, monthKey, db);
    if (res.ok) {
      return { data: res.data, loading: false, error: null };
    }
    return { data: EMPTY_SNAPSHOT, loading: false, error: res.error.message };
  }, [accountScope, monthKey, db, revision]);

  return { ...state, refresh };
}
