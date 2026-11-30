import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { getDb, type SpendlyDb } from '@/db/client';
import { accounts, savingsEntries, transactions } from '@/db/schema';
import { validateChronologicalBalances, type ChronologicalDelta } from '@/lib/balance';
import { getLocalMonthKey, nowUtcIso } from '@/lib/date';
import { generateUuid } from '@/lib/id';
import { addPaise } from '@/lib/money';
import { err, ok } from '@/lib/result';
import {
  deleteSavingsEntryInputSchema,
  getSavingsSummaryInputSchema,
  listSavingsEntriesInputSchema,
  releaseToMainInputSchema,
  saveFromMainInputSchema,
  updateSavingsEntryInputSchema,
  uuidSchema,
} from '@/lib/validators';
import type { Result, SavingsEntry, Transaction } from '@/types';

type AccountRow = typeof accounts.$inferSelect;
type TransactionRow = typeof transactions.$inferSelect;
type SavingsRow = typeof savingsEntries.$inferSelect;
type DbOrTx = Pick<SpendlyDb, 'select' | 'insert' | 'update'>;

export interface SavingsServiceOptions {
  entryId?: string;
  transactionId?: string;
  now?: Date;
}

export interface SavingsTransferResult {
  entry: SavingsEntry;
  transaction: Transaction;
  balancePaise: number;
  savingsPaise: number;
}

export interface AccountSavingsBreakdown {
  accountId: string;
  accountName: string;
  availablePaise: number;
  savingsPaise: number;
  depositedPaise: number;
  releasedPaise: number;
}

export interface MonthlySavingsSummary {
  monthKey: string;
  depositedPaise: number;
  releasedPaise: number;
  netPaise: number;
}

export interface SavingsSummary {
  totalSavingsPaise: number;
  totalDepositedPaise: number;
  totalReleasedPaise: number;
  byAccount: AccountSavingsBreakdown[];
  byMonth: MonthlySavingsSummary[];
}

function firstZodMessage(issues: readonly { message: string }[]): string {
  return issues[0]?.message ?? 'Invalid input.';
}

function mapTransactionRow(row: TransactionRow): Transaction {
  return {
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
  };
}

function mapSavingsRow(row: SavingsRow): SavingsEntry {
  return {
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
  };
}

function fetchAccount(db: DbOrTx, accountId: string): AccountRow | undefined {
  return db.select().from(accounts).where(eq(accounts.id, accountId)).get();
}

function fetchActiveTransactionDeltas(db: DbOrTx, accountId: string): ChronologicalDelta[] {
  const rows = db
    .select({
      id: transactions.id,
      kind: transactions.kind,
      amountPaise: transactions.amountPaise,
      occurredAt: transactions.occurredAt,
      createdAt: transactions.createdAt,
    })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), isNull(transactions.deletedAt)))
    .all();

  return rows.map((row) => ({
    id: row.id,
    occurredAt: row.occurredAt,
    createdAt: row.createdAt,
    deltaPaise: row.kind === 'ADD' ? row.amountPaise : -row.amountPaise,
  }));
}

function fetchActiveSavingsDeltas(db: DbOrTx, accountId: string): ChronologicalDelta[] {
  const rows = db
    .select({
      id: savingsEntries.id,
      kind: savingsEntries.kind,
      amountPaise: savingsEntries.amountPaise,
      occurredAt: savingsEntries.occurredAt,
      createdAt: savingsEntries.createdAt,
    })
    .from(savingsEntries)
    .where(and(eq(savingsEntries.accountId, accountId), isNull(savingsEntries.deletedAt)))
    .all();

  return rows.map((row) => ({
    id: row.id,
    occurredAt: row.occurredAt,
    createdAt: row.createdAt,
    deltaPaise: row.kind === 'DEPOSIT' ? row.amountPaise : -row.amountPaise,
  }));
}

function validateMainBalance(
  openingBalancePaise: number,
  deltas: readonly ChronologicalDelta[],
): Result<number> {
  try {
    const check = validateChronologicalBalances(openingBalancePaise, deltas);
    if (!check.ok) {
      return err(
        'INSUFFICIENT_BALANCE',
        'Operation would cause a negative available balance in account history.',
      );
    }
    return ok(check.finalBalancePaise);
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Resulting account balance exceeds safe integer limits.');
    }
    throw error;
  }
}

function validateSavingsBalance(deltas: readonly ChronologicalDelta[]): Result<number> {
  try {
    const check = validateChronologicalBalances(0, deltas);
    if (!check.ok) {
      return err(
        'INSUFFICIENT_SAVINGS',
        'Operation would cause a negative savings balance in account history.',
      );
    }
    return ok(check.finalBalancePaise);
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Resulting savings balance exceeds safe integer limits.');
    }
    throw error;
  }
}

function executeTransfer(
  direction: 'DEPOSIT' | 'RELEASE',
  input: { accountId: string; amountPaise: number; note?: string | null; occurredAt?: string },
  db: SpendlyDb,
  options?: SavingsServiceOptions,
): Result<SavingsTransferResult> {
  const schema = direction === 'DEPOSIT' ? saveFromMainInputSchema : releaseToMainInputSchema;
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  let entryId: string;
  if (options?.entryId !== undefined) {
    const check = uuidSchema.safeParse(options.entryId);
    if (!check.success) {
      return err('VALIDATION_ERROR', firstZodMessage(check.error.issues));
    }
    entryId = check.data;
  } else {
    entryId = generateUuid();
  }

  let transactionId: string;
  if (options?.transactionId !== undefined) {
    const check = uuidSchema.safeParse(options.transactionId);
    if (!check.success) {
      return err('VALIDATION_ERROR', firstZodMessage(check.error.issues));
    }
    transactionId = check.data;
  } else {
    transactionId = generateUuid();
  }

  const nowIso = nowUtcIso(options?.now);
  const occurredAt = parsed.data.occurredAt ?? nowIso;
  const monthKeyRes = getLocalMonthKey(occurredAt);
  if (!monthKeyRes.ok) {
    return err('VALIDATION_ERROR', monthKeyRes.error.message);
  }
  const monthKey = monthKeyRes.data;
  const note = parsed.data.note ?? null;

  const txnKind = direction === 'DEPOSIT' ? 'WITHDRAW' : 'ADD';
  const txnSource = direction === 'DEPOSIT' ? 'SAVINGS_TRANSFER' : 'SAVINGS_RELEASE';
  const txnReason = direction === 'DEPOSIT' ? 'Withdraw to Savings' : 'Released from Savings';

  try {
    return db.transaction((tx) => {
      const account = fetchAccount(tx, parsed.data.accountId);
      if (!account) {
        return err('ACCOUNT_NOT_FOUND');
      }
      if (account.archivedAt !== null) {
        return err('ACCOUNT_ARCHIVED');
      }

      const mainDelta: ChronologicalDelta = {
        id: transactionId,
        occurredAt,
        createdAt: nowIso,
        deltaPaise: txnKind === 'ADD' ? parsed.data.amountPaise : -parsed.data.amountPaise,
      };
      const savingsDelta: ChronologicalDelta = {
        id: entryId,
        occurredAt,
        createdAt: nowIso,
        deltaPaise: direction === 'DEPOSIT' ? parsed.data.amountPaise : -parsed.data.amountPaise,
      };

      const nextMainRes = validateMainBalance(account.openingBalancePaise, [
        ...fetchActiveTransactionDeltas(tx, account.id),
        mainDelta,
      ]);
      if (!nextMainRes.ok) {
        return nextMainRes;
      }

      const nextSavingsRes = validateSavingsBalance([
        ...fetchActiveSavingsDeltas(tx, account.id),
        savingsDelta,
      ]);
      if (!nextSavingsRes.ok) {
        return nextSavingsRes;
      }

      tx.insert(transactions)
        .values({
          id: transactionId,
          accountId: account.id,
          kind: txnKind,
          source: txnSource,
          amountPaise: parsed.data.amountPaise,
          reason: txnReason,
          occurredAt,
          monthKey,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        })
        .run();

      tx.insert(savingsEntries)
        .values({
          id: entryId,
          accountId: account.id,
          kind: direction,
          amountPaise: parsed.data.amountPaise,
          note,
          transactionId,
          occurredAt,
          monthKey,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        })
        .run();

      tx.update(accounts)
        .set({
          balancePaise: nextMainRes.data,
          savingsPaise: nextSavingsRes.data,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, account.id))
        .run();

      const insertedTxn = tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, transactionId))
        .get();
      const insertedEntry = tx
        .select()
        .from(savingsEntries)
        .where(eq(savingsEntries.id, entryId))
        .get();

      if (!insertedTxn || !insertedEntry) {
        return err('DB_ERROR', 'Failed to read created savings transfer records.');
      }

      return ok({
        entry: mapSavingsRow(insertedEntry),
        transaction: mapTransactionRow(insertedTxn),
        balancePaise: nextMainRes.data,
        savingsPaise: nextSavingsRes.data,
      });
    });
  } catch {
    return err('DB_ERROR', 'Unable to complete savings transfer.');
  }
}

/**
 * Transfers money from an active account's available balance into its savings balance.
 * Creates a mirrored 'SAVINGS_TRANSFER' withdrawal in the main ledger atomically.
 */
export function saveFromMain(
  input: { accountId: string; amountPaise: number; note?: string | null; occurredAt?: string },
  db: SpendlyDb = getDb(),
  options?: SavingsServiceOptions,
): Result<SavingsTransferResult> {
  return executeTransfer('DEPOSIT', input, db, options);
}

/**
 * Releases money from an account's savings balance back into its available balance.
 * Creates a mirrored 'SAVINGS_RELEASE' addition in the main ledger atomically.
 */
export function releaseToMain(
  input: { accountId: string; amountPaise: number; note?: string | null; occurredAt?: string },
  db: SpendlyDb = getDb(),
  options?: SavingsServiceOptions,
): Result<SavingsTransferResult> {
  return executeTransfer('RELEASE', input, db, options);
}

/**
 * Lists non-deleted savings entries for an active account or all active accounts ('ALL').
 */
export function listSavingsEntries(
  input?: { accountId?: string; monthKey?: string },
  db: SpendlyDb = getDb(),
): Result<SavingsEntry[]> {
  const parsed = listSavingsEntriesInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    if (parsed.data.accountId === 'ALL') {
      const conditions = [isNull(savingsEntries.deletedAt), isNull(accounts.archivedAt)];
      if (parsed.data.monthKey !== undefined) {
        conditions.push(eq(savingsEntries.monthKey, parsed.data.monthKey));
      }

      const rows = db
        .select({ entry: savingsEntries })
        .from(savingsEntries)
        .innerJoin(accounts, eq(savingsEntries.accountId, accounts.id))
        .where(and(...conditions))
        .orderBy(
          desc(savingsEntries.occurredAt),
          desc(savingsEntries.createdAt),
          desc(savingsEntries.id),
        )
        .all();

      return ok(rows.map((r) => mapSavingsRow(r.entry)));
    }

    const account = fetchAccount(db, parsed.data.accountId);
    if (!account || account.archivedAt !== null) {
      return err('ACCOUNT_NOT_FOUND');
    }

    const conditions = [eq(savingsEntries.accountId, account.id), isNull(savingsEntries.deletedAt)];
    if (parsed.data.monthKey !== undefined) {
      conditions.push(eq(savingsEntries.monthKey, parsed.data.monthKey));
    }

    const rows = db
      .select()
      .from(savingsEntries)
      .where(and(...conditions))
      .orderBy(
        desc(savingsEntries.occurredAt),
        desc(savingsEntries.createdAt),
        desc(savingsEntries.id),
      )
      .all();

    return ok(rows.map(mapSavingsRow));
  } catch {
    return err('DB_ERROR', 'Unable to list savings entries.');
  }
}

/**
 * Aggregates savings totals, per-account breakdown, and monthly deposit/release totals
 * across one active account or all active accounts ('ALL').
 */
export function getSavingsSummary(
  input?: { accountId?: string },
  db: SpendlyDb = getDb(),
): Result<SavingsSummary> {
  const parsed = getSavingsSummaryInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    let targetAccounts: AccountRow[];
    if (parsed.data.accountId === 'ALL') {
      targetAccounts = db
        .select()
        .from(accounts)
        .where(isNull(accounts.archivedAt))
        .orderBy(asc(accounts.createdAt), asc(accounts.name), asc(accounts.id))
        .all();
    } else {
      const account = fetchAccount(db, parsed.data.accountId);
      if (!account || account.archivedAt !== null) {
        return err('ACCOUNT_NOT_FOUND');
      }
      targetAccounts = [account];
    }

    const entriesRes = listSavingsEntries({ accountId: parsed.data.accountId }, db);
    if (!entriesRes.ok) {
      return entriesRes;
    }

    const perAccountTotals = new Map<string, { deposited: number; released: number }>();
    for (const acct of targetAccounts) {
      perAccountTotals.set(acct.id, { deposited: 0, released: 0 });
    }

    const perMonthTotals = new Map<string, { deposited: number; released: number }>();
    let totalDepositedPaise = 0;
    let totalReleasedPaise = 0;

    for (const entry of entriesRes.data) {
      const acctBucket = perAccountTotals.get(entry.accountId);
      let monthBucket = perMonthTotals.get(entry.monthKey);
      if (!monthBucket) {
        monthBucket = { deposited: 0, released: 0 };
        perMonthTotals.set(entry.monthKey, monthBucket);
      }

      if (entry.kind === 'DEPOSIT') {
        totalDepositedPaise = addPaise(totalDepositedPaise, entry.amountPaise);
        monthBucket.deposited = addPaise(monthBucket.deposited, entry.amountPaise);
        if (acctBucket) {
          acctBucket.deposited = addPaise(acctBucket.deposited, entry.amountPaise);
        }
      } else {
        totalReleasedPaise = addPaise(totalReleasedPaise, entry.amountPaise);
        monthBucket.released = addPaise(monthBucket.released, entry.amountPaise);
        if (acctBucket) {
          acctBucket.released = addPaise(acctBucket.released, entry.amountPaise);
        }
      }
    }

    let totalSavingsPaise = 0;
    const byAccount: AccountSavingsBreakdown[] = targetAccounts.map((acct) => {
      totalSavingsPaise = addPaise(totalSavingsPaise, acct.savingsPaise);
      const bucket = perAccountTotals.get(acct.id) ?? { deposited: 0, released: 0 };
      return {
        accountId: acct.id,
        accountName: acct.name,
        availablePaise: acct.balancePaise,
        savingsPaise: acct.savingsPaise,
        depositedPaise: bucket.deposited,
        releasedPaise: bucket.released,
      };
    });

    const byMonth: MonthlySavingsSummary[] = [...perMonthTotals.entries()]
      .sort(([a], [b]) => (a > b ? -1 : a < b ? 1 : 0))
      .map(([monthKey, bucket]) => ({
        monthKey,
        depositedPaise: bucket.deposited,
        releasedPaise: bucket.released,
        netPaise: bucket.deposited - bucket.released,
      }));

    return ok({
      totalSavingsPaise,
      totalDepositedPaise,
      totalReleasedPaise,
      byAccount,
      byMonth,
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Savings summary exceeds safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to calculate savings summary.');
  }
}

/**
 * Edits a savings entry (amount, note, and/or occurredAt) and updates its mirrored transaction
 * atomically while enforcing chronological non-negative balances on both main and savings ledgers.
 */
export function updateSavingsEntry(
  input: { id: string; amountPaise?: number; note?: string | null; occurredAt?: string },
  db: SpendlyDb = getDb(),
  options?: Pick<SavingsServiceOptions, 'now'>,
): Result<SavingsTransferResult> {
  const parsed = updateSavingsEntryInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    return db.transaction((tx) => {
      const existingEntry = tx
        .select()
        .from(savingsEntries)
        .where(and(eq(savingsEntries.id, parsed.data.id), isNull(savingsEntries.deletedAt)))
        .get();

      if (!existingEntry) {
        return err('SAVINGS_ENTRY_NOT_FOUND');
      }

      const mirroredTxn = tx
        .select()
        .from(transactions)
        .where(
          and(eq(transactions.id, existingEntry.transactionId), isNull(transactions.deletedAt)),
        )
        .get();

      if (!mirroredTxn) {
        return err('TXN_NOT_FOUND', 'Mirrored ledger transaction could not be found.');
      }

      const account = fetchAccount(tx, existingEntry.accountId);
      if (!account) {
        return err('ACCOUNT_NOT_FOUND');
      }
      if (account.archivedAt !== null) {
        return err('ACCOUNT_ARCHIVED');
      }

      const nextAmount = parsed.data.amountPaise ?? existingEntry.amountPaise;
      const nextNote = parsed.data.note !== undefined ? parsed.data.note : existingEntry.note;
      const nextOccurredAt = parsed.data.occurredAt ?? existingEntry.occurredAt;

      let nextMonthKey = existingEntry.monthKey;
      if (parsed.data.occurredAt !== undefined) {
        const monthRes = getLocalMonthKey(nextOccurredAt);
        if (!monthRes.ok) {
          return err('VALIDATION_ERROR', monthRes.error.message);
        }
        nextMonthKey = monthRes.data;
      }

      const updatedMainDelta: ChronologicalDelta = {
        id: mirroredTxn.id,
        occurredAt: nextOccurredAt,
        createdAt: mirroredTxn.createdAt,
        deltaPaise: mirroredTxn.kind === 'ADD' ? nextAmount : -nextAmount,
      };
      const updatedSavingsDelta: ChronologicalDelta = {
        id: existingEntry.id,
        occurredAt: nextOccurredAt,
        createdAt: existingEntry.createdAt,
        deltaPaise: existingEntry.kind === 'DEPOSIT' ? nextAmount : -nextAmount,
      };

      const mainDeltas = fetchActiveTransactionDeltas(tx, account.id).map((d) =>
        d.id === mirroredTxn.id ? updatedMainDelta : d,
      );
      const nextMainRes = validateMainBalance(account.openingBalancePaise, mainDeltas);
      if (!nextMainRes.ok) {
        return nextMainRes;
      }

      const savingsDeltas = fetchActiveSavingsDeltas(tx, account.id).map((d) =>
        d.id === existingEntry.id ? updatedSavingsDelta : d,
      );
      const nextSavingsRes = validateSavingsBalance(savingsDeltas);
      if (!nextSavingsRes.ok) {
        return nextSavingsRes;
      }

      tx.update(savingsEntries)
        .set({
          amountPaise: nextAmount,
          note: nextNote,
          occurredAt: nextOccurredAt,
          monthKey: nextMonthKey,
          updatedAt: nowIso,
        })
        .where(eq(savingsEntries.id, existingEntry.id))
        .run();

      tx.update(transactions)
        .set({
          amountPaise: nextAmount,
          occurredAt: nextOccurredAt,
          monthKey: nextMonthKey,
          updatedAt: nowIso,
        })
        .where(eq(transactions.id, mirroredTxn.id))
        .run();

      tx.update(accounts)
        .set({
          balancePaise: nextMainRes.data,
          savingsPaise: nextSavingsRes.data,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, account.id))
        .run();

      const updatedEntry = tx
        .select()
        .from(savingsEntries)
        .where(eq(savingsEntries.id, existingEntry.id))
        .get();
      const updatedTxn = tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, mirroredTxn.id))
        .get();

      if (!updatedEntry || !updatedTxn) {
        return err('DB_ERROR', 'Failed to read updated savings transfer records.');
      }

      return ok({
        entry: mapSavingsRow(updatedEntry),
        transaction: mapTransactionRow(updatedTxn),
        balancePaise: nextMainRes.data,
        savingsPaise: nextSavingsRes.data,
      });
    });
  } catch {
    return err('DB_ERROR', 'Unable to update savings entry.');
  }
}

/**
 * Soft-deletes a savings entry and its mirrored main-ledger transaction atomically,
 * verifying chronological non-negative invariants on both balances before committing.
 */
export function deleteSavingsEntry(
  input: { id: string },
  db: SpendlyDb = getDb(),
  options?: Pick<SavingsServiceOptions, 'now'>,
): Result<{ balancePaise: number; savingsPaise: number }> {
  const parsed = deleteSavingsEntryInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    return db.transaction((tx) => {
      const existingEntry = tx
        .select()
        .from(savingsEntries)
        .where(and(eq(savingsEntries.id, parsed.data.id), isNull(savingsEntries.deletedAt)))
        .get();

      if (!existingEntry) {
        return err('SAVINGS_ENTRY_NOT_FOUND');
      }

      const mirroredTxn = tx
        .select()
        .from(transactions)
        .where(
          and(eq(transactions.id, existingEntry.transactionId), isNull(transactions.deletedAt)),
        )
        .get();

      if (!mirroredTxn) {
        return err('TXN_NOT_FOUND', 'Mirrored ledger transaction could not be found.');
      }

      const account = fetchAccount(tx, existingEntry.accountId);
      if (!account) {
        return err('ACCOUNT_NOT_FOUND');
      }
      if (account.archivedAt !== null) {
        return err('ACCOUNT_ARCHIVED');
      }

      const remainingMain = fetchActiveTransactionDeltas(tx, account.id).filter(
        (d) => d.id !== mirroredTxn.id,
      );
      const nextMainRes = validateMainBalance(account.openingBalancePaise, remainingMain);
      if (!nextMainRes.ok) {
        return nextMainRes;
      }

      const remainingSavings = fetchActiveSavingsDeltas(tx, account.id).filter(
        (d) => d.id !== existingEntry.id,
      );
      const nextSavingsRes = validateSavingsBalance(remainingSavings);
      if (!nextSavingsRes.ok) {
        return nextSavingsRes;
      }

      tx.update(savingsEntries)
        .set({
          deletedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(savingsEntries.id, existingEntry.id))
        .run();

      tx.update(transactions)
        .set({
          deletedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(transactions.id, mirroredTxn.id))
        .run();

      tx.update(accounts)
        .set({
          balancePaise: nextMainRes.data,
          savingsPaise: nextSavingsRes.data,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, account.id))
        .run();

      return ok({
        balancePaise: nextMainRes.data,
        savingsPaise: nextSavingsRes.data,
      });
    });
  } catch {
    return err('DB_ERROR', 'Unable to delete savings entry.');
  }
}
