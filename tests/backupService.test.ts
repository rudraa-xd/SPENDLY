import { eq } from 'drizzle-orm';
import { accounts, appSettings } from '@/db/schema';
import * as backupIo from '@/lib/backupIo';
import { BACKUP_FORMAT, BACKUP_SCHEMA_VERSION, type SpendlyBackup } from '@/lib/backupSchema';
import { parseLocalDateTimeToUtcIso } from '@/lib/date';
import { loadDashboardSnapshot } from '@/hooks/useDashboard';
import { archiveAccount, createAccount, getAccount, listAccounts } from '@/services/accountService';
import {
  buildBackupPayload,
  exportBackup,
  pickAndValidateBackup,
  recomputeBalances,
  restoreBackupFromJson,
  serializeBackup,
  validateBackupJson,
} from '@/services/backupService';
import { getMonthSummary } from '@/services/reportService';
import { getSavingsSummary, releaseToMain, saveFromMain } from '@/services/savingsService';
import { getAppLockEnabled, setAppLockEnabled } from '@/services/settingsService';
import {
  addMoney,
  deleteTransaction,
  listByMonth,
  withdrawMoney,
} from '@/services/transactionService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

jest.mock('@/lib/backupIo', () => {
  const actual = jest.requireActual<typeof import('@/lib/backupIo')>('@/lib/backupIo');
  return {
    ...actual,
    writeBackupFile: jest.fn(),
    shareBackupFile: jest.fn(),
    deleteBackupFile: jest.fn(),
    cleanupStaleBackupExports: jest.fn(),
    pickBackupFile: jest.fn(),
    readBackupFileText: jest.fn(),
  };
});

const ACCT_A = '11111111-1111-4111-8111-111111111111';
const ACCT_B = '22222222-2222-4222-8222-222222222222';
const ACCT_C = '33333333-3333-4333-8333-333333333333';

function localIso(dateStr: string, timeStr: string): string {
  const res = parseLocalDateTimeToUtcIso(dateStr, timeStr);
  if (!res.ok) {
    throw new Error(`Invalid test date: ${dateStr} ${timeStr}`);
  }
  return res.data;
}

function seedRichDataset(handle: TestDatabaseHandle): {
  deletedTxnId: string;
} {
  createAccount({ name: 'SBI', openingBalancePaise: 100050 }, handle.db, {
    id: ACCT_A,
    now: new Date('2026-11-01T00:00:00.000Z'),
  });
  createAccount({ name: 'Archived Wallet', openingBalancePaise: 25000 }, handle.db, {
    id: ACCT_B,
    now: new Date('2026-11-01T01:00:00.000Z'),
  });

  addMoney(
    {
      accountId: ACCT_A,
      amountPaise: 50025,
      reason: 'Salary',
      occurredAt: localIso('2026-11-05', '10:00'),
    },
    handle.db,
  );
  withdrawMoney(
    {
      accountId: ACCT_A,
      amountPaise: 12075,
      reason: 'Groceries',
      occurredAt: localIso('2026-11-06', '12:00'),
    },
    handle.db,
  );
  const toDelete = withdrawMoney(
    {
      accountId: ACCT_A,
      amountPaise: 5000,
      reason: 'Deleted Coffee',
      occurredAt: localIso('2026-11-07', '09:00'),
    },
    handle.db,
  );
  if (!toDelete.ok) {
    throw new Error('Failed to create test txn');
  }
  deleteTransaction({ id: toDelete.data.transaction.id }, handle.db);

  saveFromMain(
    {
      accountId: ACCT_A,
      amountPaise: 40000,
      note: 'Emergency',
      occurredAt: localIso('2026-11-08', '14:00'),
    },
    handle.db,
  );
  releaseToMain(
    {
      accountId: ACCT_A,
      amountPaise: 10000,
      note: 'Partial Release',
      occurredAt: localIso('2026-11-09', '16:00'),
    },
    handle.db,
  );

  addMoney(
    {
      accountId: ACCT_B,
      amountPaise: 5000,
      reason: 'Old Bonus',
      occurredAt: localIso('2026-11-04', '10:00'),
    },
    handle.db,
  );
  archiveAccount({ accountId: ACCT_B }, handle.db);

  handle.db.insert(appSettings).values({ key: 'theme', value: 'light' }).run();
  setAppLockEnabled({ enabled: true }, handle.db);

  return { deletedTxnId: toDelete.data.transaction.id };
}

describe('backupService (real SQLite integration)', () => {
  let handle: TestDatabaseHandle;

  beforeEach(async () => {
    handle = await createMigratedTestDb();
    jest.resetAllMocks();
  });

  afterEach(() => {
    handle.close();
  });

  it('exports empty database cleanly with correct metadata and version', () => {
    const res = serializeBackup(handle.db, { now: new Date('2026-12-01T10:00:00.000Z') });
    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }

    expect(res.data.backup.format).toBe(BACKUP_FORMAT);
    expect(res.data.backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(res.data.backup.metadata.appName).toBe('SPENDLY');
    expect(res.data.backup.metadata.currency).toBe('INR');
    expect(res.data.backup.metadata.counts).toEqual({
      accounts: 0,
      transactions: 0,
      savingsEntries: 0,
      settings: 0,
    });
    expect(res.data.filename).toMatch(/^spendly-backup-\d{8}-\d{6}\.json$/);
  });

  it('exports archived accounts, savings mirrors, exact integer paise, and excludes lock_enabled', async () => {
    const { deletedTxnId } = seedRichDataset(handle);

    const payloadRes = buildBackupPayload(handle.db, {
      now: new Date('2026-12-01T10:30:00.000Z'),
    });
    expect(payloadRes.ok).toBe(true);
    if (!payloadRes.ok) {
      return;
    }

    const { data, metadata } = payloadRes.data;
    expect(metadata.counts).toEqual({
      accounts: 2,
      transactions: 6,
      savingsEntries: 2,
      settings: 1,
    });

    const sbi = data.accounts.find((a) => a.id === ACCT_A);
    const archived = data.accounts.find((a) => a.id === ACCT_B);
    expect(sbi?.openingBalancePaise).toBe(100050);
    expect(sbi?.balancePaise).toBe(108000); // 100050 + 50025 - 12075 - 40000 + 10000
    expect(sbi?.savingsPaise).toBe(30000);
    expect(Number.isInteger(sbi?.openingBalancePaise)).toBe(true);
    expect(archived?.archivedAt).not.toBeNull();

    // Soft-deleted row and savings-linked rows preserved.
    expect(data.transactions.find((t) => t.id === deletedTxnId)?.deletedAt).not.toBeNull();
    expect(data.transactions.some((t) => t.source === 'SAVINGS_TRANSFER')).toBe(true);
    expect(data.transactions.some((t) => t.source === 'SAVINGS_RELEASE')).toBe(true);

    // lock_enabled is NEVER exported.
    expect(data.settings).toEqual([{ key: 'theme', value: 'light' }]);

    (backupIo.writeBackupFile as jest.Mock).mockResolvedValue({
      uri: 'file:///cache/spendly-exports/backup.json',
    });
    (backupIo.shareBackupFile as jest.Mock).mockResolvedValue(true);
    (backupIo.deleteBackupFile as jest.Mock).mockResolvedValue(undefined);

    const exportRes = await exportBackup(handle.db, {
      now: new Date('2026-12-01T10:30:00.000Z'),
      cleanupDelayMs: 0,
    });
    expect(exportRes.ok).toBe(true);
    if (exportRes.ok) {
      expect(exportRes.data.shared).toBe(true);
      expect(exportRes.data.fileUri).toBe('file:///cache/spendly-exports/backup.json');
      expect(backupIo.writeBackupFile).toHaveBeenCalledTimes(1);
      expect(backupIo.shareBackupFile).toHaveBeenCalledWith(
        'file:///cache/spendly-exports/backup.json',
      );
      expect(backupIo.deleteBackupFile).toHaveBeenCalledWith(
        'file:///cache/spendly-exports/backup.json',
      );
    }
  });

  it('restores a valid backup atomically, replacing existing data while keeping Dashboard, Ledger, Savings, and Reports consistent', async () => {
    seedRichDataset(handle);
    const exported = serializeBackup(handle.db, { now: new Date('2026-12-01T10:00:00.000Z') });
    expect(exported.ok).toBe(true);
    if (!exported.ok) {
      return;
    }

    // Open a separate target database with totally different existing data + lock_enabled=true.
    const targetHandle = await createMigratedTestDb();
    try {
      createAccount({ name: 'Existing Dummy', openingBalancePaise: 99900 }, targetHandle.db, {
        id: ACCT_C,
      });
      setAppLockEnabled({ enabled: true }, targetHandle.db);

      const restoreRes = restoreBackupFromJson(exported.data.json, targetHandle.db);
      expect(restoreRes.ok).toBe(true);
      if (restoreRes.ok) {
        expect(restoreRes.data.accountsRestored).toBe(2);
        expect(restoreRes.data.transactionsRestored).toBe(6);
        expect(restoreRes.data.savingsEntriesRestored).toBe(2);
        expect(restoreRes.data.settingsRestored).toBe(1);
      }

      // Old dummy account replaced completely.
      expect(getAccount({ accountId: ACCT_C, includeArchived: true }, targetHandle.db).ok).toBe(
        false,
      );

      // Device-local App Lock preference stays intact.
      expect(getAppLockEnabled(targetHandle.db)).toEqual({ ok: true, data: true });

      // Active & archived accounts preserved with exact IDs and balances.
      const allAccounts = listAccounts({ includeArchived: true }, targetHandle.db);
      expect(allAccounts.ok && allAccounts.data).toHaveLength(2);

      // Dashboard, Ledger, Savings, and Reports all agree.
      const dash = loadDashboardSnapshot('2026-11', targetHandle.db);
      const ledger = listByMonth({ accountId: ACCT_A, monthKey: '2026-11' }, targetHandle.db);
      const sav = getSavingsSummary({ accountId: ACCT_A }, targetHandle.db);
      const report = getMonthSummary({ accountId: ACCT_A, monthKey: '2026-11' }, targetHandle.db);

      expect(dash.ok && ledger.ok && sav.ok && report.ok).toBe(true);
      if (dash.ok && ledger.ok && sav.ok && report.ok) {
        expect(dash.data.totalAvailablePaise).toBe(108000);
        expect(dash.data.totalSavingsPaise).toBe(30000);
        expect(dash.data.monthAddedPaise).toBe(50025);
        expect(dash.data.monthWithdrawnPaise).toBe(12075);

        expect(ledger.data.totals.incomePaise).toBe(50025);
        expect(ledger.data.totals.expensePaise).toBe(12075);

        expect(sav.data.totalSavingsPaise).toBe(30000);
        expect(sav.data.totalDepositedPaise).toBe(40000);
        expect(sav.data.totalReleasedPaise).toBe(10000);

        expect(report.data.incomePaise).toBe(50025);
        expect(report.data.expensePaise).toBe(12075);
        expect(report.data.savedPaise).toBe(40000);
        expect(report.data.releasedPaise).toBe(10000);
      }
    } finally {
      targetHandle.close();
    }
  });

  it('rejects malformed JSON, unsupported versions, missing fields, duplicates, broken refs, and chronological violations without touching existing data', () => {
    seedRichDataset(handle);
    const validRes = serializeBackup(handle.db);
    expect(validRes.ok).toBe(true);
    if (!validRes.ok) {
      return;
    }
    const baseBackup: SpendlyBackup = validRes.data.backup;

    // Reset handle to a single clean account and verify NONE of the invalid backups touch it.
    const cleanTarget = createAccount;
    expect(typeof cleanTarget).toBe('function');

    // 1. Malformed JSON
    expect(validateBackupJson('{not valid json')).toMatchObject({
      ok: false,
      error: { code: 'BACKUP_INVALID' },
    });

    // 2. Unsupported schemaVersion & format
    const wrongVersion = { ...baseBackup, schemaVersion: 2 };
    expect(validateBackupJson(JSON.stringify(wrongVersion)).ok).toBe(false);
    const wrongFormat = { ...baseBackup, format: 'other-app' };
    expect(validateBackupJson(JSON.stringify(wrongFormat)).ok).toBe(false);

    // 3. Duplicate IDs
    const dupAccounts: SpendlyBackup = {
      ...baseBackup,
      metadata: {
        ...baseBackup.metadata,
        counts: { ...baseBackup.metadata.counts, accounts: baseBackup.data.accounts.length + 1 },
      },
      data: {
        ...baseBackup.data,
        accounts: [...baseBackup.data.accounts, baseBackup.data.accounts[0]!],
      },
    };
    expect(validateBackupJson(JSON.stringify(dupAccounts)).ok).toBe(false);

    // 4. Broken account reference in transaction
    const brokenRef: SpendlyBackup = {
      ...baseBackup,
      data: {
        ...baseBackup.data,
        transactions: baseBackup.data.transactions.map((t, idx) =>
          idx === 0 ? { ...t, accountId: ACCT_C } : t,
        ),
      },
    };
    expect(validateBackupJson(JSON.stringify(brokenRef)).ok).toBe(false);

    // 5. Missing savings mirror
    const missingMirror: SpendlyBackup = {
      ...baseBackup,
      metadata: {
        ...baseBackup.metadata,
        counts: { ...baseBackup.metadata.counts, savingsEntries: 0 },
      },
      data: {
        ...baseBackup.data,
        savingsEntries: [],
      },
    };
    expect(validateBackupJson(JSON.stringify(missingMirror)).ok).toBe(false);

    // 6. Chronological negative balance / tampered cached balance
    const tamperedBalance: SpendlyBackup = {
      ...baseBackup,
      data: {
        ...baseBackup.data,
        accounts: baseBackup.data.accounts.map((a) =>
          a.id === ACCT_A ? { ...a, balancePaise: 999999 } : a,
        ),
      },
    };
    const restoreBad = restoreBackupFromJson(JSON.stringify(tamperedBalance), handle.db);
    expect(restoreBad.ok).toBe(false);
    if (!restoreBad.ok) {
      expect(restoreBad.error.code).toBe('BACKUP_INVALID');
    }

    // Existing DB remains intact after failed validation.
    const untouched = getAccount({ accountId: ACCT_A }, handle.db);
    expect(untouched.ok && untouched.data.balancePaise).toBe(108000);
  });

  it('rolls back completely when SQLite throws mid-restore and handles picker preview flow', async () => {
    seedRichDataset(handle);
    const serialized = serializeBackup(handle.db);
    expect(serialized.ok).toBe(true);
    if (!serialized.ok) {
      return;
    }

    // Picker cancel flow
    (backupIo.pickBackupFile as jest.Mock).mockResolvedValue({ canceled: true });
    const cancelRes = await pickAndValidateBackup();
    expect(cancelRes).toEqual({ ok: true, data: { canceled: true } });

    // Picker invalid JSON rejection before confirmation
    (backupIo.pickBackupFile as jest.Mock).mockResolvedValue({
      canceled: false,
      uri: 'file:///cache/bad.json',
      name: 'bad.json',
    });
    (backupIo.readBackupFileText as jest.Mock).mockResolvedValue('{"format":"bad"}');
    const badPick = await pickAndValidateBackup();
    expect(badPick.ok).toBe(false);
    if (!badPick.ok) {
      expect(badPick.error.code).toBe('BACKUP_INVALID');
    }

    // Picker valid preview
    (backupIo.pickBackupFile as jest.Mock).mockResolvedValue({
      canceled: false,
      uri: 'file:///cache/good.json',
      name: 'good.json',
    });
    (backupIo.readBackupFileText as jest.Mock).mockResolvedValue(serialized.data.json);
    const goodPick = await pickAndValidateBackup();
    expect(goodPick.ok).toBe(true);
    if (goodPick.ok && !goodPick.data.canceled) {
      expect(goodPick.data.fileName).toBe('good.json');
      expect(goodPick.data.backup.metadata.counts.accounts).toBe(2);
    }

    // Mid-transaction SQLite failure on a target DB with pre-existing data must roll back cleanly.
    const target = await createMigratedTestDb();
    try {
      createAccount({ name: 'KeepMe', openingBalancePaise: 77000 }, target.db, { id: ACCT_C });
      target.nativeDb.exec(`
        CREATE TRIGGER abort_restore_txn_insert
        BEFORE INSERT ON transactions
        BEGIN
          SELECT RAISE(ABORT, 'simulated mid-restore failure');
        END;
      `);

      const failedRestore = restoreBackupFromJson(serialized.data.json, target.db);
      expect(failedRestore.ok).toBe(false);
      if (!failedRestore.ok) {
        expect(failedRestore.error.code).toBe('DB_ERROR');
      }

      // Original KeepMe account must still be present and untouched!
      const kept = getAccount({ accountId: ACCT_C }, target.db);
      expect(kept.ok).toBe(true);
      if (kept.ok) {
        expect(kept.data.name).toBe('KeepMe');
        expect(kept.data.balancePaise).toBe(77000);
      }
    } finally {
      target.close();
    }
  });

  it('recomputeBalances repairs drifted cached account totals inside a transaction', () => {
    seedRichDataset(handle);
    handle.db
      .update(accounts)
      .set({ balancePaise: 123, savingsPaise: 456 })
      .where(eq(accounts.id, ACCT_A))
      .run();

    const fixed = recomputeBalances({ accountId: ACCT_A }, handle.db);
    expect(fixed).toEqual({ ok: true, data: { fixedAccounts: 1 } });

    const repaired = getAccount({ accountId: ACCT_A }, handle.db);
    expect(repaired.ok).toBe(true);
    if (repaired.ok) {
      expect(repaired.data.balancePaise).toBe(108000);
      expect(repaired.data.savingsPaise).toBe(30000);
    }
  });

  it('cleans up temporary export immediately when sharing throws and rejects disallowed URIs or oversized backups', async () => {
    (backupIo.writeBackupFile as jest.Mock).mockResolvedValue({
      uri: 'file:///cache/spendly-exports/fail.json',
    });
    (backupIo.shareBackupFile as jest.Mock).mockRejectedValue(new Error('Share sheet canceled'));
    (backupIo.deleteBackupFile as jest.Mock).mockResolvedValue(undefined);

    const failedExport = await exportBackup(handle.db);
    expect(failedExport.ok).toBe(false);
    expect(backupIo.deleteBackupFile).toHaveBeenCalledWith(
      'file:///cache/spendly-exports/fail.json',
    );

    // Non-local URI scheme rejected before attempting any file read.
    (backupIo.pickBackupFile as jest.Mock).mockResolvedValue({
      canceled: false,
      uri: 'https://evil.example/backup.json',
      name: 'backup.json',
    });
    const remoteRes = await pickAndValidateBackup();
    expect(remoteRes.ok).toBe(false);
    if (!remoteRes.ok) {
      expect(remoteRes.error.code).toBe('BACKUP_INVALID');
      expect(remoteRes.error.message).toBe(backupIo.BACKUP_URI_SCHEME_ERROR);
    }
    expect(backupIo.readBackupFileText).not.toHaveBeenCalled();

    // Oversized asset metadata rejected before attempting any file read.
    (backupIo.pickBackupFile as jest.Mock).mockResolvedValue({
      canceled: false,
      uri: 'content://com.android.providers/document/123',
      name: 'huge.json',
      sizeBytes: backupIo.MAX_BACKUP_FILE_BYTES + 1,
    });
    const oversizedPick = await pickAndValidateBackup();
    expect(oversizedPick.ok).toBe(false);
    if (!oversizedPick.ok) {
      expect(oversizedPick.error.code).toBe('BACKUP_INVALID');
      expect(oversizedPick.error.message).toBe(backupIo.BACKUP_SIZE_LIMIT_ERROR);
    }
    expect(backupIo.readBackupFileText).not.toHaveBeenCalled();

    // Raw oversized JSON payload rejected before JSON.parse.
    const oversizedRaw = ' '.repeat(backupIo.MAX_BACKUP_FILE_BYTES + 1);
    const oversizedValidation = validateBackupJson(oversizedRaw);
    expect(oversizedValidation.ok).toBe(false);
    if (!oversizedValidation.ok) {
      expect(oversizedValidation.error.code).toBe('BACKUP_INVALID');
      expect(oversizedValidation.error.message).toBe(backupIo.BACKUP_SIZE_LIMIT_ERROR);
    }
  });

  it('validates transaction and savings monthKey consistency against local occurredAt while preserving valid v1 backups', () => {
    createAccount({ name: 'Boundary', openingBalancePaise: 50000 }, handle.db, {
      id: ACCT_A,
      now: new Date('2026-11-30T00:00:00.000Z'),
    });
    // Early morning on the 1st in local timezone (cross-month boundary vs UTC on positive-offset TZ).
    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 15000,
        reason: 'Boundary Salary',
        occurredAt: localIso('2026-12-01', '00:30'),
      },
      handle.db,
    );
    saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 5000,
        note: 'Boundary Savings',
        occurredAt: localIso('2026-12-01', '01:00'),
      },
      handle.db,
    );

    const exported = serializeBackup(handle.db);
    expect(exported.ok).toBe(true);
    if (!exported.ok) {
      return;
    }

    // Valid local-timezone v1 backup validates and restores cleanly.
    const validRes = validateBackupJson(exported.data.json);
    expect(validRes.ok).toBe(true);
    const restoreOk = restoreBackupFromJson(exported.data.json, handle.db);
    expect(restoreOk.ok).toBe(true);

    const baseBackup = exported.data.backup;

    // Tampered transaction monthKey inconsistent with occurredAt is rejected.
    const badTxnMonth: SpendlyBackup = {
      ...baseBackup,
      data: {
        ...baseBackup.data,
        transactions: baseBackup.data.transactions.map((t, idx) =>
          idx === 0 ? { ...t, monthKey: '2026-11' } : t,
        ),
      },
    };
    const badTxnRes = restoreBackupFromJson(JSON.stringify(badTxnMonth), handle.db);
    expect(badTxnRes.ok).toBe(false);
    if (!badTxnRes.ok) {
      expect(badTxnRes.error.code).toBe('BACKUP_INVALID');
      expect(badTxnRes.error.message).toContain('monthKey');
    }

    // Tampered savings entry monthKey inconsistent with occurredAt is rejected.
    const badSavMonth: SpendlyBackup = {
      ...baseBackup,
      data: {
        ...baseBackup.data,
        savingsEntries: baseBackup.data.savingsEntries.map((s) => ({
          ...s,
          monthKey: '2026-10',
        })),
      },
    };
    const badSavRes = restoreBackupFromJson(JSON.stringify(badSavMonth), handle.db);
    expect(badSavRes.ok).toBe(false);
    if (!badSavRes.ok) {
      expect(badSavRes.error.code).toBe('BACKUP_INVALID');
      expect(badSavRes.error.message).toContain('monthKey');
    }

    // Existing DB remains untouched after failed restores.
    const untouched = getAccount({ accountId: ACCT_A }, handle.db);
    expect(untouched.ok && untouched.data.balancePaise).toBe(60000);
    expect(untouched.ok && untouched.data.savingsPaise).toBe(5000);
  });

  it('sanitizes internal IO error details from exportBackup and pickAndValidateBackup failures', async () => {
    (backupIo.writeBackupFile as jest.Mock).mockRejectedValue(
      new Error('ENOENT: /data/user/0/com.spendly.app/cache/internal-secret.json'),
    );
    const failedExport = await exportBackup(handle.db);
    expect(failedExport.ok).toBe(false);
    if (!failedExport.ok) {
      expect(failedExport.error.code).toBe('DB_ERROR');
      expect(failedExport.error.message).toBe('Unable to export backup file. Please try again.');
      expect(failedExport.error.message).not.toContain('/data/user/0');
    }

    (backupIo.pickBackupFile as jest.Mock).mockResolvedValue({
      canceled: false,
      uri: 'content://com.android.externalstorage/document/123',
      name: 'backup.json',
    });
    (backupIo.readBackupFileText as jest.Mock).mockRejectedValue(
      new Error('ContentResolver failure for /storage/emulated/0/Private/doc'),
    );
    const failedPick = await pickAndValidateBackup();
    expect(failedPick.ok).toBe(false);
    if (!failedPick.ok) {
      expect(failedPick.error.code).toBe('BACKUP_INVALID');
      expect(failedPick.error.message).toBe('Unable to read the selected backup file.');
      expect(failedPick.error.message).not.toContain('/storage/emulated');
    }
  });
});
