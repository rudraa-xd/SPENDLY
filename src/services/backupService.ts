import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, type SpendlyDb } from '@/db/client';
import { accounts, appSettings, savingsEntries, transactions } from '@/db/schema';
import {
  BACKUP_SIZE_LIMIT_ERROR,
  BACKUP_URI_SCHEME_ERROR,
  deleteBackupFile,
  getUtf8ByteLength,
  isAllowedBackupUri,
  MAX_BACKUP_FILE_BYTES,
  pickBackupFile,
  readBackupFileText,
  shareBackupFile,
  writeBackupFile,
} from '@/lib/backupIo';
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  EXPORTABLE_SETTING_KEYS,
  spendlyBackupSchema,
  type BackupAccount,
  type BackupSavingsEntry,
  type BackupSetting,
  type BackupTransaction,
  type SpendlyBackup,
} from '@/lib/backupSchema';
import { validateChronologicalBalances, type ChronologicalDelta } from '@/lib/balance';
import { getLocalMonthKey, nowUtcIso } from '@/lib/date';
import { err, ok } from '@/lib/result';
import { uuidSchema } from '@/lib/validators';
import type { Result } from '@/types';

const DEFAULT_APP_VERSION = '0.1.0';
const DEFAULT_EXPORT_CLEANUP_DELAY_MS = 15_000;
type DbOrTx = Pick<SpendlyDb, 'select' | 'insert' | 'update' | 'delete'>;

export interface BackupServiceOptions {
  now?: Date;
  appVersion?: string;
  cleanupDelayMs?: number;
}

export interface SerializedBackupResult {
  json: string;
  filename: string;
  backup: SpendlyBackup;
}

export interface ExportBackupResult {
  fileUri: string;
  filename: string;
  shared: boolean;
  exportedAt: string;
  counts: SpendlyBackup['metadata']['counts'];
}

export type PickedBackupPreview =
  | { canceled: true }
  | {
      canceled: false;
      fileName: string;
      fileUri: string;
      rawJson: string;
      backup: SpendlyBackup;
    };

export interface RestoreBackupResult {
  accountsRestored: number;
  transactionsRestored: number;
  savingsEntriesRestored: number;
  settingsRestored: number;
  exportedAt: string;
}

function firstZodIssue(issues: readonly { path: PropertyKey[]; message: string }[]): string {
  const issue = issues[0];
  if (!issue) {
    return 'Backup file structure is invalid.';
  }
  const path = issue.path.length > 0 ? `${issue.path.map(String).join('.')}: ` : '';
  return `${path}${issue.message}`;
}

function formatBackupFilename(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `spendly-backup-${yyyy}${mm}${dd}-${hh}${min}${ss}.json`;
}

function recomputeAccountLedgers(
  db: DbOrTx,
  targetAccounts: (typeof accounts.$inferSelect)[],
): { fixedAccounts: number } {
  let fixedAccounts = 0;

  for (const acct of targetAccounts) {
    const activeTxns = db
      .select({
        id: transactions.id,
        kind: transactions.kind,
        amountPaise: transactions.amountPaise,
        occurredAt: transactions.occurredAt,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .where(and(eq(transactions.accountId, acct.id), isNull(transactions.deletedAt)))
      .all();

    const txnDeltas: ChronologicalDelta[] = activeTxns.map((r) => ({
      id: r.id,
      occurredAt: r.occurredAt,
      createdAt: r.createdAt,
      deltaPaise: r.kind === 'ADD' ? r.amountPaise : -r.amountPaise,
    }));
    const mainCheck = validateChronologicalBalances(acct.openingBalancePaise, txnDeltas);
    if (!mainCheck.ok) {
      throw new Error(`Invalid main ledger balance during recompute for account ${acct.name}.`);
    }

    const activeSav = db
      .select({
        id: savingsEntries.id,
        kind: savingsEntries.kind,
        amountPaise: savingsEntries.amountPaise,
        occurredAt: savingsEntries.occurredAt,
        createdAt: savingsEntries.createdAt,
      })
      .from(savingsEntries)
      .where(and(eq(savingsEntries.accountId, acct.id), isNull(savingsEntries.deletedAt)))
      .all();

    const savDeltas: ChronologicalDelta[] = activeSav.map((r) => ({
      id: r.id,
      occurredAt: r.occurredAt,
      createdAt: r.createdAt,
      deltaPaise: r.kind === 'DEPOSIT' ? r.amountPaise : -r.amountPaise,
    }));
    const savCheck = validateChronologicalBalances(0, savDeltas);
    if (!savCheck.ok) {
      throw new Error(`Invalid savings ledger balance during recompute for account ${acct.name}.`);
    }

    if (
      acct.balancePaise !== mainCheck.finalBalancePaise ||
      acct.savingsPaise !== savCheck.finalBalancePaise
    ) {
      db.update(accounts)
        .set({
          balancePaise: mainCheck.finalBalancePaise,
          savingsPaise: savCheck.finalBalancePaise,
        })
        .where(eq(accounts.id, acct.id))
        .run();
      fixedAccounts += 1;
    }
  }

  return { fixedAccounts };
}

/**
 * Recomputes cached `balance_paise` and `savings_paise` from active ledger rows inside an atomic transaction.
 */
export function recomputeBalances(
  input?: { accountId?: string },
  db: SpendlyDb = getDb(),
): Result<{ fixedAccounts: number }> {
  if (input?.accountId !== undefined) {
    const idCheck = uuidSchema.safeParse(input.accountId);
    if (!idCheck.success) {
      return err('VALIDATION_ERROR', 'Invalid accountId provided.');
    }
  }

  try {
    return db.transaction((tx) => {
      const targetAccounts =
        input?.accountId !== undefined
          ? tx.select().from(accounts).where(eq(accounts.id, input.accountId)).all()
          : tx.select().from(accounts).all();

      if (input?.accountId !== undefined && targetAccounts.length === 0) {
        return err('ACCOUNT_NOT_FOUND');
      }

      const result = recomputeAccountLedgers(tx, targetAccounts);
      return ok(result);
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Recomputed balance exceeds safe integer limits.');
    }
    if (error instanceof Error && error.message.startsWith('Invalid ')) {
      return err('BACKUP_INVALID', error.message);
    }
    return err('DB_ERROR', 'Unable to recompute account balances.');
  }
}

/**
 * Builds the versioned, secret-free JSON backup payload directly from SQLite.
 */
export function buildBackupPayload(
  db: SpendlyDb = getDb(),
  options?: BackupServiceOptions,
): Result<SpendlyBackup> {
  try {
    const exportDate = options?.now ?? new Date();
    const exportedAt = nowUtcIso(exportDate);

    const accountRows = db
      .select()
      .from(accounts)
      .orderBy(asc(accounts.createdAt), asc(accounts.id))
      .all();

    const transactionRows = db
      .select()
      .from(transactions)
      .orderBy(asc(transactions.occurredAt), asc(transactions.createdAt), asc(transactions.id))
      .all();

    const savingsRows = db
      .select()
      .from(savingsEntries)
      .orderBy(
        asc(savingsEntries.occurredAt),
        asc(savingsEntries.createdAt),
        asc(savingsEntries.id),
      )
      .all();

    const settingsRows = db
      .select()
      .from(appSettings)
      .where(inArray(appSettings.key, [...EXPORTABLE_SETTING_KEYS]))
      .orderBy(asc(appSettings.key))
      .all();

    const mappedAccounts = accountRows.map((row) => ({
      id: row.id,
      name: row.name,
      openingBalancePaise: row.openingBalancePaise,
      balancePaise: row.balancePaise,
      savingsPaise: row.savingsPaise,
      currency: row.currency,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      archivedAt: row.archivedAt ?? null,
    }));

    const mappedTransactions: BackupTransaction[] = transactionRows.map((row) => ({
      id: row.id,
      accountId: row.accountId,
      kind: row.kind,
      source: row.source,
      amountPaise: row.amountPaise,
      reason: row.reason,
      occurredAt: row.occurredAt,
      monthKey: row.monthKey,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt ?? null,
    }));

    const mappedSavings: BackupSavingsEntry[] = savingsRows.map((row) => ({
      id: row.id,
      accountId: row.accountId,
      kind: row.kind,
      amountPaise: row.amountPaise,
      note: row.note ?? null,
      transactionId: row.transactionId,
      occurredAt: row.occurredAt,
      monthKey: row.monthKey,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt ?? null,
    }));

    const mappedSettings: BackupSetting[] = settingsRows
      .filter((row): row is { key: (typeof EXPORTABLE_SETTING_KEYS)[number]; value: string } =>
        (EXPORTABLE_SETTING_KEYS as readonly string[]).includes(row.key),
      )
      .map((row) => ({
        key: row.key,
        value: row.value,
      }));

    const candidate: unknown = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt,
      metadata: {
        appName: 'SPENDLY',
        appVersion: options?.appVersion ?? DEFAULT_APP_VERSION,
        currency: 'INR',
        counts: {
          accounts: mappedAccounts.length,
          transactions: mappedTransactions.length,
          savingsEntries: mappedSavings.length,
          settings: mappedSettings.length,
        },
      },
      data: {
        accounts: mappedAccounts,
        transactions: mappedTransactions,
        savingsEntries: mappedSavings,
        settings: mappedSettings,
      },
    };

    const validated = spendlyBackupSchema.safeParse(candidate);
    if (!validated.success) {
      return err('BACKUP_INVALID', firstZodIssue(validated.error.issues));
    }

    return ok(validated.data);
  } catch {
    return err('DB_ERROR', 'Unable to read local database for backup export.');
  }
}

/**
 * Serializes the full SQLite backup payload to formatted JSON + portable filename.
 */
export function serializeBackup(
  db: SpendlyDb = getDb(),
  options?: BackupServiceOptions,
): Result<SerializedBackupResult> {
  const now = options?.now ?? new Date();
  const payloadRes = buildBackupPayload(db, { ...options, now });
  if (!payloadRes.ok) {
    return payloadRes;
  }

  return ok({
    json: JSON.stringify(payloadRes.data, null, 2),
    filename: formatBackupFilename(now),
    backup: payloadRes.data,
  });
}

function isMonthKeyConsistentWithOccurredAt(occurredAt: string, monthKey: string): boolean {
  const localMonthRes = getLocalMonthKey(occurredAt);
  return localMonthRes.ok && localMonthRes.data === monthKey;
}

/**
 * Validates raw JSON text against SPENDLY's backup schema, duplicate IDs, FK references,
 * local monthKey/occurredAt consistency, 1:1 savings mirrors, and chronological invariants.
 */
export function validateBackupJson(rawJson: string): Result<SpendlyBackup> {
  if (getUtf8ByteLength(rawJson) > MAX_BACKUP_FILE_BYTES) {
    return err('BACKUP_INVALID', BACKUP_SIZE_LIMIT_ERROR);
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(rawJson);
  } catch {
    return err('BACKUP_INVALID', 'Selected file is not valid JSON.');
  }

  const schemaRes = spendlyBackupSchema.safeParse(parsedUnknown);
  if (!schemaRes.success) {
    return err('BACKUP_INVALID', firstZodIssue(schemaRes.error.issues));
  }

  const backup = schemaRes.data;
  const {
    accounts: bkAccounts,
    transactions: bkTxns,
    savingsEntries: bkSavings,
    settings,
  } = backup.data;

  // Verify declared metadata counts match array lengths.
  if (
    backup.metadata.counts.accounts !== bkAccounts.length ||
    backup.metadata.counts.transactions !== bkTxns.length ||
    backup.metadata.counts.savingsEntries !== bkSavings.length ||
    backup.metadata.counts.settings !== settings.length
  ) {
    return err('BACKUP_INVALID', 'Backup metadata record counts do not match payload data.');
  }

  // Check duplicate IDs & setting keys.
  const accountMap = new Map<string, BackupAccount>();
  for (const acct of bkAccounts) {
    if (accountMap.has(acct.id)) {
      return err('BACKUP_INVALID', `Duplicate account ID in backup: ${acct.id}`);
    }
    accountMap.set(acct.id, acct);
  }

  const txnMap = new Map<string, BackupTransaction>();
  for (const txn of bkTxns) {
    if (txnMap.has(txn.id)) {
      return err('BACKUP_INVALID', `Duplicate transaction ID in backup: ${txn.id}`);
    }
    if (!accountMap.has(txn.accountId)) {
      return err('BACKUP_INVALID', `Transaction ${txn.id} references unknown account.`);
    }
    if (!isMonthKeyConsistentWithOccurredAt(txn.occurredAt, txn.monthKey)) {
      return err(
        'BACKUP_INVALID',
        `Transaction ${txn.id} monthKey does not match its occurredAt timestamp.`,
      );
    }
    txnMap.set(txn.id, txn);
  }

  const savingsIds = new Set<string>();
  const mirroredTxnIds = new Map<string, BackupSavingsEntry>();
  for (const sav of bkSavings) {
    if (savingsIds.has(sav.id)) {
      return err('BACKUP_INVALID', `Duplicate savings entry ID in backup: ${sav.id}`);
    }
    savingsIds.add(sav.id);

    if (!accountMap.has(sav.accountId)) {
      return err('BACKUP_INVALID', `Savings entry ${sav.id} references unknown account.`);
    }
    if (!isMonthKeyConsistentWithOccurredAt(sav.occurredAt, sav.monthKey)) {
      return err(
        'BACKUP_INVALID',
        `Savings entry ${sav.id} monthKey does not match its occurredAt timestamp.`,
      );
    }
    if (mirroredTxnIds.has(sav.transactionId)) {
      return err('BACKUP_INVALID', `Duplicate savings mirror for transaction ${sav.transactionId}`);
    }

    const linkedTxn = txnMap.get(sav.transactionId);
    if (!linkedTxn) {
      return err(
        'BACKUP_INVALID',
        `Savings entry ${sav.id} references missing ledger transaction.`,
      );
    }

    const expectedTxnKind = sav.kind === 'DEPOSIT' ? 'WITHDRAW' : 'ADD';
    const expectedTxnSource = sav.kind === 'DEPOSIT' ? 'SAVINGS_TRANSFER' : 'SAVINGS_RELEASE';
    if (
      linkedTxn.accountId !== sav.accountId ||
      linkedTxn.amountPaise !== sav.amountPaise ||
      linkedTxn.kind !== expectedTxnKind ||
      linkedTxn.source !== expectedTxnSource ||
      linkedTxn.occurredAt !== sav.occurredAt ||
      linkedTxn.monthKey !== sav.monthKey ||
      (linkedTxn.deletedAt === null) !== (sav.deletedAt === null)
    ) {
      return err(
        'BACKUP_INVALID',
        `Savings entry ${sav.id} does not match its mirrored transaction.`,
      );
    }

    mirroredTxnIds.set(sav.transactionId, sav);
  }

  // Every non-manual transaction must have a 1:1 savings entry mirror.
  for (const txn of bkTxns) {
    if (txn.source !== 'MANUAL' && !mirroredTxnIds.has(txn.id)) {
      return err(
        'BACKUP_INVALID',
        `Savings-linked transaction ${txn.id} is missing its savings entry mirror.`,
      );
    }
  }

  const settingKeys = new Set<string>();
  for (const setting of settings) {
    if (settingKeys.has(setting.key)) {
      return err('BACKUP_INVALID', `Duplicate setting key in backup: ${setting.key}`);
    }
    settingKeys.add(setting.key);
  }

  // Verify chronological non-negative running balances and stored cached totals per account.
  const txnsByAccount = new Map<string, ChronologicalDelta[]>();
  for (const txn of bkTxns) {
    if (txn.deletedAt !== null) {
      continue;
    }
    const list = txnsByAccount.get(txn.accountId) ?? [];
    list.push({
      id: txn.id,
      occurredAt: txn.occurredAt,
      createdAt: txn.createdAt,
      deltaPaise: txn.kind === 'ADD' ? txn.amountPaise : -txn.amountPaise,
    });
    txnsByAccount.set(txn.accountId, list);
  }

  const savingsByAccount = new Map<string, ChronologicalDelta[]>();
  for (const sav of bkSavings) {
    if (sav.deletedAt !== null) {
      continue;
    }
    const list = savingsByAccount.get(sav.accountId) ?? [];
    list.push({
      id: sav.id,
      occurredAt: sav.occurredAt,
      createdAt: sav.createdAt,
      deltaPaise: sav.kind === 'DEPOSIT' ? sav.amountPaise : -sav.amountPaise,
    });
    savingsByAccount.set(sav.accountId, list);
  }

  try {
    for (const acct of bkAccounts) {
      const mainCheck = validateChronologicalBalances(
        acct.openingBalancePaise,
        txnsByAccount.get(acct.id) ?? [],
      );
      if (!mainCheck.ok) {
        return err(
          'BACKUP_INVALID',
          `Account "${acct.name}" contains an invalid negative main balance in history.`,
        );
      }
      if (mainCheck.finalBalancePaise !== acct.balancePaise) {
        return err(
          'BACKUP_INVALID',
          `Account "${acct.name}" main balance does not match its transaction ledger.`,
        );
      }

      const savCheck = validateChronologicalBalances(0, savingsByAccount.get(acct.id) ?? []);
      if (!savCheck.ok) {
        return err(
          'BACKUP_INVALID',
          `Account "${acct.name}" contains an invalid negative savings balance in history.`,
        );
      }
      if (savCheck.finalBalancePaise !== acct.savingsPaise) {
        return err(
          'BACKUP_INVALID',
          `Account "${acct.name}" savings balance does not match its savings ledger.`,
        );
      }
    }
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('BACKUP_INVALID', 'Backup balances exceed safe integer limits.');
    }
    throw error;
  }

  return ok(backup);
}

/**
 * Replaces the entire local financial dataset atomically inside a single SQLite transaction
 * after full JSON validation. Never modifies device-local `lock_enabled` setting.
 */
export function restoreBackupFromJson(
  rawJson: string,
  db: SpendlyDb = getDb(),
): Result<RestoreBackupResult> {
  const validated = validateBackupJson(rawJson);
  if (!validated.ok) {
    return validated;
  }

  const backup = validated.data;

  try {
    return db.transaction((tx) => {
      tx.delete(savingsEntries).run();
      tx.delete(transactions).run();
      tx.delete(accounts).run();
      tx.delete(appSettings)
        .where(inArray(appSettings.key, [...EXPORTABLE_SETTING_KEYS]))
        .run();

      if (backup.data.accounts.length > 0) {
        tx.insert(accounts)
          .values(
            backup.data.accounts.map((a) => ({
              id: a.id,
              name: a.name,
              openingBalancePaise: a.openingBalancePaise,
              balancePaise: a.balancePaise,
              savingsPaise: a.savingsPaise,
              currency: a.currency,
              createdAt: a.createdAt,
              updatedAt: a.updatedAt,
              archivedAt: a.archivedAt,
            })),
          )
          .run();
      }

      if (backup.data.transactions.length > 0) {
        tx.insert(transactions)
          .values(
            backup.data.transactions.map((t) => ({
              id: t.id,
              accountId: t.accountId,
              kind: t.kind,
              source: t.source,
              amountPaise: t.amountPaise,
              reason: t.reason,
              occurredAt: t.occurredAt,
              monthKey: t.monthKey,
              createdAt: t.createdAt,
              updatedAt: t.updatedAt,
              deletedAt: t.deletedAt,
            })),
          )
          .run();
      }

      if (backup.data.savingsEntries.length > 0) {
        tx.insert(savingsEntries)
          .values(
            backup.data.savingsEntries.map((s) => ({
              id: s.id,
              accountId: s.accountId,
              kind: s.kind,
              amountPaise: s.amountPaise,
              note: s.note,
              transactionId: s.transactionId,
              occurredAt: s.occurredAt,
              monthKey: s.monthKey,
              createdAt: s.createdAt,
              updatedAt: s.updatedAt,
              deletedAt: s.deletedAt,
            })),
          )
          .run();
      }

      if (backup.data.settings.length > 0) {
        tx.insert(appSettings)
          .values(
            backup.data.settings.map((st) => ({
              key: st.key,
              value: st.value,
            })),
          )
          .run();
      }

      // Sanity recompute inside the same transaction verifies DB consistency post-insert.
      const insertedAccounts = tx.select().from(accounts).all();
      recomputeAccountLedgers(tx, insertedAccounts);

      return ok({
        accountsRestored: backup.data.accounts.length,
        transactionsRestored: backup.data.transactions.length,
        savingsEntriesRestored: backup.data.savingsEntries.length,
        settingsRestored: backup.data.settings.length,
        exportedAt: backup.exportedAt,
      });
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message.startsWith('Invalid ')) {
      return err('BACKUP_INVALID', error.message);
    }
    return err('DB_ERROR', 'Unable to restore backup into local database.');
  }
}

/**
 * Schedules temporary export cleanup after sharing finishes so async share targets
 * have time to read the shared file:// -> content:// descriptor safely.
 */
function scheduleBackupCleanup(uri: string, delayMs: number): void {
  if (delayMs <= 0) {
    void deleteBackupFile(uri);
    return;
  }
  const timer: unknown = setTimeout(() => {
    void deleteBackupFile(uri);
  }, delayMs);
  if (
    typeof timer === 'object' &&
    timer !== null &&
    'unref' in timer &&
    typeof (timer as { unref?: unknown }).unref === 'function'
  ) {
    (timer as { unref: () => void }).unref();
  }
}

/**
 * Exports all SPENDLY data to a temporary cache JSON file and opens the native share sheet.
 */
export async function exportBackup(
  db: SpendlyDb = getDb(),
  options?: BackupServiceOptions,
): Promise<Result<ExportBackupResult>> {
  const serialized = serializeBackup(db, options);
  if (!serialized.ok) {
    return serialized;
  }

  let writtenUri: string | null = null;
  let shared = false;
  try {
    const written = await writeBackupFile(serialized.data.filename, serialized.data.json);
    writtenUri = written.uri;
    shared = await shareBackupFile(written.uri);
    return ok({
      fileUri: written.uri,
      filename: serialized.data.filename,
      shared,
      exportedAt: serialized.data.backup.exportedAt,
      counts: serialized.data.backup.metadata.counts,
    });
  } catch {
    if (writtenUri) {
      await deleteBackupFile(writtenUri);
      writtenUri = null;
    }
    return err('DB_ERROR', 'Unable to export backup file. Please try again.');
  } finally {
    if (writtenUri && shared) {
      const delayMs = options?.cleanupDelayMs ?? DEFAULT_EXPORT_CLEANUP_DELAY_MS;
      scheduleBackupCleanup(writtenUri, delayMs);
    }
  }
}

/**
 * Opens the system file picker, validates URI scheme/size, reads the JSON file,
 * and validates its complete schema and invariants BEFORE user confirmation.
 */
export async function pickAndValidateBackup(): Promise<Result<PickedBackupPreview>> {
  try {
    const picked = await pickBackupFile();
    if (picked.canceled) {
      return ok({ canceled: true });
    }

    if (!isAllowedBackupUri(picked.uri)) {
      return err('BACKUP_INVALID', BACKUP_URI_SCHEME_ERROR);
    }

    if (
      typeof picked.sizeBytes === 'number' &&
      Number.isFinite(picked.sizeBytes) &&
      picked.sizeBytes > MAX_BACKUP_FILE_BYTES
    ) {
      return err('BACKUP_INVALID', BACKUP_SIZE_LIMIT_ERROR);
    }

    const rawJson = await readBackupFileText(picked.uri, picked.sizeBytes);
    const validated = validateBackupJson(rawJson);
    if (!validated.ok) {
      return validated;
    }

    return ok({
      canceled: false,
      fileName: picked.name,
      fileUri: picked.uri,
      rawJson,
      backup: validated.data,
    });
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      (error.message === BACKUP_SIZE_LIMIT_ERROR || error.message === BACKUP_URI_SCHEME_ERROR)
    ) {
      return err('BACKUP_INVALID', error.message);
    }
    return err('BACKUP_INVALID', 'Unable to read the selected backup file.');
  }
}
