import {
  ACTIVE_PANTRY_WINDOW_MS,
  getDiscoveryPantryQueryOptions,
  isActivePantry,
} from '../../src/utils/discoveryPantrySearch';
import type { Pantry } from '../../src/types/pantry';

function pantryWithPhoto(createdAt?: string): Pantry {
  return {
    id: 'p1',
    name: 'Test Pantry',
    address: '123 Test St',
    lat: 0,
    lng: 0,
    description: '',
    lastUpdated: '2026-05-23T00:00:00.000Z',
    fullnessPercent: 50,
    hoursType: 'always_open',
    inventoryCategories: [],
    inventoryPreview: [],
    inventoryKeywords: [],
    latestPhoto: createdAt
      ? {
          storagePath: 'pantries/p1/uploads/photo.jpg',
          downloadUrl: 'https://example.com/photo.jpg',
          createdAt,
        }
      : null,
  };
}

describe('discovery pantry search', () => {
  const coords = { lat: 39.9526, lng: -75.1652 };
  const debouncedMapViewport = {
    centerLat: 51.5072,
    centerLng: -0.1276,
    zoom: 12,
    radiusKm: 80,
  };

  it('keeps active pantries bounded to the user location even when map viewport is available', () => {
    expect(
      getDiscoveryPantryQueryOptions({
        pantryFilterMode: 'active',
        useMapViewport: true,
        coords,
        debouncedMapViewport,
        discoveryRadiusKm: 50,
        discoveryResultLimit: 120,
        discoveryMapResultLimit: 250,
      })
    ).toEqual({
      center: coords,
      radiusKm: 50,
      limit: 120,
      activeOnly: true,
      minResults: 1,
    });
  });

  it('keeps normal all-pantry search constrained to the current map viewport', () => {
    expect(
      getDiscoveryPantryQueryOptions({
        pantryFilterMode: 'all',
        useMapViewport: true,
        coords,
        debouncedMapViewport,
        discoveryRadiusKm: 50,
        discoveryResultLimit: 120,
        discoveryMapResultLimit: 250,
      })
    ).toEqual({
      center: { lat: 51.5072, lng: -0.1276 },
      radiusKm: 80,
      limit: 250,
    });
  });

  it('treats pantries with recent photos as active', () => {
    const now = new Date('2026-05-23T12:00:00.000Z').getTime();
    const activePhotoTime = new Date(now - ACTIVE_PANTRY_WINDOW_MS + 1000).toISOString();
    const stalePhotoTime = new Date(now - ACTIVE_PANTRY_WINDOW_MS - 1000).toISOString();

    expect(isActivePantry(pantryWithPhoto(activePhotoTime), now)).toBe(true);
    expect(isActivePantry(pantryWithPhoto(stalePhotoTime), now)).toBe(false);
    expect(isActivePantry(pantryWithPhoto(), now)).toBe(false);
  });
});
