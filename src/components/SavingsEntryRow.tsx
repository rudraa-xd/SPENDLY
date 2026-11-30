import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatLocalDateTimeDisplay } from '@/lib/date';
import { formatINR } from '@/lib/money';
import type { SavingsEntry } from '@/types';

export interface SavingsEntryRowProps {
  entry: SavingsEntry;
  accountName?: string;
  onPress?: (entry: SavingsEntry) => void;
}

/**
 * Displays a single savings deposit or release row with account tag, note, timestamp, and signed INR amount.
 */
export function SavingsEntryRow({ entry, accountName, onPress }: SavingsEntryRowProps) {
  const isDeposit = entry.kind === 'DEPOSIT';
  const amountColor = isDeposit ? COLORS.savingsBlue : COLORS.savingsGold;
  const amountPrefix = isDeposit ? '+' : '−';
  const typeLabel = isDeposit ? 'Saved' : 'Released';
  const primaryTitle = entry.note?.trim()
    ? entry.note.trim()
    : isDeposit
      ? 'Deposit to Savings'
      : 'Release to Available';

  const content = (
    <View style={styles.row}>
      <View style={styles.left}>
        <Text style={styles.title} numberOfLines={2}>
          {primaryTitle}
        </Text>
        <View style={styles.metaRow}>
          <Text style={[styles.typeBadge, isDeposit ? styles.depositBadge : styles.releaseBadge]}>
            {typeLabel}
          </Text>
          {accountName ? <Text style={styles.accountTag}>{accountName}</Text> : null}
          <Text style={styles.dateText}>{formatLocalDateTimeDisplay(entry.occurredAt)}</Text>
        </View>
      </View>
      <Text style={[styles.amount, { color: amountColor }]} numberOfLines={1}>
        {amountPrefix}
        {formatINR(entry.amountPaise)}
      </Text>
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onPress(entry)}
      style={({ pressed }) => [pressed && styles.pressed]}
      testID={`savings-entry-row-${entry.id}`}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  left: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  typeBadge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  depositBadge: {
    color: COLORS.savingsBlue,
    backgroundColor: COLORS.savingsBlueBg,
  },
  releaseBadge: {
    color: COLORS.savingsGold,
    backgroundColor: COLORS.warningBg,
  },
  accountTag: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  dateText: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  amount: {
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
