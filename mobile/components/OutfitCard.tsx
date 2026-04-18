import { useEffect, useState } from 'react';
import { View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { Heart, Info, Bookmark, Share2 } from 'lucide-react-native';
import { Avatar } from './Avatar';
import { colors } from '@/theme/colors';

type Props = {
  id: string;
  imageUrl: string;
  handle: string;
  avatarUrl?: string;
  event: string;
  style: string;
  saved?: boolean;
  /**
   * Rendering mode:
   * - 'curated'  — inspiration content (Explore / Home feed).
   *                Heart toggles save/unsave.
   * - 'own'      — user's generated outfit (Home = your looks).
   *                Every outfit is auto-saved, so heart is confusing;
   *                we show a Share icon instead.
   */
  variant?: 'curated' | 'own';
  createdAt?: string;
  onPress: () => void;
  onToggleSave?: () => void;
  onShare?: () => void;
};

function cap(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function relativeDate(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = Date.now();
  const diffMs = now - d.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function OutfitCard({
  imageUrl,
  handle,
  avatarUrl,
  event,
  style,
  saved = false,
  variant = 'curated',
  createdAt,
  onPress,
  onToggleSave,
  onShare,
}: Props) {
  const [liked, setLiked] = useState(false);
  // Start with a sensible default (own=1:1, curated=3:4) and replace
  // with the real intrinsic aspect once the image reports its size.
  // This keeps the frame sized exactly to the image — no letterbox
  // padding, no crop, card height matches the image precisely.
  const [aspect, setAspect] = useState(variant === 'own' ? 1 : 3 / 4);
  const when = relativeDate(createdAt);

  useEffect(() => {
    let cancelled = false;
    Image.getSize(
      imageUrl,
      (w, h) => {
        if (!cancelled && w && h) setAspect(w / h);
      },
      () => {
        /* getSize can fail on signed URLs with headers — fall back to
           the onLoad handler which runs after decode. */
      },
    );
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {variant === 'curated' ? (
          <>
            <Avatar size="sm" imageUrl={avatarUrl} fallbackText={handle} />
            <View style={styles.headerText}>
              <Text style={styles.handle}>{handle}</Text>
              <Text style={styles.subtitle}>
                {cap(event)} · {cap(style)}
              </Text>
            </View>
          </>
        ) : (
          <View style={styles.headerText}>
            <Text style={styles.handle}>{cap(event)} · {cap(style)}</Text>
            {when ? <Text style={styles.subtitle}>{when}</Text> : null}
          </View>
        )}
      </View>

      <Pressable onPress={onPress}>
        {/* Frame aspect is set from the image's real intrinsic size
            (see onLoad below). resizeMode='cover' then fills the
            frame exactly — no crop because the frame matches source,
            no letterbox because there's no mismatch. */}
        <View style={[styles.imageFrame, { aspectRatio: aspect }]}>
          <Image
            source={{ uri: imageUrl }}
            style={styles.image}
            resizeMode="contain"
            onLoad={(e) => {
              const { width: w, height: h } = e.nativeEvent.source;
              if (w && h) setAspect(w / h);
            }}
          />
        </View>
      </Pressable>

      <View style={styles.actions}>
        {variant === 'curated' ? (
          <>
            <Pressable
              onPress={() => setLiked((x) => !x)}
              hitSlop={8}
              accessibilityLabel="Like"
            >
              <Heart
                size={20}
                color={liked ? colors.error : colors.textPrimary}
                fill={liked ? colors.error : 'transparent'}
                strokeWidth={1.5}
              />
            </Pressable>
            <Pressable hitSlop={8} onPress={onPress} accessibilityLabel="Details">
              <Info size={20} color={colors.textPrimary} strokeWidth={1.5} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable
              onPress={onToggleSave}
              hitSlop={8}
              accessibilityLabel={saved ? 'Unsave' : 'Save'}
            >
              <Bookmark
                size={20}
                color={saved ? colors.primary : colors.textPrimary}
                fill={saved ? colors.primary : 'transparent'}
                strokeWidth={1.5}
              />
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              hitSlop={8}
              onPress={onShare}
              accessibilityLabel="Share"
            >
              <Share2 size={20} color={colors.textPrimary} strokeWidth={1.5} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable hitSlop={8} onPress={onPress} accessibilityLabel="Details">
              <Info size={20} color={colors.textPrimary} strokeWidth={1.5} />
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 12,
    // Rounded card on the grayLight feed — the feed colour is
    // visibly different from white so the cards read as discrete
    // posts with gaps between them.
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerText: {
    flex: 1,
  },
  handle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  imageFrame: {
    width: '100%',
    backgroundColor: colors.grayLight,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
