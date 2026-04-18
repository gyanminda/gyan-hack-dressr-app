import { Image, Pressable, StyleSheet, View, Text } from 'react-native';
import { colors } from '@/theme/colors';

type Props = {
  imageUrl: string;
  size: number;
  eventLabel?: string;
  onPress: () => void;
};

/**
 * Compact square image tile used in 2- and 3-column grids (Profile,
 * Saved-style lists). Keeps the event label as a subtle overlay so
 * small thumbnails stay browsable.
 */
export function OutfitGridTile({ imageUrl, size, eventLabel, onPress }: Props) {
  return (
    <Pressable onPress={onPress} style={{ width: size, height: size }}>
      <Image
        source={{ uri: imageUrl }}
        style={[StyleSheet.absoluteFill, { backgroundColor: '#0C0C0F' }]}
        resizeMode="cover"
      />
      {eventLabel ? (
        <View style={styles.tag}>
          <Text style={styles.tagText} numberOfLines={1}>
            {eventLabel}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tag: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  tagText: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.white,
  },
});
