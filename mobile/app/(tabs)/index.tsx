import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Bot, Plus, Search, Sparkles } from 'lucide-react-native';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Logo } from '@/components/Logo';
import { OutfitCard } from '@/components/OutfitCard';
import {
  getMyOutfits,
  getMyOutfitCounts,
  type MyOutfitCounts,
} from '@/api/outfits';
import { toApiError } from '@/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { colors } from '@/theme/colors';
import type { FeedFilter, OutfitFull } from '@/types';

type FilterValue = 'all' | FeedFilter;

const FILTERS: { label: string; value: FilterValue }[] = [
  { label: 'All', value: 'all' },
  { label: 'Wedding', value: 'wedding' },
  { label: 'Reception', value: 'reception' },
  { label: 'Office', value: 'office' },
  { label: 'Traditional', value: 'traditional' },
  { label: 'Festival', value: 'festival' },
  { label: 'Party', value: 'party' },
  { label: 'Date', value: 'date' },
  { label: 'Casual', value: 'casual' },
];

export default function Home() {
  const router = useRouter();
  const { user } = useAuth();

  const [filter, setFilter] = useState<FilterValue>('all');
  const [items, setItems] = useState<OutfitFull[]>([]);
  const [counts, setCounts] = useState<MyOutfitCounts>({ all: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibleFilters = useMemo(
    // Only show chips that have at least one outfit — keeps the row
    // tight until the user has built up history. "All" always shows.
    () =>
      FILTERS.filter(
        (f) => f.value === 'all' || (counts[f.value] ?? 0) > 0,
      ),
    [counts],
  );

  const load = useCallback(
    async (nextFilter: FilterValue, replace: boolean) => {
      try {
        setError(null);
        const res = await getMyOutfits({
          filter: nextFilter,
          limit: 20,
        });
        setItems(res.outfits);
        setCursor(res.next_cursor ?? null);
      } catch (e) {
        setError(toApiError(e).message);
        if (replace) setItems([]);
      }
    },
    [],
  );

  const refreshCounts = useCallback(async () => {
    try {
      const c = await getMyOutfitCounts();
      setCounts(c);
    } catch {
      /* non-fatal — chips fall back to defaults */
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await Promise.all([load(filter, true), refreshCounts()]);
      setLoading(false);
    })();
  }, [filter, load, refreshCounts]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(filter, true), refreshCounts()]);
    setRefreshing(false);
  };

  const onEndReached = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await getMyOutfits({ filter, cursor, limit: 20 });
      setItems((prev) => [...prev, ...res.outfits]);
      setCursor(res.next_cursor ?? null);
    } catch (e) {
      /* swallow — user can pull-to-refresh to recover */
      console.warn('load more failed', toApiError(e).message);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, filter, loadingMore]);

  const onShare = async (o: OutfitFull) => {
    try {
      await Share.share({
        message: `${o.title} — generated on Dressr\n${o.image_url}`,
        url: o.image_url,
      });
    } catch {
      /* user cancelled */
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Logo size={28} variant="badge" withWordmark />
        <View style={styles.headerIcons}>
          <Pressable
            onPress={() => router.push('/(tabs)/explore')}
            hitSlop={8}
            accessibilityLabel="Search"
          >
            <Search size={20} color={colors.primary} strokeWidth={1.5} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/chat')}
            hitSlop={8}
            accessibilityLabel="Ask the AI stylist"
          >
            <Bot size={20} color={colors.primary} strokeWidth={1.5} />
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error && items.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Couldn't load your looks</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <Pressable onPress={() => load(filter, true)} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : counts.all === 0 ? (
        <EmptyState onStart={() => router.push('/capture')} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(o) => o.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {visibleFilters.map((f) => {
                  const count =
                    f.value === 'all' ? counts.all : counts[f.value] ?? 0;
                  const label = count > 0 ? `${f.label} ${count}` : f.label;
                  return (
                    <Chip
                      key={f.value}
                      label={label}
                      selected={filter === f.value}
                      onPress={() => setFilter(f.value)}
                    />
                  );
                })}
              </ScrollView>
            </View>
          }
          renderItem={({ item }) => (
            <OutfitCard
              id={item.id}
              variant="own"
              imageUrl={item.image_url}
              handle=""
              event={item.event}
              style={item.style}
              createdAt={item.created_at}
              onPress={() =>
                router.push(`/outfit/${item.id}?source=profile`)
              }
              onShare={() => onShare(item)}
            />
          )}
          contentContainerStyle={styles.list}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : !cursor && items.length > 4 ? (
              <Text style={styles.endText}>You're all caught up.</Text>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>
                No looks match this filter
              </Text>
              <Text style={styles.emptyBody}>
                Try a different event or create a new one.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

function EmptyState({ onStart }: { onStart: () => void }) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Sparkles size={28} color={colors.primary} strokeWidth={1.5} />
      </View>
      <Text style={styles.emptyHeadline}>Your wardrobe, reimagined</Text>
      <Text style={styles.emptySub}>
        Dressr turns a single photo of you into polished outfits for every
        occasion. Generate your first look to get started.
      </Text>
      <Button
        variant="primary"
        onPress={onStart}
        fullWidth
        icon={<Plus size={18} color={colors.white} strokeWidth={2} />}
      >
        Create my first look
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.offWhite },
  header: {
    height: 62,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    // No border-bottom — the chips row directly below is also white,
    // so the two flow together without a visible seam.
  },
  headerIcons: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  listHeader: {
    // Transparent — chips sit directly on the feed's grayLight bg
    // (showing through from the list container) and each chip is
    // its own white pill, so there's no enclosing white row behind
    // them.
    backgroundColor: 'transparent',
  },
  chipsRow: {
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  list: {
    // Padded on all sides so rounded cards have breathing room on
    // the grayLight feed. 12 px horizontal gives cards a visible
    // margin; 12 px top separates the chips row from the first card.
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 32,
    backgroundColor: colors.grayLight,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  errorTitle: { fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  errorBody: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: { color: colors.white, fontSize: 13, fontWeight: '500' },
  emptyTitle: { fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  emptyBody: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyHeadline: {
    fontSize: 20,
    fontWeight: '500',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  footerLoader: { paddingVertical: 20, alignItems: 'center' },
  endText: {
    textAlign: 'center',
    color: colors.textTertiary,
    fontSize: 11,
    paddingVertical: 16,
  },
});
