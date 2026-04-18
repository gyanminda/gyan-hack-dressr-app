import { ReactNode } from 'react';
import { Pressable, View, Text, StyleSheet } from 'react-native';
import { colors } from '@/theme/colors';

type Props = {
  label: string;
  onPress: () => void;
  color?: string;
  isActive?: boolean;
  icon?: ReactNode;
};

export function StoryCircle({
  label,
  onPress,
  color,
  isActive,
  icon,
}: Props) {
  return (
    <Pressable style={styles.wrapper} onPress={onPress}>
      <View
        style={[
          styles.circle,
          { backgroundColor: color ?? colors.primaryLight },
          isActive && styles.active,
        ]}
      >
        {icon ?? <Text style={styles.initial}>{label.charAt(0).toUpperCase()}</Text>}
      </View>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    width: 60,
    gap: 4,
  },
  circle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  active: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  initial: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.primaryDark,
  },
  label: {
    fontSize: 10,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
