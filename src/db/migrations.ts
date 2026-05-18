import { getDb } from './client';
import {
  CREATE_MIGRATIONS_TABLE,
  CREATE_PANTRIES_TABLE,
  CREATE_INVENTORY_TABLE,
  CREATE_FAVORITES_TABLE,
  CREATE_USERS_TABLE,
  CREATE_AUTH_SESSION_TABLE,
} from './schema';
import { getSeedInventoryForPantry, seedDatabase } from './seed';
import { inferPantryHoursType } from '../utils/pantryHours';

const MIGRATIONS = [
  {
    version: 1,
    up: () => {
      const db = getDb();
      db.execSync(CREATE_PANTRIES_TABLE);
      db.execSync(CREATE_INVENTORY_TABLE);
    },
  },
  {
    version: 2,
    up: () => {
      getDb().execSync(CREATE_FAVORITES_TABLE);
    },
  },
  {
    version: 3,
    up: () => {
      const db = getDb();
      db.execSync(CREATE_USERS_TABLE);
      db.execSync(CREATE_AUTH_SESSION_TABLE);
    },
  },
  {
    version: 4,
    up: () => {
      const db = getDb();
      const now = new Date(Date.now() - 35 * 60 * 1000).toISOString();
      const result = db.runSync(
        `INSERT INTO pantries (name, address, lat, lng, description, lastUpdated)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          'Elkins Park Demo Pantry',
          'Demo location near Elkins Park, PA',
          40.0289,
          -75.1642,
          'Mock pantry near the default app location for testing nearby prompts and donation matching.',
          now,
        ]
      );
      const pantryId = result.lastInsertRowId;
      const capturedAt = new Date().toISOString();
      for (const inv of [
        { category: 'Canned Goods', items: ['Tomato Soup', 'Black Beans', 'Corn'] },
        { category: 'Grains', items: ['White Rice', 'Pasta', 'Oatmeal'] },
        { category: 'Protein', items: ['Peanut Butter', 'Canned Tuna'] },
      ]) {
        db.runSync(
          `INSERT INTO inventory (pantry_id, category, items, captured_at)
           VALUES (?, ?, ?, ?)`,
          [pantryId, inv.category, JSON.stringify(inv.items), capturedAt]
        );
      }
    },
  },
  {
    version: 5,
    up: () => {
      const db = getDb();
      const capturedAt = new Date().toISOString();
      const pantries = [
        {
          name: 'Arm in Arm Princeton Food Pantry',
          address: '61 Nassau Street, Princeton, NJ 08542',
          lat: 40.3498,
          lng: -74.6607,
          description: 'Princeton food pantry listed by the Princeton Food Insecurity Task Force. Hours can change; call or confirm before visiting.',
          lastUpdated: new Date(Date.now() - 75 * 60 * 1000).toISOString(),
          inventory: [
            { category: 'Canned Goods', items: ['Black Beans', 'Tomato Soup', 'Tuna', 'Vegetable Broth'] },
            { category: 'Grains', items: ['Rice', 'Pasta', 'Oatmeal', 'Cereal'] },
            { category: 'Protein', items: ['Peanut Butter', 'Canned Chicken', 'Lentils'] },
          ],
        },
        {
          name: 'Princeton Mobile Food Pantry',
          address: '237 North Harrison Street, Princeton, NJ 08540',
          lat: 40.3581,
          lng: -74.6506,
          description: 'Mobile food pantry serving Princeton residents from North Harrison Street. Check current registration and distribution details before visiting.',
          lastUpdated: new Date(Date.now() - 2.5 * 60 * 60 * 1000).toISOString(),
          inventory: [
            { category: 'Produce', items: ['Apples', 'Carrots', 'Potatoes', 'Onions'] },
            { category: 'Canned Goods', items: ['Chickpeas', 'Corn', 'Green Beans', 'Diced Tomatoes'] },
            { category: 'Dairy', items: ['Shelf-Stable Milk', 'Yogurt Cups'] },
          ],
        },
        {
          name: 'Cornerstone Community Kitchen',
          address: '7 Vandeventer Avenue, Princeton, NJ 08542',
          lat: 40.3518,
          lng: -74.6606,
          description: 'Weekly free community dinner and grocery store hosted at Princeton United Methodist Church.',
          lastUpdated: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
          inventory: [
            { category: 'Prepared Meals', items: ['Community Dinner', 'Soup', 'Hot Entrees', 'Salad'] },
            { category: 'Produce', items: ['Leafy Greens', 'Seasonal Vegetables', 'Fruit'] },
            { category: 'Bread & Bakery', items: ['Dinner Rolls', 'Sandwich Bread'] },
          ],
        },
        {
          name: 'Princeton Kindness Food Project',
          address: '59 Paul Robeson Place, Princeton, NJ 08540',
          lat: 40.3479,
          lng: -74.6643,
          description: 'Community food project listed by Princeton food assistance resources. Confirm current pickup details before visiting.',
          lastUpdated: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
          inventory: [
            { category: 'Canned Goods', items: ['Soup', 'Beans', 'Peas', 'Tomato Sauce'] },
            { category: 'Snacks', items: ['Granola Bars', 'Crackers', 'Fruit Cups'] },
            { category: 'Baby & Kids', items: ['Fruit Pouches', 'Kids Snacks'] },
          ],
        },
        {
          name: 'JFCS Kosher Food Pantry',
          address: '707 Alexander Road, Princeton, NJ 08540',
          lat: 40.3194,
          lng: -74.6396,
          description: 'Jewish Family & Children’s Service kosher food pantry listed in Princeton food resources. Appointment details may apply.',
          lastUpdated: new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString(),
          inventory: [
            { category: 'Canned Goods', items: ['Kosher Soup', 'Beans', 'Vegetables'] },
            { category: 'Grains', items: ['Pasta', 'Rice', 'Matzo Meal'] },
            { category: 'Protein', items: ['Tuna', 'Peanut Butter', 'Shelf-Stable Protein'] },
          ],
        },
        {
          name: 'Princeton Alliance Church Food Pantry',
          address: '20 Schalks Crossing Road, Plainsboro, NJ 08536',
          lat: 40.3331,
          lng: -74.5848,
          description: 'Food pantry near Princeton listed in Princeton-area food resources. Confirm current hours and appointment requirements.',
          lastUpdated: new Date(Date.now() - 13 * 60 * 60 * 1000).toISOString(),
          inventory: [
            { category: 'Produce', items: ['Potatoes', 'Onions', 'Oranges', 'Apples'] },
            { category: 'Protein', items: ['Canned Tuna', 'Chicken', 'Beans'] },
            { category: 'Grains', items: ['Rice', 'Pasta', 'Cereal'] },
          ],
        },
      ];

      db.withTransactionSync(() => {
        for (const pantry of pantries) {
          const result = db.runSync(
            `INSERT INTO pantries (name, address, lat, lng, description, lastUpdated)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [pantry.name, pantry.address, pantry.lat, pantry.lng, pantry.description, pantry.lastUpdated]
          );
          const pantryId = result.lastInsertRowId;
          for (const inv of pantry.inventory) {
            db.runSync(
              `INSERT INTO inventory (pantry_id, category, items, captured_at)
               VALUES (?, ?, ?, ?)`,
              [pantryId, inv.category, JSON.stringify(inv.items), capturedAt]
            );
          }
        }
      });
    },
  },
  {
    version: 6,
    up: () => {
      const db = getDb();
      try {
        db.execSync('ALTER TABLE pantries ADD COLUMN fullnessPercent INTEGER NOT NULL DEFAULT 50');
      } catch {
        // Column already exists on fresh installs that created the latest schema.
      }
    },
  },
  {
    version: 7,
    up: () => {
      const db = getDb();
      db.withTransactionSync(() => {
        db.runSync('DELETE FROM favorites');
        db.runSync('DELETE FROM inventory');
        db.runSync('DELETE FROM pantries');
      });
      seedDatabase();
    },
  },
  {
    version: 8,
    up: () => {
      const db = getDb();
      const capturedAt = new Date().toISOString();
      const pantries = db.getAllSync<{
        id: number;
        name: string;
        address: string;
        description: string;
      }>('SELECT id, name, address, description FROM pantries ORDER BY id');

      db.withTransactionSync(() => {
        for (const pantry of pantries) {
          const row = db.getFirstSync<{ count: number }>(
            'SELECT COUNT(*) as count FROM inventory WHERE pantry_id = ?',
            [pantry.id]
          );

          if ((row?.count ?? 0) > 0) continue;

          for (const inv of getSeedInventoryForPantry({ ...pantry, inventory: [] })) {
            db.runSync(
              `INSERT INTO inventory (pantry_id, category, items, captured_at)
               VALUES (?, ?, ?, ?)`,
              [pantry.id, inv.category, JSON.stringify(inv.items), capturedAt]
            );
          }
        }
      });
    },
  },
  {
    version: 9,
    up: () => {
      const db = getDb();
      try {
        db.execSync("ALTER TABLE pantries ADD COLUMN hoursType TEXT NOT NULL DEFAULT 'location_dependant_hours'");
      } catch {
        // Column already exists on fresh installs that created the latest schema.
      }

      const pantries = db.getAllSync<{
        id: number;
        name: string;
        description: string;
      }>('SELECT id, name, description FROM pantries ORDER BY id');

      db.withTransactionSync(() => {
        for (const pantry of pantries) {
          db.runSync('UPDATE pantries SET hoursType = ? WHERE id = ?', [
            inferPantryHoursType(pantry),
            pantry.id,
          ]);
        }
      });
    },
  },
];

export function initDatabase(): void {
  const db = getDb();
  db.execSync(CREATE_MIGRATIONS_TABLE);

  const row = db.getFirstSync<{ version: number | null }>(
    'SELECT MAX(version) as version FROM _migrations'
  );
  const currentVersion = row?.version ?? 0;

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      migration.up();
      db.runSync('INSERT INTO _migrations (version) VALUES (?)', [migration.version]);
    }
  }
}
