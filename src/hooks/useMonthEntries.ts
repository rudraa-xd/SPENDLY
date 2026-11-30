import { useMemo } from 'react';
import { getDb, type SpendlyDb } from '@/db/client';
import { useDbRefresh } from '@/hooks/useDbRefresh';
import { ok } from '@/lib/result';
import { listAccounts } from '@/services/accountService';
import { listByMonth, type MonthLedgerResult } from '@/services/transactionService';
import type { Account, Result } from '@/types';

export interface MonthEntriesSnapshot {
  accounts: Account[];
  accountNames: Record<string, string>;
  ledger: MonthLedgerResult;
}

const EMPTY_LEDGER: MonthLedgerResult = {
  withdrawals: [],
  additions: [],
  totals: {
    addedPaise: 0,
    withdrawnPaise: 0,
    incomePaise: 0,
    expensePaise: 0,
    savedPaise: 0,
    releasedPaise: 0,
  },
};

/**
 * Loads active accounts and monthly ledger entries/totals for the given scope and monthKey.
 */
export function loadMonthLedgerSnapshot(
  accountScope: string,
  monthKey: string,
  db: SpendlyDb = getDb(),
): Result<MonthEntriesSnapshot> {
  const accountsRes = listAccounts({ includeArchived: false }, db);
  if (!accountsRes.ok) {
    return accountsRes;
  }

  const effectiveScope =
    accountScope === 'ALL' || accountsRes.data.some((a) => a.id === accountScope)
      ? accountScope
      : 'ALL';

  const ledgerRes = listByMonth({ accountId: effectiveScope, monthKey }, db);
  if (!ledgerRes.ok) {
    return ledgerRes;
  }

  const accountNames: Record<string, string> = {};
  for (const account of accountsRes.data) {
    accountNames[account.id] = account.name;
  }

  return ok({
    accounts: accountsRes.data,
    accountNames,
    ledger: ledgerRes.data,
  });
}

export interface UseMonthEntriesState {
  data: MonthEntriesSnapshot;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

const EMPTY_SNAPSHOT: MonthEntriesSnapshot = {
  accounts: [],
  accountNames: {},
  ledger: EMPTY_LEDGER,
};

/**
 * Reactive hook for Monthly Ledger screens.
 */
export function useMonthEntries(
  accountScope: string,
  monthKey: string,
  db?: SpendlyDb,
): UseMonthEntriesState {
  const { revision, refresh } = useDbRefresh(['accounts', 'transactions']);

  const state = useMemo(() => {
    void revision;
    const res = loadMonthLedgerSnapshot(accountScope, monthKey, db);
    if (res.ok) {
      return { data: res.data, loading: false, error: null };
    }
    return { data: EMPTY_SNAPSHOT, loading: false, error: res.error.message };
  }, [accountScope, monthKey, db, revision]);

  return { ...state, refresh };
}
