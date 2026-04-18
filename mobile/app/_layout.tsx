import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ConsentProvider } from '@/contexts/ConsentContext';
import { GenerationProvider } from '@/contexts/GenerationContext';
import { SplashOverlay } from '@/components/SplashOverlay';
import { colors } from '@/theme/colors';
import { initTelemetry, wrap } from '@/lib/telemetry';

// Init before any component renders so Sentry catches bootstrap errors.
initTelemetry();

// Hold the native splash until our JS-level SplashOverlay has mounted
// on top of it; otherwise the user sees a brief flash of the first
// route before the overlay fades in.
SplashScreen.preventAutoHideAsync().catch(() => {
  /* already hidden or platform doesn't support it — non-fatal */
});

function BootGate({ children }: { children: React.ReactNode }) {
  const { loading: authLoading } = useAuth();
  const [nativeHidden, setNativeHidden] = useState(false);
  const [overlayGone, setOverlayGone] = useState(false);

  // As soon as React has painted a frame, hide the native splash — the
  // JS splash takes over visually with the same primary-blue field.
  useEffect(() => {
    SplashScreen.hideAsync()
      .catch(() => {})
      .finally(() => setNativeHidden(true));
  }, []);

  const ready = nativeHidden && !authLoading;

  return (
    <>
      {children}
      {!overlayGone ? (
        <SplashOverlay ready={ready} onFinished={() => setOverlayGone(true)} />
      ) : null}
    </>
  );
}

function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.offWhite }}>
      <SafeAreaProvider>
        <AuthProvider>
          <ConsentProvider>
            <GenerationProvider>
              <StatusBar style="dark" />
              <BootGate>
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.offWhite },
                  }}
                >
                  <Stack.Screen name="(auth)" />
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="consent" options={{ presentation: 'modal' }} />
                  <Stack.Screen
                    name="parental-consent"
                    options={{ presentation: 'modal' }}
                  />
                  <Stack.Screen name="capture" options={{ presentation: 'modal' }} />
                  <Stack.Screen name="occasion" />
                  <Stack.Screen name="loading" options={{ gestureEnabled: false }} />
                  <Stack.Screen name="results" />
                  <Stack.Screen name="settings" />
                  <Stack.Screen name="chat" />
                </Stack>
              </BootGate>
            </GenerationProvider>
          </ConsentProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

// Sentry.wrap returns the Sentry-instrumented root component — captures
// untrapped errors from any descendant. No-ops if Sentry isn't enabled.
export default wrap(RootLayout);
