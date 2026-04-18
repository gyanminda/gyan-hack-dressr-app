import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { GoogleLogo } from '@/components/GoogleLogo';
import { useAuth } from '@/contexts/AuthContext';
import { colors } from '@/theme/colors';

export default function Login() {
  const router = useRouter();
  const { signIn, signInWithGoogle, configured, googleReady } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onGoogle = async () => {
    if (!googleReady) {
      Alert.alert(
        'Google sign-in not configured',
        'Set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile/.env, then restart with `npx expo start -c`.',
      );
      return;
    }
    setError(null);
    setGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (e: any) {
      setError(e?.message ?? 'Google sign-in failed');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const onSubmit = async () => {
    setError(null);
    if (!email || !password) {
      setError('Email and password are required');
      return;
    }
    if (!configured) {
      Alert.alert(
        'Firebase not configured',
        'Add Firebase env vars to mobile/.env, then restart Expo.',
      );
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
      router.replace('/(tabs)');
    } catch (e: any) {
      setError(mapFirebaseError(e?.code) ?? 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.logoSquare}>
            <Text style={styles.logoLetter}>D</Text>
          </View>
          <Text style={styles.heading}>Welcome back</Text>
          <Text style={styles.subtext}>Log in to continue styling</Text>

          <View style={styles.form}>
            <Input
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <Input
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry
              error={error ?? undefined}
            />
            <Pressable style={styles.forgotWrapper} onPress={() => {}}>
              <Text style={styles.forgot}>Forgot password?</Text>
            </Pressable>

            <Button
              variant="primary"
              onPress={onSubmit}
              loading={submitting}
              fullWidth
            >
              Log in
            </Button>

            <View style={styles.dividerRow}>
              <View style={styles.divider} />
              <Text style={styles.orText}>or</Text>
              <View style={styles.divider} />
            </View>

            <Button
              variant="secondary"
              onPress={onGoogle}
              loading={googleSubmitting}
              icon={<GoogleLogo size={18} />}
              fullWidth
            >
              Continue with Google
            </Button>
          </View>
        </ScrollView>

        <Pressable style={styles.footer} onPress={() => router.push('/(auth)/signup')}>
          <Text style={styles.footerText}>
            New here? <Text style={styles.footerLink}>Sign up</Text>
          </Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function mapFirebaseError(code?: string): string | null {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password';
    case 'auth/invalid-email':
      return 'Invalid email address';
    case 'auth/too-many-requests':
      return 'Too many attempts, try again later';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.';
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  logoSquare: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  logoLetter: {
    color: colors.white,
    fontSize: 24,
    fontWeight: '500',
  },
  heading: {
    fontSize: 24,
    fontWeight: '500',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  subtext: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 24,
  },
  form: {
    gap: 4,
  },
  forgotWrapper: {
    alignSelf: 'flex-end',
    marginBottom: 16,
  },
  forgot: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.primary,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 16,
  },
  divider: {
    flex: 1,
    height: 0.5,
    backgroundColor: colors.grayMid,
  },
  orText: {
    fontSize: 11,
    color: colors.textTertiary,
  },
  footer: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  footerLink: {
    color: colors.primary,
    fontWeight: '500',
  },
});
