import { View, Pressable, Image, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Home, User, Plus } from 'lucide-react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useConsent } from '@/contexts/ConsentContext';
import { colors } from '@/theme/colors';

type TabName = 'index' | 'profile';

/**
 * 3-slot layout: [Home] [Create+] [Profile].
 * No text labels — icons only. The Profile slot shows the user's
 * avatar photo if they've uploaded one, otherwise the stock User
 * icon. Tapping still routes to the profile tab either way.
 */
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { me } = useConsent();
  const avatarUrl = me?.avatar_url ?? null;

  const activeRoute = state.routes[state.index].name;

  const goToTab = (name: TabName) => {
    const route = state.routes.find((r) => r.name === name);
    if (route) navigation.navigate(route.name as never);
  };

  const isHome = activeRoute === 'index';
  const isProfile = activeRoute === 'profile';

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <View style={styles.row}>
        <Pressable
          style={styles.tabItem}
          onPress={() => goToTab('index')}
          accessibilityRole="button"
          accessibilityLabel="Home"
        >
          <Home
            size={28}
            color={isHome ? colors.primary : colors.textSecondary}
            strokeWidth={1.5}
            fill={isHome ? colors.primary : 'transparent'}
          />
        </Pressable>

        <Pressable
          style={styles.createWrapper}
          accessibilityRole="button"
          accessibilityLabel="Create new outfit"
          onPress={() => router.push('/capture')}
        >
          <View style={styles.createButton}>
            <Plus size={22} color={colors.white} strokeWidth={2} />
          </View>
        </Pressable>

        <Pressable
          style={styles.tabItem}
          onPress={() => goToTab('profile')}
          accessibilityRole="button"
          accessibilityLabel="Profile"
        >
          {avatarUrl ? (
            <View
              style={[
                styles.avatarRing,
                isProfile && styles.avatarRingActive,
              ]}
            >
              <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
            </View>
          ) : (
            <User
              size={28}
              color={isProfile ? colors.primary : colors.textSecondary}
              strokeWidth={1.5}
              fill={isProfile ? colors.primary : 'transparent'}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const AVATAR_SIZE = 32;

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.white,
    borderTopWidth: 0.5,
    borderTopColor: colors.grayMid,
  },
  row: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    width: AVATAR_SIZE + 4,
    height: AVATAR_SIZE + 4,
    borderRadius: (AVATAR_SIZE + 4) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  avatarRingActive: {
    borderColor: colors.primary,
  },
  avatarImg: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
});
