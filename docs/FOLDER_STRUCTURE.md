# FOLDER_STRUCTURE — SPENDLY

```text
SPENDLY/
├── app/                              # Expo Router screens (file-based routes)
│   ├── _layout.tsx                   # Root layout, DB init + migrations, App Lock gate
│   ├── (tabs)/
│   │   ├── _layout.tsx               # Bottom tabs (Dashboard, Ledger, Savings, Reports, Accounts)
│   │   ├── index.tsx                 # Dashboard: balance totals, month summary, accounts, recent txns
│   │   ├── ledger.tsx                # Monthly Ledger: month switcher, account filter, Withdraw|Add On columns
│   │   ├── savings.tsx               # Savings: total/account savings breakdown + savings history
│   │   ├── reports.tsx               # Reports & Analytics: Monthly/Yearly/All-Time, charts, breakdown
│   │   └── accounts.tsx              # Virtual accounts list + archived toggle
│   ├── settings.tsx                  # Settings: JSON export/restore backup & device App Lock
│   ├── savings-transfer.tsx          # Modal: Save to Savings / Release Savings / Edit & Delete
│   ├── account/
│   │   ├── new.tsx                   # Create virtual account
│   │   └── [id].tsx                  # Account details, available/savings balances, history, edit, archive
│   └── entry/
│       └── [kind].tsx                # Modal: Add Money / Withdraw / Edit & Delete transaction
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
│   │   ├── backupService.ts
│   │   └── settingsService.ts
│   ├── hooks/                        # Reactive service-backed hooks
│   │   ├── useDbRefresh.ts
│   │   ├── useAccounts.ts
│   │   ├── useAccountDetail.ts
│   │   ├── useDashboard.ts
│   │   ├── useMonthEntries.ts
│   │   ├── useSavings.ts
│   │   ├── useReports.ts
│   │   └── useAppLock.ts
│   ├── components/                   # Reusable UI components
│   │   ├── AccountSelectorChips.tsx
│   │   ├── AccountBreakdownCard.tsx
│   │   ├── BalanceCard.tsx
│   │   ├── IncomeExpenseComparisonCard.tsx
│   │   ├── LockScreen.tsx
│   │   ├── MonthSwitcher.tsx
│   │   ├── MonthlyTrendChart.tsx
│   │   ├── TwoColumnLedger.tsx
│   │   ├── EntryRow.tsx
│   │   ├── SavingsEntryRow.tsx
│   │   ├── AmountInput.tsx
│   │   ├── ActionButtons.tsx
│   │   └── StateFeedback.tsx
│   ├── lib/                          # Pure utilities & validation
│   │   ├── money.ts                  # Exact string->paise parser & Indian-grouped INR formatter
│   │   ├── balance.ts                # Pure chronological running-balance validator
│   │   ├── date.ts                   # UTC ISO & local YYYY-MM monthKey helpers
│   │   ├── id.ts                     # UUID v4 helper (expo-crypto + Web/Node fallback)
│   │   ├── validators.ts             # Zod schemas
│   │   ├── backupSchema.ts           # Versioned SPENDLY JSON backup Zod schema
│   │   ├── backupIo.ts               # Expo FileSystem / Sharing / DocumentPicker adapters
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
│   ├── appLock.test.ts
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
