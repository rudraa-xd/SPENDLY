import type { SQLiteDatabase } from 'expo-sqlite';
import { createDbClient, DB_NAME } from '@/db/client';

describe('Phase 0 smoke checks', () => {
  it('uses spendly.db as the database filename', () => {
    expect(DB_NAME).toBe('spendly.db');
  });

  it('enforces foreign_keys and WAL mode when initializing Drizzle DB client', () => {
    const execSync = jest.fn();
    const mockSqlite = { execSync } as unknown as SQLiteDatabase;

    const db = createDbClient(mockSqlite);

    expect(execSync).toHaveBeenCalledTimes(1);
    expect(execSync).toHaveBeenCalledWith('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    expect(db.$client).toBe(mockSqlite);
  });
});
