import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useMemo,
  useCallback,
} from 'react';
import { Platform } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import {
  onAuthStateChanged,
  User,
  signOut as fbSignOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  GoogleAuthProvider,
  signInWithCredential,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '@/lib/firebase';

WebBrowser.maybeCompleteAuthSession();

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  configured: boolean;
  googleReady: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';
const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '';
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';

// The hook crashes if the current-platform ID is missing. Supply a
// harmless placeholder so the hook can initialise; then gate the
// actual prompt() call on `googleReady`.
const PLACEHOLDER_CLIENT_ID = '0.apps.googleusercontent.com';

function isGoogleReadyForPlatform(): boolean {
  if (Platform.OS === 'web') return Boolean(GOOGLE_WEB_CLIENT_ID);
  if (Platform.OS === 'ios') return Boolean(GOOGLE_IOS_CLIENT_ID);
  if (Platform.OS === 'android') return Boolean(GOOGLE_ANDROID_CLIENT_ID);
  return false;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const googleReady = isGoogleReadyForPlatform();

  const [, googleResponse, promptGoogle] = Google.useIdTokenAuthRequest({
    clientId: GOOGLE_WEB_CLIENT_ID || PLACEHOLDER_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID || PLACEHOLDER_CLIENT_ID,
    androidClientId: GOOGLE_ANDROID_CLIENT_ID || PLACEHOLDER_CLIENT_ID,
  });

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!auth || !googleResponse) return;
    if (googleResponse.type !== 'success') return;
    const idToken = googleResponse.params?.id_token;
    if (!idToken) return;
    const credential = GoogleAuthProvider.credential(idToken);
    signInWithCredential(auth, credential).catch((e) => {
      console.warn('Google signInWithCredential failed', e);
    });
  }, [googleResponse]);

  const signInWithGoogle = useCallback(async () => {
    if (!auth) throw new Error('Firebase not configured. Add env vars to mobile/.env');
    if (!googleReady) {
      const envName =
        Platform.OS === 'android'
          ? 'EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID'
          : Platform.OS === 'ios'
            ? 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID'
            : 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID';
      throw new Error(
        `Google sign-in needs ${envName} in mobile/.env for ${Platform.OS}. See README.`,
      );
    }
    await promptGoogle();
  }, [promptGoogle, googleReady]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      configured: isFirebaseConfigured,
      googleReady,
      signIn: async (email, password) => {
        if (!auth) throw new Error('Firebase not configured. Add env vars to mobile/.env');
        await signInWithEmailAndPassword(auth, email, password);
      },
      signUp: async (name, email, password) => {
        if (!auth) throw new Error('Firebase not configured. Add env vars to mobile/.env');
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (name) await updateProfile(cred.user, { displayName: name });
      },
      signInWithGoogle,
      signOut: async () => {
        if (!auth) return;
        await fbSignOut(auth);
      },
    }),
    [user, loading, signInWithGoogle, googleReady],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
