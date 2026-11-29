import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import type { SpendlyDb } from './client';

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

/**
 * Runs pending Drizzle SQLite migrations against the initialized database client.
 * Phase 1 will pass the generated `src/db/migrations/migrations.js` bundle here.
 */
export async function runMigrations(
  db: SpendlyDb,
  migrations: DrizzleMigrationBundle,
): Promise<void> {
  await migrate(db, migrations);
}
