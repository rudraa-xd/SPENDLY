import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmountInput } from '@/components/AmountInput';
import { ErrorBanner } from '@/components/StateFeedback';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { toPaise } from '@/lib/money';
import { createAccount } from '@/services/accountService';

export default function NewAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [name, setName] = useState('');
  const [openingInput, setOpeningInput] = useState('0');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = () => {
    setError(null);

    const parsedPaise = toPaise(openingInput);
    if (!parsedPaise.ok) {
      setError(parsedPaise.error.message);
      return;
    }

    const res = createAccount({
      name,
      openingBalancePaise: parsedPaise.data,
    });

    if (!res.ok) {
      setError(res.error.message);
      return;
    }

    router.back();
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.lg },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.hint}>
          Virtual accounts mirror your real-world cash, bank, or wallet balances offline.
        </Text>

        {error ? <ErrorBanner message={error} /> : null}

        <View style={styles.field}>
          <Text style={styles.label}>Account Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. SBI, Cash, Wallet"
            placeholderTextColor={COLORS.textMuted}
            maxLength={60}
            returnKeyType="next"
            style={styles.textInput}
            testID="new-account-name"
          />
        </View>

        <AmountInput
          label="Opening Balance (INR)"
          value={openingInput}
          onChangeText={setOpeningInput}
          placeholder="0"
          allowZero
          testID="new-account-opening"
        />

        <Pressable
          accessibilityRole="button"
          onPress={handleSubmit}
          style={({ pressed }) => [styles.submitBtn, pressed && styles.pressed]}
          testID="new-account-submit"
        >
          <Text style={styles.submitText}>Create Account</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  textInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  submitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  pressed: {
    opacity: 0.85,
  },
});
