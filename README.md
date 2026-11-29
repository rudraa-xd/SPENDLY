# SPENDLY

A lightweight, offline-first personal budget and expense tracker for Android built with React Native, Expo, TypeScript, SQLite, and Drizzle ORM.

> **Status:** Phase 0 (Project & Tooling Setup). See [BRAIN.md](./BRAIN.md) and [`docs/`](./docs/) for full specifications.

## Core Principles

- **Offline & Private:** Zero servers, zero bank credentials, zero analytics SDKs, and no unnecessary permissions.
- **Virtual Accounts:** Manually manage virtual accounts with INR opening balances that mirror your real-world accounts.
- **Financial Accuracy:** All monetary amounts are stored and calculated in integer paise (`₹1 = 100 paise`) inside atomic SQLite transactions with chronological running-balance validation.
- **Savings Without Double-Counting:** Savings transfers appear as `"Withdraw to Savings"` in the main ledger without counting as expenses, and releases never count as new income.

## Tech Stack

- React Native + Expo + Expo Router
- TypeScript (`strict`)
- SQLite (`expo-sqlite`) + Drizzle ORM
- Zod (input & backup validation)
- Zustand (UI state only)
- Jest (`jest-expo`) + ESLint + Prettier

## Prerequisites & Setup (Windows / Node LTS)

1. Install Node.js LTS (tested with Node `v24.22.1`) and Android device/emulator (Expo Go or dev build).
2. Install dependencies:
   ```bash
   npm.cmd install
   ```
   _(On Windows PowerShell where script execution policy blocks `npm.ps1`, use `npm.cmd` and `npx.cmd`.)_
3. Copy `.env.example` to `.env`:
   ```bash
   copy .env.example .env
   ```
4. Verify tooling:
   ```bash
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd test
   ```
5. Start development server:
   ```bash
   npx.cmd expo start
   ```

## Documentation

- [BRAIN.md](./BRAIN.md) — Primary project context & decision log
- [docs/PRD.md](./docs/PRD.md) — Product requirements & user stories
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Layered architecture & tech rationale
- [docs/DATABASE.md](./docs/DATABASE.md) — SQLite schema, indexes, pragmas & invariants
- [docs/API_SPEC.md](./docs/API_SPEC.md) — Internal service-layer API contracts
- [docs/FOLDER_STRUCTURE.md](./docs/FOLDER_STRUCTURE.md) — Directory layout & file responsibilities
- [docs/SECURITY.md](./docs/SECURITY.md) — Threat model, app lock, data & backup safety
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Phased implementation plan
