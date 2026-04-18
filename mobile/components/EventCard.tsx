import { Pressable, Text, StyleSheet } from 'react-native';
import { colors } from '@/theme/colors';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

export function EventCard({ label, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        selected && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.label, selected && styles.labelSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.grayLight,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
  },
  selected: { backgroundColor: colors.primary },
  pressed: { opacity: 0.8 },
  label: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '400',
  },
  labelSelected: {
    color: colors.white,
    fontWeight: '500',
  },
});
