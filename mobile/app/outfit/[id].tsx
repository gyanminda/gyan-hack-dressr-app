import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Share2, Trash2, ExternalLink } from 'lucide-react-native';
import { Alert, Linking } from 'react-native';
import { goBackOr } from '@/lib/navigation';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { deleteOutfit, getOutfit } from '@/api/outfits';
import { toApiError } from '@/api/client';
import { shareOutfit } from '@/lib/share';
import { colors } from '@/theme/colors';
import type { OutfitFull, OutfitSource } from '@/types';

function cap(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

// Fields we hide from the generic outfit_details list — they render
// in a dedicated attribution card instead.
const ATTRIBUTION_FIELDS = new Set([
  'source',
  'photographer',
  'photographer_username',
  'photographer_url',
  'unsplash_url',
  'license',
]);

function AttributionCard({ details }: { details: Record<string, unknown> }) {
  const photographer =
    (details.photographer as string | undefined) ||
    (details.photographer_username as string | undefined) ||
    'Unsplash contributor';
  const unsplashUrl = details.unsplash_url as string | undefined;
  return (
    <Pressable
      onPress={() => {
        if (unsplashUrl) Linking.openURL(unsplashUrl);
      }}
      style={attrStyles.card}
    >
      <View style={attrStyles.textWrap}>
        <Text style={attrStyles.eyebrow}>Inspiration</Text>
        <Text style={attrStyles.title}>Photo by {photographer}</Text>
        <Text style={attrStyles.sub}>
          on Unsplash · free to use under the Unsplash License
        </Text>
      </View>
      <ExternalLink size={16} color={colors.textSecondary} strokeWidth={1.5} />
    </Pressable>
  );
}

const attrStyles = StyleSheet.create({
  card: {
    marginTop: 16,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  textWrap: { flex: 1 },
  eyebrow: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.primaryDark,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  title: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.primaryDark,
  },
  sub: {
    fontSize: 11,
    color: colors.primaryDark,
    marginTop: 1,
  },
});

export default function OutfitDetail() {
  const router = useRouter();
  const { id, source } = useLocalSearchParams<{ id: string; source?: string }>();
  const src = (source as OutfitSource) ?? 'explore';

  const [outfit, setOutfit] = useState<OutfitFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      setLoading(true);
      const o = await getOutfit(id);
      setOutfit(o);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwn = !outfit?.is_curated;

  const onShare = async () => {
    if (!outfit || sharing) return;
    setSharing(true);
    try {
      await shareOutfit({ imageUrl: outfit.image_url, title: outfit.title });
    } finally {
      setSharing(false);
    }
  };

  const onDelete = () => {
    if (!outfit || deleting) return;
    Alert.alert(
      'Delete this outfit?',
      "We'll remove it from your looks. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteOutfit(outfit.id);
              goBackOr('/(tabs)');
            } catch (e) {
              setDeleting(false);
              Alert.alert("Couldn't delete", toApiError(e).message);
            }
          },
        },
      ],
    );
  };

  const onTryOnMe = () => {
    if (!outfit) return;
    router.push({
      pathname: '/capture',
      params: {
        event: outfit.event,
        style: outfit.style,
        referenceId: outfit.id,
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => goBackOr('/(tabs)')} hitSlop={12}>
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.5} />
        </Pressable>
        <Text style={styles.title}>Outfit detail</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Couldn't load outfit</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <Pressable onPress={load} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : outfit ? (
        <>
          <ScrollView
            contentContainerStyle={{ paddingBottom: 120 }}
          >
            {/* Image gets its own rounded frame with top + side
                margins; body content flows below with matching side
                padding. No outer card wrapper. */}
            <View
              style={[
                styles.imageFrame,
                { aspectRatio: outfit.is_curated ? 3 / 4 : 1 },
              ]}
            >
              <Image
                source={{ uri: outfit.image_url }}
                style={styles.image}
                resizeMode="contain"
              />
            </View>
            <View style={styles.body}>
              <Text style={styles.outfitTitle}>{outfit.title}</Text>
              <Text style={styles.meta}>
                {cap(outfit.style)} · {cap(outfit.event)}
                {outfit.creator_handle ? ` · @${outfit.creator_handle}` : ''}
              </Text>

              {!!outfit.tags?.length && (
                <View style={styles.tagsRow}>
                  {outfit.tags.map((t) => (
                    // selected={true} forces the primary-blue pill
                    // style — on Outfit Detail the tags aren't
                    // interactive filters, they're descriptive labels
                    // that should read as brand-coloured badges.
                    <Chip key={t} label={t} selected={true} onPress={() => {}} />
                  ))}
                </View>
              )}

              {!!outfit.description && (
                <Text style={styles.description}>{outfit.description}</Text>
              )}

              {outfit.outfit_details && (
                <View style={styles.details}>
                  {Object.entries(outfit.outfit_details)
                    .filter(([k]) => !ATTRIBUTION_FIELDS.has(k))
                    .map(([k, v]) =>
                      v ? (
                        <View key={k} style={styles.detailRow}>
                          <Text style={styles.detailKey}>{cap(k)}</Text>
                          <Text style={styles.detailValue}>{String(v)}</Text>
                        </View>
                      ) : null,
                    )}
                </View>
              )}

              {outfit.outfit_details?.source === 'unsplash' && (
                <AttributionCard details={outfit.outfit_details} />
              )}
            </View>
          </ScrollView>

          <View style={styles.footer}>
            {isOwn ? (
              <>
                <Button
                  variant="primary"
                  onPress={onShare}
                  loading={sharing}
                  icon={
                    <Share2 size={18} color={colors.white} strokeWidth={1.5} />
                  }
                  style={{ flex: 1 }}
                >
                  Share
                </Button>
                <Pressable
                  onPress={onDelete}
                  disabled={deleting}
                  style={styles.heartBtn}
                  accessibilityLabel="Delete"
                >
                  {deleting ? (
                    <ActivityIndicator color={colors.error} size="small" />
                  ) : (
                    <Trash2 size={22} color={colors.error} strokeWidth={1.5} />
                  )}
                </Pressable>
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  onPress={onTryOnMe}
                  style={{ flex: 1 }}
                >
                  Try this on me
                </Button>
                <Pressable
                  onPress={onShare}
                  disabled={sharing}
                  style={styles.heartBtn}
                  accessibilityLabel="Share"
                >
                  {sharing ? (
                    <ActivityIndicator color={colors.primary} size="small" />
                  ) : (
                    <Share2
                      size={22}
                      color={colors.textPrimary}
                      strokeWidth={1.5}
                    />
                  )}
                </Pressable>
              </>
            )}
          </View>
        </>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.grayLight },
  header: {
    height: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 0.5,
    borderBottomColor: colors.grayMid,
    backgroundColor: colors.white,
  },
  title: { fontSize: 16, fontWeight: '500', color: colors.textPrimary },
  imageFrame: {
    marginTop: 16,
    marginHorizontal: 16,
    borderRadius: 16,
    overflow: 'hidden',
    // Matches the screen bg so the letterbox bars from
    // resizeMode="contain" blend in rather than reading as white
    // slabs beside the image.
    backgroundColor: colors.grayLight,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  body: { paddingHorizontal: 16, paddingTop: 16, gap: 8 },
  outfitTitle: {
    fontSize: 17,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  meta: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  description: {
    fontSize: 12,
    color: colors.textPrimary,
    lineHeight: 18,
    marginTop: 8,
  },
  details: {
    marginTop: 12,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    gap: 8,
  },
  detailKey: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    width: 96,
  },
  detailValue: {
    flex: 1,
    fontSize: 12,
    color: colors.textPrimary,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderTopWidth: 0.5,
    borderTopColor: colors.grayMid,
  },
  heartBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: colors.grayMid,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  errorTitle: { fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  errorBody: { fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
  retryBtn: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: { color: colors.white, fontSize: 13, fontWeight: '500' },
});
