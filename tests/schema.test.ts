import { getTableName } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import defaultMigrations from '@/db/migrations/migrations';
import { accounts, appSettings, savingsEntries, schema, transactions } from '@/db/schema';

describe('Drizzle SQLite schema & migration bundle', () => {
  it('defines all four expected tables with snake_case DB column names', () => {
    expect(Object.keys(schema)).toEqual([
      'accounts',
      'transactions',
      'savingsEntries',
      'appSettings',
    ]);
    expect(getTableName(accounts)).toBe('accounts');
    expect(getTableName(transactions)).toBe('transactions');
    expect(getTableName(savingsEntries)).toBe('savings_entries');
    expect(getTableName(appSettings)).toBe('app_settings');

    const acctCfg = getTableConfig(accounts);
    expect(acctCfg.columns.map((c) => c.name)).toEqual([
      'id',
      'name',
      'opening_balance_paise',
      'balance_paise',
      'savings_paise',
      'currency',
      'created_at',
      'updated_at',
      'archived_at',
    ]);

    const txnCfg = getTableConfig(transactions);
    expect(txnCfg.columns.map((c) => c.name)).toEqual([
      'id',
      'account_id',
      'kind',
      'source',
      'amount_paise',
      'reason',
      'occurred_at',
      'month_key',
      'created_at',
      'updated_at',
      'deleted_at',
    ]);
    expect(txnCfg.indexes.map((i) => i.config.name)).toEqual([
      'idx_txn_account_month',
      'idx_txn_month_occurred',
      'idx_txn_account_kind',
    ]);

    const savCfg = getTableConfig(savingsEntries);
    expect(savCfg.columns.map((c) => c.name)).toEqual([
      'id',
      'account_id',
      'kind',
      'amount_paise',
      'note',
      'transaction_id',
      'occurred_at',
      'month_key',
      'created_at',
      'updated_at',
      'deleted_at',
    ]);
    expect(savCfg.indexes.map((i) => i.config.name)).toEqual([
      'idx_sav_account_month',
      'idx_sav_month_occurred',
    ]);
  });

  it('enforces single-direction FK (no circular FK between transactions and savings_entries)', () => {
    const txnCfg = getTableConfig(transactions);
    const savCfg = getTableConfig(savingsEntries);

    const txnFkTargets = txnCfg.foreignKeys.map((fk) => getTableName(fk.reference().foreignTable));
    expect(txnFkTargets).toEqual(['accounts']);

    const savFkTargets = savCfg.foreignKeys.map((fk) => getTableName(fk.reference().foreignTable));
    expect(savFkTargets).toEqual(['accounts', 'transactions']);
  });

  it('bundles non-empty SQL migration via inline-import with all tables and constraints', () => {
    expect(defaultMigrations.journal.entries.length).toBeGreaterThanOrEqual(1);
    const firstTag = defaultMigrations.journal.entries[0]?.tag;
    expect(firstTag).toBeDefined();

    const m0000 = defaultMigrations.migrations['m0000'];
    expect(typeof m0000).toBe('string');
    expect(m0000).toContain('CREATE TABLE `accounts`');
    expect(m0000).toContain('CREATE TABLE `transactions`');
    expect(m0000).toContain('CREATE TABLE `savings_entries`');
    expect(m0000).toContain('CREATE TABLE `app_settings`');
    expect(m0000).toContain('savings_entries_transaction_id_unique');
    expect(m0000).toContain('chk_accounts_balance_non_neg');
    expect(m0000).toContain('chk_txn_amount_pos');
    expect(m0000).toContain('chk_sav_amount_pos');
  });
});
