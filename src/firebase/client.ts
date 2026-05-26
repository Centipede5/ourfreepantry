import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import type { Auth, Persistence } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { initializeFirebaseAppCheck } from './appCheck';

const requiredConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

const firebaseConfig = {
  ...requiredConfig,
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

let authInstance: Auth | null = null;

function missingFirebaseKeys(): string[] {
  return Object.entries(requiredConfig)
    .filter(([, value]) => !value)
    .map(([key]) => key);
}

function assertFirebaseConfig(): void {
  const missing = missingFirebaseKeys();
  if (missing.length > 0) {
    throw new Error(
      `Missing Firebase environment values: ${missing.join(', ')}. Add EXPO_PUBLIC_FIREBASE_* values to .env.local.`
    );
  }
}

export function isFirebaseConfigured(): boolean {
  return missingFirebaseKeys().length === 0;
}

export function getFirebaseApp(): FirebaseApp {
  assertFirebaseConfig();
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  initializeFirebaseAppCheck(app);
  return app;
}

export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;

  const app = getFirebaseApp();
  if (Platform.OS === 'web') {
    authInstance = FirebaseAuth.getAuth(app);
    return authInstance;
  }

  const reactNativeAuth = FirebaseAuth as typeof FirebaseAuth & {
    getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
  };

  try {
    const persistence = reactNativeAuth.getReactNativePersistence?.(AsyncStorage);
    authInstance = persistence
      ? FirebaseAuth.initializeAuth(app, { persistence })
      : FirebaseAuth.getAuth(app);
  } catch {
    authInstance = FirebaseAuth.getAuth(app);
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore {
  const databaseId = process.env.EXPO_PUBLIC_FIRESTORE_DATABASE_ID?.trim();
  return databaseId ? getFirestore(getFirebaseApp(), databaseId) : getFirestore(getFirebaseApp());
}

export function getFirebaseStorage(): FirebaseStorage {
  return getStorage(getFirebaseApp());
}

export function allowGuestWrites(): boolean {
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(
    (process.env.EXPO_PUBLIC_ALLOW_GUEST_WRITES ?? '').trim().toLowerCase()
  );
}
