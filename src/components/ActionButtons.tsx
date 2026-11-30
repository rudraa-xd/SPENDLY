import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';

export interface ActionButtonsProps {
  disabled?: boolean;
  onAddMoney: () => void;
  onWithdraw: () => void;
}

export function ActionButtons({ disabled = false, onAddMoney, onWithdraw }: ActionButtonsProps) {
  return (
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
  );
}

const styles = StyleSheet.create({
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
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.85,
  },
});
