import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN ?? '';
const APP_ENV = (process.env.EXPO_PUBLIC_APP_ENV ?? 'dev') as
  | 'dev'
  | 'staging'
  | 'prod';

export const sentryEnabled = DSN.length > 0;

let initialized = false;

export function initTelemetry(): void {
  if (initialized) return;
  initialized = true;

  if (!sentryEnabled) {
    // Dev parity — the app must still boot without Sentry. Prod builds
    // MUST supply the DSN; EAS Build fails the build if it's missing
    // (guard added in the EAS setup task).
    return;
  }

  Sentry.init({
    dsn: DSN,
    environment: APP_ENV,
    // Set by EAS Build post-install script. Falls back to the Expo
    // manifest version so dev still gets a usable tag.
    release:
      process.env.EXPO_PUBLIC_SENTRY_RELEASE ??
      `dressr@${Constants.expoConfig?.version ?? '0.0.0'}`,
    dist: Constants.expoConfig?.ios?.buildNumber ?? undefined,
    tracesSampleRate: APP_ENV === 'prod' ? 0.1 : 1.0,
    sendDefaultPii: false,
    // Scrub obvious secrets before events leave the device.
    beforeSend: (event) => {
      if (event.request?.headers) {
        const h = event.request.headers as Record<string, string>;
        for (const k of Object.keys(h)) {
          if (/authorization|cookie|token|password/i.test(k)) {
            h[k] = '[REDACTED]';
          }
        }
      }
      return event;
    },
  });
}

export const captureException = Sentry.captureException;
export const captureMessage = Sentry.captureMessage;
export const setUser = Sentry.setUser;
export const withScope = Sentry.withScope;

/**
 * Wraps a root component with Sentry's error-boundary + touch-events
 * tracker — only when Sentry is configured. If the DSN is missing
 * (dev without telemetry) we return the component unchanged to avoid
 * Sentry's "wrap was called before init" console warning and to save
 * unnecessary work.
 */
export function wrap<C>(component: C): C {
  if (!sentryEnabled) return component;
  return Sentry.wrap(component as never) as C;
}

