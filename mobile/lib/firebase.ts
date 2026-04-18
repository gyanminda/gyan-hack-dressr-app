import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  initializeAuth,
  getAuth,
  Auth,
  Persistence,
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';

// `getReactNativePersistence` is exported at runtime from 'firebase/auth'
// but isn't in the public type surface (Firebase's RN bindings predate
// TypeScript exports). We re-import via a narrowed require to satisfy
// tsc-strict while keeping a single source of truth for the symbol.
// Tracking: https://github.com/firebase/firebase-js-sdk/issues/1847
type GetRNPersistence = (storage: typeof AsyncStorage) => Persistence;
const { getReactNativePersistence } = require('firebase/auth') as {
  getReactNativePersistence: GetRNPersistence;
};

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  try {
    authInstance = initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch {
    authInstance = getAuth(app);
  }
}

export { app };
export const auth = authInstance;
