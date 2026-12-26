import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { useAppLockContext } from '@/hooks/useAppLock';
import { cleanupStaleBackupExports } from '@/lib/backupIo';
import { formatLocalDateTimeDisplay } from '@/lib/date';
import {
  exportBackup,
  pickAndValidateBackup,
  restoreBackupFromJson,
  type ExportBackupResult,
  type PickedBackupPreview,
  type RestoreBackupResult,
} from '@/services/backupService';
import { useUiStore } from '@/store/uiStore';

type ValidPickedBackup = Extract<PickedBackupPreview, { canceled: false }>;

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const resetUiState = useUiStore((s) => s.resetUiState);
  const { lockEnabled, isAuthenticating, capability, refreshCapability, toggleAppLock } =
    useAppLockContext();

  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<ExportBackupResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [pickingRestore, setPickingRestore] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restorePreview, setRestorePreview] = useState<ValidPickedBackup | null>(null);
  const [restoreResult, setRestoreResult] = useState<RestoreBackupResult | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      void cleanupStaleBackupExports();
    };
  }, []);

  const handleExport = async () => {
    if (exporting) {
      return;
    }
    setExporting(true);
    setExportError(null);
    setExportResult(null);

    try {
      const res = await exportBackup();
      if (!res.ok) {
        setExportError(res.error.message);
        return;
      }
      setExportResult(res.data);
    } finally {
      setExporting(false);
    }
  };

  const handlePickRestore = async () => {
    if (pickingRestore || restoring) {
      return;
    }
    setPickingRestore(true);
    setRestoreError(null);
    setRestoreResult(null);
    setRestorePreview(null);

    try {
      const res = await pickAndValidateBackup();
      if (!res.ok) {
        setRestoreError(res.error.message);
        return;
      }
      if (!res.data.canceled) {
        setRestorePreview(res.data);
      }
    } finally {
      setPickingRestore(false);
    }
  };

  const handleConfirmRestore = () => {
    if (!restorePreview || restoring) {
      return;
    }
    setRestoring(true);
    setRestoreError(null);

    try {
      const res = restoreBackupFromJson(restorePreview.rawJson);
      if (!res.ok) {
        setRestoreError(res.error.message);
        return;
      }
      resetUiState();
      setRestoreResult(res.data);
      setRestorePreview(null);
    } finally {
      setRestoring(false);
    }
  };

  const handleToggleLock = async (nextValue: boolean) => {
    setLockError(null);
    setLockMessage(null);
    const res = await toggleAppLock(nextValue);
    if (!res.ok) {
      setLockError(res.error.message);
      return;
    }
    setLockMessage(
      res.data
        ? 'App Lock enabled. Spendly will lock on startup and after 30 seconds in the background.'
        : 'App Lock disabled.',
    );
  };

  const capabilityReady = capability?.canAuthenticate ?? false;
  const capabilityStatusText = capability
    ? capability.canAuthenticate
      ? capability.biometricsEnrolled
        ? 'Biometric & Device Screen Lock Available'
        : 'Device Screen Lock (PIN / Pattern / Password) Available'
      : 'No Screen Lock Enrolled on This Device'
    : 'Checking device authentication support...';

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.lg },
      ]}
    >
      <Stack.Screen options={{ title: 'Settings & Backup' }} />

      {/* 1. Export Backup */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Export JSON Backup</Text>
        <Text style={styles.description}>
          Exports all virtual accounts (including archived), transactions (including savings
          transfers and releases), savings entries, and non-sensitive UI preferences using exact
          integer paise. App Lock settings are never exported.
        </Text>

        <View style={styles.warningBox}>
          <Text style={styles.warningText}>
            Backups are unencrypted JSON files. Store and share them securely.
          </Text>
        </View>

        {exportError ? <ErrorBanner message={exportError} /> : null}

        {exportResult ? (
          <View style={styles.successBox} testID="settings-export-success">
            <Text style={styles.successTitle}>Backup Exported</Text>
            <Text style={styles.successText}>
              File: {exportResult.filename}
              {'\n'}Accounts: {exportResult.counts.accounts} • Transactions:{' '}
              {exportResult.counts.transactions} • Savings: {exportResult.counts.savingsEntries}
              {exportResult.shared
                ? '\nShare sheet opened for saving. Temporary cache copy will be cleaned automatically.'
                : '\nSaved to temporary app cache storage.'}
            </Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          disabled={exporting}
          onPress={handleExport}
          style={({ pressed }) => [
            styles.primaryBtn,
            exporting && styles.disabled,
            pressed && !exporting && styles.pressed,
          ]}
          testID="settings-export-backup"
        >
          {exporting ? (
            <ActivityIndicator size="small" color={COLORS.primaryText} />
          ) : (
            <Text style={styles.primaryBtnText}>Export JSON Backup</Text>
          )}
        </Pressable>
      </View>

      {/* 2. Restore Backup */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Restore Backup</Text>
        <Text style={styles.description}>
          Restores a validated Spendly v1 JSON backup from device storage. Every account, reference,
          savings mirror, and chronological balance is verified before modifying your database.
        </Text>

        <View style={styles.dangerNoteBox}>
          <Text style={styles.dangerNoteText}>
            Warning: Restore completely replaces all existing local financial data (it does not
            merge). Export a fresh backup before restoring.
          </Text>
        </View>

        {restoreError ? <ErrorBanner message={restoreError} /> : null}

        {restoreResult ? (
          <View style={styles.successBox} testID="settings-restore-success">
            <Text style={styles.successTitle}>Restore Complete</Text>
            <Text style={styles.successText}>
              Restored {restoreResult.accountsRestored} accounts,{' '}
              {restoreResult.transactionsRestored} transactions, and{' '}
              {restoreResult.savingsEntriesRestored} savings entries.
            </Text>
          </View>
        ) : null}

        {restorePreview ? (
          <View style={styles.confirmCard} testID="settings-restore-confirm-card">
            <Text style={styles.confirmTitle}>Confirm Full Data Replacement</Text>
            <Text style={styles.confirmMeta}>
              File: {restorePreview.fileName}
              {'\n'}Exported: {formatLocalDateTimeDisplay(restorePreview.backup.exportedAt)}
              {'\n'}Records: {restorePreview.backup.metadata.counts.accounts} accounts,{' '}
              {restorePreview.backup.metadata.counts.transactions} transactions,{' '}
              {restorePreview.backup.metadata.counts.savingsEntries} savings entries
            </Text>
            <Text style={styles.confirmWarning}>
              All existing accounts, transactions, and savings records on this device will be
              permanently replaced. Export a backup first if you need your current data.
            </Text>
            <View style={styles.confirmActions}>
              <Pressable
                accessibilityRole="button"
                disabled={restoring}
                onPress={() => setRestorePreview(null)}
                style={styles.cancelBtn}
                testID="settings-restore-cancel"
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={restoring}
                onPress={handleConfirmRestore}
                style={[styles.dangerConfirmBtn, restoring && styles.disabled]}
                testID="settings-restore-confirm"
              >
                {restoring ? (
                  <ActivityIndicator size="small" color={COLORS.primaryText} />
                ) : (
                  <Text style={styles.dangerConfirmText}>Replace Local Data</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={pickingRestore || restoring}
            onPress={handlePickRestore}
            style={({ pressed }) => [
              styles.secondaryBtn,
              (pickingRestore || restoring) && styles.disabled,
              pressed && styles.pressed,
            ]}
            testID="settings-pick-restore"
          >
            {pickingRestore ? (
              <ActivityIndicator size="small" color={COLORS.textPrimary} />
            ) : (
              <Text style={styles.secondaryBtnText}>Select Backup File to Restore</Text>
            )}
          </Pressable>
        )}
      </View>

      {/* 3. App Lock & Security */}
      <View style={styles.card}>
        <View style={styles.lockHeader}>
          <View style={styles.lockTitleWrap}>
            <Text style={styles.sectionTitle}>App Lock</Text>
            <Text style={styles.description}>
              Require device biometrics or screen lock on app launch and after 30 seconds in the
              background.
            </Text>
          </View>
          <Switch
            value={lockEnabled}
            disabled={isAuthenticating || (!lockEnabled && !capabilityReady)}
            onValueChange={handleToggleLock}
            trackColor={{ false: COLORS.borderStrong, true: COLORS.savingsBlue }}
            thumbColor={COLORS.surface}
            testID="settings-app-lock-switch"
          />
        </View>

        <View
          style={[
            styles.capabilityRow,
            capabilityReady ? styles.capabilityReady : styles.capabilityUnavailable,
          ]}
        >
          <Text
            style={[
              styles.capabilityText,
              { color: capabilityReady ? COLORS.addGreen : COLORS.warningText },
            ]}
            testID="settings-app-lock-capability"
          >
            {capabilityStatusText}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void refreshCapability();
            }}
            style={styles.recheckChip}
            testID="settings-app-lock-recheck"
          >
            <Text style={styles.recheckChipText}>Recheck</Text>
          </Pressable>
        </View>

        {!capabilityReady && capability?.reason ? (
          <Text style={styles.mutedNote} testID="settings-app-lock-reason">
            {capability.reason}
          </Text>
        ) : null}

        {lockError ? <ErrorBanner message={lockError} /> : null}

        {lockMessage ? (
          <View style={styles.successBox} testID="settings-app-lock-status">
            <Text style={styles.successText}>{lockMessage}</Text>
          </View>
        ) : null}

        <Text style={styles.mutedNote}>
          Spendly never stores fingerprints, PINs, or device passwords and works 100% offline.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  description: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  warningBox: {
    backgroundColor: COLORS.warningBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  warningText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.warningText,
  },
  dangerNoteBox: {
    backgroundColor: COLORS.withdrawRedBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.withdrawRedBorder,
    padding: SPACING.md,
  },
  dangerNoteText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.withdrawRed,
    lineHeight: 17,
  },
  successBox: {
    backgroundColor: COLORS.addGreenBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.addGreenBorder,
    padding: SPACING.md,
    gap: 4,
  },
  successTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.addGreen,
  },
  successText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.addGreen,
    lineHeight: 18,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  secondaryBtn: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  confirmCard: {
    backgroundColor: COLORS.withdrawRedBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.withdrawRedBorder,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  confirmTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.withdrawRed,
  },
  confirmMeta: {
    fontSize: 12,
    color: COLORS.textPrimary,
    fontWeight: '600',
    lineHeight: 18,
  },
  confirmWarning: {
    fontSize: 12,
    color: COLORS.withdrawRed,
    fontWeight: '600',
    lineHeight: 17,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  dangerConfirmBtn: {
    flex: 1,
    backgroundColor: COLORS.withdrawRed,
    borderRadius: RADII.sm,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  dangerConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  lockHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  lockTitleWrap: {
    flex: 1,
    gap: 4,
  },
  capabilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  capabilityReady: {
    backgroundColor: COLORS.addGreenBg,
  },
  capabilityUnavailable: {
    backgroundColor: COLORS.warningBg,
  },
  capabilityText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  recheckChip: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  recheckChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  mutedNote: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 17,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
  },
});
