import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Shield, Clock, Trash2, UserCheck } from 'lucide-react-native';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import {
  CURRENT_CONSENT_VERSION,
  useConsent,
} from '@/contexts/ConsentContext';
import { toApiError } from '@/api/client';
import { goBackOr } from '@/lib/navigation';
import { colors } from '@/theme/colors';

const PRIVACY_URL =
  (process.env.EXPO_PUBLIC_API_BASE_URL ?? '') + '/v1/public/privacy';
const TERMS_URL =
  (process.env.EXPO_PUBLIC_API_BASE_URL ?? '') + '/v1/public/terms';

function parseDob(input: string): string | null {
  // Accept YYYY-MM-DD. Return ISO date or null.
  const match = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date > new Date()) return null;
  return `${y}-${m}-${d}`;
}

export default function ConsentScreen() {
  const router = useRouter();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { giveConsent, refresh } = useConsent();

  const [dob, setDob] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onAgree = async () => {
    setError(null);
    const iso = parseDob(dob);
    if (!iso) {
      setError('Enter your date of birth as YYYY-MM-DD.');
      return;
    }

    setSubmitting(true);
    try {
      const me = await giveConsent(CURRENT_CONSENT_VERSION, iso);

      if (!me.consent.parental_consent_required) {
        // Adult path: straight back to where they came from.
        if (returnTo) {
          router.replace(returnTo as never);
        } else {
          goBackOr('/(tabs)');
        }
        return;
      }

      // 13–17: ask for parent email before they can generate.
      await refresh();
      router.replace({
        pathname: '/parental-consent',
        params: { returnTo: (returnTo as string | undefined) ?? '' },
      } as never);
    } catch (e) {
      const err = toApiError(e);
      if (err.code === 'AGE_RESTRICTED') {
        Alert.alert(
          "We're not ready for you yet",
          "Dressr isn't available to users under 13. Thanks for checking us out!",
        );
      } else {
        setError(err.message);
      }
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
          <Pressable onPress={() => goBackOr('/(tabs)')} hitSlop={12}>
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.5} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heroIcon}>
            <Shield size={28} color={colors.primary} strokeWidth={1.5} />
          </View>
          <Text style={styles.heading}>Before you start</Text>
          <Text style={styles.sub}>
            Dressr needs your permission to use your face photo so we can generate
            styled outfit images just for you.
          </Text>

          <View style={styles.card}>
            <Fact
              icon={<UserCheck size={18} color={colors.primary} strokeWidth={1.5} />}
              title="Only you see your results"
              body="Your photo and generated outfits are private to your account. We never show them in public feeds."
            />
            <Fact
              icon={<Clock size={18} color={colors.primary} strokeWidth={1.5} />}
              title="Short retention"
              body="Your uploaded photo is deleted after 7 days. Generated images auto-delete after 7 days unless you save them."
            />
            <Fact
              icon={<Trash2 size={18} color={colors.primary} strokeWidth={1.5} />}
              title="Delete anytime"
              body="Settings → Delete my data removes every image and row. You'll get a 30-day grace window in case you change your mind."
            />
          </View>

          <Text style={styles.label}>Your date of birth</Text>
          <Input
            value={dob}
            onChangeText={setDob}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            error={error ?? undefined}
            hint="We use this only for age verification (DPDP / GDPR / COPPA)."
          />

          <Text style={styles.links}>
            By tapping <Text style={styles.bold}>I agree</Text>, you confirm that
            you've read our{' '}
            <Text style={styles.link} onPress={() => Linking.openURL(PRIVACY_URL)}>
              Privacy Policy
            </Text>{' '}
            and{' '}
            <Text style={styles.link} onPress={() => Linking.openURL(TERMS_URL)}>
              Terms of Service
            </Text>
            , and consent to Dressr processing your face photo to generate outfit
            images.
          </Text>
        </ScrollView>

        <View style={styles.footer}>
          <Button
            variant="primary"
            onPress={onAgree}
            loading={submitting}
            fullWidth
          >
            I agree
          </Button>
          <Pressable onPress={() => goBackOr('/(tabs)')} style={styles.cancel}>
            <Text style={styles.cancelText}>Not now</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Fact({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <View style={styles.fact}>
      <View style={styles.factIcon}>{icon}</View>
      <View style={styles.factText}>
        <Text style={styles.factTitle}>{title}</Text>
        <Text style={styles.factBody}>{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  topBar: { paddingHorizontal: 16, paddingVertical: 12 },
  scroll: { padding: 24, paddingBottom: 40 },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  heading: {
    fontSize: 24,
    fontWeight: '500',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  sub: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    marginBottom: 24,
  },
  card: {
    borderWidth: 0.5,
    borderColor: colors.grayMid,
    borderRadius: 12,
    padding: 4,
    marginBottom: 24,
  },
  fact: {
    flexDirection: 'row',
    padding: 12,
    gap: 12,
    alignItems: 'flex-start',
  },
  factIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  factText: { flex: 1 },
  factTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textPrimary,
    marginBottom: 2,
  },
  factBody: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  label: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: 6,
    marginTop: 4,
  },
  links: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
    marginTop: 12,
  },
  link: { color: colors.primary, fontWeight: '500' },
  bold: { fontWeight: '500', color: colors.textPrimary },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: colors.grayMid,
    backgroundColor: colors.white,
  },
  cancel: { alignItems: 'center', paddingVertical: 12 },
  cancelText: { fontSize: 12, color: colors.textSecondary },
});
