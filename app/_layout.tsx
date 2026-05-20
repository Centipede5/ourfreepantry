import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { initDatabase } from '../src/db/migrations';
import { useFavoritesStore } from '../src/store/favoritesStore';
import { useAuthStore } from '../src/store/authStore';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [fontsLoaded] = useFonts({ ...Ionicons.font });
  const appFontsReady = Platform.OS === 'web' || fontsLoaded;
  const currentUserKey = useAuthStore((state) => state.currentUser?.uid ?? 'guest');
  const authLoading = useAuthStore((state) => state.loading);

  useEffect(() => {
    if (!appFontsReady) return;
    void (async () => {
      try {
        await initDatabase();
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
    </>
  );
}
