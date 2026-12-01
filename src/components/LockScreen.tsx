import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';

export interface LockScreenProps {
  isAuthenticating: boolean;
  authError: string | null;
  onUnlock: () => void;
}

/**
 * Full-screen App Lock overlay hiding all financial data until native device authentication succeeds.
 */
export function LockScreen({ isAuthenticating, authError, onUnlock }: LockScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea} testID="app-lock-screen">
      <View style={styles.container}>
        <View style={styles.badge}>
          <Text style={styles.badgeIcon}>🔒</Text>
        </View>

        <Text style={styles.title}>SPENDLY is Locked</Text>
        <Text style={styles.subtitle}>
          Authenticate with your device biometrics or screen lock to access your offline ledger.
        </Text>

        {authError ? (
          <View style={styles.errorWrap}>
            <ErrorBanner message={authError} />
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Unlock SPENDLY"
          disabled={isAuthenticating}
          onPress={onUnlock}
          style={({ pressed }) => [
            styles.unlockBtn,
            isAuthenticating && styles.disabled,
            pressed && !isAuthenticating && styles.pressed,
          ]}
          testID="app-lock-unlock-btn"
        >
          {isAuthenticating ? (
            <ActivityIndicator size="small" color={COLORS.primaryText} />
          ) : (
            <Text style={styles.unlockBtnText}>Unlock SPENDLY</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xxl,
    gap: SPACING.md,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  badgeIcon: {
    fontSize: 30,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 320,
  },
  errorWrap: {
    width: '100%',
    marginTop: SPACING.xs,
  },
  unlockBtn: {
    marginTop: SPACING.sm,
    width: '100%',
    minHeight: 50,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  unlockBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.85,
  },
});
