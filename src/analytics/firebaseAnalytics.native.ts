import { normalizeEventName, normalizeParams, type AnalyticsParams } from './events';

type NativeAnalytics = {
  logEvent: (name: string, params?: Record<string, string | number | boolean>) => Promise<void>;
  logScreenView?: (params: { screen_name: string; screen_class: string }) => Promise<void>;
  setAnalyticsCollectionEnabled?: (enabled: boolean) => Promise<void>;
};

let nativeAnalytics: NativeAnalytics | null | undefined;

function getNativeAnalytics(): NativeAnalytics | null {
  if (nativeAnalytics !== undefined) return nativeAnalytics ?? null;

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const analyticsModule = require('@react-native-firebase/analytics');
    const analyticsFactory = analyticsModule.default ?? analyticsModule;
    nativeAnalytics = analyticsFactory();
  } catch (error) {
    console.warn('Firebase Analytics native module is unavailable:', error);
    nativeAnalytics = null;
  }

  return nativeAnalytics ?? null;
}

export async function initializeFirebaseAnalytics(): Promise<void> {
  const analytics = getNativeAnalytics();
  await analytics?.setAnalyticsCollectionEnabled?.(true);
}

export async function trackEvent(name: string, params?: AnalyticsParams): Promise<void> {
  const analytics = getNativeAnalytics();
  if (!analytics) return;
  await analytics.logEvent(normalizeEventName(name), normalizeParams(params));
}

export async function trackScreenView(screenName: string): Promise<void> {
  const analytics = getNativeAnalytics();
  if (!analytics) return;

  if (analytics.logScreenView) {
    await analytics.logScreenView({ screen_name: screenName, screen_class: screenName });
    return;
  }

  await analytics.logEvent('screen_view', {
    firebase_screen: screenName,
    firebase_screen_class: screenName,
    screen_name: screenName,
  });
}
