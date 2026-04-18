import { Pressable, Text, StyleSheet } from 'react-native';
import { colors } from '@/theme/colors';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

export function Chip({ label, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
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
  chip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 99,
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.grayMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: {
    backgroundColor: colors.primary,
    // Border same colour as fill so it doesn't read as a halo
    // around the selected pill.
    borderColor: colors.primary,
  },
  pressed: {
    opacity: 0.8,
  },
  label: {
    fontSize: 11,
    fontWeight: '400',
    color: colors.textPrimary,
  },
  labelSelected: {
    fontWeight: '500',
    color: colors.white,
  },
});
