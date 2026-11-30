# SECURITY — SPENDLY

## Threat Model

SPENDLY stores personal financial records locally on a single Android device. Primary threats are:

1. Unauthorized access to an unlocked phone.
2. Accidental data loss (device loss/reset) or corrupted backup imports.
3. Invalid inputs or arithmetic bugs corrupting ledger balances.
4. Accidental leakage via cloud auto-backup, debug logs, or git commits.

There is **no backend server and no network attack surface** in the MVP.

## App Lock (MVP — D10)

1. **No user login or registration** in MVP.
2. Uses `expo-local-authentication` (Android biometric and/or device PIN/pattern/password).
3. **Enrollment check:** Before allowing the user to toggle App Lock ON, check `hasHardwareAsync()` / `isEnrolledAsync()`. If no secure device authentication is configured on the device, App Lock cannot be enabled and the UI explains how to configure a device screen lock in Android Settings.
4. When enabled, returning from background after grace period (> 30s) or cold-starting requires authentication before rendering ledger data.
5. Failed authentication keeps the app locked; there is no automatic data wipe.
6. Separate in-app custom PIN fallback is deferred to a future version.

## Input & Database Integrity

- Every service boundary validates input via Zod (`src/lib/validators.ts`).
- Money values are strictly safe non-negative/positive integer paise (`0` or `1` up to `9,999,999,999` paise = ₹9,99,99,999.99, just under ₹10 crore per entry, validated via string parsing, never float multiplication), and all cumulative sums/balances enforce `Number.MAX_SAFE_INTEGER` safety.
- Transaction / savings reasons and notes are trimmed and bounded (`reason`: 1–120 chars; `note`: optional, 1–120 chars; account `name`: 1–60 chars).
- `monthKey` validated against `^\d{4}-(0[1-9]|1[0-2])$`.
- All queries use Drizzle ORM parameterized bindings—never string-concatenated SQL.
- `PRAGMA foreign_keys = ON` enforced on connection open.

## Backup & Export Safety

- Backup JSON is **unencrypted** in MVP; warn users clearly before sharing/exporting.
- **Export sanitization:** `exportBackup` exports financial records (`accounts`, `transactions`, `savings_entries`) and safe UI preferences (`theme`, `active_account_id`). **Never export `lock_enabled` or any security/credential data.**
- **Import validation:** `importBackup` verifies schema version, Zod field bounds, 1:1 savings mirrors, non-negative chronological running balances, and performs the entire restore inside a single atomic DB transaction (rolling back completely on any failure).

## Data Protection & Android Permissions

- SQLite DB (`spendly.db`) lives in Android private app storage.
- `android.allowBackup` set to `false` in `app.json` to prevent silent Google cloud backup leakage of unencrypted financial data.
- Minimal Android permissions: biometric authentication only when App Lock is used; no internet permission required for MVP features, no SMS, no contacts, no broad external storage permissions (uses Android share sheet / SAF document picker).
- No analytics SDKs, no crash reporting SDKs, and no logging of monetary amounts or transaction reasons in release builds.

## Repository Hygiene

- `.gitignore` excludes `*.db`, `*.db-wal`, `*.db-shm`, `*.sqlite`, `*-backup-*.json`, `.env`, keystores, and native build outputs.
- Never commit personal financial data, backups, or secrets.
