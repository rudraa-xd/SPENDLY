import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { getDb, type SpendlyDb } from './client';
import defaultMigrations from './migrations/migrations';

export interface DrizzleMigrationBundle {
  journal: {
    entries: {
      idx: number;
      when: number;
      tag: string;
      breakpoints: boolean;
    }[];
  };
  migrations: Record<string, string>;
}

const inFlightMigrations = new WeakMap<SpendlyDb, Promise<void>>();
const completedMigrations = new WeakSet<SpendlyDb>();

/**
 * Runs pending Drizzle SQLite migrations against the given database client.
 */
export async function runMigrations(
  db: SpendlyDb,
  migrations: DrizzleMigrationBundle = defaultMigrations,
): Promise<void> {
  await migrate(db, migrations);
}

/**
 * Safely and idempotently initializes and migrates the database at startup.
 * Concurrent calls for the same client instance share one in-flight promise.
 */
export async function ensureDatabaseReady(
  db: SpendlyDb = getDb(),
  migrations: DrizzleMigrationBundle = defaultMigrations,
): Promise<SpendlyDb> {
  if (completedMigrations.has(db)) {
    return db;
  }

  let pending = inFlightMigrations.get(db);
  if (!pending) {
    pending = runMigrations(db, migrations)
      .then(() => {
        completedMigrations.add(db);
      })
      .finally(() => {
        inFlightMigrations.delete(db);
      });
    inFlightMigrations.set(db, pending);
  }

  await pending;
  return db;
}
