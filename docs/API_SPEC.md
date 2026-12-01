# API_SPEC — Internal Service Layer API (MVP)

No HTTP or backend server exists in the MVP (D2). Every endpoint documented here is a TypeScript function under `src/services/` invoked by hooks or screens.

## Common Types & Conventions

```ts
type Result<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string } };
```

- All monetary inputs and outputs are **integer paise** (`number`, safe integer).
- All inputs are validated with Zod before any DB access.
- All balance-mutating operations execute inside `db.transaction`.

### Error Codes

| Code                      | Meaning                                                                                                                             |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`        | Zod validation failed (non-positive amount, invalid date/monthKey, empty name/reason, etc.)                                         |
| `ACCOUNT_NOT_FOUND`       | Account does not exist (or is archived when an active account is required)                                                          |
| `ACCOUNT_ARCHIVED`        | Mutating transactions/savings on an archived account is blocked unless unarchived                                                   |
| `TXN_NOT_FOUND`           | Transaction does not exist or is soft-deleted                                                                                       |
| `SAVINGS_ENTRY_NOT_FOUND` | Savings entry does not exist or is soft-deleted                                                                                     |
| `INSUFFICIENT_BALANCE`    | Operation would cause current or intermediate chronological main balance `< 0`                                                      |
| `INSUFFICIENT_SAVINGS`    | Operation would cause current or intermediate chronological savings balance `< 0`                                                   |
| `SAVINGS_LINKED`          | Attempted to edit/delete a `SAVINGS_TRANSFER` or `SAVINGS_RELEASE` transaction via `transactionService` instead of `savingsService` |
| `BACKUP_INVALID`          | Backup JSON failed schema, version, FK, or invariant validation                                                                     |
| `DB_ERROR`                | Unexpected SQLite error                                                                                                             |

---

## `accountService`

| Function           | Input                                        | Output (`Result<T>`) | Notes / Errors                                                                                                                                                                                                                                                       |
| ------------------ | -------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createAccount`    | `{ name, openingBalancePaise }`              | `Account`            | `openingBalancePaise >= 0`. Sets `balancePaise = openingBalancePaise`, `savingsPaise = 0`.                                                                                                                                                                           |
| `listAccounts`     | `{ includeArchived?: boolean }`              | `Account[]`          | Defaults `includeArchived = false`.                                                                                                                                                                                                                                  |
| `getAccount`       | `{ accountId, includeArchived?: boolean }`   | `Account`            | `ACCOUNT_NOT_FOUND`.                                                                                                                                                                                                                                                 |
| `updateAccount`    | `{ accountId, name?, openingBalancePaise? }` | `Account`            | Rejects archived accounts (`ACCOUNT_ARCHIVED`). If `openingBalancePaise` changes, runs full chronological running-balance check across non-deleted transactions and updates `balancePaise`; rejects with `INSUFFICIENT_BALANCE` if any historical point drops `< 0`. |
| `archiveAccount`   | `{ accountId }`                              | `Account`            | Sets `archivedAt`. Never deletes transactions or savings history.                                                                                                                                                                                                    |
| `unarchiveAccount` | `{ accountId }`                              | `Account`            | Clears `archivedAt`.                                                                                                                                                                                                                                                 |

---

## `transactionService`

| Function            | Input                                                    | Output (`Result<T>`)                                                                                                       | Notes / Errors                                                                                                                                                                |
| ------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addMoney`          | `{ accountId, amountPaise, reason, occurredAt? }`        | `{ transaction, balancePaise }`                                                                                            | Creates `ADD` (`source = 'MANUAL'`), computes local `monthKey`, validates chronological balances.                                                                             |
| `withdrawMoney`     | `{ accountId, amountPaise, reason, occurredAt? }`        | `{ transaction, balancePaise }`                                                                                            | Creates `WITHDRAW` (`source = 'MANUAL'`), checks chronological running balance `>= 0` (supports backdated entries safely).                                                    |
| `listByMonth`       | `{ accountId?: string \| 'ALL', monthKey }`              | `{ withdrawals, additions, totals: { addedPaise, withdrawnPaise, incomePaise, expensePaise, savedPaise, releasedPaise } }` | Supports single active account or `'ALL'` active accounts. `addedPaise`/`withdrawnPaise` reflect ledger columns, while `incomePaise`/`expensePaise` count `MANUAL` rows only. |
| `listRecent`        | `{ accountId?: string \| 'ALL', limit?: number }`        | `Txn[]`                                                                                                                    | Ordered `occurred_at DESC, created_at DESC, id DESC`.                                                                                                                         |
| `updateTransaction` | `{ id, accountId?, amountPaise?, reason?, occurredAt? }` | `{ transaction, balancePaise }`                                                                                            | Rejects savings-linked txns (`SAVINGS_LINKED`). Recomputes local `monthKey` if `occurredAt` changes. Validates full chronological running balance on affected account(s).     |
| `deleteTransaction` | `{ id }`                                                 | `{ balancePaise }`                                                                                                         | Soft-deletes (`deletedAt`). Rejects savings-linked txns (`SAVINGS_LINKED`). Validates chronological running balance after removal (`INSUFFICIENT_BALANCE`).                   |

---

## `savingsService`

| Function             | Input                                            | Output (`Result<T>`)                                                                                                     | Notes / Errors                                                                                                                                                                           |
| -------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `saveFromMain`       | `{ accountId, amountPaise, note?, occurredAt? }` | `{ entry, transaction, balancePaise, savingsPaise }`                                                                     | Atomically inserts `WITHDRAW` (`source = 'SAVINGS_TRANSFER'`, reason `"Withdraw to Savings"`) + `savings_entries` (`DEPOSIT`). Validates chronological main & savings balances.          |
| `releaseToMain`      | `{ accountId, amountPaise, note?, occurredAt? }` | `{ entry, transaction, balancePaise, savingsPaise }`                                                                     | Atomically inserts `ADD` (`source = 'SAVINGS_RELEASE'`, reason `"Released from Savings"`) + `savings_entries` (`RELEASE`). Validates chronological main & savings balances.              |
| `getSavingsSummary`  | `{ accountId?: string \| 'ALL' }`                | `{ totalSavingsPaise, totalDepositedPaise, totalReleasedPaise, byAccount: AccountSavings[], byMonth: MonthlySavings[] }` | Aggregates across all active accounts when `'ALL'` or omitted.                                                                                                                           |
| `listSavingsEntries` | `{ accountId?: string \| 'ALL', monthKey? }`     | `SavingsEntry[]`                                                                                                         | Ordered `occurred_at DESC, created_at DESC`.                                                                                                                                             |
| `updateSavingsEntry` | `{ id, amountPaise?, note?, occurredAt? }`       | `{ entry, transaction, balancePaise, savingsPaise }`                                                                     | Atomically updates `savings_entries` and mirrored `transactions` row, recomputes `monthKey` if `occurredAt` changes, validates chronological running balances on both main and savings.  |
| `deleteSavingsEntry` | `{ id }`                                         | `{ balancePaise, savingsPaise }`                                                                                         | Atomically soft-deletes both `savings_entries` and its mirrored `transactions` row; validates chronological main and savings balances (`INSUFFICIENT_BALANCE` / `INSUFFICIENT_SAVINGS`). |

---

## `reportService`

Strict non-double-counting rules (D13):

- `incomePaise` = `SUM(amount_paise)` where `kind = 'ADD' AND source = 'MANUAL'`
- `expensePaise` = `SUM(amount_paise)` where `kind = 'WITHDRAW' AND source = 'MANUAL'`
- `savedPaise` = `SUM(amount_paise)` where `kind = 'WITHDRAW' AND source = 'SAVINGS_TRANSFER'`
- `releasedPaise` = `SUM(amount_paise)` where `kind = 'ADD' AND source = 'SAVINGS_RELEASE'`

| Function              | Input                                                        | Output (`Result<T>`)                                                                                                                                                    | Notes                                                                                                            |
| --------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `getDashboardSummary` | `{ monthKey }`                                               | `{ totalAvailablePaise, totalSavingsPaise, totalTrackedPaise, monthIncomePaise, monthExpensePaise, monthSavedPaise, monthReleasedPaise, recentTransactions, accounts }` | `totalTrackedPaise = totalAvailablePaise + totalSavingsPaise` across active accounts.                            |
| `getMonthSummary`     | `{ accountId?: string \| 'ALL', monthKey }`                  | `{ incomePaise, expensePaise, savedPaise, releasedPaise, endBalancePaise, endSavingsPaise }`                                                                            | `endBalancePaise` and `endSavingsPaise` computed cumulatively through `monthKey`.                                |
| `getMonthlyTotals`    | `{ accountId?: string \| 'ALL', fromMonthKey, toMonthKey }`  | `Array<{ monthKey, incomePaise, expensePaise, netCashFlowPaise, savedPaise, releasedPaise, endBalancePaise, endSavingsPaise }>`                                         | Month-by-month breakdown.                                                                                        |
| `getYearReport`       | `{ accountId?: string \| 'ALL', year, includeArchived? }`    | `{ totalIncomePaise, totalExpensePaise, netCashFlowPaise, totalSavedPaise, totalReleasedPaise, monthlySeries, accountBreakdown }`                                       | Full calendar-year (`YYYY-01`..`YYYY-12`) summary, 12-month series, and account breakdown.                       |
| `getAllTimeSummary`   | `{ accountId?: string \| 'ALL', includeArchived?: boolean }` | `{ totalIncomePaise, totalExpensePaise, totalSavedPaise, totalReleasedPaise, activeBalancePaise, activeSavingsPaise, activeTrackedPaise, accountBreakdown }`            | Preserves historical totals for archived accounts when `includeArchived` is true (default for all-time reports). |

---

## `backupService`

| Function            | Input                          | Output (`Result<T>`)                                                 | Notes / Errors                                                                                                                                                                                           |
| ------------------- | ------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exportBackup`      | `{}`                           | `{ fileUri }`                                                        | Exports schema `version`, `accounts`, `transactions`, `savings_entries`, and non-sensitive UI settings (`theme`, `active_account_id`). **Never exports `lock_enabled` or any security keys.**            |
| `importBackup`      | `{ fileUri, mode: 'replace' }` | `{ accountsImported, transactionsImported, savingsEntriesImported }` | Validates JSON with Zod, verifies 1:1 savings mirrors and chronological invariants inside a single rollback-safe DB transaction, then calls `recomputeBalances`. Rejects on mismatch (`BACKUP_INVALID`). |
| `recomputeBalances` | `{ accountId? }`               | `{ fixedAccounts: number }`                                          | Recomputes `balance_paise` and `savings_paise` from ledger rows inside a DB transaction.                                                                                                                 |
