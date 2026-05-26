import type { MapViewport } from '../types/map';
import type { Pantry } from '../types/pantry';

export type DiscoveryPantryFilterMode = 'all' | 'active';

export const ACTIVE_PANTRY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

interface Coords {
  lat: number;
  lng: number;
}

interface DiscoveryPantryQueryInput {
  pantryFilterMode: DiscoveryPantryFilterMode;
  useMapViewport: boolean;
  coords: Coords;
  debouncedMapViewport: MapViewport;
  discoveryRadiusKm: number;
  discoveryResultLimit: number;
  discoveryMapResultLimit: number;
}

export function isActivePantry(pantry: Pantry, nowMs = Date.now()): boolean {
  const createdAt = pantry.latestPhoto?.createdAt;
  if (!createdAt) return false;
  const photoTime = new Date(createdAt).getTime();
  return Number.isFinite(photoTime) && nowMs - photoTime <= ACTIVE_PANTRY_WINDOW_MS;
}

export function getDiscoveryPantryQueryOptions({
  pantryFilterMode,
  useMapViewport,
  coords,
  debouncedMapViewport,
  discoveryRadiusKm,
  discoveryResultLimit,
  discoveryMapResultLimit,
}: DiscoveryPantryQueryInput) {
  if (pantryFilterMode === 'active') {
    return {
      center: coords,
      radiusKm: discoveryRadiusKm,
      limit: discoveryResultLimit,
      activeOnly: true,
      minResults: 1,
    };
  }

  return {
    center: useMapViewport
      ? { lat: debouncedMapViewport.centerLat, lng: debouncedMapViewport.centerLng }
      : coords,
    radiusKm: useMapViewport ? debouncedMapViewport.radiusKm : discoveryRadiusKm,
    limit: useMapViewport ? discoveryMapResultLimit : discoveryResultLimit,
  };
}
