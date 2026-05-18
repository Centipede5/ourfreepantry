import { Linking, NativeModules, Platform } from 'react-native';
import type { Pantry } from '../types/pantry';

export type DirectionsProvider = 'google' | 'waze' | 'auto';

interface NativeDirectionsChooserModule {
  openDirections: (latitude: number, longitude: number, label: string) => Promise<void>;
}

const NativeDirectionsChooser = NativeModules.NativeDirectionsChooser as
  | NativeDirectionsChooserModule
  | undefined;

function googleMapsDirectionsUrl(pantry: Pantry): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${pantry.lat},${pantry.lng}`;
}

function wazeDirectionsUrl(pantry: Pantry): string {
  return `waze://?ll=${pantry.lat},${pantry.lng}&navigate=yes`;
}

export async function openDirectionsToPantryWithProvider(
  pantry: Pantry,
  provider: DirectionsProvider
): Promise<void> {
  if (provider === 'google') {
    await Linking.openURL(googleMapsDirectionsUrl(pantry));
    return;
  }

  if (provider === 'waze') {
    try {
      await Linking.openURL(wazeDirectionsUrl(pantry));
      return;
    } catch {
      await Linking.openURL(googleMapsDirectionsUrl(pantry));
      return;
    }
  }

  await openDirectionsToPantry(pantry);
}

export async function chooseDirectionsAppForPantry(pantry: Pantry): Promise<void> {
  if (Platform.OS === 'android' && NativeDirectionsChooser?.openDirections) {
    await NativeDirectionsChooser.openDirections(pantry.lat, pantry.lng, pantry.name);
    return;
  }

  await openDirectionsToPantry(pantry);
}

export async function openDirectionsToPantry(pantry: Pantry): Promise<void> {
  const destination = `${pantry.lat},${pantry.lng}`;
  const label = encodeURIComponent(pantry.name);
  const fallbackUrl = googleMapsDirectionsUrl(pantry);
  const urls = Platform.select({
    ios: [
      `maps://app?daddr=${destination}&q=${label}`,
      `comgooglemaps://?daddr=${destination}&directionsmode=driving`,
      `waze://?ll=${destination}&navigate=yes`,
      fallbackUrl,
    ],
    android: [
      `geo:0,0?q=${destination}(${label})`,
      `google.navigation:q=${destination}`,
      `waze://?ll=${destination}&navigate=yes`,
      fallbackUrl,
    ],
    default: [fallbackUrl],
  })!;

  for (const url of urls) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // Try the next supported maps URL.
    }
  }

  await Linking.openURL(fallbackUrl);
}
