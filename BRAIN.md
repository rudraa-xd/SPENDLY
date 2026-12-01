# BRAIN.md — Read this FIRST before any task

## Project Snapshot

- **SPENDLY**: Lightweight, offline-first personal budget and expense tracker for Android (future: GitHub open-source / Google Play Store / multi-platform).
- **Product model**: 100% manual virtual money tracking. Users create virtual accounts (e.g., Account A, Cash, SBI) with manual opening balances in INR. No real bank APIs, credentials, or institution logins.
- **Core features**: Virtual accounts, Dashboard (total available balance, total savings, total tracked money, current month additions/withdrawals, recent transactions), Add Money (green), Withdraw (red), Monthly Ledger (`WITHDRAW | ADD ON`, individual account or All Accounts view, historical month navigation), separate Savings section & ledger (`"Withdraw to Savings"` / `"Released from Savings"`), Reports (monthly, account-wise, all-time), edit/delete with chronological recalculation, JSON backup/restore, optional device biometric/credential App Lock.
- **Stack**: React Native + Expo + TypeScript (strict) + Expo Router + `expo-sqlite` + Drizzle ORM + Zod + Zustand + Jest. Offline-only MVP, no backend.
- **Status**: PHASE 4 BACKUP & SECURITY IMPLEMENTED (`backupService`, `backupSchema`, `settingsService`, `appLock`, Settings screen, LockScreen verified; Phase 5 Release/Polish next). Last updated: 2026-12-01.

## Core Decisions Log

| #   | Date       | Decision                                                                                                                                      | Reasoning                                                                                                      |
| --- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| D1  | 2026-11-29 | React Native + Expo (managed)                                                                                                                 | One codebase, Play Store path, fast Android delivery                                                           |
| D2  | 2026-11-29 | Local-first SQLite (`expo-sqlite`, `spendly.db`), no server                                                                                   | Personal privacy, no bank linking, zero hosting cost, works offline                                            |
| D3  | 2026-11-29 | Drizzle ORM + SQL migrations + `WAL` + `PRAGMA foreign_keys = ON`                                                                             | Typed queries, reactive `useLiveQuery`, crash-safe atomic writes                                               |
| D4  | 2026-11-29 | Money stored as `INTEGER` paise everywhere                                                                                                    | Eliminates floating-point errors (`₹1 = 100 paise`); Indian grouping (`₹1,00,000`) from Phase 1                |
| D5  | 2026-11-29 | Per-account savings in `savings_entries` with single directional `UNIQUE NOT NULL` FK `transaction_id -> transactions.id`                     | Avoids circular FKs; guarantees strict 1:1 mirror via atomic service transactions                              |
| D6  | 2026-11-29 | Cached `balance_paise` and `savings_paise` on `accounts` updated inside `db.transaction`                                                      | Fast Dashboard & ledger reads; always recomputable from ledger                                                 |
| D7  | 2026-11-29 | Chronological running-balance validation (`>= 0` at every historical point)                                                                   | Prevents negative main or savings balances on backdated entries, edits, deletions, and opening balance updates |
| D8  | 2026-11-29 | Soft delete (`deleted_at`) on `transactions` & `savings_entries`; account archiving (`archived_at`) preserves history                         | Preserves audit trail; archiving never silently deletes historical records                                     |
| D9  | 2026-11-29 | Stored local `month_key` (`YYYY-MM`, device local timezone), always recomputed when `occurred_at` changes                                     | Fast indexed monthly queries with accurate local-month boundaries                                              |
| D10 | 2026-11-29 | No login in MVP; optional App Lock via `expo-local-authentication` (biometric/device credential only)                                         | Single-user local device; disabled if device has no screen lock enrolled; custom PIN deferred                  |
| D11 | 2026-11-29 | State: `expo-sqlite` change listeners + focus hooks (`src/hooks/`) + Zustand (UI state only: selected account / All Accounts, selected month) | Minimal dependencies, routes data through `src/services/`, low RAM usage                                       |
| D12 | 2026-11-29 | JSON backup export/import via system share sheet / document picker (no app-lock secrets exported)                                             | Local-only data portability and recovery                                                                       |
| D13 | 2026-11-29 | Reporting rules: Income = `MANUAL ADD`, Expenses = `MANUAL WITHDRAW`, Saved = `SAVINGS_TRANSFER`, Released = `SAVINGS_RELEASE`                | Never double-counts savings transfers as expenses or savings releases as income                                |
| D14 | 2026-11-29 | Multi-account Dashboard & All Accounts ledger view alongside per-account views                                                                | Shows Total available balance, Total savings, Total tracked money, monthly summary, recent transactions        |
| D15 | 2026-11-29 | Cloud sync (Supabase) deferred to future phase                                                                                                | MVP is 100% offline                                                                                            |

## File Map

- `app/` — Expo Router screens (routes = files)
- `src/db/` — SQLite client (`client.ts`), migration runner (`migrate.ts`), Drizzle schema (`schema.ts`), SQL migrations (`migrations/`)
- `src/services/` — ALL business logic (`accountService`, `transactionService`, `savingsService`, `reportService`, `backupService`); UI never touches DB directly
- `src/hooks/` — Reactive service-backed hooks (`useDbRefresh`, `useAccounts`, `useAccountDetail`, `useDashboard`, `useMonthEntries`, `useSavings`, `useReports`)
- `src/components/` — Reusable UI components
- `src/lib/` — Pure integer money helpers (`money.ts`), chronological running-balance validator (`balance.ts`), local date/`monthKey` helpers (`date.ts`), UUID helper (`id.ts`), Zod schemas (`validators.ts`), `Result<T>` (`result.ts`), device auth (`appLock.ts`)
- `src/store/` — Zustand UI-only store (`uiStore.ts`)
- `src/constants/` — Color palette (`colors.ts`) and error definitions (`errors.ts`)
- `src/types/` — Shared TypeScript domain types
- `tests/` — Jest unit, service, backup, reporting, and financial invariant tests
- `docs/` — `PRD.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API_SPEC.md`, `FOLDER_STRUCTURE.md`, `SECURITY.md`, `ROADMAP.md`, and `archive/PROJECT-REFERENCE.md`
- `BRAIN.md` — Primary project context file (root)

## Conventions

- TypeScript `strict: true` and `noUncheckedIndexedAccess: true`. Never use `any`.
- Naming: React components `PascalCase.tsx`; modules/services/hooks `camelCase.ts`; Expo Router files `kebab-case.tsx` (or dynamic `[param].tsx`).
- DB columns `snake_case`; TypeScript properties `camelCase`.
- Money: integer paise (`number`, validated safe integer) everywhere in code/DB; string-based parsing and Indian-grouped INR formatting (`₹1,00,000`) only in `src/lib/money.ts`. Never use floating-point arithmetic for money.
- Dates: `occurred_at`, `created_at`, `updated_at`, `deleted_at`, `archived_at` stored as ISO-8601 UTC strings; `month_key` stored as local `YYYY-MM`.
- IDs: UUID v4 strings (`expo-crypto`).
- Colors: Add Money / `ADD ON` = green, Withdraw / `WITHDRAW` = red, Savings = blue/gold accent.
- Services return `Result<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string } }`. Never throw raw exceptions to UI.
- All writes touching balances run inside `db.transaction`.
- Validate all service inputs with Zod (`src/lib/validators.ts`).

## Data Model Summary

- `accounts`: `id`, `name`, `opening_balance_paise`, `balance_paise`, `savings_paise`, `currency`, `created_at`, `updated_at`, `archived_at`
- `transactions`: `id`, `account_id`, `kind` (`ADD | WITHDRAW`), `source` (`MANUAL | SAVINGS_TRANSFER | SAVINGS_RELEASE`), `amount_paise`, `reason`, `occurred_at`, `month_key`, `created_at`, `updated_at`, `deleted_at`
- `savings_entries`: `id`, `account_id`, `kind` (`DEPOSIT | RELEASE`), `amount_paise`, `note`, `transaction_id` (`UNIQUE NOT NULL FK -> transactions.id`), `occurred_at`, `month_key`, `created_at`, `updated_at`, `deleted_at`
- `app_settings`: `key`, `value` (`theme`, `active_account_id`, `lock_enabled`)
- Invariants:
  - `balance_paise = opening_balance_paise + Σ(ADD) − Σ(WITHDRAW)` (non-deleted rows), and chronological running main balance `>= 0` at every point in time.
  - `savings_paise = Σ(DEPOSIT) − Σ(RELEASE)` (non-deleted rows), and chronological running savings balance `>= 0` at every point in time.
  - Every `SAVINGS_TRANSFER` / `SAVINGS_RELEASE` transaction has exactly one non-deleted mirrored `savings_entries` row (and vice versa).

## API Summary (internal services; see `docs/API_SPEC.md`)

- `accountService`: `createAccount`, `listAccounts`, `getAccount`, `updateAccount`, `archiveAccount`, `unarchiveAccount`
- `transactionService`: `addMoney`, `withdrawMoney`, `listByMonth`, `listRecent`, `updateTransaction`, `deleteTransaction`
- `savingsService`: `saveFromMain`, `releaseToMain`, `getSavingsSummary`, `listSavingsEntries`, `updateSavingsEntry`, `deleteSavingsEntry`
- `reportService`: `getDashboardSummary`, `getMonthSummary`, `getMonthlyTotals`, `getYearReport`, `getAllTimeSummary`
- `backupService`: `exportBackup`, `importBackup`, `recomputeBalances`

## Rules for AI Assistants

1. Read `BRAIN.md` first before any task.
2. Never change stack or architectural decisions (`D1`–`D15`) without user approval; cite decision IDs when referencing them.
3. Update `BRAIN.md` and `docs/` after significant architectural or feature changes.
4. Business logic belongs strictly in `src/services/` and pure helpers in `src/lib/`; UI components never access SQLite/Drizzle directly.
5. Never use floats for money; always validate chronological running balances on historical changes.
6. Never claim tests or checks passed without running them and observing output.
7. Never commit personal DBs, backups, or secrets, and never commit/push without explicit permission.
