import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  FlatList,
  Image,
  Pressable,
  ActivityIndicator,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Search } from 'lucide-react-native';
import { Chip } from '@/components/Chip';
import { getExplore } from '@/api/outfits';
import { toApiError } from '@/api/client';
import { colors } from '@/theme/colors';
import type { FeedFilter, OutfitFull } from '@/types';

const FILTERS: { label: string; value: FeedFilter }[] = [
  { label: 'Trending', value: 'trending' },
  { label: 'Wedding', value: 'wedding' },
  { label: 'Festival', value: 'festival' },
  { label: 'Office', value: 'office' },
  { label: 'Party', value: 'party' },
  { label: 'Reception', value: 'reception' },
  { label: 'Casual', value: 'casual' },
];

const GRID_GAP = 2;

export default function Explore() {
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string }>();
  const initialFilter = (params.filter as FeedFilter) ?? 'trending';

  const { width } = useWindowDimensions();
  const tileSize = (width - GRID_GAP) / 2;

  const [filter, setFilter] = useState<FeedFilter>(initialFilter);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<OutfitFull[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (f: FeedFilter) => {
    try {
      setError(null);
      setLoading(true);
      const res = await getExplore(f, 30);
      setItems(res.outfits);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(filter);
  }, [filter, load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (o) =>
        o.title.toLowerCase().includes(q) ||
        (o.description ?? '').toLowerCase().includes(q) ||
        (o.tags ?? []).some((t) => t.toLowerCase().includes(q)),
    );
  }, [items, query]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Explore</Text>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={16} color={colors.textSecondary} strokeWidth={1.5} />
          <TextInput
            placeholder="Search looks, occasions..."
            placeholderTextColor={colors.textTertiary}
            value={query}
            onChangeText={setQuery}
            style={styles.searchInput}
            autoCapitalize="none"
          />
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {FILTERS.map((f) => (
          <Chip
            key={f.value}
            label={f.label}
            selected={filter === f.value}
            onPress={() => setFilter(f.value)}
          />
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Couldn't load</Text>
          <Text style={styles.errorBody}>{error}</Text>
        </View>
      ) : (
        <FlatList
          data={visible}
          numColumns={2}
          keyExtractor={(o) => o.id}
          columnWrapperStyle={{ gap: GRID_GAP }}
          contentContainerStyle={{ gap: GRID_GAP, paddingBottom: 24 }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/outfit/${item.id}?source=explore`)}
            >
              <Image
                source={{ uri: item.image_url }}
                style={{ width: tileSize, height: tileSize, backgroundColor: colors.grayLight }}
              />
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>No results</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.offWhite },
  header: {
    height: 48,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderBottomWidth: 0.5,
    borderBottomColor: colors.grayMid,
    backgroundColor: colors.white,
  },
  title: { fontSize: 16, fontWeight: '500', color: colors.textPrimary },
  searchRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.white,
  },
  searchBox: {
    height: 38,
    borderRadius: 8,
    backgroundColor: colors.grayLight,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: colors.textPrimary,
  },
  chipsRow: {
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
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
  emptyTitle: { fontSize: 14, fontWeight: '500', color: colors.textPrimary },
});
