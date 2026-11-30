import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmountInput } from '@/components/AmountInput';
import { EntryRow } from '@/components/EntryRow';
import { EmptyStateCard, ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { useAccountDetail } from '@/hooks/useAccountDetail';
import { formatINR, paiseToInputString, toPaise } from '@/lib/money';
import { archiveAccount, unarchiveAccount, updateAccount } from '@/services/accountService';

export default function AccountDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const accountId = typeof params.id === 'string' ? params.id : '';

  const { data, loading, error, refresh } = useAccountDetail(accountId);

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [openingInput, setOpeningInput] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="small" color={COLORS.primary} />
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={styles.errorContainer}>
        <ErrorBanner message={error ?? 'Account not found.'} />
      </View>
    );
  }

  const { account, transactions } = data;
  const isArchived = account.archivedAt !== null;

  const handleSaveEdit = () => {
    setActionError(null);
    const parsedOpening = toPaise(openingInput);
    if (!parsedOpening.ok) {
      setActionError(parsedOpening.error.message);
      return;
    }

    const res = updateAccount({
      accountId: account.id,
      name: nameInput,
      openingBalancePaise: parsedOpening.data,
    });

    if (!res.ok) {
      setActionError(res.error.message);
      return;
    }

    setEditing(false);
    refresh();
  };

  const handleToggleArchive = () => {
    setActionError(null);
    const res = isArchived
      ? unarchiveAccount({ accountId: account.id })
      : archiveAccount({ accountId: account.id });

    if (!res.ok) {
      setActionError(res.error.message);
      return;
    }

    setEditing(false);
    refresh();
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.lg },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.summaryCard}>
          <View style={styles.titleRow}>
            <Text style={styles.accountName} testID="account-detail-name">
              {account.name}
            </Text>
            <View style={[styles.statusBadge, isArchived && styles.archivedBadge]}>
              <Text style={[styles.statusText, isArchived && styles.archivedText]}>
                {isArchived ? 'Archived' : 'Active'}
              </Text>
            </View>
          </View>

          <Text style={styles.balanceLabel}>Available Balance</Text>
          <Text style={styles.balanceValue} testID="account-detail-balance">
            {formatINR(account.balancePaise)}
          </Text>

          <View style={styles.metaGrid}>
            <View style={styles.metaCell}>
              <Text style={styles.metaLabel}>Opening Balance</Text>
              <Text style={styles.metaValue} testID="account-detail-opening">
                {formatINR(account.openingBalancePaise)}
              </Text>
            </View>
            <View style={styles.metaCell}>
              <Text style={styles.metaLabel}>Savings</Text>
              <Text
                style={[styles.metaValue, { color: COLORS.savingsBlue }]}
                testID="account-detail-savings"
              >
                {formatINR(account.savingsPaise)}
              </Text>
            </View>
          </View>

          <View style={styles.actionRow}>
            {!isArchived ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setActionError(null);
                  if (!editing) {
                    setNameInput(account.name);
                    setOpeningInput(paiseToInputString(account.openingBalancePaise));
                  }
                  setEditing((prev) => !prev);
                }}
                style={[styles.secondaryBtn, styles.flexBtn]}
                testID="account-edit-toggle"
              >
                <Text style={styles.secondaryBtnText}>
                  {editing ? 'Cancel Edit' : 'Edit Account'}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={handleToggleArchive}
              style={[
                styles.secondaryBtn,
                styles.flexBtn,
                !isArchived ? styles.archiveBtn : styles.unarchiveBtn,
              ]}
              testID="account-archive-toggle"
            >
              <Text
                style={[
                  styles.secondaryBtnText,
                  !isArchived ? styles.archiveBtnText : styles.unarchiveBtnText,
                ]}
              >
                {isArchived ? 'Unarchive Account' : 'Archive Account'}
              </Text>
            </Pressable>
          </View>
        </View>

        {actionError ? <ErrorBanner message={actionError} /> : null}

        {editing && !isArchived ? (
          <View style={styles.editCard}>
            <Text style={styles.editHeading}>Edit Account Details</Text>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Account Name</Text>
              <TextInput
                value={nameInput}
                onChangeText={setNameInput}
                maxLength={60}
                style={styles.textInput}
                testID="account-edit-name"
              />
            </View>
            <AmountInput
              label="Opening Balance (INR)"
              value={openingInput}
              onChangeText={setOpeningInput}
              allowZero
              testID="account-edit-opening"
            />
            <Pressable
              accessibilityRole="button"
              onPress={handleSaveEdit}
              style={styles.saveBtn}
              testID="account-edit-save"
            >
              <Text style={styles.saveBtnText}>Save Changes</Text>
            </Pressable>
          </View>
        ) : null}

        {!isArchived ? (
          <View style={styles.actionsStack}>
            <View style={styles.quickEntryRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/entry/[kind]',
                    params: { kind: 'add', accountId: account.id },
                  })
                }
                style={[styles.entryBtn, { backgroundColor: COLORS.addGreen }]}
                testID="account-add-money"
              >
                <Text style={styles.entryBtnText}>+ Add Money</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/entry/[kind]',
                    params: { kind: 'withdraw', accountId: account.id },
                  })
                }
                style={[styles.entryBtn, { backgroundColor: COLORS.withdrawRed }]}
                testID="account-withdraw"
              >
                <Text style={styles.entryBtnText}>− Withdraw</Text>
              </Pressable>
            </View>
            <View style={styles.quickEntryRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/savings-transfer',
                    params: { mode: 'deposit', accountId: account.id },
                  })
                }
                style={[styles.entryBtn, styles.saveSavingsBtn]}
                testID="account-save-savings"
              >
                <Text style={styles.saveSavingsBtnText}>◈ Save to Savings</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/savings-transfer',
                    params: { mode: 'release', accountId: account.id },
                  })
                }
                style={[styles.entryBtn, styles.releaseSavingsBtn]}
                testID="account-release-savings"
              >
                <Text style={styles.releaseSavingsBtnText}>↩ Release Savings</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.historySection}>
          <Text style={styles.historyTitle}>Transaction History</Text>
          {isArchived ? (
            <EmptyStateCard
              title="Account is archived"
              description="All transactions and savings history remain preserved safely. Unarchive this account to view or edit entries."
            />
          ) : transactions.length === 0 ? (
            <EmptyStateCard
              title="No transactions yet"
              description="Entries recorded for this account will appear here."
            />
          ) : (
            <View style={styles.historyList}>
              {transactions.map((txn) => (
                <EntryRow
                  key={txn.id}
                  transaction={txn}
                  onPress={(selected) =>
                    router.push({
                      pathname: '/entry/[kind]',
                      params: { kind: 'edit', id: selected.id, monthKey: selected.monthKey },
                    })
                  }
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  errorContainer: {
    flex: 1,
    padding: SPACING.lg,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  summaryCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  accountName: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    flex: 1,
  },
  statusBadge: {
    backgroundColor: COLORS.addGreenBg,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  archivedBadge: {
    backgroundColor: COLORS.warningBg,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.addGreen,
  },
  archivedText: {
    color: COLORS.warningText,
  },
  balanceLabel: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  balanceValue: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  metaGrid: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.xs,
  },
  metaCell: {
    flex: 1,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
  },
  metaLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  metaValue: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  secondaryBtn: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  archiveBtn: {
    borderColor: COLORS.withdrawRedBorder,
    backgroundColor: COLORS.withdrawRedBg,
  },
  archiveBtnText: {
    color: COLORS.withdrawRed,
  },
  unarchiveBtn: {
    borderColor: COLORS.addGreenBorder,
    backgroundColor: COLORS.addGreenBg,
  },
  unarchiveBtnText: {
    color: COLORS.addGreen,
  },
  editCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  editHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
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
    minHeight: 46,
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  actionsStack: {
    gap: SPACING.sm,
  },
  quickEntryRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  entryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  saveSavingsBtn: {
    backgroundColor: COLORS.savingsBlueBg,
    borderWidth: 1,
    borderColor: COLORS.savingsBlue,
  },
  saveSavingsBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.savingsBlue,
  },
  releaseSavingsBtn: {
    backgroundColor: COLORS.warningBg,
    borderWidth: 1,
    borderColor: COLORS.savingsGold,
  },
  releaseSavingsBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.savingsGold,
  },
  historySection: {
    gap: SPACING.sm,
  },
  historyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  historyList: {
    gap: SPACING.sm,
  },
});
