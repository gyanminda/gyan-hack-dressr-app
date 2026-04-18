import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
// No useSafeAreaInsets — keeping the gear inside the userBlock row
// means it naturally sits at the top-right of the stats row, not in
// the system status-bar area. The SafeAreaView on the outer
// container handles any top inset above it.
import { useRouter } from 'expo-router';
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Settings, Sparkles, Plus } from 'lucide-react-native';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { OutfitGridTile } from '@/components/OutfitGridTile';
import {
  getMyOutfits,
  getMyOutfitCounts,
  type MyOutfitCounts,
} from '@/api/outfits';
import { toApiError } from '@/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useConsent } from '@/contexts/ConsentContext';
import { uploadImage } from '@/lib/upload';
import { colors } from '@/theme/colors';
import type { OutfitFull } from '@/types';

const GRID_COLS = 3;
const GRID_GAP = 2;
const RECENT_LIMIT = 9;

export default function Profile() {
  const router = useRouter();
  const { user } = useAuth();
  const { me, setAvatar } = useConsent();
  const { width } = useWindowDimensions();

  const [recent, setRecent] = useState<OutfitFull[]>([]);
  const [counts, setCounts] = useState<MyOutfitCounts>({ all: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const tileSize = Math.floor(
    (width - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS,
  );

  const name = user?.displayName || 'You';
  const initial = name;

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, c] = await Promise.all([
        getMyOutfits({ limit: RECENT_LIMIT }),
        getMyOutfitCounts(),
      ]);
      setRecent(list.outfits);
      setCounts(c);
    } catch (e) {
      setError(toApiError(e).message);
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const onPickAvatar = async () => {
    if (uploadingAvatar) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Photos permission needed',
        'Enable photo access in Settings to choose a profile picture.',
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (result.canceled || !result.assets[0]?.uri) return;
    setUploadingAvatar(true);
    try {
      const publicUrl = await uploadImage(result.assets[0].uri, {
        filename: 'avatar.jpg',
        maxDimension: 512,
      });
      await setAvatar(publicUrl);
    } catch (e) {
      Alert.alert("Couldn't update photo", toApiError(e).message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const eventsCovered = Object.keys(counts).filter(
    (k) =>
      k !== 'all' &&
      k !== 'styles_count' &&
      typeof counts[k] === 'number' &&
      (counts[k] ?? 0) > 0,
  ).length;
  const stylesCovered = counts.styles_count ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {/* Gear lives INSIDE the userBlock row, absolute-positioned to
            its top-right corner. That's visually above the Styles 0/3
            stat column, safely below any status bar. */}
        <View style={styles.userBlock}>
          <Pressable
            onPress={onPickAvatar}
            accessibilityLabel="Change profile photo"
            style={styles.avatarTap}
          >
            <Avatar
              size="lg"
              imageUrl={me?.avatar_url ?? undefined}
              fallbackText={initial}
            />
            <View style={styles.cameraBadge}>
              {uploadingAvatar ? (
                <ActivityIndicator color={colors.white} size="small" />
              ) : (
                <Camera size={12} color={colors.white} strokeWidth={2} />
              )}
            </View>
          </Pressable>
          <View style={styles.stats}>
            <Stat label="Looks" value={counts.all.toString()} />
            <Stat label="Events" value={eventsCovered.toString()} />
            <Stat label="Styles" value={`${stylesCovered}/3`} />
          </View>
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={10}
            style={styles.settingsButton}
            accessibilityLabel="Settings"
          >
            <Settings
              size={20}
              color={colors.textSecondary}
              strokeWidth={1.5}
            />
          </Pressable>
        </View>

        <Text style={styles.name}>{name}</Text>
        {user?.email ? <Text style={styles.bio}>{user.email}</Text> : null}

        <View style={styles.ctaRow}>
          <Button
            variant="secondary"
            onPress={() => router.push('/capture')}
            style={{ flex: 1 }}
            icon={<Plus size={16} color={colors.textPrimary} strokeWidth={1.5} />}
          >
            New look
          </Button>
          <Button
            variant="secondary"
            onPress={() => router.push('/(tabs)')}
            style={{ flex: 1 }}
          >
            View all
          </Button>
        </View>

        <View style={styles.tabRow}>
          <Text style={styles.tabLabel}>Recent</Text>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Text style={styles.errorTitle}>Couldn't load your outfits</Text>
            <Text style={styles.errorBody}>{error}</Text>
          </View>
        ) : recent.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <Sparkles size={22} color={colors.primary} strokeWidth={1.5} />
            </View>
            <Text style={styles.emptyHeadline}>No looks yet</Text>
            <Text style={styles.emptySub}>
              Tap the + button below to generate your first outfit.
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {recent.map((o) => (
              <View
                key={o.id}
                style={{
                  width: tileSize,
                  height: tileSize,
                  marginRight: GRID_GAP,
                  marginBottom: GRID_GAP,
                }}
              >
                <OutfitGridTile
                  imageUrl={o.image_url}
                  size={tileSize}
                  eventLabel={o.event}
                  onPress={() =>
                    router.push(`/outfit/${o.id}?source=profile`)
                  }
                />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.offWhite },
  userBlock: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 24,
    gap: 16,
  },
  avatarTap: {
    position: 'relative',
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.offWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', minWidth: 56 },
  statValue: { fontSize: 18, fontWeight: '500', color: colors.textPrimary },
  statLabel: { fontSize: 10, color: colors.textSecondary, marginTop: 2 },
  name: {
    paddingHorizontal: 16,
    marginTop: 14,
    fontSize: 14,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  settingsButton: {
    // Anchored to the top-right corner of userBlock, so it sits above
    // the Styles 0/3 stat's top-right corner regardless of status-bar
    // height on different devices.
    position: 'absolute',
    top: 4,
    right: 8,
    zIndex: 10,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bio: {
    paddingHorizontal: 16,
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
  },
  tabRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.grayMid,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: GRID_GAP,
  },
  center: { padding: 24, alignItems: 'center', gap: 6 },
  errorTitle: { fontSize: 13, fontWeight: '500', color: colors.textPrimary },
  errorBody: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyWrap: {
    alignItems: 'center',
    padding: 32,
    gap: 8,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyHeadline: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  emptySub: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 17,
    maxWidth: 260,
  },
});
