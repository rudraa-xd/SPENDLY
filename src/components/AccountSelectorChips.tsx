import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import type { Account } from '@/types';

export interface AccountSelectorChipsProps {
  accounts: Account[];
  selectedAccountId: string;
  onSelect: (accountId: string) => void;
  includeAllOption?: boolean;
}

export function AccountSelectorChips({
  accounts,
  selectedAccountId,
  onSelect,
  includeAllOption = false,
}: AccountSelectorChipsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {includeAllOption ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onSelect('ALL')}
          style={[styles.chip, selectedAccountId === 'ALL' && styles.chipSelected]}
          testID="account-chip-ALL"
        >
          <Text style={[styles.chipText, selectedAccountId === 'ALL' && styles.chipTextSelected]}>
            All Accounts
          </Text>
        </Pressable>
      ) : null}

      {accounts.map((account) => {
        const isSelected = selectedAccountId === account.id;
        return (
          <Pressable
            key={account.id}
            accessibilityRole="button"
            onPress={() => onSelect(account.id)}
            style={[styles.chip, isSelected && styles.chipSelected]}
            testID={`account-chip-${account.name}`}
          >
            <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>
              {account.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  chipSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipTextSelected: {
    color: COLORS.primaryText,
  },
});
