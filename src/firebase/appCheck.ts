import type { FirebaseApp } from 'firebase/app';
import { Platform } from 'react-native';

let initialized = false;
let nativeAppCheck: { getToken: (forceRefresh?: boolean) => Promise<{ token: string }> } | null = null;
let nativeInitialization: Promise<void> | null = null;

function getNativeAppCheckModule() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const module = require('@react-native-firebase/app-check');
  const appCheck = module.default ?? module;
  return appCheck();
}

function ensureNativeAppCheck(): Promise<void> {
  if (nativeInitialization) return nativeInitialization;

  nativeInitialization = (async () => {
    const instance = getNativeAppCheckModule();
    const provider = instance.newReactNativeFirebaseAppCheckProvider();
    const debugToken = process.env.EXPO_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN?.trim();
    provider.configure({
      android: {
        provider: debugToken ? 'debug' : 'playIntegrity',
        ...(debugToken ? { debugToken } : {}),
      },
    });
    await instance.initializeAppCheck({
      provider,
      isTokenAutoRefreshEnabled: true,
    });
    nativeAppCheck = instance;
  })();

  return nativeInitialization;
}

export function initializeFirebaseAppCheck(app: FirebaseApp): void {
  if (initialized || Platform.OS !== 'android') return;
  initialized = true;

  try {
    // The app uses Firebase's JS SDK for Auth/Firestore/Storage. RNFirebase initializes
    // the native provider, but the JS SDK needs its own App Check provider wired to it.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { CustomProvider, initializeAppCheck } = require('firebase/app-check');
    initializeAppCheck(app, {
      provider: new CustomProvider({
        getToken: async () => {
          await ensureNativeAppCheck();
          const tokenResult = await nativeAppCheck?.getToken(false);
          if (!tokenResult?.token) throw new Error('Native Firebase App Check returned no token.');
          return {
            token: tokenResult.token,
            expireTimeMillis: Date.now() + 50 * 60 * 1000,
          };
        },
      }),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (error) {
    console.warn('Firebase App Check JS initialization failed:', error);
    void ensureNativeAppCheck().catch((nativeError) => {
      console.warn('Firebase App Check native initialization failed:', nativeError);
    });
  }
}
