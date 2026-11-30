import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountSelectorChips } from '@/components/AccountSelectorChips';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { EmptyStateCard, ErrorBanner } from '@/components/StateFeedback';
import { TwoColumnLedger } from '@/components/TwoColumnLedger';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { useMonthEntries } from '@/hooks/useMonthEntries';
import { formatINR } from '@/lib/money';
import { useUiStore } from '@/store/uiStore';
import type { Transaction } from '@/types';

export default function MonthlyLedgerScreen() {
  const router = useRouter();
  const selectedAccountScope = useUiStore((s) => s.selectedAccountScope);
  const selectedMonthKey = useUiStore((s) => s.selectedMonthKey);
  const setSelectedAccountScope = useUiStore((s) => s.setSelectedAccountScope);
  const shiftSelectedMonth = useUiStore((s) => s.shiftSelectedMonth);

  const { data, loading, error } = useMonthEntries(selectedAccountScope, selectedMonthKey);
  const hasAccounts = data.accounts.length > 0;
  const effectiveScope =
    selectedAccountScope === 'ALL' || data.accounts.some((a) => a.id === selectedAccountScope)
      ? selectedAccountScope
      : 'ALL';

  const openNewEntry = (kind: 'add' | 'withdraw') => {
    const accountId = effectiveScope !== 'ALL' ? effectiveScope : data.accounts[0]?.id;
    if (accountId) {
      router.push({ pathname: '/entry/[kind]', params: { kind, accountId } });
    }
  };

  const openEditEntry = (txn: Transaction) => {
    router.push({
      pathname: '/entry/[kind]',
      params: { kind: 'edit', id: txn.id, monthKey: txn.monthKey },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Monthly Ledger</Text>
          {hasAccounts ? (
            <View style={styles.quickActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => openNewEntry('add')}
                style={[styles.quickBtn, styles.addBtn]}
                testID="ledger-quick-add"
              >
                <Text style={styles.quickBtnText}>+ Add</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => openNewEntry('withdraw')}
                style={[styles.quickBtn, styles.withdrawBtn]}
                testID="ledger-quick-withdraw"
              >
                <Text style={styles.quickBtnText}>− Withdraw</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {error ? <ErrorBanner message={error} /> : null}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={COLORS.primary} />
          </View>
        ) : !hasAccounts ? (
          <EmptyStateCard
            title="No accounts to display"
            description="Create a virtual account first to log and browse monthly withdrawals and additions."
            actionLabel="Create Account"
            onAction={() => router.push('/account/new')}
          />
        ) : (
          <>
            <AccountSelectorChips
              accounts={data.accounts}
              selectedAccountId={effectiveScope}
              onSelect={setSelectedAccountScope}
              includeAllOption
            />

            <MonthSwitcher
              monthKey={selectedMonthKey}
              onPrev={() => shiftSelectedMonth(-1)}
              onNext={() => shiftSelectedMonth(1)}
            />

            <View style={styles.summaryStrip}>
              <Text style={styles.summaryLabel}>Manual Income vs Expenses</Text>
              <View style={styles.summaryValues}>
                <Text style={[styles.summaryAmount, { color: COLORS.addGreen }]}>
                  +{formatINR(data.ledger.totals.incomePaise)}
                </Text>
                <Text style={styles.summarySep}>|</Text>
                <Text style={[styles.summaryAmount, { color: COLORS.withdrawRed }]}>
                  −{formatINR(data.ledger.totals.expensePaise)}
                </Text>
              </View>
            </View>

            <TwoColumnLedger
              withdrawals={data.ledger.withdrawals}
              additions={data.ledger.additions}
              totals={data.ledger.totals}
              accountNames={data.accountNames}
              showAccountNames={effectiveScope === 'ALL'}
              onSelectEntry={openEditEntry}
            />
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
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  quickActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  quickBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  addBtn: {
    backgroundColor: COLORS.addGreen,
  },
  withdrawBtn: {
    backgroundColor: COLORS.withdrawRed,
  },
  quickBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  loadingBox: {
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
  },
  summaryStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  summaryValues: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  summaryAmount: {
    fontSize: 13,
    fontWeight: '700',
  },
  summarySep: {
    color: COLORS.borderStrong,
  },
});
