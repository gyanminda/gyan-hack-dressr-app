import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Mail, RefreshCw } from 'lucide-react-native';
import { goBackOr } from '@/lib/navigation';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { startParentalVerification } from '@/api/me';
import { toApiError } from '@/api/client';
import { useConsent } from '@/contexts/ConsentContext';
import { colors } from '@/theme/colors';

export default function ParentalConsent() {
  const router = useRouter();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { me, refresh } = useConsent();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const verified = me?.consent.parental_consent_verified ?? false;

  const onSend = async () => {
    setError(null);
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await startParentalVerification(email.trim());
      setSentTo(res.parent_email);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setSubmitting(false);
    }
  };

  const onCheckAgain = async () => {
    setSubmitting(true);
    await refresh();
    setSubmitting(false);
    if (me?.consent.parental_consent_verified && returnTo) {
      router.replace(returnTo as never);
    }
  };

  if (verified) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <Text style={styles.heading}>All set</Text>
          <Text style={styles.sub}>Your parent has given consent. You can start styling.</Text>
          <Button
            variant="primary"
            fullWidth
            onPress={() => router.replace((returnTo as never) ?? ('/(tabs)' as never))}
          >
            Continue
          </Button>
        </View>
      </SafeAreaView>
    );
  }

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

        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.heroIcon}>
            <Mail size={28} color={colors.primary} strokeWidth={1.5} />
          </View>
          <Text style={styles.heading}>Parent permission</Text>
          <Text style={styles.sub}>
            Because you're under 18, we need your parent or guardian to confirm
            they're OK with Dressr. We'll email them a link.
          </Text>

          {sentTo ? (
            <View style={styles.sentBox}>
              <Text style={styles.sentTitle}>Email sent</Text>
              <Text style={styles.sentBody}>
                We sent a verification link to{' '}
                <Text style={styles.bold}>{sentTo}</Text>. It expires in 24 hours.
                Ask them to open it.
              </Text>
              <Pressable
                onPress={onCheckAgain}
                style={styles.checkAgain}
                disabled={submitting}
              >
                <RefreshCw
                  size={14}
                  color={colors.primary}
                  strokeWidth={1.5}
                />
                <Text style={styles.checkAgainText}>I've asked them — check again</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={styles.label}>Parent's email</Text>
              <Input
                value={email}
                onChangeText={setEmail}
                placeholder="parent@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                error={error ?? undefined}
              />
              <Text style={styles.hint}>
                We'll only use this email for this one consent check. It isn't
                linked to your account or used for marketing.
              </Text>
            </>
          )}
        </ScrollView>

        {!sentTo && (
          <View style={styles.footer}>
            <Button
              variant="primary"
              onPress={onSend}
              loading={submitting}
              fullWidth
            >
              Send verification email
            </Button>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  topBar: { paddingHorizontal: 16, paddingVertical: 12 },
  scroll: { padding: 24, paddingBottom: 40 },
  center: { flex: 1, padding: 24, justifyContent: 'center', gap: 12 },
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
  label: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: 6,
    marginTop: 4,
  },
  hint: {
    fontSize: 11,
    color: colors.textTertiary,
    marginTop: 4,
    lineHeight: 16,
  },
  sentBox: {
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: colors.primaryMid,
    backgroundColor: colors.primaryLight,
    padding: 16,
    gap: 8,
  },
  sentTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.primaryDark,
  },
  sentBody: {
    fontSize: 12,
    color: colors.primaryDark,
    lineHeight: 17,
  },
  bold: { fontWeight: '500' },
  checkAgain: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  checkAgainText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '500',
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: colors.grayMid,
    backgroundColor: colors.white,
  },
});
