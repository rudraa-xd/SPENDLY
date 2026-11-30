import { StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, RADII, SPACING } from '@/constants/colors';
import { formatINR, toPaise } from '@/lib/money';

export interface AmountInputProps {
  label: string;
  value: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  allowZero?: boolean;
  error?: string | null;
  testID?: string;
}

export function AmountInput({
  label,
  value,
  onChangeText,
  placeholder = '0.00',
  allowZero = false,
  error,
  testID,
}: AmountInputProps) {
  const trimmed = value.trim();
  const parsed = trimmed.length > 0 ? toPaise(trimmed) : null;
  const showPreview =
    parsed !== null && parsed.ok && (allowZero ? parsed.data >= 0 : parsed.data > 0);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputBox, error ? styles.inputError : null]}>
        <Text style={styles.currencyPrefix}>₹</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={COLORS.textMuted}
          keyboardType="decimal-pad"
          returnKeyType="done"
          style={styles.input}
          testID={testID}
        />
      </View>
      {showPreview ? <Text style={styles.preview}>Parsed: {formatINR(parsed.data)}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    minHeight: 50,
  },
  inputError: {
    borderColor: COLORS.withdrawRed,
  },
  currencyPrefix: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginRight: SPACING.sm,
  },
  input: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    paddingVertical: SPACING.sm,
  },
  preview: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.withdrawRed,
  },
});
