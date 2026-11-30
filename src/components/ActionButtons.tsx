import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';

export interface ActionButtonsProps {
  disabled?: boolean;
  onAddMoney: () => void;
  onWithdraw: () => void;
  onSave?: () => void;
}

export function ActionButtons({
  disabled = false,
  onAddMoney,
  onWithdraw,
  onSave,
}: ActionButtonsProps) {
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add Money"
          disabled={disabled}
          onPress={onAddMoney}
          style={({ pressed }) => [
            styles.button,
            styles.addButton,
            disabled && styles.disabled,
            pressed && !disabled && styles.pressed,
          ]}
          testID="action-add-money"
        >
          <Text style={styles.buttonText}>+ Add Money</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Withdraw"
          disabled={disabled}
          onPress={onWithdraw}
          style={({ pressed }) => [
            styles.button,
            styles.withdrawButton,
            disabled && styles.disabled,
            pressed && !disabled && styles.pressed,
          ]}
          testID="action-withdraw"
        >
          <Text style={styles.buttonText}>− Withdraw</Text>
        </Pressable>
      </View>

      {onSave ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save to Savings"
          disabled={disabled}
          onPress={onSave}
          style={({ pressed }) => [
            styles.saveButton,
            disabled && styles.disabled,
            pressed && !disabled && styles.pressed,
          ]}
          testID="action-save"
        >
          <Text style={styles.saveButtonText}>◈ Move to Savings</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.sm,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  addButton: {
    backgroundColor: COLORS.addGreen,
  },
  withdrawButton: {
    backgroundColor: COLORS.withdrawRed,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  saveButton: {
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.savingsBlue,
    backgroundColor: COLORS.savingsBlueBg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  saveButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.savingsBlue,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.85,
  },
});
