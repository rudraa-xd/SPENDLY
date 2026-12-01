# ROADMAP — SPENDLY

## Phase 0 — Setup (Complete)

- [x] Finalize `BRAIN.md`, `README.md`, and `docs/*` with SPENDLY specs; archive `PROJECT-REFERENCE.md`
- [x] Initialize Expo TypeScript project (`strict`)
- [x] Install approved dependencies (`expo-router`, `expo-sqlite`, `drizzle-orm`, `drizzle-kit`, `zod`, `zustand`, `date-fns`, `expo-crypto`, `jest`, `jest-expo`, ESLint, Prettier)
- [x] Configure Drizzle + Metro (`.sql` bundling) + Babel + Jest + linting
- [x] Create minimal SQLite/Drizzle client skeleton (`WAL` + `PRAGMA foreign_keys = ON`)
- [x] Verify `tsc --noEmit`, lint, and smoke Jest test pass

## Phase 1 — Core Foundation & Ledger MVP

- [x] **Milestone 1.1:** Implement `src/lib/` (`money.ts`, `balance.ts`, `date.ts`, `result.ts`, `validators.ts`), `src/types/`, `src/constants/`, and unit tests
- [x] **Milestone 1.2:** Define Drizzle schema (`src/db/schema.ts`) and generate initial SQLite migration
- [x] **Milestone 1.3:** Implement `accountService` (`createAccount`, `listAccounts`, `getAccount`, `updateAccount`, `archiveAccount`, `unarchiveAccount`) + integration tests
- [x] **Milestone 1.4:** Implement `transactionService` (`addMoney`, `withdrawMoney`, `listByMonth`, `listRecent`, `updateTransaction`, `deleteTransaction`) + chronological invariant tests
- [x] **Milestone 1.5:** Build core UI (Account creation/edit, Dashboard with `BalanceCard`, monthly summary, recent transactions, `TwoColumnLedger` with individual & All Accounts view, `MonthSwitcher`, Entry Modal)

## Phase 2 — Savings & Reports

- [x] Implement `savingsService` (`saveFromMain`, `releaseToMain`, `getSavingsSummary`, `listSavingsEntries`, `updateSavingsEntry`, `deleteSavingsEntry`) with 1:1 mirrored transactions and chronological checks
- [x] Build Savings tab, Savings Transfer modal (`"Withdraw to Savings"` / `"Released from Savings"`), Dashboard & Account Detail savings integration, and `savingsService` Jest tests
- [x] Implement `reportService` (`getDashboardSummary`, `getMonthSummary`, `getMonthlyTotals`, `getYearReport`, `getAllTimeSummary`) enforcing non-double-counting rules
- [x] Build Reports tab (monthly, yearly, all-time, account-wise breakdown, charts) and `reportService` / cross-service Jest tests

## Phase 3 — Backup, Security & Polish

- [ ] Implement `backupService` (`exportBackup`, `importBackup`, `recomputeBalances`) with atomic restore & secret-free exports
- [ ] Implement App Lock (`expo-local-authentication` with device-credential enrollment guard)
- [ ] UI polish: empty states, dark mode, accessibility, low-end Android performance profiling, app icon & splash screen
- [ ] Backup & restore Jest integration tests

## Phase 4 — Post-MVP Enhancements (v2)

- [ ] Categories & category-wise spending charts
- [ ] Multiple savings goals with targets
- [ ] CSV export, monthly budget limits, recurring entries
- [ ] Optional password-encrypted backups & in-app PIN fallback

## Phase 5 — Public Release (v3)

- [ ] Privacy policy, Play Store Data Safety declaration, EAS production AAB build
- [ ] Optional cloud backup/sync architecture (if desired)
