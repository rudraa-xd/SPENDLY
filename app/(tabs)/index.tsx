import { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButtons } from '@/components/ActionButtons';
import { BalanceCard } from '@/components/BalanceCard';
import { BrandMark } from '@/components/BrandMark';
import { EntryRow } from '@/components/EntryRow';
import { EmptyStateCard, ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { useDashboard } from '@/hooks/useDashboard';
import { formatMonthLabel, getLocalMonthKey } from '@/lib/date';
import { formatINR } from '@/lib/money';
import { useUiStore } from '@/store/uiStore';
import type { Transaction } from '@/types';

export default function DashboardScreen() {
  const router = useRouter();
  const selectedAccountScope = useUiStore((s) => s.selectedAccountScope);

  const currentMonthKey = useMemo(() => {
    const res = getLocalMonthKey(new Date());
    return res.ok ? res.data : '2026-01';
  }, []);

  const { data, loading, error } = useDashboard(currentMonthKey);
  const hasAccounts = data.accounts.length > 0;

  const openEntryModal = (kind: 'add' | 'withdraw') => {
    const preferredAccount =
      selectedAccountScope !== 'ALL' && data.accounts.some((a) => a.id === selectedAccountScope)
        ? selectedAccountScope
        : data.accounts[0]?.id;

    if (preferredAccount) {
      router.push({ pathname: '/entry/[kind]', params: { kind, accountId: preferredAccount } });
    } else {
      router.push({ pathname: '/entry/[kind]', params: { kind } });
    }
  };

  const openSavingsModal = (mode: 'deposit' | 'release') => {
    const preferredAccount =
      selectedAccountScope !== 'ALL' && data.accounts.some((a) => a.id === selectedAccountScope)
        ? selectedAccountScope
        : data.accounts[0]?.id;

    if (preferredAccount) {
      router.push({
        pathname: '/savings-transfer',
        params: { mode, accountId: preferredAccount },
      });
    } else {
      router.push({ pathname: '/savings-transfer', params: { mode } });
    }
  };

  const openEditModal = (txn: Transaction) => {
    router.push({
      pathname: '/entry/[kind]',
      params: { kind: 'edit', id: txn.id, monthKey: txn.monthKey },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <BrandMark size={38} withBorder />
            <View>
              <Text style={styles.brand}>Spendly</Text>
              <Text style={styles.subtitle}>Personal Offline Ledger</Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => router.push('/settings')}
              style={({ pressed }) => [styles.settingsIconBtn, pressed && styles.pressed]}
              testID="dashboard-settings-btn"
            >
              <Text style={styles.settingsIconText}>⚙</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/account/new')}
              style={({ pressed }) => [styles.newAccountBtn, pressed && styles.pressed]}
              testID="dashboard-new-account"
            >
              <Text style={styles.newAccountBtnText}>+ Account</Text>
            </Pressable>
          </View>
        </View>

        {error ? <ErrorBanner message={error} /> : null}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={COLORS.primary} />
          </View>
        ) : (
          <>
            <BalanceCard
              totalAvailablePaise={data.totalAvailablePaise}
              totalSavingsPaise={data.totalSavingsPaise}
              totalTrackedPaise={data.totalTrackedPaise}
              monthAddedPaise={data.monthAddedPaise}
              monthWithdrawnPaise={data.monthWithdrawnPaise}
              monthLabel={formatMonthLabel(currentMonthKey)}
            />

            <ActionButtons
              disabled={!hasAccounts}
              onAddMoney={() => openEntryModal('add')}
              onWithdraw={() => openEntryModal('withdraw')}
              onSave={() => openSavingsModal('deposit')}
            />

            {!hasAccounts ? (
              <EmptyStateCard
                title="No virtual accounts yet"
                description="Create your first virtual account (e.g. SBI, Cash, Wallet) with its starting INR balance to begin tracking."
                actionLabel="Create First Account"
                onAction={() => router.push('/account/new')}
                actionTestID="empty-create-account"
              />
            ) : (
              <>
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Virtual Accounts</Text>
                    <Pressable onPress={() => router.push('/(tabs)/accounts')}>
                      <Text style={styles.sectionLink}>Manage</Text>
                    </Pressable>
                  </View>
                  <View style={styles.cardList}>
                    {data.accounts.map((account) => (
                      <Pressable
                        key={account.id}
                        accessibilityRole="button"
                        onPress={() =>
                          router.push({ pathname: '/account/[id]', params: { id: account.id } })
                        }
                        style={({ pressed }) => [styles.accountRow, pressed && styles.pressed]}
                        testID={`dashboard-account-${account.name}`}
                      >
                        <View style={styles.accountLeft}>
                          <Text style={styles.accountName}>{account.name}</Text>
                          <Text style={styles.accountMeta}>
                            Opening {formatINR(account.openingBalancePaise)}
                          </Text>
                        </View>
                        <View style={styles.accountRight}>
                          <Text style={styles.accountBalance}>
                            {formatINR(account.balancePaise)}
                          </Text>
                          {account.savingsPaise > 0 ? (
                            <Text style={styles.accountSavings}>
                              Saved {formatINR(account.savingsPaise)}
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Recent Transactions</Text>
                    <Pressable onPress={() => router.push('/(tabs)/ledger')}>
                      <Text style={styles.sectionLink}>Monthly Ledger</Text>
                    </Pressable>
                  </View>
                  {data.recentTransactions.length === 0 ? (
                    <EmptyStateCard
                      title="No transactions yet"
                      description="Tap + Add Money or − Withdraw above to log your first entry."
                    />
                  ) : (
                    <View style={styles.cardList}>
                      {data.recentTransactions.map((txn) => (
                        <EntryRow
                          key={txn.id}
                          transaction={txn}
                          accountName={data.accountNames[txn.accountId]}
                          onPress={openEditModal}
                        />
                      ))}
                    </View>
                  )}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  brand: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  settingsIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsIconText: {
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  newAccountBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  newAccountBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  loadingBox: {
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
  },
  section: {
    gap: SPACING.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sectionLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.savingsBlue,
  },
  cardList: {
    gap: SPACING.sm,
  },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  accountLeft: {
    flex: 1,
    gap: 2,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  accountMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  accountRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  accountBalance: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  accountSavings: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.savingsBlue,
  },
  pressed: {
    opacity: 0.8,
  },
});
