# Spendly

A lightweight, offline-first personal budget and expense tracker for Android built with React Native, Expo (SDK 58), TypeScript, SQLite, and Drizzle ORM.

> **Status:** Core application complete (Phases 0–5: Virtual Accounts & Ledger, Savings System, Reports & Analytics, JSON Backup/Restore & Device App Lock, Aura Flow visual identity, and Android/Backup Security Hardening). See [BRAIN.md](./BRAIN.md) and [`docs/`](./docs/) for full specifications.

## Core Principles

- **Offline & Private:** Zero backend servers, zero bank credentials, zero analytics/telemetry SDKs, and `INTERNET` / `SYSTEM_ALERT_WINDOW` stripped from Android release builds.
- **Virtual Accounts:** Manually manage virtual accounts with INR opening balances that mirror your real-world cash, bank, or wallet balances offline.
- **Financial Accuracy:** All monetary amounts are stored and calculated in integer paise (`₹1 = 100 paise`) inside atomic SQLite transactions with chronological running-balance validation.
- **Savings Without Double-Counting:** Savings deposits and releases are tracked in a dual-ledger model (`savings_entries` + linked `transactions`) without inflating monthly income or expenses.
- **Backup & App Lock:** Validated v1 JSON backup/export with strict `file://`/`content://` import limits, cache-staged exports with cleanup, optional device-credential App Lock, and `FLAG_SECURE` screen protection on Android.

## Tech Stack

- React Native `0.88` + Expo SDK `58` + Expo Router
- TypeScript (`strict`)
- SQLite (`expo-sqlite`) + Drizzle ORM
- Zod (input & backup validation)
- Zustand (UI filter state only)
- Jest (`jest-expo`) + ESLint + Prettier

## Prerequisites & Setup (Windows / Node LTS)

1. Install Node.js LTS (tested with Node `v24.22.1`), JDK 21 + Android SDK (for local Android builds), or Android device/emulator.
2. Install dependencies cleanly:
   ```bash
   npm.cmd ci
   ```
   _(On Windows PowerShell where execution policy blocks `npm.ps1`, use `npm.cmd` and `npx.cmd`.)_
3. Copy `.env.example` to `.env` if needed (optional — Spendly operates fully offline with no required secrets or API keys):
   ```bash
   copy .env.example .env
   ```
4. Verify tooling & tests:
   ```bash
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd run format:check
   npm.cmd test
   ```
5. Start development server or run Android locally:
   ```bash
   npx.cmd expo start
   ```
   Or build native Android locally via `npx.cmd expo prebuild --platform android` and Gradle (`android\gradlew.bat assembleRelease --no-daemon`). _(Note: local test release builds default to `debug.keystore`; configure a private release keystore before any public APK/Play Store release.)_

## Documentation

- [BRAIN.md](./BRAIN.md) — Primary project context & decision log
- [docs/PRD.md](./docs/PRD.md) — Product requirements & user stories
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Layered architecture & tech rationale
- [docs/DATABASE.md](./docs/DATABASE.md) — SQLite schema, indexes, pragmas & invariants
- [docs/API_SPEC.md](./docs/API_SPEC.md) — Internal service-layer API contracts
- [docs/FOLDER_STRUCTURE.md](./docs/FOLDER_STRUCTURE.md) — Directory layout & file responsibilities
- [docs/SECURITY.md](./docs/SECURITY.md) — Threat model, app lock, data & backup safety
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Phased implementation plan
