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
import { useAccounts } from '@/hooks/useAccounts';
import { formatLocalDateInput, formatLocalTimeInput, parseLocalDateTimeToUtcIso } from '@/lib/date';
import { paiseToInputString, toPaise } from '@/lib/money';
import {
  addMoney,
  deleteTransaction,
  listByMonth,
  listRecent,
  updateTransaction,
  withdrawMoney,
} from '@/services/transactionService';
import type { Transaction } from '@/types';

function findEditableTransaction(id: string, monthKey?: string): Transaction | null {
  const recentRes = listRecent({ accountId: 'ALL', limit: 100 });
  if (recentRes.ok) {
    const found = recentRes.data.find((t) => t.id === id);
    if (found) {
      return found;
    }
  }

  if (monthKey) {
    const monthRes = listByMonth({ accountId: 'ALL', monthKey });
    if (monthRes.ok) {
      const combined = [...monthRes.data.additions, ...monthRes.data.withdrawals];
      return combined.find((t) => t.id === id) ?? null;
    }
  }

  return null;
}

export default function EntryModalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    kind?: string;
    accountId?: string;
    id?: string;
    monthKey?: string;
  }>();

  const isEditMode = params.kind === 'edit' && typeof params.id === 'string';
  const entryId = typeof params.id === 'string' ? params.id : '';
  const paramMonthKey = typeof params.monthKey === 'string' ? params.monthKey : undefined;

  const { data: accountsData } = useAccounts(false);
  const activeAccounts = accountsData.activeAccounts;

  const existingTxn = useMemo(() => {
    if (!isEditMode || !entryId) {
      return null;
    }
    return findEditableTransaction(entryId, paramMonthKey);
  }, [isEditMode, entryId, paramMonthKey]);

  const effectiveKind: 'ADD' | 'WITHDRAW' = isEditMode
    ? (existingTxn?.kind ?? 'WITHDRAW')
    : params.kind === 'add'
      ? 'ADD'
      : 'WITHDRAW';

  const isAdd = effectiveKind === 'ADD';
  const accentColor = isAdd ? COLORS.addGreen : COLORS.withdrawRed;
  const accentBg = isAdd ? COLORS.addGreenBg : COLORS.withdrawRedBg;

  const [chosenAccountId, setChosenAccountId] = useState<string>(() => {
    if (isEditMode && existingTxn) {
      return existingTxn.accountId;
    }
    if (typeof params.accountId === 'string') {
      return params.accountId;
    }
    return '';
  });
  const [amountInput, setAmountInput] = useState<string>(() =>
    isEditMode && existingTxn ? paiseToInputString(existingTxn.amountPaise) : '',
  );
  const [reason, setReason] = useState<string>(() =>
    isEditMode && existingTxn ? existingTxn.reason : '',
  );
  const [dateInput, setDateInput] = useState<string>(() =>
    formatLocalDateInput(isEditMode && existingTxn ? existingTxn.occurredAt : new Date()),
  );
  const [timeInput, setTimeInput] = useState<string>(() =>
    formatLocalTimeInput(isEditMode && existingTxn ? existingTxn.occurredAt : new Date()),
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedAccountId = activeAccounts.some((a) => a.id === chosenAccountId)
    ? chosenAccountId
    : (activeAccounts[0]?.id ?? '');

  const screenTitle = isEditMode
    ? `Edit ${isAdd ? 'Addition' : 'Withdrawal'}`
    : isAdd
      ? 'Add Money'
      : 'Withdraw Money';

  const isSavingsLinked = isEditMode && existingTxn !== null && existingTxn.source !== 'MANUAL';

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

    if (isEditMode) {
      const res = updateTransaction({
        id: entryId,
        accountId: selectedAccountId,
        amountPaise: parsedAmount.data,
        reason,
        occurredAt: parsedDate.data,
      });

      if (!res.ok) {
        setError(res.error.message);
        return;
      }

      router.back();
      return;
    }

    const payload = {
      accountId: selectedAccountId,
      amountPaise: parsedAmount.data,
      reason,
      occurredAt: parsedDate.data,
    };

    const res = isAdd ? addMoney(payload) : withdrawMoney(payload);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }

    router.back();
  };

  const handleDelete = () => {
    setError(null);
    const res = deleteTransaction({ id: entryId });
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
            {isAdd ? '+ ADD ON (Green)' : '− WITHDRAW (Red)'}
          </Text>
        </View>

        {isEditMode && !existingTxn ? (
          <ErrorBanner message="Transaction could not be found." />
        ) : null}

        {isSavingsLinked ? (
          <ErrorBanner message="Savings-linked entries cannot be modified from the main ledger." />
        ) : null}

        {error ? <ErrorBanner message={error} /> : null}

        {(!isEditMode || existingTxn) && !isSavingsLinked ? (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>Account</Text>
              <AccountSelectorChips
                accounts={activeAccounts}
                selectedAccountId={selectedAccountId}
                onSelect={setChosenAccountId}
              />
            </View>

            <AmountInput
              label="Amount (INR)"
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder="0.00"
              testID="entry-amount"
            />

            <View style={styles.field}>
              <Text style={styles.label}>Reason</Text>
              <TextInput
                value={reason}
                onChangeText={setReason}
                placeholder={isAdd ? 'e.g. Salary, Refund' : 'e.g. Lunch, Groceries'}
                placeholderTextColor={COLORS.textMuted}
                maxLength={120}
                style={styles.textInput}
                testID="entry-reason"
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
                  testID="entry-date"
                />
                <TextInput
                  value={timeInput}
                  onChangeText={setTimeInput}
                  placeholder="HH:mm"
                  placeholderTextColor={COLORS.textMuted}
                  style={[styles.textInput, styles.timeInput]}
                  testID="entry-time"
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
              testID="entry-submit"
            >
              <Text style={styles.submitText}>
                {isEditMode ? 'Save Changes' : isAdd ? 'Add Money' : 'Withdraw Money'}
              </Text>
            </Pressable>

            {isEditMode ? (
              <View style={styles.deleteSection}>
                {!confirmDelete ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setConfirmDelete(true)}
                    style={styles.deleteTriggerBtn}
                    testID="entry-delete-trigger"
                  >
                    <Text style={styles.deleteTriggerText}>Delete Transaction</Text>
                  </Pressable>
                ) : (
                  <View style={styles.confirmBox}>
                    <Text style={styles.confirmText}>
                      Delete this transaction? Account balance will be recalculated.
                    </Text>
                    <View style={styles.confirmActions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmDelete(false)}
                        style={styles.cancelConfirmBtn}
                        testID="entry-delete-cancel"
                      >
                        <Text style={styles.cancelConfirmText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={handleDelete}
                        style={styles.confirmDeleteBtn}
                        testID="entry-delete-confirm"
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
    gap: SPACING.md,
  },
  kindBanner: {
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    alignSelf: 'flex-start',
  },
  kindBannerText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  textInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    minHeight: 48,
    fontSize: 15,
    fontWeight: '600',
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
  },
  presetText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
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
    marginTop: SPACING.xs,
    borderRadius: RADII.md,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  deleteSection: {
    marginTop: SPACING.sm,
  },
  deleteTriggerBtn: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.withdrawRedBorder,
    backgroundColor: COLORS.withdrawRedBg,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteTriggerText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.withdrawRed,
  },
  confirmBox: {
    backgroundColor: COLORS.withdrawRedBg,
    borderWidth: 1,
    borderColor: COLORS.withdrawRedBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  confirmText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.withdrawRed,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  cancelConfirmBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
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
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDeleteText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  pressed: {
    opacity: 0.85,
  },
});
