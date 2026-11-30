import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { schema, type SpendlySchema } from './schema';

export const DB_NAME = 'spendly.db';

export type SpendlyDb = ExpoSQLiteDatabase<SpendlySchema> & {
  $client: SQLiteDatabase;
};

let cachedDb: SpendlyDb | null = null;

/**
 * Applies required SQLite pragmas (`foreign_keys = ON`, `journal_mode = WAL`)
 * and wraps the given SQLite connection with Drizzle ORM.
 */
export function createDbClient(sqlite: SQLiteDatabase): SpendlyDb {
  sqlite.execSync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  return drizzle(sqlite, { schema });
}

/**
 * Returns the singleton Drizzle database client, opening `spendly.db` lazily
 * with change listeners enabled for Drizzle `useLiveQuery`.
 */
export function getDb(): SpendlyDb {
  if (!cachedDb) {
    const sqlite = openDatabaseSync(DB_NAME, { enableChangeListener: true });
    cachedDb = createDbClient(sqlite);
  }
  return cachedDb;
}
