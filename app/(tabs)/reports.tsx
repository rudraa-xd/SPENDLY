import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountBreakdownCard } from '@/components/AccountBreakdownCard';
import { AccountSelectorChips } from '@/components/AccountSelectorChips';
import { IncomeExpenseComparisonCard } from '@/components/IncomeExpenseComparisonCard';
import { MonthlyTrendChart } from '@/components/MonthlyTrendChart';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { EmptyStateCard, ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { type ReportPeriodMode, useReports } from '@/hooks/useReports';
import { formatMonthLabel, shiftYear } from '@/lib/date';
import { formatINR } from '@/lib/money';
import { useUiStore } from '@/store/uiStore';

const PERIOD_OPTIONS: readonly { mode: ReportPeriodMode; label: string }[] = [
  { mode: 'month', label: 'Monthly' },
  { mode: 'year', label: 'Yearly' },
  { mode: 'all', label: 'All Time' },
];

export default function ReportsScreen() {
  const router = useRouter();
  const selectedAccountScope = useUiStore((s) => s.selectedAccountScope);
  const selectedMonthKey = useUiStore((s) => s.selectedMonthKey);
  const setSelectedAccountScope = useUiStore((s) => s.setSelectedAccountScope);
  const shiftSelectedMonth = useUiStore((s) => s.shiftSelectedMonth);

  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('month');
  const [selectedYear, setSelectedYear] = useState<string>(() => selectedMonthKey.slice(0, 4));
  const [archivedOverride, setArchivedOverride] = useState<boolean | null>(null);

  const effectiveIncludeArchived =
    archivedOverride !== null ? archivedOverride : periodMode === 'all';

  const { data, loading, error } = useReports({
    periodMode,
    accountScope: selectedAccountScope,
    monthKey: selectedMonthKey,
    year: selectedYear,
    includeArchived: effectiveIncludeArchived,
  });

  const handleSelectPeriodMode = (nextMode: ReportPeriodMode) => {
    setPeriodMode(nextMode);
    setArchivedOverride(null);
  };

  const handleShiftYear = (delta: number) => {
    const shifted = shiftYear(selectedYear, delta);
    if (shifted.ok) {
      setSelectedYear(shifted.data);
    }
  };

  const hasAccounts = data.accounts.length > 0;
  const hasPeriodActivity = data.ordinaryTransactionCount > 0 || data.savingsTransferCount > 0;
  const isPositiveNet = data.netCashFlowPaise >= 0;

  const periodTitle =
    periodMode === 'month'
      ? formatMonthLabel(selectedMonthKey)
      : periodMode === 'year'
        ? `Year ${selectedYear}`
        : 'All Recorded History';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Reports & Analytics</Text>
            <Text style={styles.subtitle}>{periodTitle}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setArchivedOverride(!effectiveIncludeArchived)}
            style={[
              styles.archivedToggleChip,
              effectiveIncludeArchived && styles.archivedToggleChipActive,
            ]}
            testID="reports-archived-toggle"
          >
            <Text
              style={[
                styles.archivedToggleText,
                effectiveIncludeArchived && styles.archivedToggleTextActive,
              ]}
            >
              {effectiveIncludeArchived ? 'Archived: On' : 'Archived: Off'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.segmentedRow}>
          {PERIOD_OPTIONS.map((opt) => {
            const active = periodMode === opt.mode;
            return (
              <Pressable
                key={opt.mode}
                accessibilityRole="button"
                onPress={() => handleSelectPeriodMode(opt.mode)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                testID={`report-mode-${opt.mode}`}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {error ? <ErrorBanner message={error} /> : null}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={COLORS.primary} />
          </View>
        ) : !hasAccounts ? (
          <EmptyStateCard
            title="No accounts yet"
            description="Create a virtual account and add transactions to unlock monthly, yearly, and all-time reports."
            actionLabel="Create Account"
            onAction={() => router.push('/account/new')}
          />
        ) : (
          <>
            <AccountSelectorChips
              accounts={data.accounts}
              selectedAccountId={data.effectiveScope}
              onSelect={setSelectedAccountScope}
              includeAllOption
            />

            {periodMode === 'month' ? (
              <MonthSwitcher
                monthKey={selectedMonthKey}
                onPrev={() => shiftSelectedMonth(-1)}
                onNext={() => shiftSelectedMonth(1)}
              />
            ) : periodMode === 'year' ? (
              <View style={styles.yearSwitcher}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous Year"
                  onPress={() => handleShiftYear(-1)}
                  style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
                  testID="year-prev"
                >
                  <Text style={styles.navText}>‹ Prev</Text>
                </Pressable>
                <Text style={styles.yearLabel} testID="year-label">
                  {selectedYear}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next Year"
                  onPress={() => handleShiftYear(1)}
                  style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
                  testID="year-next"
                >
                  <Text style={styles.navText}>Next ›</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.allTimeBanner}>
                <Text style={styles.allTimeTitle}>All-Time Financial Summary</Text>
                <Text style={styles.allTimeSubtitle}>
                  {effectiveIncludeArchived
                    ? 'Includes active and archived accounts'
                    : 'Active accounts only'}
                </Text>
              </View>
            )}

            <View style={styles.summaryCard}>
              <View style={styles.summaryTop}>
                <View>
                  <Text style={styles.summaryLabel}>Net Cash Flow</Text>
                  <Text
                    style={[
                      styles.summaryHero,
                      { color: isPositiveNet ? COLORS.addGreen : COLORS.withdrawRed },
                    ]}
                    testID="report-summary-net"
                  >
                    {isPositiveNet ? '+' : ''}
                    {formatINR(data.netCashFlowPaise)}
                  </Text>
                </View>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {data.ordinaryTransactionCount} txns • {data.savingsTransferCount} savings
                  </Text>
                </View>
              </View>

              <View style={styles.summaryGrid}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Income</Text>
                  <Text
                    style={[styles.metricValue, { color: COLORS.addGreen }]}
                    testID="report-summary-income"
                  >
                    +{formatINR(data.incomePaise)}
                  </Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Expenditure</Text>
                  <Text
                    style={[styles.metricValue, { color: COLORS.withdrawRed }]}
                    testID="report-summary-expense"
                  >
                    −{formatINR(data.expensePaise)}
                  </Text>
                </View>
              </View>

              <View style={styles.summaryGrid}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>
                    {periodMode === 'all' ? 'Current Available' : 'Period-End Available'}
                  </Text>
                  <Text style={styles.metricValue} testID="report-end-balance">
                    {formatINR(data.endBalancePaise)}
                  </Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>
                    {periodMode === 'all' ? 'Current Savings' : 'Period-End Savings'}
                  </Text>
                  <Text
                    style={[styles.metricValue, { color: COLORS.savingsBlue }]}
                    testID="report-end-savings"
                  >
                    {formatINR(data.endSavingsPaise)}
                  </Text>
                </View>
              </View>

              {periodMode === 'all' &&
              data.allTimeActiveTrackedPaise !== null &&
              data.allTimeOverallTrackedPaise !== null &&
              data.allTimeActiveTrackedPaise !== data.allTimeOverallTrackedPaise ? (
                <View style={styles.allTimeTrackedRow}>
                  <Text style={styles.allTimeTrackedText}>
                    Active Tracked: {formatINR(data.allTimeActiveTrackedPaise)} • Incl. Archived:{' '}
                    {formatINR(data.allTimeOverallTrackedPaise)}
                  </Text>
                </View>
              ) : null}
            </View>

            {!hasPeriodActivity ? (
              <EmptyStateCard
                title={`No activity in ${periodTitle}`}
                description="Log ordinary additions, withdrawals, or savings transfers to see period breakdowns."
              />
            ) : (
              <IncomeExpenseComparisonCard
                incomePaise={data.incomePaise}
                expensePaise={data.expensePaise}
                netCashFlowPaise={data.netCashFlowPaise}
                savedPaise={data.savedPaise}
                releasedPaise={data.releasedPaise}
              />
            )}

            <MonthlyTrendChart
              mode="cashflow"
              title={
                periodMode === 'month'
                  ? '6-Month Income vs Expense Trend'
                  : periodMode === 'year'
                    ? `${selectedYear} Income vs Expense Trend`
                    : 'All-Time Income vs Expense Trend'
              }
              series={data.trendSeries}
              emptyMessage="No ordinary income or expenses recorded across this chart window."
            />

            <MonthlyTrendChart
              mode="savings"
              title={
                periodMode === 'month'
                  ? '6-Month Savings Trend'
                  : periodMode === 'year'
                    ? `${selectedYear} Savings Trend`
                    : 'All-Time Savings Trend'
              }
              series={data.trendSeries}
              emptyMessage="No savings balance or transfer activity across this chart window."
            />

            {data.accountBreakdown.length > 0 ? (
              <AccountBreakdownCard
                items={data.accountBreakdown}
                onSelectAccount={(accountId) =>
                  router.push({ pathname: '/account/[id]', params: { id: accountId } })
                }
              />
            ) : null}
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
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 2,
  },
  archivedToggleChip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  archivedToggleChipActive: {
    backgroundColor: COLORS.warningBg,
    borderColor: COLORS.savingsGold,
  },
  archivedToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  archivedToggleTextActive: {
    color: COLORS.warningText,
  },
  segmentedRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.md,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADII.sm,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  loadingBox: {
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
  },
  yearSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  navBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceMuted,
  },
  navText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  yearLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  allTimeBanner: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  allTimeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  allTimeSubtitle: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  summaryCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  summaryHero: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 2,
  },
  countBadge: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
    gap: 2,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  metricValue: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  allTimeTrackedRow: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.xs,
  },
  allTimeTrackedText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  pressed: {
    opacity: 0.75,
  },
});
