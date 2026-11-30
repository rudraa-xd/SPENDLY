import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatLocalDateTimeDisplay } from '@/lib/date';
import { formatINR } from '@/lib/money';
import type { Transaction } from '@/types';

export interface EntryRowProps {
  transaction: Transaction;
  accountName?: string;
  compact?: boolean;
  onPress?: (transaction: Transaction) => void;
}

export function EntryRow({ transaction, accountName, compact = false, onPress }: EntryRowProps) {
  const isAdd = transaction.kind === 'ADD';
  const amountColor = isAdd ? COLORS.addGreen : COLORS.withdrawRed;
  const amountPrefix = isAdd ? '+' : '−';
  const isSavingsLinked = transaction.source !== 'MANUAL';

  const content = (
    <View style={[styles.row, compact && styles.rowCompact]}>
      <View style={styles.left}>
        <Text style={styles.reason} numberOfLines={compact ? 2 : 1}>
          {transaction.reason}
        </Text>
        <View style={styles.metaRow}>
          {accountName ? <Text style={styles.accountTag}>{accountName}</Text> : null}
          <Text style={styles.dateText}>{formatLocalDateTimeDisplay(transaction.occurredAt)}</Text>
          {isSavingsLinked ? <Text style={styles.savingsTag}>Savings</Text> : null}
        </View>
      </View>
      <Text style={[styles.amount, { color: amountColor }]} numberOfLines={1}>
        {amountPrefix}
        {formatINR(transaction.amountPaise)}
      </Text>
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onPress(transaction)}
      style={({ pressed }) => [pressed && styles.pressed]}
      testID={`entry-row-${transaction.id}`}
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
  rowCompact: {
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
  },
  left: {
    flex: 1,
    gap: 3,
  },
  reason: {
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
  savingsTag: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.savingsBlue,
    backgroundColor: COLORS.savingsBlueBg,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  amount: {
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
