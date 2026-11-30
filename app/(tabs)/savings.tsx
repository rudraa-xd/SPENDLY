import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountSelectorChips } from '@/components/AccountSelectorChips';
import { SavingsEntryRow } from '@/components/SavingsEntryRow';
import { EmptyStateCard, ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { useSavings } from '@/hooks/useSavings';
import { formatINR } from '@/lib/money';
import { useUiStore } from '@/store/uiStore';
import type { SavingsEntry } from '@/types';

export default function SavingsScreen() {
  const router = useRouter();
  const selectedAccountScope = useUiStore((s) => s.selectedAccountScope);
  const setSelectedAccountScope = useUiStore((s) => s.setSelectedAccountScope);

  const { data, loading, error } = useSavings(selectedAccountScope);
  const hasAccounts = data.accounts.length > 0;
  const effectiveScope =
    selectedAccountScope === 'ALL' || data.accounts.some((a) => a.id === selectedAccountScope)
      ? selectedAccountScope
      : 'ALL';

  const openTransferModal = (mode: 'deposit' | 'release', explicitAccountId?: string) => {
    const targetAccountId =
      explicitAccountId ?? (effectiveScope !== 'ALL' ? effectiveScope : data.accounts[0]?.id);
    if (targetAccountId) {
      router.push({
        pathname: '/savings-transfer',
        params: { mode, accountId: targetAccountId },
      });
    } else {
      router.push({ pathname: '/savings-transfer', params: { mode } });
    }
  };

  const openEditModal = (entry: SavingsEntry) => {
    router.push({
      pathname: '/savings-transfer',
      params: { mode: 'edit', id: entry.id },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Savings</Text>
          {hasAccounts ? (
            <View style={styles.quickActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => openTransferModal('deposit')}
                style={({ pressed }) => [
                  styles.quickBtn,
                  styles.saveBtn,
                  pressed && styles.pressed,
                ]}
                testID="savings-quick-deposit"
              >
                <Text style={styles.saveBtnText}>+ Save</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => openTransferModal('release')}
                style={({ pressed }) => [
                  styles.quickBtn,
                  styles.releaseBtn,
                  pressed && styles.pressed,
                ]}
                testID="savings-quick-release"
              >
                <Text style={styles.releaseBtnText}>↩ Release</Text>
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
            title="No accounts yet"
            description="Create a virtual account first before transferring money into savings."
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

            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>
                {effectiveScope === 'ALL'
                  ? 'Total Savings'
                  : `${data.accountNames[effectiveScope] ?? 'Account'} Savings`}
              </Text>
              <Text style={styles.heroAmount} testID="savings-total-amount">
                {formatINR(data.summary.totalSavingsPaise)}
              </Text>

              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Total Deposited</Text>
                  <Text style={[styles.metricValue, { color: COLORS.savingsBlue }]}>
                    {formatINR(data.summary.totalDepositedPaise)}
                  </Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Total Released</Text>
                  <Text style={[styles.metricValue, { color: COLORS.savingsGold }]}>
                    {formatINR(data.summary.totalReleasedPaise)}
                  </Text>
                </View>
              </View>
            </View>

            {effectiveScope === 'ALL' && data.summary.byAccount.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Savings by Account</Text>
                <View style={styles.list}>
                  {data.summary.byAccount.map((item) => (
                    <Pressable
                      key={item.accountId}
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({ pathname: '/account/[id]', params: { id: item.accountId } })
                      }
                      style={({ pressed }) => [styles.accountCard, pressed && styles.pressed]}
                      testID={`savings-account-${item.accountName}`}
                    >
                      <View style={styles.accountTop}>
                        <Text style={styles.accountName}>{item.accountName}</Text>
                        <Text style={styles.accountSavingsValue}>
                          {formatINR(item.savingsPaise)}
                        </Text>
                      </View>
                      <View style={styles.accountMetaRow}>
                        <Text style={styles.accountMeta}>
                          Available: {formatINR(item.availablePaise)}
                        </Text>
                        <View style={styles.inlineActions}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => openTransferModal('deposit', item.accountId)}
                            style={styles.miniSaveChip}
                          >
                            <Text style={styles.miniSaveText}>+ Save</Text>
                          </Pressable>
                          {item.savingsPaise > 0 ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => openTransferModal('release', item.accountId)}
                              style={styles.miniReleaseChip}
                            >
                              <Text style={styles.miniReleaseText}>Release</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Savings History</Text>
              {data.entries.length === 0 ? (
                <EmptyStateCard
                  title="No savings transfers yet"
                  description="Transfer money from any account's available balance into savings without counting it as an expense."
                  actionLabel="Save Money"
                  onAction={() => openTransferModal('deposit')}
                  actionTestID="savings-empty-deposit"
                />
              ) : (
                <View style={styles.list}>
                  {data.entries.map((entry) => (
                    <SavingsEntryRow
                      key={entry.id}
                      entry={entry}
                      accountName={
                        effectiveScope === 'ALL' ? data.accountNames[entry.accountId] : undefined
                      }
                      onPress={openEditModal}
                    />
                  ))}
                </View>
              )}
            </View>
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  quickActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  quickBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.sm,
    borderWidth: 1,
  },
  saveBtn: {
    backgroundColor: COLORS.savingsBlue,
    borderColor: COLORS.savingsBlue,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  releaseBtn: {
    backgroundColor: COLORS.warningBg,
    borderColor: COLORS.savingsGold,
  },
  releaseBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.savingsGold,
  },
  loadingBox: {
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
  },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.xs,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  heroAmount: {
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.savingsBlue,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  metricBox: {
    flex: 1,
    gap: 2,
  },
  metricDivider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.md,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  section: {
    gap: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  list: {
    gap: SPACING.sm,
  },
  accountCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  accountSavingsValue: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.savingsBlue,
  },
  accountMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  accountMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  inlineActions: {
    flexDirection: 'row',
    gap: 6,
  },
  miniSaveChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.savingsBlueBg,
  },
  miniSaveText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.savingsBlue,
  },
  miniReleaseChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.warningBg,
  },
  miniReleaseText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.savingsGold,
  },
  pressed: {
    opacity: 0.8,
  },
});
