import type { SQLiteDatabase } from 'expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { createDbClient } from '@/db/client';
import { ensureDatabaseReady, type DrizzleMigrationBundle } from '@/db/migrate';

jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({
  migrate: jest.fn(),
}));

const mockedMigrate = migrate as jest.MockedFunction<typeof migrate>;

const TEST_BUNDLE: DrizzleMigrationBundle = {
  journal: {
    entries: [{ idx: 0, when: 1, tag: '0000_test', breakpoints: true }],
  },
  migrations: {
    m0000: 'CREATE TABLE IF NOT EXISTS test_tbl (id text primary key);',
  },
};

function makeMockDb() {
  const mockSqlite = { execSync: jest.fn() } as unknown as SQLiteDatabase;
  return createDbClient(mockSqlite);
}

describe('startup migration runner', () => {
  beforeEach(() => {
    mockedMigrate.mockReset();
  });

  it('deduplicates concurrent calls and skips re-running after completion', async () => {
    let resolveMigration!: () => void;
    mockedMigrate.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveMigration = resolve;
        }),
    );

    const db = makeMockDb();

    const p1 = ensureDatabaseReady(db, TEST_BUNDLE);
    const p2 = ensureDatabaseReady(db, TEST_BUNDLE);

    expect(mockedMigrate).toHaveBeenCalledTimes(1);

    resolveMigration();
    await Promise.all([p1, p2]);

    // Subsequent call after completion should not invoke migrate again.
    await ensureDatabaseReady(db, TEST_BUNDLE);
    expect(mockedMigrate).toHaveBeenCalledTimes(1);
  });

  it('clears in-flight guard on failure so startup migration can be retried', async () => {
    mockedMigrate.mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce(undefined);

    const db = makeMockDb();

    await expect(ensureDatabaseReady(db, TEST_BUNDLE)).rejects.toThrow('disk full');
    await expect(ensureDatabaseReady(db, TEST_BUNDLE)).resolves.toBe(db);
    expect(mockedMigrate).toHaveBeenCalledTimes(2);
  });
});
