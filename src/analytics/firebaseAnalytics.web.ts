import { getAnalytics, isSupported, logEvent as firebaseLogEvent } from 'firebase/analytics';
import { getFirebaseApp, isFirebaseConfigured } from '../firebase/client';
import { normalizeEventName, normalizeParams, type AnalyticsParams } from './events';

let analyticsPromise: Promise<ReturnType<typeof getAnalytics> | null> | null = null;

function getWebAnalytics() {
  if (!analyticsPromise) {
    analyticsPromise = isSupported()
      .then((supported) => (supported && isFirebaseConfigured() ? getAnalytics(getFirebaseApp()) : null))
      .catch((error) => {
        console.warn('Firebase Analytics is unavailable on web:', error);
        return null;
      });
  }
  return analyticsPromise;
}

export async function initializeFirebaseAnalytics(): Promise<void> {
  await getWebAnalytics();
}

export async function trackEvent(name: string, params?: AnalyticsParams): Promise<void> {
  const analytics = await getWebAnalytics();
  if (!analytics) return;
  firebaseLogEvent(analytics, normalizeEventName(name), normalizeParams(params));
}

export async function trackScreenView(screenName: string): Promise<void> {
  await trackEvent('screen_view', {
    firebase_screen: screenName,
    firebase_screen_class: screenName,
    screen_name: screenName,
  });
}
