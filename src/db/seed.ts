import { doc, getDoc, writeBatch } from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import { inferPantryHoursType } from '../utils/pantryHours';
import { buildPantrySearchKeywords } from './pantries';
import { PANTRY_SEED_DATA, type PantrySeedEntry } from './pantrySeedData';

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

export function getSeedInventoryForPantry(
  pantry: Pick<PantrySeedEntry, 'name' | 'address' | 'description' | 'inventory'>
): { category: string; items: string[] }[] {
  if (pantry.inventory.length > 0) return pantry.inventory;

  const searchable = `${pantry.name} ${pantry.address} ${pantry.description}`;
  return PANTRY_INVENTORY_PROFILES.find((profile) => profile.match.test(searchable))?.inventory ?? DEFAULT_INVENTORY;
}

export async function seedDatabase(): Promise<void> {
  const db = getFirebaseDb();
  const firstPantry = await getDoc(doc(db, 'pantries', '1'));
  if (firstPantry.exists()) return;

  const batch = writeBatch(db);
  const timestamp = new Date().toISOString();

  PANTRY_SEED_DATA.forEach((pantry, index) => {
    const id = String(index + 1);
    const pantryRef = doc(db, 'pantries', id);
    const hoursType = pantry.hoursType ?? inferPantryHoursType(pantry);

    batch.set(pantryRef, {
      name: pantry.name,
      address: pantry.address,
      lat: pantry.lat,
      lng: pantry.lng,
      description: pantry.description,
      lastUpdated: timestamp,
      fullnessPercent: pantry.fullnessPercent,
      hoursType,
      createdBy: null,
      updatedBy: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      searchKeywords: buildPantrySearchKeywords(pantry),
    });

    getSeedInventoryForPantry(pantry).forEach((inventory) => {
      batch.set(doc(db, 'pantries', id, 'inventory', categoryId(inventory.category)), {
        category: inventory.category,
        items: inventory.items,
        capturedAt: timestamp,
        updatedBy: null,
        photoId: null,
      });
    });
  });

  await batch.commit();
}
