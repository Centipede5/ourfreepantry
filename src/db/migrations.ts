import { getDb } from './client';
import {
  CREATE_MIGRATIONS_TABLE,
  CREATE_PANTRIES_TABLE,
  CREATE_INVENTORY_TABLE,
  CREATE_FAVORITES_TABLE,
  CREATE_USERS_TABLE,
  CREATE_AUTH_SESSION_TABLE,
} from './schema';
import { seedDatabase } from './seed';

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
];

export function initDatabase(): void {
  const db = getDb();
  db.execSync(CREATE_MIGRATIONS_TABLE);

  const row = db.getFirstSync<{ version: number | null }>(
    'SELECT MAX(version) as version FROM _migrations'
  );
  const currentVersion = row?.version ?? 0;

  const isFirstRun = currentVersion === 0;

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      migration.up();
      db.runSync('INSERT INTO _migrations (version) VALUES (?)', [migration.version]);
    }
  }

  if (isFirstRun) {
    seedDatabase();
  }
}
