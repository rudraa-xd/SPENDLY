# SECURITY — Spendly

## Threat Model

Spendly stores personal financial records locally on a single Android device. Primary threats are:

1. Unauthorized physical access to an unlocked phone or recent-app previews.
2. Accidental data loss (device loss/reset) or corrupted/tampered backup imports.
3. Invalid inputs or arithmetic bugs corrupting ledger balances.
4. Accidental leakage via cloud auto-backup, device-to-device transfers, leftover plaintext export files, debug logs, or Git commits.

There is **no backend server and no network attack surface** in Spendly.

## App Lock & Screen Protection

1. **No user login or registration** in Spendly.
2. Uses `expo-local-authentication` (Android biometric and/or device PIN/pattern/password).
3. **Enrollment check & toggle verification:** Both enabling and disabling App Lock require checking `hasHardwareAsync()` / `isEnrolledAsync()` and completing `authenticateDevice(...)`. If no secure device authentication is configured, enabling is blocked and disabling cannot bypass verification.
4. **Locked route unmounting:** While `isLocked` is `true`, `AppLockGate` mounts `LockScreen` exclusively instead of rendering financial routes (`<Stack>` is unmounted cleanly, not merely hidden via `display: 'none'`).
5. **Grace period & failure behavior:** Returning from background after the `30,000 ms` grace period or cold-starting requires authentication; failed/cancelled authentication keeps the app locked with no automatic data wipe.
6. **Screenshot & Recent Apps privacy:** Native Android sets `WindowManager.LayoutParams.FLAG_SECURE` in `MainActivity.onCreate()` (enforced via `plugins/withSpendlyAndroidHardening.js`) to block screenshots, screen recording, and Recent Apps previews.
7. Separate in-app custom PIN fallback is deferred to a future version.

## Input & Database Integrity

- Every service boundary validates input via Zod (`src/lib/validators.ts`).
- Money values are strictly safe non-negative/positive integer paise (`0` or `1` up to `9,999,999,999` paise = ₹9,99,99,999.99 per entry, validated via string parsing, never float multiplication), and cumulative sums/balances enforce `Number.MAX_SAFE_INTEGER` safety.
- Transaction / savings reasons and notes are trimmed and bounded (`reason`: 1–120 chars; `note`: optional, 1–120 chars; account `name`: 1–60 chars).
- `monthKey` validated against `^\d{4}-(0[1-9]|1[0-2])$`.
- All queries use Drizzle ORM parameterized bindings—never string-concatenated SQL.
- `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL` enforced on connection open.

## Backup & Export Safety

- Backup v1 JSON is **unencrypted**; the UI warns users clearly before exporting/sharing.
- **Temporary export staging & cleanup:** Exports are staged inside app cache (`Paths.cache/spendly-exports`), pruned on startup, Settings unmount, and before new exports, deleted immediately on share failure, and scheduled for post-share cleanup.
- **Export sanitization:** `exportBackup` exports financial records (`accounts`, `transactions`, `savings_entries`) and safe UI preferences (`theme`, `active_account_id`). **Never export `lock_enabled` or any security/credential data.** IO exceptions returned to UI use sanitized messages.
- **Import validation:** `pickAndValidateBackup` and `readBackupFileText` permit only `file://` and `content://` URIs (no `fetch()` fallback) and enforce a `10 MiB` (`10 * 1024 * 1024` byte) maximum file limit before `JSON.parse`. `validateBackupJson` verifies schema version, Zod field bounds, duplicate IDs, FK references, local-timezone `monthKey` vs `occurredAt` consistency, 1:1 savings mirrors, and non-negative chronological running balances before executing full replacement inside an atomic DB transaction.

## Data Protection & Android Permissions

- SQLite DB (`spendly.db`) lives in Android private app storage.
- `android:allowBackup="false"`, `android:dataExtractionRules="@xml/data_extraction_rules"`, and `android:fullBackupContent="@xml/backup_rules"` exclude databases, files, shared preferences, and external/root storage from Google cloud backup and Android 12+ device-to-device transfers.
- **Permission hardening:** `plugins/withSpendlyAndroidHardening.js` strips `INTERNET` and `SYSTEM_ALERT_WINDOW` from `src/main/AndroidManifest.xml` and `src/release/AndroidManifest.xml` (`tools:node="remove"`), leaving release APK builds offline-only with biometric/vibrate permissions (plus `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE` `maxSdkVersion="32"` inherited for legacy API <= 32 picker support). Debug builds retain `INTERNET` and `SYSTEM_ALERT_WINDOW` strictly for local Metro/DevSupport development.
- **Release signing notice:** Local generated `android/app/build.gradle` configures `release` builds with `signingConfigs.debug` for offline device testing only; always configure a private release keystore before any public APK or Play Store release.
- No analytics SDKs, no crash reporting SDKs, and no logging of monetary amounts or transaction reasons.

## Repository Hygiene

- `.gitignore` excludes `android/`, `ios/`, `.gradle/`, `node_modules/`, `.expo/`, `*.apk`, `*.aab`, `*.db*`, `*.sqlite*`, `*-backup-*.json`, `.env`, `credentials.json`, keystores/keys (`*.jks`, `*.keystore`, `*.pem`, etc.), and `design-exploration/`.
- Never commit personal financial data, backups, keystores, APKs, or secrets.
