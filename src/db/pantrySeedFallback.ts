import type { InventoryCategory, Pantry } from '../types/pantry';
import {
  expandedPantrySearchRadii,
  filterPantriesByDistance,
  sortPantriesByDistance,
} from '../utils/pantryGeo';
import { inferPantryHoursType } from '../utils/pantryHours';
import { PANTRY_SEED_DATA, type PantrySeedEntry } from './pantrySeedData';
import { buildInventorySummary, buildSearchKeywordsFromText } from './pantrySummary';

const BUNDLED_PANTRY_SNAPSHOT_AT = '2026-05-21T00:00:00.000Z';
const DEFAULT_NEARBY_MIN_RESULTS = 1;

const PANTRY_INVENTORY_PROFILES = [
  {
    match: /princeton|west windsor|montgomery|trenton|ewing/i,
    inventory: [
      { category: 'Grains', items: ['Rice', 'Pasta', 'Oatmeal', 'Cereal'] },
      { category: 'Canned Goods', items: ['Black Beans', 'Tomato Soup', 'Corn', 'Green Beans'] },
      { category: 'Protein', items: ['Peanut Butter', 'Canned Tuna', 'Lentils'] },
    ],
  },
  {
    match: /somerset|somerville|bridgewater|middlesex|new brunswick/i,
    inventory: [
      { category: 'Canned Goods', items: ['Soup', 'Beans', 'Diced Tomatoes', 'Vegetable Broth'] },
      { category: 'Grains', items: ['Rice', 'Pasta', 'Macaroni', 'Crackers'] },
      { category: 'Household', items: ['Toothpaste', 'Soap', 'Paper Towels'] },
    ],
  },
  {
    match: /philadelphia|drexel hill|springfield|broomall|feasterville|burlington|moorestown/i,
    inventory: [
      { category: 'Canned Goods', items: ['Chickpeas', 'Corn', 'Tuna', 'Tomato Sauce'] },
      { category: 'Snacks', items: ['Granola Bars', 'Crackers', 'Fruit Cups'] },
      { category: 'Grains', items: ['Rice', 'Pasta', 'Instant Oatmeal'] },
    ],
  },
  {
    match: /flemington|three bridges|hillcrest/i,
    inventory: [
      { category: 'Canned Goods', items: ['Beans', 'Soup', 'Peas', 'Carrots'] },
      { category: 'Protein', items: ['Peanut Butter', 'Canned Chicken', 'Tuna'] },
      { category: 'Grains', items: ['Rice', 'Pasta', 'Cereal'] },
    ],
  },
];

const DEFAULT_INVENTORY = [
  { category: 'Canned Goods', items: ['Beans', 'Soup', 'Corn'] },
  { category: 'Grains', items: ['Rice', 'Pasta', 'Oatmeal'] },
  { category: 'Snacks', items: ['Crackers', 'Granola Bars'] },
];

function categoryId(category: string): string {
  return category
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'uncategorized';
}

function matchesSearch(pantry: Pantry, search?: string): boolean {
  const queryText = search?.trim().toLowerCase();
  if (!queryText) return true;
  const haystack = [
    pantry.name,
    pantry.address,
    pantry.description,
    ...pantry.inventoryCategories,
    ...pantry.inventoryPreview,
    ...pantry.inventoryKeywords,
  ]
    .join(' ')
    .toLowerCase();
  if (haystack.includes(queryText)) return true;

  const tokens = buildSearchKeywordsFromText(queryText);
  return tokens.length > 0 && tokens.some((token) => haystack.includes(token));
}

export function getSeedInventoryForPantry(
  pantry: Pick<PantrySeedEntry, 'name' | 'address' | 'description' | 'inventory'>
): { category: string; items: string[] }[] {
  if (pantry.inventory.length > 0) return pantry.inventory;

  const searchable = `${pantry.name} ${pantry.address} ${pantry.description}`;
  return PANTRY_INVENTORY_PROFILES.find((profile) => profile.match.test(searchable))?.inventory ?? DEFAULT_INVENTORY;
}

function toBundledPantry(pantry: PantrySeedEntry, index: number): Pantry {
  const inventory = getSeedInventoryForPantry(pantry);
  const summary = buildInventorySummary(inventory);

  return {
    id: String(index + 1),
    name: pantry.name,
    address: pantry.address,
    lat: pantry.lat,
    lng: pantry.lng,
    description: pantry.description,
    lastUpdated: BUNDLED_PANTRY_SNAPSHOT_AT,
    fullnessPercent: pantry.fullnessPercent,
    hoursType: pantry.hoursType ?? inferPantryHoursType(pantry),
    latestPhoto: null,
    ...summary,
  };
}

export function getBundledPantryFallbackRows(search?: string): Pantry[] {
  const rows = PANTRY_SEED_DATA.map(toBundledPantry);
  return rows.filter((pantry) => matchesSearch(pantry, search));
}

export function getBundledPantryFallbackById(id: string): Pantry | null {
  const index = Number(id) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= PANTRY_SEED_DATA.length) return null;
  return toBundledPantry(PANTRY_SEED_DATA[index], index);
}

export function getBundledPantryFallbackNearby(
  lat: number,
  lng: number,
  radiusKm = 50,
  resultLimit = 120,
  options: { activeOnly?: boolean; minResults?: number } = {}
): {
  data: Pantry[];
  isDistanceFallback?: boolean;
  requestedRadiusKm?: number;
  resultRadiusKm?: number;
} {
  const predicate = options.activeOnly ? (pantry: Pantry) => Boolean(pantry.latestPhoto?.createdAt) : undefined;
  const minResults = options.minResults ?? DEFAULT_NEARBY_MIN_RESULTS;
  const rows = getBundledPantryFallbackRows();
  const radii = expandedPantrySearchRadii(radiusKm);
  const lastRadius = radii[radii.length - 1] ?? radiusKm;

  for (const searchRadius of radii) {
    const data = filterPantriesByDistance(rows, lat, lng, searchRadius, resultLimit, predicate);
    if (data.length >= minResults || searchRadius === lastRadius) {
      const fallbackData = data.length > 0
        ? data
        : sortPantriesByDistance(rows.filter((row) => predicate?.(row) ?? true), lat, lng).slice(0, resultLimit);
      return {
        data: fallbackData,
        isDistanceFallback: searchRadius > radiusKm && fallbackData.length > 0,
        requestedRadiusKm: radiusKm,
        resultRadiusKm: fallbackData.length > 0 ? searchRadius : radiusKm,
      };
    }
  }

  return {
    data: [],
    requestedRadiusKm: radiusKm,
    resultRadiusKm: radiusKm,
  };
}

export function getBundledInventoryForPantry(pantryId: string): InventoryCategory[] {
  const index = Number(pantryId) - 1;
  const pantry = Number.isInteger(index) ? PANTRY_SEED_DATA[index] : undefined;
  if (!pantry) return [];

  return getSeedInventoryForPantry(pantry).map((row) => ({
    id: categoryId(row.category),
    pantryId,
    category: row.category,
    items: row.items,
    capturedAt: BUNDLED_PANTRY_SNAPSHOT_AT,
  }));
}

export function getBundledInventoryRows(): InventoryCategory[] {
  return PANTRY_SEED_DATA.flatMap((_, index) => getBundledInventoryForPantry(String(index + 1)));
}
