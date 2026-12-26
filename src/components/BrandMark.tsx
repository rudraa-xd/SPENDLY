import { Image, StyleSheet, View } from 'react-native';
import { COLORS } from '@/constants/colors';

const brandMarkSource = require('../../assets/brand-mark.png');

export interface BrandMarkProps {
  size?: number;
  withBorder?: boolean;
}

/**
 * Renders the official Spendly Aura Flow emblem at the requested square size.
 */
export function BrandMark({ size = 40, withBorder = false }: BrandMarkProps) {
  const radius = Math.round(size * 0.24);
  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: radius,
        },
        withBorder && styles.bordered,
      ]}
    >
      <Image
        accessibilityLabel="Spendly logo"
        source={brandMarkSource}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: COLORS.brandBg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bordered: {
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.35)',
  },
});
