import { useMemo } from 'react';
import { getDb, type SpendlyDb } from '@/db/client';
import { useDbRefresh } from '@/hooks/useDbRefresh';
import { ok } from '@/lib/result';
import { getAccount } from '@/services/accountService';
import { listRecent } from '@/services/transactionService';
import type { Account, Result, Transaction } from '@/types';

export interface AccountDetailSnapshot {
  account: Account;
  transactions: Transaction[];
}

/**
 * Loads account details (including archived accounts) and recent transactions when active.
 */
export function loadAccountDetailSnapshot(
  accountId: string,
  db: SpendlyDb = getDb(),
): Result<AccountDetailSnapshot> {
  const accountRes = getAccount({ accountId, includeArchived: true }, db);
  if (!accountRes.ok) {
    return accountRes;
  }

  if (accountRes.data.archivedAt !== null) {
    return ok({
      account: accountRes.data,
      transactions: [],
    });
  }

  const txnsRes = listRecent({ accountId, limit: 100 }, db);
  if (!txnsRes.ok) {
    return txnsRes;
  }

  return ok({
    account: accountRes.data,
    transactions: txnsRes.data,
  });
}

export interface UseAccountDetailState {
  data: AccountDetailSnapshot | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Reactive hook for a single account's profile and transaction history.
 */
export function useAccountDetail(accountId: string, db?: SpendlyDb): UseAccountDetailState {
  const { revision, refresh } = useDbRefresh(['accounts', 'transactions', 'savings_entries']);

  const state = useMemo(() => {
    void revision;
    if (!accountId) {
      return { data: null, loading: false, error: 'Account ID is missing.' };
    }

    const res = loadAccountDetailSnapshot(accountId, db);
    if (res.ok) {
      return { data: res.data, loading: false, error: null };
    }
    return { data: null, loading: false, error: res.error.message };
  }, [accountId, db, revision]);

  return { ...state, refresh };
}
