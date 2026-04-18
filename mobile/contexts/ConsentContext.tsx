import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from 'react';
import {
  getMe,
  giveConsent as apiGiveConsent,
  setAvatar as apiSetAvatar,
  MeResponse,
} from '@/api/me';
import { toApiError } from '@/api/client';
import { useAuth } from './AuthContext';

type ConsentContextValue = {
  me: MeResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  giveConsent: (
    consentVersion: string,
    dateOfBirth?: string,
  ) => Promise<MeResponse>;
  setAvatar: (photoUrl: string) => Promise<MeResponse>;
  needsConsent: boolean;
  needsParentalVerification: boolean;
};

const ConsentContext = createContext<ConsentContextValue | undefined>(
  undefined,
);

export const CURRENT_CONSENT_VERSION = '1.0';

export function ConsentProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setMe(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getMe();
      setMe(data);
    } catch (e) {
      const apiErr = toApiError(e);
      // Consent context is not load-bearing for the camera or auth UI —
      // the backend re-checks consent on every sensitive call. If the
      // /me probe fails (network hiccup, backend down, DISABLE_AUTH off
      // without Firebase Admin creds), surface it but don't block the
      // app. Screens that really need consent will redirect via the
      // needsConsent flag once the probe recovers.
      console.warn('[consent] GET /v1/me failed:', apiErr.code, apiErr.message);
      setError(apiErr.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const giveConsent = useCallback(
    async (consentVersion: string, dateOfBirth?: string) => {
      const data = await apiGiveConsent(consentVersion, dateOfBirth);
      setMe(data);
      return data;
    },
    [],
  );

  const setAvatar = useCallback(async (photoUrl: string) => {
    const data = await apiSetAvatar(photoUrl);
    setMe(data);
    return data;
  }, []);

  const value = useMemo<ConsentContextValue>(() => {
    const needsConsent =
      !!user && (me === null || !me.consent.given);
    const needsParentalVerification =
      !!me?.consent.given &&
      me.consent.parental_consent_required &&
      !me.consent.parental_consent_verified;
    return {
      me,
      loading,
      error,
      refresh,
      giveConsent,
      setAvatar,
      needsConsent,
      needsParentalVerification,
    };
  }, [me, loading, error, refresh, giveConsent, setAvatar, user]);

  return (
    <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>
  );
}

export function useConsent() {
  const ctx = useContext(ConsentContext);
  if (!ctx) throw new Error('useConsent must be used inside ConsentProvider');
  return ctx;
}
