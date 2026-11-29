# ARCHITECTURE — SPENDLY

## Architectural Pattern: Local-First Layered Mobile App

SPENDLY follows a strict three-layer architecture with zero network dependencies in the MVP:

`UI (app/ & src/components/)` → `Services (src/services/)` → `Data (src/db/ via Drizzle ORM & expo-sqlite)`

- **UI screens and components** render state via live-query hooks (`src/hooks/`) and Zustand UI store (`src/store/uiStore.ts`), and invoke service functions (`src/services/`).
- **UI never queries or mutates SQLite directly.**
- **Services** validate inputs with Zod (`src/lib/validators.ts`), enforce all financial invariants and chronological running-balance rules inside `db.transaction`, and return `Result<T>` instead of throwing raw errors.

### Trade-Offs & Rationale

| Option                                | Decision            | Reason                                                                         |
| ------------------------------------- | ------------------- | ------------------------------------------------------------------------------ |
| Local-first React Native + SQLite     | ✅ Chosen (D1, D2)  | Complete privacy, offline reliability, zero server cost, fast Android delivery |
| Client + custom REST/Postgres backend | ❌ Rejected for MVP | Unnecessary auth, hosting, and security surface for a personal offline tracker |
| Cloud BaaS from day 1                 | ❌ Deferred (D15)   | MVP requires zero login and zero network requests                              |

## Component Diagram

```mermaid
flowchart TD
  subgraph UI["app/ - Expo Router Screens"]
    Dashboard["Dashboard (index.tsx)"]
    Savings["Savings (savings.tsx)"]
    Reports["Reports (reports.tsx)"]
    Settings["Settings (settings.tsx)"]
    EntryModal["Entry Modal (entry/[kind].tsx)"]
    TransferModal["Savings Transfer Modal"]
    AccountScreens["Account Create / Edit"]
  end

  subgraph Logic["src/services/ - Business Logic"]
    AS["accountService"]
    TS["transactionService"]
    SS["savingsService"]
    RS["reportService"]
    BS["backupService"]
  end

  subgraph Data["src/db/ - Local Persistence"]
    ORM["Drizzle ORM + SQL Migrations"]
    DB[("SQLite spendly.db (WAL + FK ON)")]
  end

  Lock["expo-local-authentication"]
  BackupIO["expo-file-system / sharing / document-picker"]

  Dashboard --> AS & TS & RS
  EntryModal --> TS
  TransferModal --> SS
  Savings --> SS
  Reports --> RS
  AccountScreens --> AS
  Settings --> AS & BS & Lock
  BS --> BackupIO
  AS & TS & SS & RS & BS --> ORM --> DB
```

## Technology Stack

| Layer              | Choice                                                     | Purpose                                                            |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------ |
| Framework          | React Native + Expo (managed)                              | Cross-platform foundation targeting Android Play Store             |
| Language           | TypeScript (`strict`)                                      | Compile-time safety for financial & domain types                   |
| Navigation         | Expo Router                                                | File-based tabs and modals                                         |
| Database           | `expo-sqlite` (`spendly.db`)                               | Fast, transactional, local storage                                 |
| ORM & Migrations   | Drizzle ORM + `drizzle-kit`                                | Type-safe queries, bundled SQL migrations, `useLiveQuery`          |
| Validation         | Zod                                                        | Schema validation for all service inputs and JSON backups          |
| UI State           | Zustand                                                    | Minimal UI state (`activeAccountId` / `'ALL'`, `selectedMonthKey`) |
| Dates              | `date-fns`                                                 | Deterministic date helpers alongside local `monthKey` logic        |
| IDs                | `expo-crypto` (`randomUUID`)                               | Cryptographically random UUID v4 generation                        |
| Security (Phase 3) | `expo-local-authentication`                                | Biometric / device credential lock when enrolled on device         |
| Backup (Phase 3)   | `expo-file-system`, `expo-sharing`, `expo-document-picker` | Local JSON export and import                                       |
| Testing            | Jest + `jest-expo`                                         | Unit, financial invariant, and service integration tests           |

## Performance & Footprint Design

- Indexed SQLite queries on `(account_id, month_key, occurred_at)` and `(month_key, occurred_at)` for instant monthly/all-accounts views even with years of entries.
- Cached `balance_paise` and `savings_paise` on `accounts` for O(1) Dashboard totals, verified and recomputable from the ledger at any time.
- SQLite `WAL` mode enabled for low-latency reads/writes and crash resilience.
- Zero analytics SDKs, zero background polling, zero network calls.
