# DATABASE — SQLite via Drizzle ORM

- **Database file:** `spendly.db` (stored in Android private app sandbox).
- **Required connection pragmas (executed on DB open in `src/db/client.ts`):**
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA journal_mode = WAL;`
- **Conventions:**
  - IDs: UUID v4 `TEXT`
  - Monetary fields: `INTEGER` paise (`₹1 = 100 paise`). Never `REAL` or floats.
  - Timestamps (`occurred_at`, `created_at`, `updated_at`, `deleted_at`, `archived_at`): ISO-8601 UTC `TEXT`
  - `month_key`: `TEXT` formatted `'YYYY-MM'` in the device's local timezone (recomputed whenever `occurred_at` changes)

## Tables

### `accounts`

| Column                  | Type      | Constraints / Notes                                   |
| ----------------------- | --------- | ----------------------------------------------------- |
| `id`                    | `TEXT`    | Primary key (UUID v4)                                 |
| `name`                  | `TEXT`    | `NOT NULL` (1–60 chars trimmed)                       |
| `opening_balance_paise` | `INTEGER` | `NOT NULL`, `>= 0`                                    |
| `balance_paise`         | `INTEGER` | `NOT NULL`, `>= 0` (cached main balance)              |
| `savings_paise`         | `INTEGER` | `NOT NULL DEFAULT 0`, `>= 0` (cached savings balance) |
| `currency`              | `TEXT`    | `NOT NULL DEFAULT 'INR'`                              |
| `created_at`            | `TEXT`    | `NOT NULL`                                            |
| `updated_at`            | `TEXT`    | `NOT NULL`                                            |
| `archived_at`           | `TEXT`    | `NULL` (non-null = archived; history preserved)       |

### `transactions` (main ledger)

| Column         | Type      | Constraints / Notes                                                                    |
| -------------- | --------- | -------------------------------------------------------------------------------------- |
| `id`           | `TEXT`    | Primary key (UUID v4)                                                                  |
| `account_id`   | `TEXT`    | `NOT NULL`, FK → `accounts.id`                                                         |
| `kind`         | `TEXT`    | `NOT NULL`: `'ADD'` \| `'WITHDRAW'`                                                    |
| `source`       | `TEXT`    | `NOT NULL DEFAULT 'MANUAL'`: `'MANUAL'` \| `'SAVINGS_TRANSFER'` \| `'SAVINGS_RELEASE'` |
| `amount_paise` | `INTEGER` | `NOT NULL`, `> 0`                                                                      |
| `reason`       | `TEXT`    | `NOT NULL` (1–120 chars; e.g. `"Withdraw to Savings"`, `"Released from Savings"`)      |
| `occurred_at`  | `TEXT`    | `NOT NULL` (ISO-8601 UTC)                                                              |
| `month_key`    | `TEXT`    | `NOT NULL` (`'YYYY-MM'` local timezone)                                                |
| `created_at`   | `TEXT`    | `NOT NULL`                                                                             |
| `updated_at`   | `TEXT`    | `NOT NULL`                                                                             |
| `deleted_at`   | `TEXT`    | `NULL` (soft delete)                                                                   |

### `savings_entries` (separate savings ledger)

| Column           | Type      | Constraints / Notes                       |
| ---------------- | --------- | ----------------------------------------- |
| `id`             | `TEXT`    | Primary key (UUID v4)                     |
| `account_id`     | `TEXT`    | `NOT NULL`, FK → `accounts.id`            |
| `kind`           | `TEXT`    | `NOT NULL`: `'DEPOSIT'` \| `'RELEASE'`    |
| `amount_paise`   | `INTEGER` | `NOT NULL`, `> 0`                         |
| `note`           | `TEXT`    | `NULL` (optional, max 120 chars)          |
| `transaction_id` | `TEXT`    | `NOT NULL UNIQUE`, FK → `transactions.id` |
| `occurred_at`    | `TEXT`    | `NOT NULL` (ISO-8601 UTC)                 |
| `month_key`      | `TEXT`    | `NOT NULL` (`'YYYY-MM'` local timezone)   |
| `created_at`     | `TEXT`    | `NOT NULL`                                |
| `updated_at`     | `TEXT`    | `NOT NULL`                                |
| `deleted_at`     | `TEXT`    | `NULL` (soft delete)                      |

> **Single-direction FK design (D5):** Only `savings_entries.transaction_id` references `transactions.id` (`UNIQUE NOT NULL`). There is no circular foreign key on `transactions`. Service-layer atomic transactions create, update, and soft-delete the mirrored pair together.

### `app_settings`

| Column  | Type   | Constraints / Notes                                              |
| ------- | ------ | ---------------------------------------------------------------- |
| `key`   | `TEXT` | Primary key (`'lock_enabled'`, `'theme'`, `'active_account_id'`) |
| `value` | `TEXT` | `NOT NULL`                                                       |

## Relationships

```mermaid
erDiagram
  ACCOUNTS ||--o{ TRANSACTIONS : owns
  ACCOUNTS ||--o{ SAVINGS_ENTRIES : owns
  TRANSACTIONS ||--o| SAVINGS_ENTRIES : mirrors

  ACCOUNTS {
    text id PK
    text name
    int opening_balance_paise
    int balance_paise
    int savings_paise
    text currency
    text created_at
    text updated_at
    text archived_at
  }
  TRANSACTIONS {
    text id PK
    text account_id FK
    text kind
    text source
    int amount_paise
    text reason
    text occurred_at
    text month_key
    text created_at
    text updated_at
    text deleted_at
  }
  SAVINGS_ENTRIES {
    text id PK
    text account_id FK
    text kind
    int amount_paise
    text note
    text transaction_id FK
    text occurred_at
    text month_key
    text created_at
    text updated_at
    text deleted_at
  }
  APP_SETTINGS {
    text key PK
    text value
  }
```

## Indexes

- `idx_txn_account_month` ON `transactions(account_id, month_key, occurred_at DESC)`
- `idx_txn_month_occurred` ON `transactions(month_key, occurred_at DESC)` (supports All Accounts ledger & recent transactions)
- `idx_txn_account_kind` ON `transactions(account_id, kind, source)`
- `idx_sav_account_month` ON `savings_entries(account_id, month_key, occurred_at DESC)`
- `idx_sav_month_occurred` ON `savings_entries(month_key, occurred_at DESC)`

## Financial & Chronological Invariants

1. **Final Balance Equations (per account, non-deleted rows):**
   - `balance_paise == opening_balance_paise + Σ(ADD) − Σ(WITHDRAW)`
   - `savings_paise == Σ(DEPOSIT) − Σ(RELEASE)`
2. **Chronological Running-Balance Invariant (D7):**
   - Ordering all non-deleted transactions for an account by `(occurred_at ASC, created_at ASC, id ASC)`, starting from `opening_balance_paise`, the running main balance must remain `>= 0` after **every** transaction (not just at the end).
   - Ordering all non-deleted savings entries for an account by `(occurred_at ASC, created_at ASC, id ASC)`, starting from `0`, the running savings balance must remain `>= 0` after **every** entry.
   - Any backdated insert, historical edit, deletion, or opening-balance edit that causes any intermediate or final balance `< 0` is rejected inside the transaction.
3. **1:1 Mirror Invariant:**
   - Every non-deleted `transactions` row with `source IN ('SAVINGS_TRANSFER', 'SAVINGS_RELEASE')` has exactly one non-deleted `savings_entries` row pointing to it via `transaction_id`, with matching `account_id`, `amount_paise`, `occurred_at`, and `month_key`.
4. **History Preservation on Archiving:**
   - Archiving an account (`archived_at != NULL`) hides it from new entry pickers and active-account balances, while preserving its `transactions` and `savings_entries` intact for historical and all-time reporting.
