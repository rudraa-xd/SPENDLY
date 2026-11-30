import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { EntryRow } from '@/components/EntryRow';
import { formatINR } from '@/lib/money';
import type { MonthLedgerTotals } from '@/services/transactionService';
import type { Transaction } from '@/types';

export interface TwoColumnLedgerProps {
  withdrawals: Transaction[];
  additions: Transaction[];
  totals: MonthLedgerTotals;
  accountNames: Record<string, string>;
  showAccountNames: boolean;
  onSelectEntry: (transaction: Transaction) => void;
}

export function TwoColumnLedger({
  withdrawals,
  additions,
  totals,
  accountNames,
  showAccountNames,
  onSelectEntry,
}: TwoColumnLedgerProps) {
  const { width } = useWindowDimensions();
  const isSideBySide = width >= 340;

  return (
    <View style={[styles.container, !isSideBySide && styles.stacked]}>
      <View style={styles.column}>
        <View style={[styles.colHeader, styles.withdrawHeader]}>
          <Text style={[styles.colTitle, styles.withdrawTitle]}>WITHDRAW</Text>
          <Text style={[styles.colTotal, styles.withdrawTitle]} testID="ledger-withdraw-total">
            {formatINR(totals.withdrawnPaise)}
          </Text>
        </View>
        {withdrawals.length === 0 ? (
          <View style={styles.emptyCol}>
            <Text style={styles.emptyText}>No withdrawals</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {withdrawals.map((txn) => (
              <EntryRow
                key={txn.id}
                transaction={txn}
                accountName={showAccountNames ? accountNames[txn.accountId] : undefined}
                compact
                onPress={onSelectEntry}
              />
            ))}
          </View>
        )}
      </View>

      <View style={styles.column}>
        <View style={[styles.colHeader, styles.addHeader]}>
          <Text style={[styles.colTitle, styles.addTitle]}>ADD ON</Text>
          <Text style={[styles.colTotal, styles.addTitle]} testID="ledger-add-total">
            {formatINR(totals.addedPaise)}
          </Text>
        </View>
        {additions.length === 0 ? (
          <View style={styles.emptyCol}>
            <Text style={styles.emptyText}>No additions</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {additions.map((txn) => (
              <EntryRow
                key={txn.id}
                transaction={txn}
                accountName={showAccountNames ? accountNames[txn.accountId] : undefined}
                compact
                onPress={onSelectEntry}
              />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  stacked: {
    flexDirection: 'column',
  },
  column: {
    flex: 1,
    width: '100%',
    gap: SPACING.sm,
  },
  colHeader: {
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderWidth: 1,
  },
  withdrawHeader: {
    backgroundColor: COLORS.withdrawRedBg,
    borderColor: COLORS.withdrawRedBorder,
  },
  addHeader: {
    backgroundColor: COLORS.addGreenBg,
    borderColor: COLORS.addGreenBorder,
  },
  colTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  colTotal: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '800',
  },
  withdrawTitle: {
    color: COLORS.withdrawRed,
  },
  addTitle: {
    color: COLORS.addGreen,
  },
  list: {
    gap: SPACING.xs,
  },
  emptyCol: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.md,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
});
