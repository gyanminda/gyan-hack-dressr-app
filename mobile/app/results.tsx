import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  Pressable,
  FlatList,
  Alert,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { X, RotateCcw, Share2, Trash2 } from 'lucide-react-native';
import { Button } from '@/components/Button';
import { deleteOutfit } from '@/api/outfits';
import { toApiError } from '@/api/client';
import { useGeneration } from '@/contexts/GenerationContext';
import { shareOutfit } from '@/lib/share';
import { colors } from '@/theme/colors';
import type { OutfitSummary } from '@/types';

export default function Results() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { latest } = useGeneration();
  const [activeIndex, setActiveIndex] = useState(0);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    if (!latest) {
      // Deep-linked without context — send them home.
      router.replace('/(tabs)');
    }
  }, [latest, router]);

  const outfits = useMemo(() => latest?.outfits ?? [], [latest]);
  const active: OutfitSummary | undefined = outfits[activeIndex];

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ index: number | null }> }) => {
      const first = viewableItems[0];
      if (first && typeof first.index === 'number') {
        setActiveIndex(first.index);
      }
    },
  ).current;

  const onShare = async () => {
    if (!active || sharing) return;
    setSharing(true);
    try {
      // Native share sheet handles both "Save to Photos" and share-to-app
      // (WhatsApp, Instagram, Messages, Mail, …) in a single picker.
      await shareOutfit({ imageUrl: active.image_url, title: active.title });
    } finally {
      setSharing(false);
    }
  };

  const onDelete = async () => {
    if (!active || deletingId) return;
    Alert.alert(
      'Delete this outfit?',
      "We'll remove it from your looks. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeletingId(active.id);
            try {
              await deleteOutfit(active.id);
              setDeletedIds((prev) => new Set(prev).add(active.id));
            } catch (e) {
              Alert.alert("Couldn't delete", toApiError(e).message);
            } finally {
              setDeletingId(null);
            }
          },
        },
      ],
    );
  };

  const onRetry = () => {
    if (!latest) {
      router.replace('/(tabs)');
      return;
    }
    router.replace({
      pathname: '/occasion',
      params: {
        photoUrl: latest.request.photoUrl,
        event: latest.request.event,
        style: latest.request.style,
      },
    });
  };

  if (!latest || !active) {
    return (
      <SafeAreaView style={[styles.safe, styles.dark]} edges={['top', 'bottom']}>
        <ActivityIndicator color={colors.white} />
      </SafeAreaView>
    );
  }

  const isDeleted = deletedIds.has(active.id);

  return (
    <SafeAreaView style={[styles.safe, styles.dark]} edges={['top', 'bottom']}>
      <FlatList
        ref={listRef}
        data={outfits}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(o) => o.id}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item }) => (
          <View style={{ width, height: '100%' }}>
            <Image
              source={{ uri: item.image_url }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          </View>
        )}
      />

      <View style={styles.topBar}>
        <Pressable onPress={() => router.replace('/(tabs)')} hitSlop={12}>
          <X size={22} color={colors.white} strokeWidth={1.5} />
        </Pressable>
        <View style={styles.dots}>
          {outfits.map((o, i) => (
            <View
              key={o.id}
              style={[styles.dot, i === activeIndex && styles.dotActive]}
            />
          ))}
        </View>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.sheet}>
        <Text style={styles.title}>{active.title}</Text>
        {!!active.description && (
          <Text style={styles.description} numberOfLines={3}>
            {active.description}
          </Text>
        )}
        {!!active.tags?.length && (
          <View style={styles.tagRow}>
            {active.tags.slice(0, 5).map((t) => (
              <View key={t} style={styles.tag}>
                <Text style={styles.tagText}>{t}</Text>
              </View>
            ))}
          </View>
        )}

        <Text style={styles.savedHint}>
          Automatically saved to your looks.
        </Text>

        <View style={styles.actions}>
          <Button
            variant="primary"
            onPress={onShare}
            loading={sharing}
            icon={<Share2 size={18} color={colors.white} strokeWidth={1.5} />}
            style={{ flex: 1 }}
          >
            Share
          </Button>
          <Pressable
            onPress={onRetry}
            style={styles.iconBtn}
            accessibilityLabel="Regenerate"
          >
            <RotateCcw size={20} color={colors.textPrimary} strokeWidth={1.5} />
          </Pressable>
          <Pressable
            onPress={onDelete}
            style={[styles.iconBtn, isDeleted && { opacity: 0.4 }]}
            disabled={isDeleted || deletingId === active.id}
            accessibilityLabel="Delete"
          >
            {deletingId === active.id ? (
              <ActivityIndicator color={colors.error} size="small" />
            ) : (
              <Trash2 size={20} color={colors.error} strokeWidth={1.5} />
            )}
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  dark: { backgroundColor: '#000' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dots: { flexDirection: 'row', gap: 6 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  dotActive: { backgroundColor: colors.white, width: 18 },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '500', color: colors.textPrimary },
  savedHint: {
    fontSize: 11,
    color: colors.success,
    fontWeight: '500',
    marginTop: 4,
  },
  description: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  tag: {
    backgroundColor: colors.grayLight,
    paddingHorizontal: 10,
    height: 24,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagText: { fontSize: 11, color: colors.textPrimary },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: colors.grayMid,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
});
