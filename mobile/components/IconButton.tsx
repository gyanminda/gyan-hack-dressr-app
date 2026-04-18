import { ReactNode } from 'react';
import { Pressable, Text, StyleSheet, ViewStyle } from 'react-native';
import { colors } from '@/theme/colors';

type Size = 'sm' | 'md' | 'lg';

type Props = {
  icon: ReactNode;
  onPress: () => void;
  label?: string;
  active?: boolean;
  size?: Size;
  accessibilityLabel?: string;
  style?: ViewStyle;
};

const TOUCH_SIZE: Record<Size, number> = { sm: 32, md: 40, lg: 48 };

export function IconButton({
  icon,
  onPress,
  label,
  active,
  size = 'md',
  accessibilityLabel,
  style,
}: Props) {
  const dimension = TOUCH_SIZE[size];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={8}
      style={({ pressed }) => [
        styles.base,
        { minWidth: dimension, minHeight: dimension },
        pressed && styles.pressed,
        style,
      ]}
    >
      {icon}
      {label && (
        <Text style={[styles.label, active && styles.labelActive]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  pressed: {
    opacity: 0.6,
  },
  label: {
    fontSize: 10,
    color: colors.textSecondary,
    marginTop: 2,
    fontWeight: '400',
  },
  labelActive: {
    color: colors.primary,
    fontWeight: '500',
  },
});
