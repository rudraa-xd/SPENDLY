> **[ARCHIVED HISTORICAL REFERENCE — DO NOT USE AS SOURCE OF TRUTH]**
> This file was the initial pre-initialization planning draft (created under the former working name *Khata*).
> It has been superseded by [BRAIN.md](../../BRAIN.md) and the finalized specifications in [docs/](../).

---

Working name: **Khata** (ledger). Rename it anywhere later. Stack choice: **React Native (Expo) + TypeScript + local SQLite**. Your app is offline and personal first, so there is no server to run, and the same codebase ships to the Play Store later.

One thing to know up front: with no backend in the MVP, API_SPEC.md documents the **internal service-layer API** (the functions your screens call). A REST layer is only reserved for Phase 3.

---

### BRAIN.md

markdown

```markdown
# BRAIN.md — Read this FIRST before any task

## Project Snapshot
- Khata: personal budget app. User manually creates virtual bank accounts, logs Add-On (green) / Withdraw (red) entries per month, main balance auto-updates, plus a separate Savings pot. All amounts in INR.
- Stack: React Native (Expo, Expo Router) + TypeScript + expo-sqlite + Drizzle ORM + Zustand + Zod. Offline-only, no backend in MVP.
- Status: PLANNING (no code yet). Last updated: 2026-11-29.

## Core Decisions Log
| # | Date | Decision | Reasoning |
|---|------|----------|-----------|
| D1 | 2026-11-29 | React Native + Expo (managed) | One codebase, Play Store path, uses existing JS/React skills |
| D2 | 2026-11-29 | Local-first SQLite (expo-sqlite), no server | Personal use, no bank linking, zero hosting cost, works offline |
| D3 | 2026-11-29 | Drizzle ORM + SQL migrations | Typed queries, `useLiveQuery` auto-refreshes UI |
| D4 | 2026-11-29 | Money stored as INTEGER paise | Avoids float errors; ₹1 = 100 paise |
| D5 | 2026-11-29 | Savings = separate table `savings_entries`, each linked to a `transactions` row | Matches "separate file" need; main-side shows "withdraw to savings" |
| D6 | 2026-11-29 | Cached balances on `accounts` (balance_paise, savings_paise) updated inside one DB transaction | Fast home screen; recomputable from ledger |
| D7 | 2026-11-29 | No negative main balance (withdraw blocked if > balance) | Mirrors real account; simple rule |
| D8 | 2026-11-29 | Soft delete (`deleted_at`), delete reverses balance | Keeps audit history |
| D9 | 2026-11-29 | Month grouping via stored `month_key` ('YYYY-MM', device local time) | Fast monthly queries via index |
| D10 | 2026-11-29 | No login in MVP; optional device PIN/biometric lock | Single user, local data |
| D11 | 2026-11-29 | State: Drizzle live queries + Zustand (UI only). No Redux/TanStack | Minimal deps |
| D12 | 2026-11-29 | Backup = JSON export/import via share sheet | Only data-loss protection without cloud |
| D13 | 2026-11-29 | Cloud sync (Supabase) deferred to Phase 3 | Don't build before needed |

## File Map
- `app/` — Expo Router screens (routes = files)
- `src/db/` — Drizzle schema, client, migrations
- `src/services/` — ALL business logic; screens never touch DB directly
- `src/lib/` — money, date, validators, backup helpers
- `src/components/` — reusable UI
- `src/hooks/` — live-query hooks
- `src/store/` — Zustand UI state
- `docs/` — PRD, ARCHITECTURE, DATABASE, API_SPEC, FOLDER_STRUCTURE, SECURITY, ROADMAP
- `BRAIN.md` — this file (root)

## Conventions
- TypeScript strict. No `any`.
- Files: components `PascalCase.tsx`; others `camelCase.ts`; routes `kebab-case.tsx`.
- DB columns `snake_case`; TS fields `camelCase` (Drizzle maps).
- Money: integer paise everywhere in code/DB; convert only in `lib/money.ts` (`toPaise`, `formatINR`).
- Dates: `occurred_at` ISO UTC string; `month_key` local 'YYYY-MM'.
- IDs: UUID v4 text.
- Colors: Add-On = green, Withdraw = red, Savings = blue/gold.
- Services return `Result<T>` = `{ ok: true, data } | { ok: false, error: { code, message } }`. Never throw to UI.
- All writes that touch balances run inside `db.transaction`.
- Validate every service input with Zod (`lib/validators.ts`).

## Data Model Summary
- accounts: id, name, opening_balance_paise, balance_paise, savings_paise, currency, created_at, archived_at
- transactions: id, account_id, kind(ADD|WITHDRAW), source(MANUAL|SAVINGS_TRANSFER|SAVINGS_RELEASE), amount_paise, reason, occurred_at, month_key, savings_entry_id?, deleted_at
- savings_entries: id, account_id, kind(DEPOSIT|RELEASE), amount_paise, note, transaction_id, occurred_at, month_key, deleted_at
- app_settings: key, value (lock enabled, theme)
- Invariant: balance_paise = opening + Σ ADD − Σ WITHDRAW (non-deleted); savings_paise = Σ DEPOSIT − Σ RELEASE.

## API Summary (internal services; see API_SPEC.md)
- accountService: createAccount, listAccounts, getAccount, renameAccount, archiveAccount
- transactionService: addMoney, withdrawMoney, listByMonth, updateTransaction, deleteTransaction
- savingsService: saveFromMain, releaseToMain, getSavingsSummary, listSavingsEntries, deleteSavingsEntry
- reportService: getMonthSummary, getMonthlyTotals, getAllTimeSummary
- backupService: exportBackup, importBackup, recomputeBalances
- REST (Phase 3 only): reserved, not built.

## Active Features
- 📋 Create virtual account with opening balance
- 📋 Home: main balance + month list (Withdraw | Add On columns)
- 📋 Add On / Withdraw with amount + reason
- 📋 Save to savings from home; "withdraw to savings" row in list
- 📋 Savings screen (separate): total, history, release to main
- 📋 History/reports: totals by month, all-time spend/add/save
- 📋 Edit/delete entries, JSON backup/restore, PIN/biometric lock
- 📋 (v2) categories, multiple savings goals, charts, CSV export
- 🚧 none  ✅ none

## Rules for AI Assistants
1. Read this file first before any task.
2. Never change stack/decisions without asking; cite decision IDs (D1–D13) instead of re-explaining.
3. Update this file (log, features, file map) after every significant change.
4. Keep responses minimal; give code/steps, not essays.
5. Business logic only in `src/services/`; keep schema ↔ API ↔ folders consistent with docs/.
6. Never use floats for money.
7. If a doc and this file conflict, ask the user, then fix both.
```

---

### PRD.md

markdown

```markdown
# PRD — Khata

## Problem
Tracking where money goes is tedious; bank apps show transactions but not *my* reasons, and linking real accounts feels risky. I want a private, manual, simple ledger that always shows my current balance and what I did this month.

## Target Users
- Now: me and my friends/family (personal use).
- Later: students and young earners in India who want a no-login, private budget tracker (GitHub / Play Store).

## MVP Features
1. Create virtual account (name + current real balance in ₹).
2. Home screen: main balance; two side-by-side columns for the current month, Withdraw (red) | Add On (green).
3. Add On / Withdraw buttons → enter amount + reason/where. Balance updates instantly.
4. Save to Savings from home (e.g. ₹1000 of ₹5000). Appears in Withdraw column as "Withdraw to savings".
5. Separate Savings screen: total saved, history, release back to main.
6. History: pick any month; see totals; all-time totals (spent, added, saved).
7. Edit / delete entry (balance reversed correctly).
8. JSON backup / restore.
9. Optional app lock (PIN/biometric).

## v2
- Categories + per-category monthly totals, charts.
- Multiple accounts switcher polish, multiple savings goals with targets.
- CSV export, monthly budget limits + alerts, recurring entries.

## v3
- Optional cloud backup/sync (Supabase), multi-device.
- Play Store release.

## User Stories
- As a user, I create account "SBI" with ₹12,500 so my starting balance matches my real bank.
- As a user, I tap Withdraw, enter 250 and "Lunch" so I know where money went.
- As a user, I tap Add On, enter 5000 and "Pocket money".
- As a user, I tap Save, enter 1000, and the 1000 moves to savings, shown as a withdraw entry.
- As a user, I open Savings months later to see my total and every deposit.
- As a user, I view last month's totals to compare spending.
- As a user, I fix a wrong entry and the balance corrects itself.
- As a user, I back up my data before changing phones.

## Success Metrics
- Logging an entry takes under 10 seconds (≤3 taps + typing).
- Balance always equals ledger recompute (0 mismatches in tests).
- Works fully offline; cold start under 2 s.
- Personal: used daily for 30 days. Public: 100 installs, rating ≥ 4.0.

## Non-Goals (MVP)
Bank linking, UPI/SMS parsing, multi-currency, user accounts/login, bill reminders.
```

---

### ARCHITECTURE.md

markdown

````markdown
# ARCHITECTURE

## Pattern: Local-first, layered mobile app
UI (screens) → Services (business rules) → DB (SQLite via Drizzle). No network.

### Why / trade-offs
| Option | Verdict | Reason |
|---|---|---|
| Local-first RN + SQLite | ✅ Chosen | Private, offline, free, fastest to build |
| RN + Node/Postgres backend | ❌ | Hosting, auth, security overhead with no MVP benefit |
| Firebase/Supabase from day 1 | ❌ | Login + sync not needed yet; add in Phase 3 |
| Flutter | ❌ | Would mean learning Dart; JS/TS already known |
| Pure web PWA | ❌ | Play Store route weaker; storage less reliable |
Trade-off accepted: data lives on device → backup feature (D12) is mandatory.

## Component Diagram
```mermaid
flowchart TD
  subgraph UI[app/ - Expo Router screens]
    Home[Home]
    Savings[Savings]
    History[History]
    Settings[Settings]
    Entry[Entry Modal]
  end
  subgraph Logic[src/services]
    AS[accountService]
    TS[transactionService]
    SS[savingsService]
    RS[reportService]
    BS[backupService]
  end
  subgraph Data[src/db]
    ORM[Drizzle ORM]
    DB[(SQLite khata.db)]
  end
  Lock[expo-local-authentication + SecureStore]
  Share[expo-sharing / document-picker]
  Home --> TS & SS & AS
  Entry --> TS
  Savings --> SS
  History --> RS
  Settings --> BS & Lock
  BS --> Share
  AS & TS & SS & RS & BS --> ORM --> DB
```

## Tech Stack
| Layer | Choice | Why |
|---|---|---|
| Framework | React Native + Expo SDK (latest stable) | Fast setup, EAS build for Play Store |
| Language | TypeScript (strict) | Catches money/type bugs early |
| Navigation | Expo Router | File-based, simple |
| DB | expo-sqlite | Native, transactional, offline |
| ORM | Drizzle ORM + drizzle-kit | Typed, migrations, live queries |
| Validation | Zod | One schema for input + types |
| UI state | Zustand | Tiny; selected account/month only |
| Dates | date-fns | Month math |
| IDs | expo-crypto `randomUUID` | No extra dep |
| Security | expo-local-authentication, expo-secure-store | PIN/biometric lock |
| Backup | expo-file-system, expo-sharing, expo-document-picker | JSON export/import |
| Testing | Jest + jest-expo | Test services/balance invariants |
| Build/Release | EAS Build | APK/AAB generation |

## Third-Party Services
- MVP: **none** (no APIs, no analytics, no crash reporting).
- Phase 3 (optional): Supabase (Auth + Postgres) for sync; Sentry for crashes.
````

---

### DATABASE.md

markdown

````markdown
# DATABASE (SQLite via Drizzle)

Conventions: ids = UUID text; money = INTEGER paise; timestamps = ISO-8601 UTC text; `month_key` = 'YYYY-MM' (device local).

## Tables

### accounts
| Field | Type | Notes |
|---|---|---|
| id | TEXT PK | uuid |
| name | TEXT NOT NULL | e.g. "SBI" |
| opening_balance_paise | INTEGER NOT NULL | ≥ 0 |
| balance_paise | INTEGER NOT NULL | cached main balance |
| savings_paise | INTEGER NOT NULL DEFAULT 0 | cached savings total |
| currency | TEXT NOT NULL DEFAULT 'INR' | |
| created_at | TEXT NOT NULL | |
| archived_at | TEXT NULL | |

### transactions (main ledger)
| Field | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| account_id | TEXT FK → accounts.id | |
| kind | TEXT NOT NULL | 'ADD' \| 'WITHDRAW' |
| source | TEXT NOT NULL DEFAULT 'MANUAL' | 'MANUAL' \| 'SAVINGS_TRANSFER' \| 'SAVINGS_RELEASE' |
| amount_paise | INTEGER NOT NULL | > 0 |
| reason | TEXT NOT NULL | max 120 chars |
| occurred_at | TEXT NOT NULL | |
| month_key | TEXT NOT NULL | |
| savings_entry_id | TEXT NULL FK → savings_entries.id | set when source ≠ MANUAL |
| created_at | TEXT NOT NULL | |
| updated_at | TEXT NOT NULL | |
| deleted_at | TEXT NULL | soft delete |

### savings_entries (separate savings ledger)
| Field | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| account_id | TEXT FK → accounts.id | |
| kind | TEXT NOT NULL | 'DEPOSIT' \| 'RELEASE' |
| amount_paise | INTEGER NOT NULL | > 0 |
| note | TEXT NULL | max 120 chars |
| transaction_id | TEXT NOT NULL FK → transactions.id | mirror row in main ledger |
| occurred_at | TEXT NOT NULL | |
| month_key | TEXT NOT NULL | |
| created_at | TEXT NOT NULL | |
| deleted_at | TEXT NULL | |

### app_settings
| Field | Type | Notes |
|---|---|---|
| key | TEXT PK | 'lock_enabled', 'theme', 'active_account_id' |
| value | TEXT NOT NULL | |

(Circular FK between transactions and savings_entries: insert transaction first with `savings_entry_id` NULL, insert savings entry, then update transaction, all inside one DB transaction.)

## Relationships
```mermaid
erDiagram
  ACCOUNTS ||--o{ TRANSACTIONS : has
  ACCOUNTS ||--o{ SAVINGS_ENTRIES : has
  SAVINGS_ENTRIES ||--|| TRANSACTIONS : mirrors
  ACCOUNTS {
    text id PK
    text name
    int opening_balance_paise
    int balance_paise
    int savings_paise
    text currency
    text created_at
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
    text savings_entry_id FK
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
    text deleted_at
  }
  APP_SETTINGS {
    text key PK
    text value
  }
```

## Indexes
- `idx_txn_account_month` ON transactions(account_id, month_key, occurred_at DESC)
- `idx_txn_account_kind` ON transactions(account_id, kind)
- `idx_sav_account_month` ON savings_entries(account_id, month_key, occurred_at DESC)
- `idx_txn_savings_entry` ON transactions(savings_entry_id)

## Invariants (tested)
- balance_paise = opening + Σ(ADD) − Σ(WITHDRAW), non-deleted rows.
- savings_paise = Σ(DEPOSIT) − Σ(RELEASE), non-deleted rows.
- balance_paise ≥ 0 and savings_paise ≥ 0 always.
- Every non-MANUAL transaction has exactly one savings_entry.

## Key Queries
- Month list: `WHERE account_id=? AND month_key=? AND deleted_at IS NULL ORDER BY occurred_at DESC`, split by `kind` into the two columns.
- Month totals: `SUM(amount_paise) GROUP BY kind` for that month.
- All-time spending excludes `source = 'SAVINGS_TRANSFER'` (shown separately as "saved").
````

---

### API_SPEC.md

markdown

````markdown
# API_SPEC — Internal Service API (MVP)

No HTTP in MVP (D2). Each "endpoint" is a TypeScript service function called by screens.
All return `Result<T>`:
```ts
type Result<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string } };
```
Auth: none (device lock only, see SECURITY.md). Amounts: input in paise (UI converts from rupees).

## Error Codes
| Code | Meaning |
|---|---|
| VALIDATION_ERROR | Zod check failed (amount ≤ 0, empty reason, etc.) |
| ACCOUNT_NOT_FOUND | Unknown or archived account |
| TXN_NOT_FOUND | Unknown or deleted transaction |
| SAVINGS_ENTRY_NOT_FOUND | Unknown or deleted savings entry |
| INSUFFICIENT_BALANCE | Withdraw/save exceeds main balance |
| INSUFFICIENT_SAVINGS | Release exceeds savings |
| SAVINGS_LINKED | Tried to edit/delete a savings-linked txn directly |
| BACKUP_INVALID | Import file malformed or wrong version |
| DB_ERROR | Unexpected database failure |

## accountService
| Function | Request | Response |
|---|---|---|
| createAccount | `{ name: "SBI", openingBalancePaise: 1250000 }` | `Account` |
| listAccounts | `{}` | `Account[]` |
| getAccount | `{ accountId }` | `Account` |
| renameAccount | `{ accountId, name }` | `Account` |
| archiveAccount | `{ accountId }` | `{ archivedAt }` |

Account: `{ id, name, openingBalancePaise, balancePaise, savingsPaise, currency, createdAt }`

## transactionService
| Function | Request | Response | Errors |
|---|---|---|---|
| addMoney | `{ accountId, amountPaise: 500000, reason: "Pocket money", occurredAt? }` | `{ transaction, balancePaise }` | VALIDATION_ERROR, ACCOUNT_NOT_FOUND |
| withdrawMoney | `{ accountId, amountPaise: 25000, reason: "Lunch", occurredAt? }` | `{ transaction, balancePaise }` | + INSUFFICIENT_BALANCE |
| listByMonth | `{ accountId, monthKey: "2026-11" }` | `{ withdrawals: Txn[], additions: Txn[], totals: { addedPaise, withdrawnPaise } }` | ACCOUNT_NOT_FOUND |
| updateTransaction | `{ id, amountPaise?, reason?, occurredAt? }` | `{ transaction, balancePaise }` | TXN_NOT_FOUND, SAVINGS_LINKED, INSUFFICIENT_BALANCE |
| deleteTransaction | `{ id }` | `{ balancePaise }` | TXN_NOT_FOUND, SAVINGS_LINKED, INSUFFICIENT_BALANCE |

Txn: `{ id, accountId, kind, source, amountPaise, reason, occurredAt, monthKey }`

## savingsService
| Function | Request | Response | Errors |
|---|---|---|---|
| saveFromMain | `{ accountId, amountPaise: 100000, note? }` | `{ entry, transaction, balancePaise, savingsPaise }` | INSUFFICIENT_BALANCE |
| releaseToMain | `{ accountId, amountPaise, note? }` | `{ entry, transaction, balancePaise, savingsPaise }` | INSUFFICIENT_SAVINGS |
| getSavingsSummary | `{ accountId }` | `{ savingsPaise, totalDepositedPaise, totalReleasedPaise, byMonth: [{ monthKey, netPaise }] }` | ACCOUNT_NOT_FOUND |
| listSavingsEntries | `{ accountId, monthKey? }` | `SavingsEntry[]` | — |
| deleteSavingsEntry | `{ id }` | `{ balancePaise, savingsPaise }` | SAVINGS_ENTRY_NOT_FOUND, INSUFFICIENT_BALANCE, INSUFFICIENT_SAVINGS |

Behavior:
- `saveFromMain` writes a WITHDRAW txn (source SAVINGS_TRANSFER, reason "Withdraw to savings") + DEPOSIT entry, balance −, savings +.
- `releaseToMain` writes an ADD txn (source SAVINGS_RELEASE, reason "Released from savings") + RELEASE entry.

## reportService
| Function | Request | Response |
|---|---|---|
| getMonthSummary | `{ accountId, monthKey }` | `{ addedPaise, spentPaise, savedPaise, releasedPaise, endBalancePaise }` |
| getMonthlyTotals | `{ accountId, fromMonthKey, toMonthKey }` | `[{ monthKey, addedPaise, spentPaise, savedPaise }]` |
| getAllTimeSummary | `{ accountId }` | `{ totalAddedPaise, totalSpentPaise, totalSavedPaise, balancePaise, savingsPaise }` |

(`spentPaise` = WITHDRAW with source MANUAL; `savedPaise` = WITHDRAW with source SAVINGS_TRANSFER.)

## backupService
| Function | Request | Response | Errors |
|---|---|---|---|
| exportBackup | `{}` | `{ fileUri }` (JSON: version, accounts, transactions, savings_entries, settings) | DB_ERROR |
| importBackup | `{ fileUri, mode: "replace" }` | `{ accountsImported, transactionsImported }` | BACKUP_INVALID |
| recomputeBalances | `{ accountId? }` | `{ fixedAccounts: number }` | — |

## Phase 3 (reserved, NOT built)
REST via Supabase: `POST /v1/sync/push`, `GET /v1/sync/pull?since=`. Auth: Supabase JWT. Design later.
````

---

### FOLDER_STRUCTURE.md

markdown

````markdown
# FOLDER_STRUCTURE

```
khata/
├── app/                          # Expo Router routes
│   ├── _layout.tsx               # Root layout, DB init, lock gate
│   ├── (tabs)/
│   │   ├── _layout.tsx           # Bottom tabs
│   │   ├── index.tsx             # Home: balance + month Withdraw|Add On lists
│   │   ├── savings.tsx           # Savings total + history + release
│   │   ├── history.tsx           # Month picker, monthly + all-time reports
│   │   └── settings.tsx          # Lock, backup/restore, accounts
│   ├── account/
│   │   └── new.tsx               # Create virtual account
│   ├── entry/
│   │   └── [kind].tsx            # Modal: add / withdraw form (kind = add|withdraw)
│   └── savings-transfer.tsx      # Modal: save from main to savings
├── src/
│   ├── db/
│   │   ├── client.ts             # Opens SQLite, exports drizzle db
│   │   ├── schema.ts             # Drizzle tables (matches DATABASE.md)
│   │   └── migrations/           # drizzle-kit generated SQL
│   ├── services/
│   │   ├── accountService.ts
│   │   ├── transactionService.ts
│   │   ├── savingsService.ts
│   │   ├── reportService.ts
│   │   └── backupService.ts
│   ├── hooks/
│   │   ├── useAccount.ts         # Live query: active account
│   │   ├── useMonthEntries.ts    # Live query: month withdrawals/additions
│   │   └── useSavings.ts         # Live query: savings summary/entries
│   ├── components/
│   │   ├── BalanceCard.tsx       # Big ₹ balance
│   │   ├── MonthSwitcher.tsx     # Prev/next month
│   │   ├── TwoColumnLedger.tsx   # Withdraw (red) | Add On (green)
│   │   ├── EntryRow.tsx          # One list item
│   │   ├── AmountInput.tsx       # Rupee input → paise
│   │   └── ActionButtons.tsx     # Add On / Withdraw / Save
│   ├── lib/
│   │   ├── money.ts              # toPaise, formatINR
│   │   ├── date.ts               # monthKey helpers
│   │   ├── validators.ts         # Zod schemas
│   │   ├── result.ts             # Result<T>, ok(), err()
│   │   └── appLock.ts            # Biometric/PIN helpers
│   ├── store/
│   │   └── uiStore.ts            # Zustand: activeAccountId, selectedMonthKey
│   ├── constants/
│   │   ├── colors.ts             # green/red/savings palette
│   │   └── errors.ts             # ErrorCode union + messages
│   └── types/
│       └── index.ts              # Account, Txn, SavingsEntry types
├── tests/
│   ├── money.test.ts
│   ├── transactionService.test.ts
│   ├── savingsService.test.ts
│   └── invariants.test.ts        # Balance == ledger recompute
├── docs/                         # PRD, ARCHITECTURE, DATABASE, API_SPEC, FOLDER_STRUCTURE, SECURITY, ROADMAP
├── assets/                       # Icon, splash
├── BRAIN.md                      # AI context file (root)
├── README.md
├── .env.example
├── .gitignore
├── app.json                      # Expo config
├── drizzle.config.ts             # drizzle-kit config
├── babel.config.js
├── package.json
└── tsconfig.json
```
````

---

### SECURITY.md

markdown

```markdown
# SECURITY

## Threat Model
Personal finance data on a single phone. Risks: someone using the unlocked phone, lost phone, lost data, bad input. No network = no server attack surface in MVP.

## Auth Flow (MVP)
1. No accounts/login (D10).
2. Settings → "App lock" toggle (default off).
3. When on: app start / return from background > 30 s → `expo-local-authentication` (biometric, device PIN fallback).
4. Lock flag stored in `app_settings` (`lock_enabled`).
5. Failed auth keeps the app on the lock screen. There is no data wipe.

## Data Validation
- Zod schemas in `lib/validators.ts` on every service input.
- Amount: integer paise, 1 ≤ x ≤ 99,99,99,999 (₹99,99,999.99).
- Reason/note: trimmed, 1–120 chars (note optional).
- monthKey: regex `^\d{4}-(0[1-9]|1[0-2])$`.
- All SQL via Drizzle (parameterised); never string-concatenate SQL.
- Import: verify `version`, required keys, and run `recomputeBalances` after import; reject on mismatch.

## Secrets Handling
- MVP has no API keys or secrets.
- Phase 3: keys only in EAS secrets / `.env` (never committed); only the Supabase **anon** key ships in the app, never the service-role key.
- `.env` is gitignored; `.env.example` has dummy values.

## Data Protection
- DB stored in the app sandbox (Android private storage).
- Disable Android auto-backup of the DB unless the user opts in (`android:allowBackup="false"` via app config) to avoid silent cloud leakage.
- Backup JSON is **unencrypted** in MVP; warn the user before sharing. (v2: optional password-encrypted backup.)
- No analytics, no logging of amounts/reasons to console in release builds.

## Permissions Model
- Android permissions requested: biometric (only if lock enabled). No internet needed in MVP, no contacts, no SMS, no storage (use share sheet/document picker).

## Public Release Checklist
- [ ] Privacy policy ("data stays on device")
- [ ] Play Store Data Safety form: no data collected
- [ ] Remove debug logs, enable Hermes + minify
```

---

### ROADMAP.md

markdown

```markdown
# ROADMAP

## Phase 0 — Setup
- [ ] Create Expo TS project, install deps
- [ ] Configure Drizzle + expo-sqlite + migrations
- [ ] Set up Jest, ESLint, Prettier
- [ ] Commit docs/ and BRAIN.md

## Phase 1 — MVP (core ledger)
- [ ] money.ts + date.ts + validators + tests
- [ ] schema + first migration
- [ ] accountService + create account screen
- [ ] transactionService (add, withdraw, listByMonth)
- [ ] Home screen: BalanceCard + TwoColumnLedger + month switcher
- [ ] Entry modal (Add On green / Withdraw red)
- [ ] Invariant tests (balance == ledger)

## Phase 2 — Savings + history
- [ ] savingsService (save, release, summary)
- [ ] "Save" flow from Home; "Withdraw to savings" row
- [ ] Savings screen (separate)
- [ ] History screen: month totals + all-time summary
- [ ] Edit/delete entries with balance reversal

## Phase 3 — Safety + polish
- [ ] JSON export/import + recomputeBalances
- [ ] App lock (biometric/PIN)
- [ ] Empty states, dark mode, ₹ Indian number grouping
- [ ] App icon + splash

## Phase 4 — v2 features
- [ ] Categories + category totals + charts
- [ ] Multiple savings goals with targets
- [ ] CSV export, monthly budget limits
- [ ] Recurring entries

## Phase 5 — Public release
- [ ] README with screenshots, license, push to GitHub
- [ ] Privacy policy + Play Console listing
- [ ] EAS build (AAB), internal testing, then production
- [ ] (Optional) Supabase sync design
```

---

### SETUP_FILES

#### README.md

markdown

```markdown
# Khata

Personal budget tracker. Manual virtual accounts, monthly Add On / Withdraw ledger, separate Savings. Offline, private.

> Status: Planning. See `BRAIN.md` and `docs/`.

## Tech
React Native (Expo) · TypeScript · SQLite · Drizzle · Zustand · Zod

## Setup
1. Prerequisites: Node LTS, Android phone or emulator, Expo Go / dev build  <!-- TODO -->
2. `git clone <repo-url> && cd khata`  <!-- TODO -->
3. `npm install`  <!-- TODO -->
4. Copy `.env.example` to `.env`  <!-- TODO -->
5. `npx drizzle-kit generate` then `npx expo start`  <!-- TODO -->

## Scripts
<!-- TODO: test, lint, build -->

## Docs
BRAIN.md · docs/PRD.md · docs/ARCHITECTURE.md · docs/DATABASE.md · docs/API_SPEC.md · docs/SECURITY.md · docs/ROADMAP.md

## License
<!-- TODO -->
```

#### .env.example

bash

```bash
# MVP needs no secrets. Keep this file for Phase 3 and EAS builds.
APP_ENV=development
APP_NAME=Khata
DEFAULT_CURRENCY=INR
DB_NAME=khata.db

# Phase 3 (cloud sync, optional, leave blank in MVP)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=dummy-anon-key
EOF_MARKER_DO_NOT_COMMIT_REAL_KEYS=true
```

#### .gitignore

gitignore

```gitignore
# Dependencies
node_modules/

# Expo
.expo/
dist/
web-build/
expo-env.d.ts

# Native builds
android/
ios/
*.apk
*.aab

# Env and secrets
.env
.env.*
!.env.example
*.jks
*.keystore
*.p8
*.p12
*.key
*.mobileprovision

# Database and backups
*.db
*.sqlite
khata-backup-*.json

# Logs / OS / IDE
npm-debug.*
yarn-debug.*
yarn-error.*
.DS_Store
.idea/
.vscode/*
!.vscode/extensions.json
coverage/
```