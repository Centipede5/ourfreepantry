import { Linking, Platform } from 'react-native';
import type { Pantry } from '../types/pantry';

function googleMapsDirectionsUrl(pantry: Pantry): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${pantry.lat},${pantry.lng}`;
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
