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
