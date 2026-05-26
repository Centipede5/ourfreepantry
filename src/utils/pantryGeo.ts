import { distanceBetween, geohashForLocation } from 'geofire-common';
import type { Pantry } from '../types/pantry';

export const PANTRY_FALLBACK_RADII_KM = [150, 500, 2500, 6000];

export function pantryGeohash(lat: number, lng: number): string {
  return geohashForLocation([lat, lng]);
}

export function distanceKm(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  return distanceBetween([fromLat, fromLng], [toLat, toLng]);
}

export function expandedPantrySearchRadii(radiusKm: number): number[] {
  return [...new Set([radiusKm, ...PANTRY_FALLBACK_RADII_KM.filter((radius) => radius > radiusKm)])];
}

export function sortPantriesByDistance(rows: Pantry[], lat: number, lng: number): Pantry[] {
  return [...rows]
    .map((pantry) => ({ ...pantry, distance: distanceKm(lat, lng, pantry.lat, pantry.lng) }))
    .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
}

export function filterPantriesByDistance(
  rows: Pantry[],
  lat: number,
  lng: number,
  radiusKm: number,
  resultLimit?: number,
  predicate: (pantry: Pantry) => boolean = () => true
): Pantry[] {
  return sortPantriesByDistance(rows, lat, lng)
    .filter((pantry) => predicate(pantry) && pantry.distance !== undefined && pantry.distance <= radiusKm)
    .slice(0, resultLimit ?? rows.length);
}
