import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { addDatabaseChangeListener } from 'expo-sqlite';

export type WatchedTable = 'accounts' | 'transactions' | 'savings_entries';

/**
 * Reactive refresh trigger backed by expo-sqlite's `onDatabaseChange` listener
 * and screen focus events so views stay synced after mutations.
 */
export function useDbRefresh(tables: readonly WatchedTable[]): {
  revision: number;
  refresh: () => void;
} {
  const [revision, setRevision] = useState(0);
  const tableKey = tables.join(',');

  const refresh = useCallback(() => {
    setRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const watched = new Set(tableKey.split(','));
    let subscription: { remove?: () => void } | undefined;

    try {
      subscription = addDatabaseChangeListener((event) => {
        if (watched.has(event.tableName)) {
          setRevision((prev) => prev + 1);
        }
      });
    } catch {
      // Non-native environments without ExpoSQLite listener fall back to focus/manual refresh.
    }

    return () => {
      try {
        subscription?.remove?.();
      } catch {
        // Ignore teardown errors in non-native environments.
      }
    };
  }, [tableKey]);

  useFocusEffect(
    useCallback(() => {
      setRevision((prev) => prev + 1);
    }, []),
  );

  return { revision, refresh };
}
