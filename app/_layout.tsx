import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { initDatabase } from '../src/db/migrations';
import { useFavoritesStore } from '../src/store/favoritesStore';
import { useAuthStore } from '../src/store/authStore';
import { useAuthRequiredModalStore } from '../src/store/authRequiredModalStore';
import { useLegalConsentStore } from '../src/store/legalConsentStore';
import { initializeClarity } from '../src/analytics/clarity';
import { initializeFirebaseAnalytics, trackScreenView } from '../src/analytics/firebaseAnalytics';
import AuthRequiredModal from '../src/components/AuthRequiredModal';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [fontsLoaded] = useFonts({ ...Ionicons.font });
  const appFontsReady = Platform.OS === 'web' || fontsLoaded;
  const currentUserKey = useAuthStore((state) => state.currentUser?.uid ?? 'guest');
  const authLoading = useAuthStore((state) => state.loading);
  const authRequiredVisible = useAuthRequiredModalStore((state) => state.visible);
  const authRequiredTitle = useAuthRequiredModalStore((state) => state.title);
  const authRequiredMessage = useAuthRequiredModalStore((state) => state.message);
  const closeAuthRequired = useAuthRequiredModalStore((state) => state.close);
  const pathname = usePathname();

  useEffect(() => {
    if (!appFontsReady) return;
    void (async () => {
      try {
        initializeClarity();
        await initializeFirebaseAnalytics();
        await initDatabase();
        await useLegalConsentStore.getState().load();
        useAuthStore.getState().load();
      } catch (e) {
        console.error('Firebase init failed:', e);
      } finally {
        setReady(true);
        SplashScreen.hideAsync();
      }
    })();
  }, [appFontsReady]);

  useEffect(() => {
    if (!ready || !pathname) return;
    void trackScreenView(pathname).catch((error: unknown) => {
      console.warn('Failed to track screen view:', error);
    });
  }, [pathname, ready]);

  useEffect(() => {
    if (!ready || authLoading) return;
    void useFavoritesStore.getState().load().catch((error) => {
      console.warn('Failed to load favorites:', error);
    });
  }, [authLoading, currentUserKey, ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="+not-found" />
      </Stack>
      <AuthRequiredModal
        visible={authRequiredVisible}
        title={authRequiredTitle}
        message={authRequiredMessage}
        onClose={closeAuthRequired}
      />
    </>
  );
}
