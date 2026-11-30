import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb, type SpendlyDb } from '@/db/client';
import { accounts, transactions } from '@/db/schema';
import { validateChronologicalBalances, type ChronologicalDelta } from '@/lib/balance';
import { getLocalMonthKey, nowUtcIso } from '@/lib/date';
import { generateUuid } from '@/lib/id';
import { addPaise } from '@/lib/money';
import { err, ok } from '@/lib/result';
import {
  createTransactionInputSchema,
  deleteTransactionInputSchema,
  listByMonthInputSchema,
  listRecentInputSchema,
  updateTransactionInputSchema,
  uuidSchema,
} from '@/lib/validators';
import type { Result, Transaction, TransactionKind } from '@/types';

type TransactionRow = typeof transactions.$inferSelect;
type AccountRow = typeof accounts.$inferSelect;
type DbOrTx = Pick<SpendlyDb, 'select' | 'insert' | 'update'>;

export interface TransactionServiceOptions {
  id?: string;
  now?: Date;
}

export interface MonthLedgerTotals {
  /** Total of ADD column (includes MANUAL + SAVINGS_RELEASE). */
  addedPaise: number;
  /** Total of WITHDRAW column (includes MANUAL + SAVINGS_TRANSFER). */
  withdrawnPaise: number;
  /** Ordinary income only (ADD where source = MANUAL). */
  incomePaise: number;
  /** Ordinary expenses only (WITHDRAW where source = MANUAL). */
  expensePaise: number;
  /** Transfers out to savings (WITHDRAW where source = SAVINGS_TRANSFER). */
  savedPaise: number;
  /** Releases back from savings (ADD where source = SAVINGS_RELEASE). */
  releasedPaise: number;
}

export interface MonthLedgerResult {
  withdrawals: Transaction[];
  additions: Transaction[];
  totals: MonthLedgerTotals;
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

function fetchAccount(db: DbOrTx, accountId: string): AccountRow | undefined {
  return db.select().from(accounts).where(eq(accounts.id, accountId)).get();
}

function fetchActiveTransactionRowsForAccount(db: DbOrTx, accountId: string): ChronologicalDelta[] {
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

function validateCandidateAccountBalance(
  openingBalancePaise: number,
  deltas: readonly ChronologicalDelta[],
): Result<number> {
  try {
    const check = validateChronologicalBalances(openingBalancePaise, deltas);
    if (!check.ok) {
      return err(
        'INSUFFICIENT_BALANCE',
        'Operation would cause a negative balance in account history.',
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

function createManualTransaction(
  kind: TransactionKind,
  input: { accountId: string; amountPaise: number; reason: string; occurredAt?: string },
  db: SpendlyDb,
  options?: TransactionServiceOptions,
): Result<{ transaction: Transaction; balancePaise: number }> {
  const parsed = createTransactionInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  let txnId: string;
  if (options?.id !== undefined) {
    const idCheck = uuidSchema.safeParse(options.id);
    if (!idCheck.success) {
      return err('VALIDATION_ERROR', firstZodMessage(idCheck.error.issues));
    }
    txnId = idCheck.data;
  } else {
    txnId = generateUuid();
  }

  const nowIso = nowUtcIso(options?.now);
  const occurredAt = parsed.data.occurredAt ?? nowIso;
  const monthKeyResult = getLocalMonthKey(occurredAt);
  if (!monthKeyResult.ok) {
    return err('VALIDATION_ERROR', monthKeyResult.error.message);
  }
  const monthKey = monthKeyResult.data;

  try {
    return db.transaction((tx) => {
      const account = fetchAccount(tx, parsed.data.accountId);
      if (!account) {
        return err('ACCOUNT_NOT_FOUND');
      }
      if (account.archivedAt !== null) {
        return err('ACCOUNT_ARCHIVED');
      }

      const existingDeltas = fetchActiveTransactionRowsForAccount(tx, account.id);
      const nextDelta: ChronologicalDelta = {
        id: txnId,
        occurredAt,
        createdAt: nowIso,
        deltaPaise: kind === 'ADD' ? parsed.data.amountPaise : -parsed.data.amountPaise,
      };

      const balanceResult = validateCandidateAccountBalance(account.openingBalancePaise, [
        ...existingDeltas,
        nextDelta,
      ]);
      if (!balanceResult.ok) {
        return balanceResult;
      }

      tx.insert(transactions)
        .values({
          id: txnId,
          accountId: account.id,
          kind,
          source: 'MANUAL',
          amountPaise: parsed.data.amountPaise,
          reason: parsed.data.reason,
          occurredAt,
          monthKey,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        })
        .run();

      tx.update(accounts)
        .set({
          balancePaise: balanceResult.data,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, account.id))
        .run();

      const inserted = tx.select().from(transactions).where(eq(transactions.id, txnId)).get();
      if (!inserted) {
        return err('DB_ERROR', 'Failed to read created transaction.');
      }

      return ok({
        transaction: mapTransactionRow(inserted),
        balancePaise: balanceResult.data,
      });
    });
  } catch {
    return err('DB_ERROR', 'Unable to record transaction.');
  }
}

/**
 * Records a manual money addition (ADD) and updates the account balance atomically.
 */
export function addMoney(
  input: { accountId: string; amountPaise: number; reason: string; occurredAt?: string },
  db: SpendlyDb = getDb(),
  options?: TransactionServiceOptions,
): Result<{ transaction: Transaction; balancePaise: number }> {
  return createManualTransaction('ADD', input, db, options);
}

/**
 * Records a manual withdrawal (WITHDRAW) after chronological non-negative validation.
 */
export function withdrawMoney(
  input: { accountId: string; amountPaise: number; reason: string; occurredAt?: string },
  db: SpendlyDb = getDb(),
  options?: TransactionServiceOptions,
): Result<{ transaction: Transaction; balancePaise: number }> {
  return createManualTransaction('WITHDRAW', input, db, options);
}

/**
 * Lists non-deleted transactions for a given local monthKey across one active account
 * or all active accounts ('ALL'), split into withdrawals and additions.
 */
export function listByMonth(
  input: { accountId?: string; monthKey: string },
  db: SpendlyDb = getDb(),
): Result<MonthLedgerResult> {
  const parsed = listByMonthInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    let rows: TransactionRow[];

    if (parsed.data.accountId === 'ALL') {
      const joined = db
        .select({ txn: transactions })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            eq(transactions.monthKey, parsed.data.monthKey),
            isNull(transactions.deletedAt),
            isNull(accounts.archivedAt),
          ),
        )
        .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt), desc(transactions.id))
        .all();

      rows = joined.map((r) => r.txn);
    } else {
      const account = fetchAccount(db, parsed.data.accountId);
      if (!account || account.archivedAt !== null) {
        return err('ACCOUNT_NOT_FOUND');
      }

      rows = db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.accountId, account.id),
            eq(transactions.monthKey, parsed.data.monthKey),
            isNull(transactions.deletedAt),
          ),
        )
        .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt), desc(transactions.id))
        .all();
    }

    const withdrawals: Transaction[] = [];
    const additions: Transaction[] = [];

    let addedPaise = 0;
    let withdrawnPaise = 0;
    let incomePaise = 0;
    let expensePaise = 0;
    let savedPaise = 0;
    let releasedPaise = 0;

    for (const row of rows) {
      const mapped = mapTransactionRow(row);
      if (mapped.kind === 'ADD') {
        additions.push(mapped);
        addedPaise = addPaise(addedPaise, mapped.amountPaise);
        if (mapped.source === 'MANUAL') {
          incomePaise = addPaise(incomePaise, mapped.amountPaise);
        } else if (mapped.source === 'SAVINGS_RELEASE') {
          releasedPaise = addPaise(releasedPaise, mapped.amountPaise);
        }
      } else {
        withdrawals.push(mapped);
        withdrawnPaise = addPaise(withdrawnPaise, mapped.amountPaise);
        if (mapped.source === 'MANUAL') {
          expensePaise = addPaise(expensePaise, mapped.amountPaise);
        } else if (mapped.source === 'SAVINGS_TRANSFER') {
          savedPaise = addPaise(savedPaise, mapped.amountPaise);
        }
      }
    }

    return ok({
      withdrawals,
      additions,
      totals: {
        addedPaise,
        withdrawnPaise,
        incomePaise,
        expensePaise,
        savedPaise,
        releasedPaise,
      },
    });
  } catch (error: unknown) {
    if (error instanceof RangeError) {
      return err('VALIDATION_ERROR', 'Monthly total exceeds safe integer limits.');
    }
    return err('DB_ERROR', 'Unable to list monthly transactions.');
  }
}

/**
 * Lists the most recent non-deleted transactions across all active accounts or a single active account.
 */
export function listRecent(
  input?: { accountId?: string; limit?: number },
  db: SpendlyDb = getDb(),
): Result<Transaction[]> {
  const parsed = listRecentInputSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    if (parsed.data.accountId === 'ALL') {
      const joined = db
        .select({ txn: transactions })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(and(isNull(transactions.deletedAt), isNull(accounts.archivedAt)))
        .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt), desc(transactions.id))
        .limit(parsed.data.limit)
        .all();

      return ok(joined.map((r) => mapTransactionRow(r.txn)));
    }

    const account = fetchAccount(db, parsed.data.accountId);
    if (!account || account.archivedAt !== null) {
      return err('ACCOUNT_NOT_FOUND');
    }

    const rows = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.accountId, account.id), isNull(transactions.deletedAt)))
      .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt), desc(transactions.id))
      .limit(parsed.data.limit)
      .all();

    return ok(rows.map(mapTransactionRow));
  } catch {
    return err('DB_ERROR', 'Unable to list recent transactions.');
  }
}

/**
 * Edits a manual transaction's account, amount, reason, and/or occurredAt timestamp.
 * Preserves transaction ID and createdAt, recalculates local monthKey when occurredAt changes,
 * and enforces chronological non-negative balance invariants on affected account(s).
 */
export function updateTransaction(
  input: {
    id: string;
    accountId?: string;
    amountPaise?: number;
    reason?: string;
    occurredAt?: string;
  },
  db: SpendlyDb = getDb(),
  options?: Pick<TransactionServiceOptions, 'now'>,
): Result<{ transaction: Transaction; balancePaise: number }> {
  const parsed = updateTransactionInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    return db.transaction((tx) => {
      const existing = tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, parsed.data.id), isNull(transactions.deletedAt)))
        .get();

      if (!existing) {
        return err('TXN_NOT_FOUND');
      }
      if (existing.source !== 'MANUAL') {
        return err('SAVINGS_LINKED');
      }

      const sourceAccount = fetchAccount(tx, existing.accountId);
      if (!sourceAccount) {
        return err('ACCOUNT_NOT_FOUND');
      }
      if (sourceAccount.archivedAt !== null) {
        return err('ACCOUNT_ARCHIVED');
      }

      const targetAccountId = parsed.data.accountId ?? existing.accountId;
      const isMovingAccount = targetAccountId !== existing.accountId;

      const targetAccount = isMovingAccount ? fetchAccount(tx, targetAccountId) : sourceAccount;
      if (!targetAccount) {
        return err('ACCOUNT_NOT_FOUND');
      }
      if (targetAccount.archivedAt !== null) {
        return err('ACCOUNT_ARCHIVED');
      }

      const nextAmount = parsed.data.amountPaise ?? existing.amountPaise;
      const nextReason = parsed.data.reason ?? existing.reason;
      const nextOccurredAt = parsed.data.occurredAt ?? existing.occurredAt;

      let nextMonthKey = existing.monthKey;
      if (parsed.data.occurredAt !== undefined) {
        const monthKeyResult = getLocalMonthKey(nextOccurredAt);
        if (!monthKeyResult.ok) {
          return err('VALIDATION_ERROR', monthKeyResult.error.message);
        }
        nextMonthKey = monthKeyResult.data;
      }

      const updatedDelta: ChronologicalDelta = {
        id: existing.id,
        occurredAt: nextOccurredAt,
        createdAt: existing.createdAt,
        deltaPaise: existing.kind === 'ADD' ? nextAmount : -nextAmount,
      };

      if (!isMovingAccount) {
        const sourceDeltas = fetchActiveTransactionRowsForAccount(tx, sourceAccount.id).map((d) =>
          d.id === existing.id ? updatedDelta : d,
        );

        const nextBalance = validateCandidateAccountBalance(
          sourceAccount.openingBalancePaise,
          sourceDeltas,
        );
        if (!nextBalance.ok) {
          return nextBalance;
        }

        tx.update(transactions)
          .set({
            amountPaise: nextAmount,
            reason: nextReason,
            occurredAt: nextOccurredAt,
            monthKey: nextMonthKey,
            updatedAt: nowIso,
          })
          .where(eq(transactions.id, existing.id))
          .run();

        tx.update(accounts)
          .set({
            balancePaise: nextBalance.data,
            updatedAt: nowIso,
          })
          .where(eq(accounts.id, sourceAccount.id))
          .run();

        const updatedRow = tx
          .select()
          .from(transactions)
          .where(eq(transactions.id, existing.id))
          .get();
        if (!updatedRow) {
          return err('DB_ERROR', 'Failed to read updated transaction.');
        }

        return ok({
          transaction: mapTransactionRow(updatedRow),
          balancePaise: nextBalance.data,
        });
      }

      // Moving transaction from sourceAccount to targetAccount: validate BOTH chronologically.
      const sourceRemaining = fetchActiveTransactionRowsForAccount(tx, sourceAccount.id).filter(
        (d) => d.id !== existing.id,
      );
      const sourceBalance = validateCandidateAccountBalance(
        sourceAccount.openingBalancePaise,
        sourceRemaining,
      );
      if (!sourceBalance.ok) {
        return sourceBalance;
      }

      const targetWithMoved = [
        ...fetchActiveTransactionRowsForAccount(tx, targetAccount.id),
        updatedDelta,
      ];
      const targetBalance = validateCandidateAccountBalance(
        targetAccount.openingBalancePaise,
        targetWithMoved,
      );
      if (!targetBalance.ok) {
        return targetBalance;
      }

      tx.update(transactions)
        .set({
          accountId: targetAccount.id,
          amountPaise: nextAmount,
          reason: nextReason,
          occurredAt: nextOccurredAt,
          monthKey: nextMonthKey,
          updatedAt: nowIso,
        })
        .where(eq(transactions.id, existing.id))
        .run();

      tx.update(accounts)
        .set({
          balancePaise: sourceBalance.data,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, sourceAccount.id))
        .run();

      tx.update(accounts)
        .set({
          balancePaise: targetBalance.data,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, targetAccount.id))
        .run();

      const updatedRow = tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, existing.id))
        .get();
      if (!updatedRow) {
        return err('DB_ERROR', 'Failed to read updated transaction.');
      }

      return ok({
        transaction: mapTransactionRow(updatedRow),
        balancePaise: targetBalance.data,
      });
    });
  } catch {
    return err('DB_ERROR', 'Unable to update transaction.');
  }
}

/**
 * Soft-deletes a manual transaction and recalculates the account balance atomically.
 * Rejects deletion if removing the entry would cause a negative balance later in history.
 */
export function deleteTransaction(
  input: { id: string },
  db: SpendlyDb = getDb(),
  options?: Pick<TransactionServiceOptions, 'now'>,
): Result<{ balancePaise: number }> {
  const parsed = deleteTransactionInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    return db.transaction((tx) => {
      const existing = tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, parsed.data.id), isNull(transactions.deletedAt)))
        .get();

      if (!existing) {
        return err('TXN_NOT_FOUND');
      }
      if (existing.source !== 'MANUAL') {
        return err('SAVINGS_LINKED');
      }

      const account = fetchAccount(tx, existing.accountId);
      if (!account) {
        return err('ACCOUNT_NOT_FOUND');
      }
      if (account.archivedAt !== null) {
        return err('ACCOUNT_ARCHIVED');
      }

      const remaining = fetchActiveTransactionRowsForAccount(tx, account.id).filter(
        (d) => d.id !== existing.id,
      );
      const nextBalance = validateCandidateAccountBalance(account.openingBalancePaise, remaining);
      if (!nextBalance.ok) {
        return nextBalance;
      }

      tx.update(transactions)
        .set({
          deletedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(transactions.id, existing.id))
        .run();

      tx.update(accounts)
        .set({
          balancePaise: nextBalance.data,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, account.id))
        .run();

      return ok({ balancePaise: nextBalance.data });
    });
  } catch {
    return err('DB_ERROR', 'Unable to delete transaction.');
  }
}
