import { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from '@/components/Logo';
import { colors } from '@/theme/colors';

export default function Splash() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    const timer = setTimeout(() => {
      if (loading) return;
      if (user) router.replace('/(tabs)');
      else router.replace('/(auth)/login');
    }, 1800);
    return () => clearTimeout(timer);
  }, [user, loading, router]);

  return (
    <View style={styles.container}>
      <Logo size={96} variant="glyph" color={colors.white} />
      <Text style={styles.wordmark}>Dressr</Text>
      <Text style={styles.tagline}>Dress for every moment</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  wordmark: {
    fontSize: 30,
    fontWeight: '600',
    color: colors.white,
    letterSpacing: -0.4,
    marginTop: 12,
  },
  tagline: {
    fontSize: 12,
    color: colors.primaryMid,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
});
