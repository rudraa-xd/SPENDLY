import { desc, sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    openingBalancePaise: integer('opening_balance_paise').notNull(),
    balancePaise: integer('balance_paise').notNull(),
    savingsPaise: integer('savings_paise').notNull().default(0),
    currency: text('currency').notNull().default('INR'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    archivedAt: text('archived_at'),
  },
  (table) => [
    check('chk_accounts_opening_non_neg', sql`${table.openingBalancePaise} >= 0`),
    check('chk_accounts_balance_non_neg', sql`${table.balancePaise} >= 0`),
    check('chk_accounts_savings_non_neg', sql`${table.savingsPaise} >= 0`),
    check('chk_accounts_currency_inr', sql`${table.currency} = 'INR'`),
  ],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    kind: text('kind', { enum: ['ADD', 'WITHDRAW'] }).notNull(),
    source: text('source', {
      enum: ['MANUAL', 'SAVINGS_TRANSFER', 'SAVINGS_RELEASE'],
    })
      .notNull()
      .default('MANUAL'),
    amountPaise: integer('amount_paise').notNull(),
    reason: text('reason').notNull(),
    occurredAt: text('occurred_at').notNull(),
    monthKey: text('month_key').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_txn_account_month').on(table.accountId, table.monthKey, desc(table.occurredAt)),
    index('idx_txn_month_occurred').on(table.monthKey, desc(table.occurredAt)),
    index('idx_txn_account_kind').on(table.accountId, table.kind, table.source),
    check('chk_txn_amount_pos', sql`${table.amountPaise} > 0`),
    check('chk_txn_kind', sql`${table.kind} IN ('ADD', 'WITHDRAW')`),
    check(
      'chk_txn_source',
      sql`${table.source} IN ('MANUAL', 'SAVINGS_TRANSFER', 'SAVINGS_RELEASE')`,
    ),
  ],
);

export const savingsEntries = sqliteTable(
  'savings_entries',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    kind: text('kind', { enum: ['DEPOSIT', 'RELEASE'] }).notNull(),
    amountPaise: integer('amount_paise').notNull(),
    note: text('note'),
    // Single-direction UNIQUE NOT NULL FK eliminates circular FKs (D5).
    transactionId: text('transaction_id')
      .notNull()
      .unique()
      .references(() => transactions.id),
    occurredAt: text('occurred_at').notNull(),
    monthKey: text('month_key').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_sav_account_month').on(table.accountId, table.monthKey, desc(table.occurredAt)),
    index('idx_sav_month_occurred').on(table.monthKey, desc(table.occurredAt)),
    check('chk_sav_amount_pos', sql`${table.amountPaise} > 0`),
    check('chk_sav_kind', sql`${table.kind} IN ('DEPOSIT', 'RELEASE')`),
  ],
);

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const schema = {
  accounts,
  transactions,
  savingsEntries,
  appSettings,
};

export type SpendlySchema = typeof schema;
