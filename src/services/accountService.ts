import { and, asc, eq, isNull } from 'drizzle-orm';
import { getDb, type SpendlyDb } from '@/db/client';
import { accounts, transactions } from '@/db/schema';
import { validateChronologicalBalances, type ChronologicalDelta } from '@/lib/balance';
import { nowUtcIso } from '@/lib/date';
import { generateUuid } from '@/lib/id';
import { err, ok } from '@/lib/result';
import {
  accountIdInputSchema,
  createAccountInputSchema,
  getAccountInputSchema,
  listAccountsInputSchema,
  updateAccountInputSchema,
  uuidSchema,
} from '@/lib/validators';
import type { Account, Result } from '@/types';

type AccountRow = typeof accounts.$inferSelect;

export interface AccountServiceOptions {
  id?: string;
  now?: Date;
}

function mapAccountRow(row: AccountRow): Account {
  return {
    id: row.id,
    name: row.name,
    openingBalancePaise: row.openingBalancePaise,
    balancePaise: row.balancePaise,
    savingsPaise: row.savingsPaise,
    currency: row.currency === 'INR' ? 'INR' : 'INR',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt ?? null,
  };
}

function firstZodMessage(issues: readonly { message: string }[]): string {
  return issues[0]?.message ?? 'Invalid input.';
}

/**
 * Creates a new virtual account with an opening balance in integer paise.
 */
export function createAccount(
  input: { name: string; openingBalancePaise: number },
  db: SpendlyDb = getDb(),
  options?: AccountServiceOptions,
): Result<Account> {
  const parsed = createAccountInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  let accountId: string;
  if (options?.id !== undefined) {
    const idCheck = uuidSchema.safeParse(options.id);
    if (!idCheck.success) {
      return err('VALIDATION_ERROR', firstZodMessage(idCheck.error.issues));
    }
    accountId = idCheck.data;
  } else {
    accountId = generateUuid();
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    const created = db.transaction((tx) => {
      tx.insert(accounts)
        .values({
          id: accountId,
          name: parsed.data.name,
          openingBalancePaise: parsed.data.openingBalancePaise,
          balancePaise: parsed.data.openingBalancePaise,
          savingsPaise: 0,
          currency: 'INR',
          createdAt: nowIso,
          updatedAt: nowIso,
          archivedAt: null,
        })
        .run();

      const row = tx.select().from(accounts).where(eq(accounts.id, accountId)).get();
      if (!row) {
        return err<Account>('DB_ERROR', 'Failed to read created account.');
      }
      return ok(mapAccountRow(row));
    });

    return created;
  } catch {
    return err('DB_ERROR', 'Unable to create account.');
  }
}

/**
 * Lists virtual accounts ordered by creation date and name.
 */
export function listAccounts(
  input?: { includeArchived?: boolean },
  db: SpendlyDb = getDb(),
): Result<Account[]> {
  const parsed = listAccountsInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    const query = db.select().from(accounts);
    const rows = parsed.data.includeArchived
      ? query.orderBy(asc(accounts.createdAt), asc(accounts.name), asc(accounts.id)).all()
      : query
          .where(isNull(accounts.archivedAt))
          .orderBy(asc(accounts.createdAt), asc(accounts.name), asc(accounts.id))
          .all();

    return ok(rows.map(mapAccountRow));
  } catch {
    return err('DB_ERROR', 'Unable to list accounts.');
  }
}

/**
 * Fetches a single virtual account by ID.
 */
export function getAccount(
  input: { accountId: string; includeArchived?: boolean },
  db: SpendlyDb = getDb(),
): Result<Account> {
  const parsed = getAccountInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  try {
    const row = txGetAccount(db, parsed.data.accountId);
    if (!row) {
      return err('ACCOUNT_NOT_FOUND');
    }
    if (row.archivedAt !== null && !parsed.data.includeArchived) {
      return err('ACCOUNT_NOT_FOUND');
    }
    return ok(mapAccountRow(row));
  } catch {
    return err('DB_ERROR', 'Unable to load account.');
  }
}

function txGetAccount(db: Pick<SpendlyDb, 'select'>, accountId: string): AccountRow | undefined {
  return db.select().from(accounts).where(eq(accounts.id, accountId)).get();
}

/**
 * Updates an active account's name and/or opening balance.
 * When openingBalancePaise changes, validates chronological running balances across
 * all non-deleted transactions and recalculates balancePaise atomically.
 */
export function updateAccount(
  input: { accountId: string; name?: string; openingBalancePaise?: number },
  db: SpendlyDb = getDb(),
  options?: Pick<AccountServiceOptions, 'now'>,
): Result<Account> {
  const parsed = updateAccountInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    return db.transaction((tx) => {
      const existing = txGetAccount(tx, parsed.data.accountId);
      if (!existing) {
        return err<Account>('ACCOUNT_NOT_FOUND');
      }
      if (existing.archivedAt !== null) {
        return err<Account>('ACCOUNT_ARCHIVED');
      }

      const nextName = parsed.data.name ?? existing.name;
      const nextOpening = parsed.data.openingBalancePaise ?? existing.openingBalancePaise;
      let nextBalance = existing.balancePaise;

      if (parsed.data.openingBalancePaise !== undefined) {
        const ledgerRows = tx
          .select({
            id: transactions.id,
            kind: transactions.kind,
            amountPaise: transactions.amountPaise,
            occurredAt: transactions.occurredAt,
            createdAt: transactions.createdAt,
          })
          .from(transactions)
          .where(and(eq(transactions.accountId, existing.id), isNull(transactions.deletedAt)))
          .all();

        const activeDeltas: ChronologicalDelta[] = ledgerRows.map((row) => ({
          id: row.id,
          occurredAt: row.occurredAt,
          createdAt: row.createdAt,
          deltaPaise: row.kind === 'ADD' ? row.amountPaise : -row.amountPaise,
        }));

        let chronological;
        try {
          chronological = validateChronologicalBalances(nextOpening, activeDeltas);
        } catch (error: unknown) {
          if (error instanceof RangeError) {
            return err<Account>('VALIDATION_ERROR', 'Updated balance exceeds safe integer limits.');
          }
          throw error;
        }

        if (!chronological.ok) {
          return err<Account>(
            'INSUFFICIENT_BALANCE',
            'Opening balance change would cause a negative historical balance.',
          );
        }

        nextBalance = chronological.finalBalancePaise;
      }

      tx.update(accounts)
        .set({
          name: nextName,
          openingBalancePaise: nextOpening,
          balancePaise: nextBalance,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, existing.id))
        .run();

      const updated = txGetAccount(tx, existing.id);
      if (!updated) {
        return err<Account>('DB_ERROR', 'Failed to read updated account.');
      }
      return ok(mapAccountRow(updated));
    });
  } catch {
    return err('DB_ERROR', 'Unable to update account.');
  }
}

/**
 * Archives an account while preserving all of its transactions and savings history.
 */
export function archiveAccount(
  input: { accountId: string },
  db: SpendlyDb = getDb(),
  options?: Pick<AccountServiceOptions, 'now'>,
): Result<Account> {
  const parsed = accountIdInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    return db.transaction((tx) => {
      const existing = txGetAccount(tx, parsed.data.accountId);
      if (!existing) {
        return err<Account>('ACCOUNT_NOT_FOUND');
      }
      if (existing.archivedAt !== null) {
        return ok(mapAccountRow(existing));
      }

      tx.update(accounts)
        .set({
          archivedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, existing.id))
        .run();

      const updated = txGetAccount(tx, existing.id);
      if (!updated) {
        return err<Account>('DB_ERROR', 'Failed to read archived account.');
      }
      return ok(mapAccountRow(updated));
    });
  } catch {
    return err('DB_ERROR', 'Unable to archive account.');
  }
}

/**
 * Restores an archived account to active status.
 */
export function unarchiveAccount(
  input: { accountId: string },
  db: SpendlyDb = getDb(),
  options?: Pick<AccountServiceOptions, 'now'>,
): Result<Account> {
  const parsed = accountIdInputSchema.safeParse(input);
  if (!parsed.success) {
    return err('VALIDATION_ERROR', firstZodMessage(parsed.error.issues));
  }

  const nowIso = nowUtcIso(options?.now);

  try {
    return db.transaction((tx) => {
      const existing = txGetAccount(tx, parsed.data.accountId);
      if (!existing) {
        return err<Account>('ACCOUNT_NOT_FOUND');
      }
      if (existing.archivedAt === null) {
        return ok(mapAccountRow(existing));
      }

      tx.update(accounts)
        .set({
          archivedAt: null,
          updatedAt: nowIso,
        })
        .where(eq(accounts.id, existing.id))
        .run();

      const updated = txGetAccount(tx, existing.id);
      if (!updated) {
        return err<Account>('DB_ERROR', 'Failed to read unarchived account.');
      }
      return ok(mapAccountRow(updated));
    });
  } catch {
    return err('DB_ERROR', 'Unable to unarchive account.');
  }
}
