import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  inventoryMatchesText,
  readCachedInventory,
  readCachedPantries,
  writeCachedPantries,
} from '../../src/db/pantryCache';
import type { InventoryCategory, Pantry } from '../../src/types/pantry';

const PANTRIES_CACHE_KEY = 'ourfreepantry:pantry-cache:v1:pantries';
const INVENTORY_CACHE_KEY = 'ourfreepantry:pantry-cache:v1:inventory';

function pantry(overrides: Partial<Pantry> = {}): Pantry {
  return {
    id: 'pantry-1',
    name: 'Pantry 1',
    address: '123 Main St',
    lat: 39.9526,
    lng: -75.1652,
    description: '',
    lastUpdated: '2026-05-23T00:00:00.000Z',
    fullnessPercent: 50,
    hoursType: 'always_open',
    inventoryCategories: ['Canned Goods'],
    inventoryPreview: ['Canned Goods'],
    inventoryKeywords: ['beans'],
    latestPhoto: null,
    ...overrides,
  };
}

describe('pantry cache', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('normalizes old cached pantry rows with missing inventory arrays', async () => {
    await AsyncStorage.setItem(
      PANTRIES_CACHE_KEY,
      JSON.stringify({
        savedAt: '2026-05-23T00:00:00.000Z',
        rows: [
          {
            id: 'legacy',
            name: 'Legacy cached pantry',
            lat: 39.9526,
            lng: -75.1652,
          },
        ],
      })
    );

    const cached = await readCachedPantries();

    expect(cached?.rows[0]).toMatchObject({
      id: 'legacy',
      inventoryCategories: [],
      inventoryPreview: [],
      inventoryKeywords: [],
      latestPhoto: null,
    });
  });

  it('writes normalized pantry rows back to storage', async () => {
    await writeCachedPantries([pantry({ inventoryPreview: undefined as unknown as string[] })]);

    const cached = await readCachedPantries();

    expect(cached?.rows[0].inventoryPreview).toEqual([]);
  });

  it('normalizes old cached inventory rows with missing item arrays', async () => {
    await AsyncStorage.setItem(
      INVENTORY_CACHE_KEY,
      JSON.stringify({
        savedAt: '2026-05-23T00:00:00.000Z',
        rows: [
          {
            id: 'canned-goods',
            pantryId: 'pantry-1',
            category: 'Canned Goods',
          },
        ],
      })
    );

    const cached = await readCachedInventory();

    expect(cached?.rows[0].items).toEqual([]);
    expect(inventoryMatchesText(cached?.rows[0] as InventoryCategory, 'beans')).toBe(false);
  });
});
