import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { Button } from '@/components/Button';
import { analyzeUser, generateOutfits } from '@/api/user';
import { toApiError } from '@/api/client';
import { useGeneration } from '@/contexts/GenerationContext';
import { colors } from '@/theme/colors';
import type { Event, Style, UserAttributes } from '@/types';

const MESSAGES = [
  'Analyzing your vibe…',
  'Picking perfect colors…',
  'Choosing jewelry that fits…',
  'Dressing you up…',
  'Framing the final look…',
];

const MESSAGE_INTERVAL_MS = 900;
const TOTAL_TIMEOUT_MS = 60_000;

export default function Loading() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    photoUrl?: string;
    event?: string;
    style?: string;
  }>();
  const { setLatest } = useGeneration();

  const [messageIndex, setMessageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    // Block Android hardware back while generating — we don't want the
    // user half-cancelling a Gemini call.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (error) return;
    const iv = setInterval(() => {
      setMessageIndex((i) => (i + 1) % MESSAGES.length);
    }, MESSAGE_INTERVAL_MS);
    return () => clearInterval(iv);
  }, [error]);

  useEffect(() => {
    cancelled.current = false;

    const run = async () => {
      if (!params.photoUrl || !params.event || !params.style) {
        setError('Missing photo or occasion. Please retake.');
        return;
      }

      const timeout = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Generation timed out after 60 seconds')),
          TOTAL_TIMEOUT_MS,
        ),
      );

      try {
        const attributes = (await Promise.race([
          analyzeUser(params.photoUrl),
          timeout,
        ])) as UserAttributes;
        if (cancelled.current) return;

        const result = (await Promise.race([
          generateOutfits({
            photoUrl: params.photoUrl,
            userAttributes: attributes,
            event: params.event as Event,
            style: params.style as Style,
            count: 3,
          }),
          timeout,
        ])) as Awaited<ReturnType<typeof generateOutfits>>;
        if (cancelled.current) return;

        setLatest({
          requestId: result.request_id,
          outfits: result.outfits,
          request: {
            photoUrl: params.photoUrl,
            event: params.event as Event,
            style: params.style as Style,
          },
          generatedAt: Date.now(),
        });
        router.replace('/results');
      } catch (e) {
        if (cancelled.current) return;
        const err = toApiError(e);

        // Backend wants the user to consent before we can process the
        // photo — bounce them to the consent screen with the occasion
        // as returnTo so they come back exactly where they were.
        if (err.code === 'CONSENT_REQUIRED') {
          const returnTo =
            `/occasion?photoUrl=${encodeURIComponent(params.photoUrl ?? '')}` +
            `&event=${encodeURIComponent(params.event ?? '')}` +
            `&style=${encodeURIComponent(params.style ?? '')}`;
          router.replace({
            pathname: '/consent',
            params: { returnTo },
          });
          return;
        }
        if (err.code === 'AGE_RESTRICTED') {
          // Parental verification — go through the parent-email flow.
          router.replace({
            pathname: '/parental-consent',
            params: { returnTo: '/(tabs)' },
          });
          return;
        }

        setError(friendlyError(err.code, err.message));
      }
    };

    void run();
    return () => {
      cancelled.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.errorWrap}>
          <Text style={styles.errorHeading}>Couldn't generate your look</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <View style={styles.errorActions}>
            <Button
              variant="primary"
              onPress={() =>
                router.replace({
                  pathname: '/occasion',
                  params: {
                    photoUrl: params.photoUrl,
                    event: params.event,
                    style: params.style,
                  },
                })
              }
              fullWidth
            >
              Try again
            </Button>
            <Pressable
              onPress={() => router.replace('/(tabs)')}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelText}>Back to home</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.center}>
        <LoadingSpinner size={80} />
        <Text style={styles.heading}>Styling you up</Text>
        <Text style={styles.message}>{MESSAGES[messageIndex]}</Text>
      </View>
    </SafeAreaView>
  );
}

function friendlyError(code: string, fallback: string): string {
  switch (code) {
    case 'NO_FACE_DETECTED':
      return "We couldn't see a face in the photo. Try again with better lighting and a clear view of your face.";
    case 'MULTIPLE_FACES':
      return 'We detected more than one person. Use a solo photo of you.';
    case 'RATE_LIMIT':
      return "You've hit your hourly limit for generations. Give it a bit and try again.";
    case 'CONSENT_REQUIRED':
      return 'Consent is required before generating. Reopen the app and tap Agree.';
    case 'AGE_RESTRICTED':
      return "Dressr isn't available to users under 13, and teens need verified parent consent.";
    case 'TIMEOUT':
    case 'NETWORK_ERROR':
      return 'The network took too long. Try again on a stronger connection.';
    default:
      return fallback;
  }
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    padding: 24,
  },
  heading: {
    fontSize: 18,
    fontWeight: '500',
    color: colors.textPrimary,
    marginTop: 8,
  },
  message: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  errorWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  errorHeading: {
    fontSize: 18,
    fontWeight: '500',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  errorBody: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  errorActions: { width: '100%', gap: 8 },
  cancelBtn: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { fontSize: 12, color: colors.textSecondary },
});
