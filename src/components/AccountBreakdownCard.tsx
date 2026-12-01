import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatINR } from '@/lib/money';
import type { ReportAccountBreakdown } from '@/services/reportService';

export interface AccountBreakdownCardProps {
  items: ReportAccountBreakdown[];
  onSelectAccount?: (accountId: string) => void;
}

/**
 * Renders per-account income, expenditure, net cash flow, savings flow, and current tracked balances.
 */
export function AccountBreakdownCard({ items, onSelectAccount }: AccountBreakdownCardProps) {
  let maxExpense = 0;
  for (const item of items) {
    if (item.expensePaise > maxExpense) {
      maxExpense = item.expensePaise;
    }
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Account Breakdown</Text>
      <View style={styles.list}>
        {items.map((item) => {
          const isPositiveNet = item.netCashFlowPaise >= 0;
          const expenseSharePct =
            maxExpense > 0 && item.expensePaise > 0
              ? Math.max(4, Math.min(100, Math.round((item.expensePaise * 100) / maxExpense)))
              : 0;

          const cardContent = (
            <View style={styles.card}>
              <View style={styles.topRow}>
                <View style={styles.nameGroup}>
                  <Text style={styles.name}>{item.accountName}</Text>
                  {item.archivedAt ? (
                    <View style={styles.archivedBadge}>
                      <Text style={styles.archivedBadgeText}>Archived</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.trackedCol}>
                  <Text style={styles.trackedValue}>{formatINR(item.totalTrackedPaise)}</Text>
                  <Text style={styles.trackedSub}>
                    Avail {formatINR(item.availableBalancePaise)} • Saved{' '}
                    {formatINR(item.savingsBalancePaise)}
                  </Text>
                </View>
              </View>

              <View style={styles.flowGrid}>
                <View style={styles.flowCell}>
                  <Text style={styles.flowLabel}>Income</Text>
                  <Text style={[styles.flowValue, { color: COLORS.addGreen }]}>
                    +{formatINR(item.incomePaise)}
                  </Text>
                </View>
                <View style={styles.flowCell}>
                  <Text style={styles.flowLabel}>Expenses</Text>
                  <Text style={[styles.flowValue, { color: COLORS.withdrawRed }]}>
                    −{formatINR(item.expensePaise)}
                  </Text>
                </View>
                <View style={styles.flowCell}>
                  <Text style={styles.flowLabel}>Net Flow</Text>
                  <Text
                    style={[
                      styles.flowValue,
                      { color: isPositiveNet ? COLORS.addGreen : COLORS.withdrawRed },
                    ]}
                  >
                    {isPositiveNet ? '+' : ''}
                    {formatINR(item.netCashFlowPaise)}
                  </Text>
                </View>
              </View>

              {expenseSharePct > 0 ? (
                <View style={styles.shareTrack}>
                  <View style={[styles.shareFill, { width: `${expenseSharePct}%` }]} />
                </View>
              ) : null}

              <View style={styles.savingsRow}>
                <Text style={[styles.savingsText, { color: COLORS.savingsBlue }]}>
                  Saved: {formatINR(item.savedPaise)}
                </Text>
                <Text style={[styles.savingsText, { color: COLORS.savingsGold }]}>
                  Released: {formatINR(item.releasedPaise)}
                </Text>
              </View>
            </View>
          );

          if (!onSelectAccount) {
            return <View key={item.accountId}>{cardContent}</View>;
          }

          return (
            <Pressable
              key={item.accountId}
              accessibilityRole="button"
              onPress={() => onSelectAccount(item.accountId)}
              style={({ pressed }) => [pressed && styles.pressed]}
              testID={`report-account-${item.accountName}`}
            >
              {cardContent}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  nameGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  archivedBadge: {
    backgroundColor: COLORS.warningBg,
    borderRadius: RADII.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  archivedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.warningText,
  },
  trackedCol: {
    alignItems: 'flex-end',
  },
  trackedValue: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  trackedSub: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  flowGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  flowCell: {
    flex: 1,
    gap: 2,
  },
  flowLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  flowValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  shareTrack: {
    height: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceMuted,
    overflow: 'hidden',
  },
  shareFill: {
    height: '100%',
    borderRadius: RADII.pill,
    backgroundColor: COLORS.withdrawRed,
  },
  savingsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  savingsText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
