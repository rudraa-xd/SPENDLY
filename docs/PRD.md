# PRD — SPENDLY

## Problem

Tracking daily spending manually in bank apps or spreadsheets is tedious: bank statements lack personal reasons, and linking real financial accounts carries unnecessary privacy and security risks. Users need a lightweight, private, offline-first personal ledger that tracks virtual replicas of their real-world accounts in INR, preserves clear reasons for every entry, keeps savings separate without distorting spending or income totals, and remains reliable for years.

## Target Users

- **Initial:** Personal use on Android (single device, offline-first).
- **Future:** Students, salaried earners, and privacy-conscious individuals in India (open-source GitHub release, Google Play Store, multi-platform expansion).

## Product Concept

SPENDLY is a manually managed virtual money tracker:

- Zero real bank integrations, bank APIs, SMS/UPI scraping, or financial institution credentials.
- Users create virtual accounts (e.g., `Account A`, `Cash`, `SBI`) and manually enter initial balances in INR.
- Every addition, withdrawal, and savings transfer updates balances immediately and maintains a full audit trail.

## MVP Features

1. **Virtual Accounts:** Create, rename, update opening balance (with full chronological validation), archive/unarchive (preserving all financial history), and switch between accounts.
2. **Dashboard:**
   - Total available balance (sum of active accounts' main balances).
   - Total savings (sum of active accounts' savings).
   - Total tracked money (`Total available balance + Total savings`).
   - Current month's additions and withdrawals.
   - Recent transactions list.
3. **Add Money & Withdraw:**
   - Add Money: amount, reason, account (displayed in green).
   - Withdraw: amount, reason, account (displayed in red).
   - Immediate atomic balance update; negative balances prevented by default.
4. **Monthly Ledger:**
   - Side-by-side two-column layout: `WITHDRAW | ADD ON`.
   - Supports both an **individual account** view and an **All Accounts** view.
   - Historical month navigation (`< Month YYYY >`).
5. **Savings:**
   - Separate Savings section and ledger (aggregated Total Savings across active accounts + per-account breakdown).
   - Transfer money from a virtual account to that account's savings; appears in the main ledger as `"Withdraw to Savings"`.
   - Release savings back to the originating virtual account; appears in the main ledger as `"Released from Savings"`.
   - Savings transfers are never counted as expenses; savings releases are never counted as new income.
6. **Reports:**
   - Monthly income (manual additions only), expenses (manual withdrawals only), savings deposits, and savings releases.
   - Account-wise balances (active accounts clearly shown; archived accounts' historical data preserved).
   - All-time financial summaries.
7. **Editing, Deletion & Data Portability:**
   - Edit and soft-delete transactions and savings entries with chronological running-balance validation and exact recalculation.
   - JSON backup export and restore (excluding any app-lock settings/secrets).
8. **Optional App Lock:**
   - Device biometric / credential lock via `expo-local-authentication` (enabled only if the device has secure authentication configured).

## Future Phases (Post-MVP)

- **v2:** Categories and category breakdowns, charts, savings goals with targets, CSV export, monthly budget alerts, recurring entries, optional password-encrypted backups, in-app PIN fallback.
- **v3:** Optional cloud backup/sync, multi-device support, Google Play Store release.

## User Stories

- As a user, I create a virtual account `"SBI"` with ₹12,500 so it mirrors my real account.
- As a user, I log a Withdrawal of ₹250 for `"Lunch"` in seconds and see my balance update immediately.
- As a user, I log Add Money of ₹5,000 for `"Pocket money"` and see it in green under `ADD ON`.
- As a user, I transfer ₹1,000 from `"SBI"` to Savings; `"Withdraw to Savings"` appears in the main ledger without inflating my monthly expenses.
- As a user, I release ₹500 from Savings back into `"SBI"` without inflating my monthly income.
- As a user, I open the Monthly Ledger in All Accounts mode or for a single account and browse past months.
- As a user, I edit or delete a past transaction; SPENDLY checks chronological running balances and recalculates accurately.
- As a user, I export a JSON backup before switching phones and restore it cleanly.

## Success Metrics

- Logging a transaction takes under 10 seconds.
- Cold start under 2 seconds on low-end Android devices.
- Zero balance/ledger mismatches across all invariant tests (0 floating-point errors).
- 100% offline functionality with zero background network traffic.

## Non-Goals (MVP)

Real bank connections, UPI/SMS parsing, multi-currency conversion, user login/registration, cloud backend, analytics/tracking SDKs.
