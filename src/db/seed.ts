import { getDb } from './client';
import { PANTRY_SEED_DATA, type PantrySeedEntry } from './pantrySeedData';
import { inferPantryHoursType } from '../utils/pantryHours';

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

export function getSeedInventoryForPantry(
  pantry: Pick<PantrySeedEntry, 'name' | 'address' | 'description' | 'inventory'>
): { category: string; items: string[] }[] {
  if (pantry.inventory.length > 0) return pantry.inventory;

  const searchable = `${pantry.name} ${pantry.address} ${pantry.description}`;
  return PANTRY_INVENTORY_PROFILES.find((profile) => profile.match.test(searchable))?.inventory ?? DEFAULT_INVENTORY;
}

export function seedDatabase(): void {
  const db = getDb();
  db.withTransactionSync(() => {
    const capturedAt = new Date().toISOString();

    for (const pantry of PANTRY_SEED_DATA) {
      const result = db.runSync(
        `INSERT INTO pantries (name, address, lat, lng, description, lastUpdated, fullnessPercent, hoursType)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          pantry.name,
          pantry.address,
          pantry.lat,
          pantry.lng,
          pantry.description,
          new Date().toISOString(),
          pantry.fullnessPercent,
          pantry.hoursType ?? inferPantryHoursType(pantry),
        ]
      );
      const pantryId = result.lastInsertRowId;

      for (const inv of getSeedInventoryForPantry(pantry)) {
        db.runSync(
          `INSERT INTO inventory (pantry_id, category, items, captured_at)
           VALUES (?, ?, ?, ?)`,
          [pantryId, inv.category, JSON.stringify(inv.items), capturedAt]
        );
      }
    }
  });
}
