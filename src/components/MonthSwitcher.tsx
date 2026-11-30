import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatMonthLabel } from '@/lib/date';

export interface MonthSwitcherProps {
  monthKey: string;
  onPrev: () => void;
  onNext: () => void;
}

export function MonthSwitcher({ monthKey, onPrev, onNext }: MonthSwitcherProps) {
  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous Month"
        onPress={onPrev}
        style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
        testID="month-prev"
      >
        <Text style={styles.navText}>‹ Prev</Text>
      </Pressable>

      <Text style={styles.label} testID="month-label">
        {formatMonthLabel(monthKey)}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next Month"
        onPress={onNext}
        style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
        testID="month-next"
      >
        <Text style={styles.navText}>Next ›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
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
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  pressed: {
    opacity: 0.75,
  },
});
