import { Tabs } from 'expo-router';
import { TabBar } from '@/components/TabBar';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <TabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      {/* Explore is still routable via /(tabs)/explore (Home header
          search icon), but hidden from the bottom bar. */}
      <Tabs.Screen
        name="explore"
        options={{ title: 'Explore', href: null }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
