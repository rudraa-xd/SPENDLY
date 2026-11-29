# FOLDER_STRUCTURE — SPENDLY

```text
SPENDLY/
├── app/                              # Expo Router screens (file-based routes)
│   ├── _layout.tsx                   # Root layout, DB init + migrations, App Lock gate
│   ├── (tabs)/
│   │   ├── _layout.tsx               # Bottom tabs (Dashboard, Savings, Reports, Settings)
│   │   ├── index.tsx                 # Dashboard: totals, account switcher, monthly ledger, recent txns
│   │   ├── savings.tsx               # Savings overview, ledger, deposit/release triggers
│   │   ├── reports.tsx               # Monthly & all-time summaries, account-wise balances
│   │   └── settings.tsx              # Virtual accounts, App Lock, JSON backup/restore
│   ├── account/
│   │   ├── new.tsx                   # Create virtual account
│   │   └── [id].tsx                  # Rename, edit opening balance, archive/unarchive
│   ├── entry/
│   │   └── [kind].tsx                # Modal: Add Money / Withdraw / Edit transaction
│   └── savings-transfer.tsx          # Modal: Save to Savings / Release / Edit savings entry
├── src/
│   ├── db/
│   │   ├── client.ts                 # Opens spendly.db (WAL + foreign_keys=ON), exports Drizzle db
│   │   ├── migrate.ts                # Runs bundled SQLite migrations on startup
│   │   ├── schema.ts                 # Drizzle schema (matches docs/DATABASE.md)
│   │   └── migrations/               # drizzle-kit generated SQL + migrations.js
│   ├── services/                     # All business logic (UI never touches DB directly)
│   │   ├── accountService.ts
│   │   ├── transactionService.ts
│   │   ├── savingsService.ts
│   │   ├── reportService.ts
│   │   └── backupService.ts
│   ├── hooks/                        # Drizzle live-query hooks
│   │   ├── useAccount.ts
│   │   ├── useDashboard.ts
│   │   ├── useMonthEntries.ts
│   │   └── useSavings.ts
│   ├── components/                   # Reusable UI components
│   │   ├── BalanceCard.tsx
│   │   ├── MonthSwitcher.tsx
│   │   ├── TwoColumnLedger.tsx
│   │   ├── EntryRow.tsx
│   │   ├── AmountInput.tsx
│   │   └── ActionButtons.tsx
│   ├── lib/                          # Pure utilities & validation
│   │   ├── money.ts                  # Exact string->paise parser & Indian-grouped INR formatter
│   │   ├── date.ts                   # UTC ISO & local YYYY-MM monthKey helpers
│   │   ├── validators.ts             # Zod schemas
│   │   ├── result.ts                 # Result<T>, ok(), err()
│   │   └── appLock.ts                # Device biometric/credential helper
│   ├── store/
│   │   └── uiStore.ts                # Zustand UI state (activeAccountId | 'ALL', selectedMonthKey)
│   ├── constants/
│   │   ├── colors.ts                 # Add-On green, Withdraw red, Savings palette
│   │   └── errors.ts                 # ErrorCode union & messages
│   └── types/
│       └── index.ts                  # Shared domain types
├── tests/                            # Jest unit, service, and financial invariant tests
│   ├── money.test.ts
│   ├── accountService.test.ts
│   ├── transactionService.test.ts
│   ├── savingsService.test.ts
│   ├── reportService.test.ts
│   ├── backupService.test.ts
│   └── invariants.test.ts
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API_SPEC.md
│   ├── FOLDER_STRUCTURE.md
│   ├── SECURITY.md
│   ├── ROADMAP.md
│   └── archive/
│       └── PROJECT-REFERENCE.md      # Archived historical planning reference (formerly Khata)
├── assets/                           # App icon, splash screen
├── BRAIN.md                          # Primary project context file
├── README.md
├── .env.example
├── .gitignore
├── app.json
├── babel.config.js
├── metro.config.js
├── drizzle.config.ts
├── eslint.config.js
├── .prettierrc
├── jest.config.js
├── package.json
└── tsconfig.json
```
