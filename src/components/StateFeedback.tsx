import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { COLORS, RADII, SPACING } from '@/constants/colors';

export function ErrorBanner({ message }: { message: string }) {
  return (
    <View style={styles.errorBox} testID="error-banner">
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export interface EmptyStateCardProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTestID?: string;
}

export function EmptyStateCard({
  title,
  description,
  actionLabel,
  onAction,
  actionTestID,
}: EmptyStateCardProps) {
  return (
    <View style={styles.emptyBox}>
      <BrandMark size={40} withBorder />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDesc}>{description}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
          testID={actionTestID}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  errorBox: {
    backgroundColor: COLORS.withdrawRedBg,
    borderWidth: 1,
    borderColor: COLORS.withdrawRedBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.withdrawRed,
  },
  emptyBox: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  actionBtn: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  pressed: {
    opacity: 0.85,
  },
});
