import {
  expandedPantrySearchRadii,
  filterPantriesByDistance,
  pantryGeohash,
  sortPantriesByDistance,
} from '../../src/utils/pantryGeo';
import type { Pantry } from '../../src/types/pantry';

function pantry(id: string, lat: number, lng: number): Pantry {
  return {
    id,
    name: id,
    address: `${id} address`,
    lat,
    lng,
    description: '',
    lastUpdated: '2026-05-23T00:00:00.000Z',
    fullnessPercent: 50,
    hoursType: 'always_open',
    inventoryCategories: [],
    inventoryPreview: [],
    inventoryKeywords: [],
    latestPhoto: null,
  };
}

describe('pantry geo helpers', () => {
  const philadelphia = { lat: 39.9526, lng: -75.1652 };

  it('builds stable geohashes for pantry coordinates', () => {
    expect(pantryGeohash(philadelphia.lat, philadelphia.lng)).toBe('dr4e394kgb');
  });

  it('expands sparse-area search radii without shrinking the requested radius', () => {
    expect(expandedPantrySearchRadii(50)).toEqual([50, 150, 500, 2500, 6000]);
    expect(expandedPantrySearchRadii(200)).toEqual([200, 500, 2500, 6000]);
  });

  it('filters by exact distance and sorts nearest first', () => {
    const rows = [
      pantry('far', 40.7128, -74.006),
      pantry('near', 39.9527, -75.1652),
      pantry('outside', 34.0522, -118.2437),
    ];

    expect(filterPantriesByDistance(rows, philadelphia.lat, philadelphia.lng, 150, 10).map((row) => row.id))
      .toEqual(['near', 'far']);
  });

  it('keeps far-away pantries available for fallback sorting', () => {
    const rows = [
      pantry('los-angeles', 34.0522, -118.2437),
      pantry('new-york', 40.7128, -74.006),
    ];

    expect(sortPantriesByDistance(rows, philadelphia.lat, philadelphia.lng).map((row) => row.id))
      .toEqual(['new-york', 'los-angeles']);
  });
});
