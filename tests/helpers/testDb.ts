import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createDbClient, type SpendlyDb } from '@/db/client';
import { runMigrations } from '@/db/migrate';

type BindParam = string | number | bigint | Uint8Array | null;

function toBindArray(params: unknown): BindParam[] {
  if (Array.isArray(params)) {
    return params as BindParam[];
  }
  return [];
}

/**
 * Wraps Node's built-in `node:sqlite` DatabaseSync with the subset of `expo-sqlite`
 * synchronous APIs used by Drizzle ORM (`execSync` and `prepareSync`).
 */
export function createNodeSqliteAdapter(nativeDb: DatabaseSync): SQLiteDatabase {
  const adapter = {
    databasePath: ':memory:',
    execSync(source: string) {
      nativeDb.exec(source);
    },
    prepareSync(source: string) {
      const stmt = nativeDb.prepare(source);
      return {
        executeSync(params?: unknown) {
          const bound = toBindArray(params);
          const trimmed = source.trimStart().toUpperCase();
          const isSelectOrPragma =
            trimmed.startsWith('SELECT') ||
            trimmed.startsWith('PRAGMA') ||
            trimmed.startsWith('WITH') ||
            trimmed.includes('RETURNING');

          if (isSelectOrPragma) {
            stmt.setReturnArrays(false);
            const rows = stmt.all(...bound) as Record<string, unknown>[];
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => rows,
              getFirstSync: () => rows[0] ?? null,
            };
          }

          const info = stmt.run(...bound);
          return {
            changes: Number(info.changes),
            lastInsertRowId: Number(info.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
          };
        },
        executeForRawResultSync(params?: unknown) {
          const bound = toBindArray(params);
          stmt.setReturnArrays(true);
          const rows = stmt.all(...bound) as unknown[][];
          return {
            getAllSync: () => rows,
          };
        },
      };
    },
    closeSync() {
      nativeDb.close();
    },
  };

  return adapter as unknown as SQLiteDatabase;
}

export interface TestDatabaseHandle {
  db: SpendlyDb;
  nativeDb: DatabaseSync;
  close: () => void;
}

/**
 * Creates a fresh in-memory SQLite database, enforces SPENDLY pragmas
 * (`foreign_keys = ON`, `journal_mode = WAL`), and applies real Drizzle migrations.
 */
export async function createMigratedTestDb(): Promise<TestDatabaseHandle> {
  const nativeDb = new DatabaseSync(':memory:');
  const sqliteAdapter = createNodeSqliteAdapter(nativeDb);
  const db = createDbClient(sqliteAdapter);
  await runMigrations(db);

  return {
    db,
    nativeDb,
    close: () => nativeDb.close(),
  };
}
