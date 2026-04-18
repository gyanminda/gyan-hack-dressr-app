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
import { ArrowLeft } from 'lucide-react-native';
import { goBackOr } from '@/lib/navigation';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useAuth } from '@/contexts/AuthContext';
import { colors } from '@/theme/colors';

export default function Signup() {
  const router = useRouter();
  const { signUp, configured } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async () => {
    setError(null);
    if (!name || !email || !password) {
      setError('All fields are required');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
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
      await signUp(name, email, password);
      router.replace('/(tabs)');
    } catch (e: any) {
      setError(mapFirebaseError(e?.code) ?? 'Sign up failed');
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
        <View style={styles.topBar}>
          <Pressable onPress={() => goBackOr('/(auth)/login')} hitSlop={12}>
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.5} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.heading}>Create account</Text>
          <Text style={styles.subtext}>Join Dressr in seconds</Text>

          <View style={styles.form}>
            <Input
              label="Full name"
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              autoCapitalize="words"
            />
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
              hint="Min. 8 characters"
              error={error ?? undefined}
            />

            <Text style={styles.terms}>
              By creating an account you agree to our{' '}
              <Text style={styles.link}>Terms</Text> and{' '}
              <Text style={styles.link}>Privacy Policy</Text>.
            </Text>

            <Button
              variant="primary"
              onPress={onSubmit}
              loading={submitting}
              fullWidth
            >
              Create account
            </Button>
          </View>
        </ScrollView>

        <Pressable style={styles.footer} onPress={() => router.replace('/(auth)/login')}>
          <Text style={styles.footerText}>
            Already have an account? <Text style={styles.footerLink}>Log in</Text>
          </Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function mapFirebaseError(code?: string): string | null {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'This email is already registered';
    case 'auth/invalid-email':
      return 'Invalid email address';
    case 'auth/weak-password':
      return 'Password is too weak';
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
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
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
  terms: {
    fontSize: 10,
    color: colors.textTertiary,
    marginVertical: 12,
    lineHeight: 14,
  },
  link: {
    color: colors.primary,
    fontWeight: '500',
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
