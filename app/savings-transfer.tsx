import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountSelectorChips } from '@/components/AccountSelectorChips';
import { AmountInput } from '@/components/AmountInput';
import { ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatLocalDateInput, formatLocalTimeInput, parseLocalDateTimeToUtcIso } from '@/lib/date';
import { formatINR, paiseToInputString, toPaise } from '@/lib/money';
import { getAccount, listAccounts } from '@/services/accountService';
import {
  deleteSavingsEntry,
  listSavingsEntries,
  releaseToMain,
  saveFromMain,
  updateSavingsEntry,
} from '@/services/savingsService';
import type { SavingsEntry } from '@/types';

function findSavingsEntryById(entryId: string): SavingsEntry | null {
  const res = listSavingsEntries({});
  if (!res.ok) {
    return null;
  }
  return res.data.find((item) => item.id === entryId) ?? null;
}

export default function SavingsTransferModalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string; accountId?: string; id?: string }>();

  const isEditMode = params.mode === 'edit';
  const entryId = typeof params.id === 'string' ? params.id : '';

  const activeAccounts = useMemo(() => {
    const res = listAccounts({ includeArchived: false });
    return res.ok ? res.data : [];
  }, []);

  const existingEntry = useMemo(() => {
    if (!isEditMode || !entryId) {
      return null;
    }
    return findSavingsEntryById(entryId);
  }, [isEditMode, entryId]);

  const existingAccount = useMemo(() => {
    if (!existingEntry) {
      return null;
    }
    const res = getAccount({ accountId: existingEntry.accountId, includeArchived: true });
    return res.ok ? res.data : null;
  }, [existingEntry]);

  const effectiveKind: 'DEPOSIT' | 'RELEASE' = isEditMode
    ? (existingEntry?.kind ?? 'DEPOSIT')
    : params.mode === 'release'
      ? 'RELEASE'
      : 'DEPOSIT';

  const isDeposit = effectiveKind === 'DEPOSIT';
  const accentColor = isDeposit ? COLORS.savingsBlue : COLORS.savingsGold;
  const accentBg = isDeposit ? COLORS.savingsBlueBg : COLORS.warningBg;

  const [chosenAccountId, setChosenAccountId] = useState<string>(() => {
    if (isEditMode && existingEntry) {
      return existingEntry.accountId;
    }
    if (typeof params.accountId === 'string') {
      return params.accountId;
    }
    return '';
  });

  const [amountInput, setAmountInput] = useState<string>(() =>
    isEditMode && existingEntry ? paiseToInputString(existingEntry.amountPaise) : '',
  );
  const [note, setNote] = useState<string>(() =>
    isEditMode && existingEntry && existingEntry.note ? existingEntry.note : '',
  );
  const [dateInput, setDateInput] = useState<string>(() =>
    formatLocalDateInput(isEditMode && existingEntry ? existingEntry.occurredAt : new Date()),
  );
  const [timeInput, setTimeInput] = useState<string>(() =>
    formatLocalTimeInput(isEditMode && existingEntry ? existingEntry.occurredAt : new Date()),
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedAccount = useMemo(() => {
    if (isEditMode) {
      return existingAccount;
    }
    return activeAccounts.find((a) => a.id === chosenAccountId) ?? activeAccounts[0] ?? null;
  }, [isEditMode, existingAccount, activeAccounts, chosenAccountId]);

  const selectedAccountId = selectedAccount?.id ?? '';

  const screenTitle = isEditMode
    ? `Edit ${isDeposit ? 'Savings Deposit' : 'Savings Release'}`
    : isDeposit
      ? 'Save to Savings'
      : 'Release Savings';

  const applyPresetDate = (daysOffset: number) => {
    const target = new Date();
    target.setDate(target.getDate() + daysOffset);
    setDateInput(formatLocalDateInput(target));
  };

  const handleSubmit = () => {
    setError(null);

    if (!selectedAccountId) {
      setError('Please select an account.');
      return;
    }

    const parsedAmount = toPaise(amountInput);
    if (!parsedAmount.ok) {
      setError(parsedAmount.error.message);
      return;
    }

    if (parsedAmount.data <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }

    const parsedDate = parseLocalDateTimeToUtcIso(dateInput, timeInput);
    if (!parsedDate.ok) {
      setError(parsedDate.error.message);
      return;
    }

    const trimmedNote = note.trim();

    if (isEditMode) {
      const res = updateSavingsEntry({
        id: entryId,
        amountPaise: parsedAmount.data,
        note: trimmedNote.length > 0 ? trimmedNote : null,
        occurredAt: parsedDate.data,
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      router.back();
      return;
    }

    const res = isDeposit
      ? saveFromMain({
          accountId: selectedAccountId,
          amountPaise: parsedAmount.data,
          note: trimmedNote.length > 0 ? trimmedNote : undefined,
          occurredAt: parsedDate.data,
        })
      : releaseToMain({
          accountId: selectedAccountId,
          amountPaise: parsedAmount.data,
          note: trimmedNote.length > 0 ? trimmedNote : undefined,
          occurredAt: parsedDate.data,
        });

    if (!res.ok) {
      setError(res.error.message);
      return;
    }

    router.back();
  };

  const handleDelete = () => {
    setError(null);
    const res = deleteSavingsEntry({ id: entryId });
    if (!res.ok) {
      setError(res.error.message);
      setConfirmDelete(false);
      return;
    }
    router.back();
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <Stack.Screen options={{ title: screenTitle }} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.lg },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.kindBanner, { backgroundColor: accentBg }]}>
          <Text style={[styles.kindBannerText, { color: accentColor }]}>
            {isDeposit
              ? '◈ SAVE TO SAVINGS (Available → Savings)'
              : '↩ RELEASE SAVINGS (Savings → Available)'}
          </Text>
        </View>

        {isEditMode && !existingEntry ? (
          <ErrorBanner message="Savings entry could not be found." />
        ) : null}

        {error ? <ErrorBanner message={error} /> : null}

        {!isEditMode || existingEntry ? (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>Account</Text>
              {isEditMode ? (
                <View style={styles.lockedAccountBox}>
                  <Text style={styles.lockedAccountName}>{selectedAccount?.name ?? 'Account'}</Text>
                  {selectedAccount?.archivedAt ? (
                    <Text style={styles.archivedBadge}>Archived</Text>
                  ) : null}
                </View>
              ) : (
                <AccountSelectorChips
                  accounts={activeAccounts}
                  selectedAccountId={selectedAccountId}
                  onSelect={setChosenAccountId}
                />
              )}

              {selectedAccount ? (
                <View style={styles.balancePreviewRow}>
                  <Text style={styles.balancePreviewText}>
                    Available: {formatINR(selectedAccount.balancePaise)}
                  </Text>
                  <Text style={styles.balancePreviewDot}>•</Text>
                  <Text style={[styles.balancePreviewText, { color: COLORS.savingsBlue }]}>
                    Savings: {formatINR(selectedAccount.savingsPaise)}
                  </Text>
                </View>
              ) : null}
            </View>

            <AmountInput
              label="Amount (INR)"
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder="0.00"
              testID="savings-amount"
            />

            <View style={styles.field}>
              <Text style={styles.label}>Note / Description (Optional)</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={isDeposit ? 'e.g. Emergency fund, Goal' : 'e.g. Laptop repair'}
                placeholderTextColor={COLORS.textMuted}
                maxLength={120}
                style={styles.textInput}
                testID="savings-note"
              />
            </View>

            <View style={styles.field}>
              <View style={styles.dateHeader}>
                <Text style={styles.label}>Date & Time (Local)</Text>
                <View style={styles.presetRow}>
                  <Pressable onPress={() => applyPresetDate(0)} style={styles.presetChip}>
                    <Text style={styles.presetText}>Today</Text>
                  </Pressable>
                  <Pressable onPress={() => applyPresetDate(-1)} style={styles.presetChip}>
                    <Text style={styles.presetText}>Yesterday</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.dateTimeRow}>
                <TextInput
                  value={dateInput}
                  onChangeText={setDateInput}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={COLORS.textMuted}
                  style={[styles.textInput, styles.dateInput]}
                  testID="savings-date"
                />
                <TextInput
                  value={timeInput}
                  onChangeText={setTimeInput}
                  placeholder="HH:mm"
                  placeholderTextColor={COLORS.textMuted}
                  style={[styles.textInput, styles.timeInput]}
                  testID="savings-time"
                />
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.submitBtn,
                { backgroundColor: accentColor },
                pressed && styles.pressed,
              ]}
              testID="savings-submit"
            >
              <Text style={styles.submitText}>
                {isEditMode
                  ? 'Save Changes'
                  : isDeposit
                    ? 'Move to Savings'
                    : 'Release to Available'}
              </Text>
            </Pressable>

            {isEditMode ? (
              <View style={styles.deleteSection}>
                {!confirmDelete ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setConfirmDelete(true)}
                    style={styles.deleteTriggerBtn}
                    testID="savings-delete-trigger"
                  >
                    <Text style={styles.deleteTriggerText}>Delete Savings Entry</Text>
                  </Pressable>
                ) : (
                  <View style={styles.confirmBox}>
                    <Text style={styles.confirmText}>
                      Delete this savings entry? Both available and savings balances will be
                      recalculated.
                    </Text>
                    <View style={styles.confirmActions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmDelete(false)}
                        style={styles.cancelConfirmBtn}
                        testID="savings-delete-cancel"
                      >
                        <Text style={styles.cancelConfirmText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={handleDelete}
                        style={styles.confirmDeleteBtn}
                        testID="savings-delete-confirm"
                      >
                        <Text style={styles.confirmDeleteText}>Confirm Delete</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  kindBanner: {
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  kindBannerText: {
    fontSize: 13,
    fontWeight: '800',
  },
  field: {
    gap: SPACING.xs,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  lockedAccountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  lockedAccountName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  archivedBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.warningText,
    backgroundColor: COLORS.warningBg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  balancePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: 2,
  },
  balancePreviewText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  balancePreviewDot: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  textInput: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  dateHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  presetRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  presetChip: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  dateTimeRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  dateInput: {
    flex: 2,
  },
  timeInput: {
    flex: 1,
  },
  submitBtn: {
    borderRadius: RADII.md,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: SPACING.xs,
  },
  submitText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  pressed: {
    opacity: 0.85,
  },
  deleteSection: {
    marginTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
  },
  deleteTriggerBtn: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.withdrawRedBorder,
    backgroundColor: COLORS.withdrawRedBg,
    paddingVertical: SPACING.md,
    alignItems: 'center',
  },
  deleteTriggerText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.withdrawRed,
  },
  confirmBox: {
    backgroundColor: COLORS.withdrawRedBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.withdrawRedBorder,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  confirmText: {
    fontSize: 13,
    color: COLORS.withdrawRed,
    fontWeight: '600',
  },
  confirmActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  cancelConfirmBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cancelConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  confirmDeleteBtn: {
    flex: 1,
    backgroundColor: COLORS.withdrawRed,
    borderRadius: RADII.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  confirmDeleteText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
});
