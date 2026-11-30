import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatINR } from '@/lib/money';

export interface BalanceCardProps {
  totalAvailablePaise: number;
  totalSavingsPaise: number;
  totalTrackedPaise: number;
  monthAddedPaise: number;
  monthWithdrawnPaise: number;
  monthLabel: string;
}

export function BalanceCard({
  totalAvailablePaise,
  totalSavingsPaise,
  totalTrackedPaise,
  monthAddedPaise,
  monthWithdrawnPaise,
  monthLabel,
}: BalanceCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.mainBlock}>
          <Text style={styles.label}>Total Available Balance</Text>
          <Text style={styles.heroAmount} testID="dashboard-available-balance">
            {formatINR(totalAvailablePaise)}
          </Text>
        </View>
        <View style={styles.trackedPill}>
          <Text style={styles.trackedLabel}>Total Tracked</Text>
          <Text style={styles.trackedAmount} testID="dashboard-tracked-money">
            {formatINR(totalTrackedPaise)}
          </Text>
        </View>
      </View>

      <View style={styles.savingsStrip}>
        <Text style={styles.savingsLabel}>Total Savings</Text>
        <Text style={styles.savingsValue} testID="dashboard-total-savings">
          {formatINR(totalSavingsPaise)}
        </Text>
      </View>

      <View style={styles.divider} />

      <Text style={styles.monthCaption}>{monthLabel} Summary</Text>
      <View style={styles.monthRow}>
        <View style={[styles.monthTile, styles.addTile]}>
          <Text style={styles.tileLabel}>Additions</Text>
          <Text style={[styles.tileAmount, styles.addText]} testID="dashboard-month-added">
            +{formatINR(monthAddedPaise)}
          </Text>
        </View>
        <View style={[styles.monthTile, styles.withdrawTile]}>
          <Text style={styles.tileLabel}>Withdrawals</Text>
          <Text style={[styles.tileAmount, styles.withdrawText]} testID="dashboard-month-withdrawn">
            -{formatINR(monthWithdrawnPaise)}
          </Text>
        </View>
      </View>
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.md,
    flexWrap: 'wrap',
  },
  mainBlock: {
    flex: 1,
    minWidth: 170,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  heroAmount: {
    marginTop: 4,
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  trackedPill: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    alignItems: 'flex-end',
  },
  trackedLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  trackedAmount: {
    marginTop: 2,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  savingsStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.savingsBlueBg,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  savingsLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.savingsBlue,
  },
  savingsValue: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.savingsBlue,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  monthCaption: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  monthRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  monthTile: {
    flex: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
  },
  addTile: {
    backgroundColor: COLORS.addGreenBg,
    borderColor: COLORS.addGreenBorder,
  },
  withdrawTile: {
    backgroundColor: COLORS.withdrawRedBg,
    borderColor: COLORS.withdrawRedBorder,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tileAmount: {
    marginTop: 4,
    fontSize: 16,
    fontWeight: '700',
  },
  addText: {
    color: COLORS.addGreen,
  },
  withdrawText: {
    color: COLORS.withdrawRed,
  },
});
