import { View, Text, Image, StyleSheet, ViewStyle } from 'react-native';
import { colors } from '@/theme/colors';

type Size = 'sm' | 'md' | 'lg' | 'xl';

type Props = {
  size?: Size;
  imageUrl?: string;
  fallbackText?: string;
  bgColor?: string;
  style?: ViewStyle;
};

const SIZES: Record<Size, number> = { sm: 30, md: 48, lg: 64, xl: 88 };
const FONT_SIZES: Record<Size, number> = { sm: 13, md: 20, lg: 26, xl: 44 };

export function Avatar({
  size = 'md',
  imageUrl,
  fallbackText,
  bgColor = colors.primary,
  style,
}: Props) {
  const dim = SIZES[size];
  const fontSize = FONT_SIZES[size];
  const initial = (fallbackText ?? '').trim().charAt(0).toUpperCase() || '•';

  return (
    <View
      style={[
        styles.base,
        { width: dim, height: dim, borderRadius: dim / 2, backgroundColor: bgColor },
        style,
      ]}
    >
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={{ width: dim, height: dim, borderRadius: dim / 2 }}
        />
      ) : (
        <Text style={[styles.initial, { fontSize }]}>{initial}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initial: {
    color: colors.white,
    fontWeight: '500',
  },
});
