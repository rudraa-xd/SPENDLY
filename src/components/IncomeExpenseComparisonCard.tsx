import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatINR } from '@/lib/money';

export interface IncomeExpenseComparisonCardProps {
  incomePaise: number;
  expensePaise: number;
  netCashFlowPaise: number;
  savedPaise: number;
  releasedPaise: number;
}

function ratioPercent(value: number, max: number): number {
  if (max <= 0 || value <= 0) {
    return 0;
  }
  return Math.max(4, Math.min(100, Math.round((value * 100) / max)));
}

/**
 * Displays horizontal Income vs Expenditure bars, Net Cash Flow, and separate Savings transfer flow.
 */
export function IncomeExpenseComparisonCard({
  incomePaise,
  expensePaise,
  netCashFlowPaise,
  savedPaise,
  releasedPaise,
}: IncomeExpenseComparisonCardProps) {
  const maxFlow = Math.max(incomePaise, expensePaise);
  const incomePct = ratioPercent(incomePaise, maxFlow);
  const expensePct = ratioPercent(expensePaise, maxFlow);
  const isPositiveNet = netCashFlowPaise >= 0;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Income vs Expenditure</Text>
        <View
          style={[
            styles.netPill,
            { backgroundColor: isPositiveNet ? COLORS.addGreenBg : COLORS.withdrawRedBg },
          ]}
        >
          <Text
            style={[
              styles.netPillText,
              { color: isPositiveNet ? COLORS.addGreen : COLORS.withdrawRed },
            ]}
            testID="report-net-cash-flow-badge"
          >
            Net {isPositiveNet ? '+' : ''}
            {formatINR(netCashFlowPaise)}
          </Text>
        </View>
      </View>

      <View style={styles.barGroup}>
        <View style={styles.barLabelRow}>
          <Text style={styles.barLabel}>Ordinary Income</Text>
          <Text style={[styles.barValue, { color: COLORS.addGreen }]} testID="report-income-value">
            +{formatINR(incomePaise)}
          </Text>
        </View>
        <View style={styles.track}>
          <View
            style={[styles.fill, { width: `${incomePct}%`, backgroundColor: COLORS.addGreen }]}
          />
        </View>
      </View>

      <View style={styles.barGroup}>
        <View style={styles.barLabelRow}>
          <Text style={styles.barLabel}>Ordinary Expenses</Text>
          <Text
            style={[styles.barValue, { color: COLORS.withdrawRed }]}
            testID="report-expense-value"
          >
            −{formatINR(expensePaise)}
          </Text>
        </View>
        <View style={styles.track}>
          <View
            style={[styles.fill, { width: `${expensePct}%`, backgroundColor: COLORS.withdrawRed }]}
          />
        </View>
      </View>

      <View style={styles.savingsDivider} />

      <View style={styles.savingsRow}>
        <View style={styles.savingsCell}>
          <Text style={styles.savingsLabel}>Saved (Transfers)</Text>
          <Text
            style={[styles.savingsValue, { color: COLORS.savingsBlue }]}
            testID="report-saved-value"
          >
            {formatINR(savedPaise)}
          </Text>
        </View>
        <View style={styles.savingsVBar} />
        <View style={styles.savingsCell}>
          <Text style={styles.savingsLabel}>Released to Main</Text>
          <Text
            style={[styles.savingsValue, { color: COLORS.savingsGold }]}
            testID="report-released-value"
          >
            {formatINR(releasedPaise)}
          </Text>
        </View>
      </View>
      <Text style={styles.footnote}>
        Savings deposits and releases are excluded from ordinary income and expenses.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  netPill: {
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  netPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  barGroup: {
    gap: 6,
  },
  barLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  barLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  barValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  track: {
    height: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  savingsDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginTop: 2,
  },
  savingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  savingsCell: {
    flex: 1,
    gap: 2,
  },
  savingsVBar: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.md,
  },
  savingsLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  savingsValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  footnote: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
});
