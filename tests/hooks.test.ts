import { loadAccountDetailSnapshot } from '@/hooks/useAccountDetail';
import { loadAccountsSnapshot } from '@/hooks/useAccounts';
import { loadDashboardSnapshot } from '@/hooks/useDashboard';
import { loadMonthLedgerSnapshot } from '@/hooks/useMonthEntries';
import { loadReportSnapshot } from '@/hooks/useReports';
import { loadSavingsSnapshot } from '@/hooks/useSavings';
import { archiveAccount, createAccount } from '@/services/accountService';
import { releaseToMain, saveFromMain } from '@/services/savingsService';
import { addMoney, withdrawMoney } from '@/services/transactionService';
import { createMigratedTestDb, type TestDatabaseHandle } from './helpers/testDb';

const ACCT_A = '11111111-1111-4111-8111-111111111111';
const ACCT_B = '22222222-2222-4222-8222-222222222222';

describe('UI hook data loaders (real SQLite integration)', () => {
  let handle: TestDatabaseHandle;

  beforeEach(async () => {
    handle = await createMigratedTestDb();
  });

  afterEach(() => {
    handle.close();
  });

  it('loads empty dashboard and accounts state cleanly when no accounts exist', () => {
    const dash = loadDashboardSnapshot('2026-11', handle.db);
    expect(dash).toEqual({
      ok: true,
      data: {
        accounts: [],
        accountNames: {},
        totalAvailablePaise: 0,
        totalSavingsPaise: 0,
        totalTrackedPaise: 0,
        monthAddedPaise: 0,
        monthWithdrawnPaise: 0,
        recentTransactions: [],
      },
    });

    const accts = loadAccountsSnapshot(false, handle.db);
    expect(accts.ok && accts.data.accounts).toEqual([]);
  });

  it('aggregates multi-account dashboard totals, recent transactions, and monthly ledger scope', () => {
    createAccount({ name: 'SBI', openingBalancePaise: 100000 }, handle.db, { id: ACCT_A });
    createAccount({ name: 'Cash', openingBalancePaise: 50000 }, handle.db, { id: ACCT_B });

    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 25000,
        reason: 'Salary',
        occurredAt: '2026-11-10T10:00:00.000Z',
      },
      handle.db,
    );
    withdrawMoney(
      {
        accountId: ACCT_B,
        amountPaise: 10000,
        reason: 'Lunch',
        occurredAt: '2026-11-12T10:00:00.000Z',
      },
      handle.db,
    );

    const dash = loadDashboardSnapshot('2026-11', handle.db);
    expect(dash.ok).toBe(true);
    if (dash.ok) {
      expect(dash.data.totalAvailablePaise).toBe(165000);
      expect(dash.data.totalSavingsPaise).toBe(0);
      expect(dash.data.totalTrackedPaise).toBe(165000);
      expect(dash.data.monthAddedPaise).toBe(25000);
      expect(dash.data.monthWithdrawnPaise).toBe(10000);
      expect(dash.data.recentTransactions).toHaveLength(2);
      expect(dash.data.accountNames[ACCT_A]).toBe('SBI');
      expect(dash.data.accountNames[ACCT_B]).toBe('Cash');
    }

    const ledgerAll = loadMonthLedgerSnapshot('ALL', '2026-11', handle.db);
    expect(ledgerAll.ok).toBe(true);
    if (ledgerAll.ok) {
      expect(ledgerAll.data.ledger.totals.addedPaise).toBe(25000);
      expect(ledgerAll.data.ledger.totals.withdrawnPaise).toBe(10000);
    }

    const ledgerSingle = loadMonthLedgerSnapshot(ACCT_B, '2026-11', handle.db);
    expect(ledgerSingle.ok).toBe(true);
    if (ledgerSingle.ok) {
      expect(ledgerSingle.data.ledger.additions).toHaveLength(0);
      expect(ledgerSingle.data.ledger.withdrawals).toHaveLength(1);
    }
  });

  it('excludes archived accounts from active dashboard totals while retaining detail access', () => {
    createAccount({ name: 'SBI', openingBalancePaise: 100000 }, handle.db, { id: ACCT_A });
    createAccount({ name: 'Old Wallet', openingBalancePaise: 40000 }, handle.db, { id: ACCT_B });
    addMoney(
      {
        accountId: ACCT_B,
        amountPaise: 5000,
        reason: 'Refund',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );

    archiveAccount({ accountId: ACCT_B }, handle.db);

    const acctsWithArchived = loadAccountsSnapshot(true, handle.db);
    expect(acctsWithArchived.ok).toBe(true);
    if (acctsWithArchived.ok) {
      expect(acctsWithArchived.data.accounts).toHaveLength(2);
      expect(acctsWithArchived.data.activeAccounts).toHaveLength(1);
      expect(acctsWithArchived.data.totalAvailablePaise).toBe(100000);
    }

    // Stale selected account scope falls back safely to ALL in monthly ledger loader.
    const ledgerFallback = loadMonthLedgerSnapshot(ACCT_B, '2026-11', handle.db);
    expect(ledgerFallback.ok).toBe(true);
    if (ledgerFallback.ok) {
      expect(ledgerFallback.data.ledger.additions).toHaveLength(0);
    }

    const archivedDetail = loadAccountDetailSnapshot(ACCT_B, handle.db);
    expect(archivedDetail.ok).toBe(true);
    if (archivedDetail.ok) {
      expect(archivedDetail.data.account.archivedAt).not.toBeNull();
      expect(archivedDetail.data.transactions).toEqual([]);
    }
  });

  it('loads savings snapshot and preserves dashboard invariance across deposits and releases', () => {
    createAccount({ name: 'SBI', openingBalancePaise: 100000 }, handle.db, { id: ACCT_A });
    createAccount({ name: 'Cash', openingBalancePaise: 50000 }, handle.db, { id: ACCT_B });

    addMoney(
      {
        accountId: ACCT_A,
        amountPaise: 20000,
        reason: 'Bonus',
        occurredAt: '2026-11-05T10:00:00.000Z',
      },
      handle.db,
    );
    saveFromMain(
      {
        accountId: ACCT_A,
        amountPaise: 45000,
        note: 'Emergency',
        occurredAt: '2026-11-06T10:00:00.000Z',
      },
      handle.db,
    );
    releaseToMain(
      {
        accountId: ACCT_A,
        amountPaise: 10000,
        note: 'Partial',
        occurredAt: '2026-11-07T10:00:00.000Z',
      },
      handle.db,
    );

    const dash = loadDashboardSnapshot('2026-11', handle.db);
    expect(dash.ok).toBe(true);
    if (dash.ok) {
      expect(dash.data.totalAvailablePaise).toBe(135000);
      expect(dash.data.totalSavingsPaise).toBe(35000);
      expect(dash.data.totalTrackedPaise).toBe(170000);
      // Savings deposit/release must not inflate ordinary income/expenses on Dashboard.
      expect(dash.data.monthAddedPaise).toBe(20000);
      expect(dash.data.monthWithdrawnPaise).toBe(0);
    }

    const savingsAll = loadSavingsSnapshot('ALL', undefined, handle.db);
    expect(savingsAll.ok).toBe(true);
    if (savingsAll.ok) {
      expect(savingsAll.data.summary.totalSavingsPaise).toBe(35000);
      expect(savingsAll.data.summary.totalDepositedPaise).toBe(45000);
      expect(savingsAll.data.summary.totalReleasedPaise).toBe(10000);
      expect(savingsAll.data.entries).toHaveLength(2);
    }

    const savingsAcctB = loadSavingsSnapshot(ACCT_B, undefined, handle.db);
    expect(savingsAcctB.ok).toBe(true);
    if (savingsAcctB.ok) {
      expect(savingsAcctB.data.summary.totalSavingsPaise).toBe(0);
      expect(savingsAcctB.data.entries).toEqual([]);
    }

    // Report loader agrees with Dashboard in Month mode and supports Year / All-Time scopes.
    const monthReport = loadReportSnapshot(
      {
        periodMode: 'month',
        accountScope: 'ALL',
        monthKey: '2026-11',
        year: '2026',
        includeArchived: false,
      },
      handle.db,
    );
    expect(monthReport.ok).toBe(true);
    if (monthReport.ok && dash.ok) {
      expect(monthReport.data.incomePaise).toBe(dash.data.monthAddedPaise);
      expect(monthReport.data.expensePaise).toBe(dash.data.monthWithdrawnPaise);
      expect(monthReport.data.netCashFlowPaise).toBe(20000);
      expect(monthReport.data.savedPaise).toBe(45000);
      expect(monthReport.data.releasedPaise).toBe(10000);
      expect(monthReport.data.trendSeries).toHaveLength(6);
    }

    const yearReport = loadReportSnapshot(
      {
        periodMode: 'year',
        accountScope: ACCT_A,
        monthKey: '2026-11',
        year: '2026',
        includeArchived: false,
      },
      handle.db,
    );
    expect(yearReport.ok).toBe(true);
    if (yearReport.ok) {
      expect(yearReport.data.trendSeries).toHaveLength(12);
      expect(yearReport.data.accountBreakdown).toHaveLength(1);
    }

    // Stale selected account falls back safely to ALL in report loader.
    archiveAccount({ accountId: ACCT_B }, handle.db);
    const allReportActive = loadReportSnapshot(
      {
        periodMode: 'all',
        accountScope: ACCT_B,
        monthKey: '2026-11',
        year: '2026',
        includeArchived: false,
      },
      handle.db,
    );
    expect(allReportActive.ok).toBe(true);
    if (allReportActive.ok) {
      expect(allReportActive.data.effectiveScope).toBe('ALL');
      expect(allReportActive.data.accountBreakdown).toHaveLength(1);
    }
  });
});
