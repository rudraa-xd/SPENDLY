import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/BrandMark';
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
        <BrandMark size={76} withBorder />

        <Text style={styles.title}>Spendly is Locked</Text>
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
          accessibilityLabel="Unlock Spendly"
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
            <Text style={styles.unlockBtnText}>Unlock Spendly</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.brandBg,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xxl,
    gap: SPACING.md,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.brandCore,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#CBD5E1',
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
    backgroundColor: COLORS.brandViolet,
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
