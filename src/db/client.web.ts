// expo-sqlite requires SharedArrayBuffer (needs COOP/COEP headers the Expo
// dev server doesn't set). This module provides the same interface via an
// in-memory store that Metro automatically resolves on web builds.
import { PANTRY_SEED_DATA } from './pantrySeedData';
import { inferPantryHoursType } from '../utils/pantryHours';

interface Row { [key: string]: unknown }

interface MockDB {
  execSync(sql: string): void;
  runSync(sql: string, params?: unknown[]): { lastInsertRowId: number };
  getAllSync<T>(sql: string, params?: unknown[]): T[];
  getFirstSync<T>(sql: string, params?: unknown[]): T | null;
  withTransactionSync(fn: () => void): void;
}

// ── in-memory tables ────────────────────────────────────────────────────────

let nextPantryId = 1;
let nextInventoryId = 1;
let nextUserId = 1;

const pantries: Row[] = [];
const inventory: Row[] = [];
const users: Row[] = [];
let migrationsVersion = 0;
let currentUserId: number | null = null;

// ── seed data (Philadelphia / Elkins Park area) ───────────────────────────

const SEED_PANTRIES = [
  {
    name: 'Cheltenham Township Food Pantry',
    address: '8230 Old York Rd, Elkins Park, PA 19027',
    lat: 40.0712, lng: -75.1318,
    description: 'Township-run pantry open Tue & Thu 10am–1pm. No residency requirement.',
    lastUpdated: new Date(Date.now() - 2 * 3600_000).toISOString(),
    fullnessPercent: 68,
    hoursType: 'location_dependant_hours',
    inventory: [
      { category: 'Grains', items: ['White Rice (5lb)', 'Egg Noodles', 'Rolled Oats', 'Cornmeal', 'Bread Flour'] },
      { category: 'Canned Goods', items: ['Chickpeas', 'Diced Tomatoes', 'Cream of Mushroom Soup', 'Black Beans', 'Corn'] },
      { category: 'Produce', items: ['Apples', 'Bananas', 'Carrots', 'Russet Potatoes', 'Onions'] },
    ],
  },
  {
    name: 'Abington SHARE Food Program',
    address: '1267 Old York Rd, Abington, PA 19001',
    lat: 40.1147, lng: -75.1199,
    description: 'SHARE distribution site. Monthly pickup, pre-registration encouraged.',
    lastUpdated: new Date(Date.now() - 6 * 3600_000).toISOString(),
    fullnessPercent: 54,
    hoursType: 'location_dependant_hours',
    inventory: [
      { category: 'Dairy', items: ['Whole Milk (half gallon)', 'Shredded Mozzarella', 'Greek Yogurt (6oz)', 'Butter (1lb)'] },
      { category: 'Protein', items: ['Peanut Butter (16oz)', 'Canned Tuna (5oz)', 'Canned Chicken', 'Eggs (dozen)'] },
      { category: 'Snacks', items: ['Granola Bars (box of 6)', 'Saltine Crackers', 'Raisins', 'Animal Crackers'] },
    ],
  },
  {
    name: 'Elkins Park Free Fridge',
    address: '7894 Ashbourne Rd, Elkins Park, PA 19027',
    lat: 40.0763, lng: -75.1284,
    description: 'Community free fridge. Open 24/7 — take what you need, leave what you can.',
    lastUpdated: new Date(Date.now() - 45 * 60_000).toISOString(),
    fullnessPercent: 82,
    hoursType: 'always_open',
    inventory: [
      { category: 'Prepared Meals', items: ['Chicken and Rice', 'Lentil Soup', 'Mac & Cheese', 'Vegetable Stew'] },
      { category: 'Produce', items: ['Spinach', 'Bell Peppers', 'Zucchini', 'Cherry Tomatoes', 'Avocados'] },
      { category: 'Beverages', items: ['Orange Juice (1qt)', 'Apple Juice Box', 'Almond Milk', 'Sparkling Water'] },
    ],
  },
  {
    name: 'La Salle University Community Pantry',
    address: '1900 W Olney Ave, Philadelphia, PA 19141',
    lat: 40.0372, lng: -75.1661,
    description: 'Open to neighbors and students. Wednesdays 12pm–4pm during the school year.',
    lastUpdated: new Date(Date.now() - 20 * 3600_000).toISOString(),
    fullnessPercent: 61,
    hoursType: 'location_dependant_hours',
    inventory: [
      { category: 'Bread & Bakery', items: ['Whole Wheat Bread', 'Flour Tortillas (10-pack)', 'Bagels (6-pack)', 'English Muffins'] },
      { category: 'Grains', items: ['Brown Rice (2lb)', 'Penne Pasta', 'Quinoa', 'Oatmeal Packets'] },
      { category: 'Condiments', items: ['Olive Oil (250ml)', 'Soy Sauce', 'Hot Sauce', 'Ketchup', 'Salsa'] },
    ],
  },
  {
    name: 'Olney Neighbors Mutual Aid',
    address: '5541 N 5th St, Philadelphia, PA 19120',
    lat: 40.0353, lng: -75.1431,
    description: 'Volunteer-run weekly distribution every Saturday 9am–12pm. Spanish and Vietnamese spoken.',
    lastUpdated: new Date(Date.now() - 3 * 3600_000).toISOString(),
    fullnessPercent: 37,
    hoursType: 'location_dependant_hours',
    inventory: [
      { category: 'Baby & Kids', items: ['Formula Stage 1', 'Gerber Fruit Pouches', 'Diapers (Size 3)', 'Baby Wipes'] },
      { category: 'Frozen', items: ['Mixed Vegetables (1lb)', 'Chicken Thighs', 'Fish Fillets', 'Edamame'] },
      { category: 'Canned Goods', items: ['Kidney Beans', 'Beef Stew', 'Vegetable Broth', 'Tomato Paste', 'Peas'] },
    ],
  },
  {
    name: 'Glenside Food Cupboard',
    address: '16 E Glenside Ave, Glenside, PA 19038',
    lat: 40.1014, lng: -75.1523,
    description: 'Faith-based pantry open Mon, Wed, Fri 9am–11am. All are welcome.',
    lastUpdated: new Date(Date.now() - 1.5 * 3600_000).toISOString(),
    fullnessPercent: 76,
    hoursType: 'location_dependant_hours',
    inventory: [
      { category: 'Dairy', items: ['2% Milk (1 gallon)', 'Cream Cheese (8oz)', 'Sour Cream', 'Cheddar Slices'] },
      { category: 'Protein', items: ['Canned Salmon', 'Peanut Butter', 'Dried Lentils (1lb)', 'Black Bean Cans'] },
      { category: 'Produce', items: ['Sweet Potatoes', 'Kale Bunch', 'Oranges', 'Garlic', 'Celery'] },
    ],
  },
  {
    name: 'Jenkintown Food Pantry',
    address: '411 Vernon Rd, Jenkintown, PA 19046',
    lat: 40.0942, lng: -75.1305,
    description: 'Small but well-stocked. Open Saturdays 10am–1pm. Accepts walk-ins.',
    lastUpdated: new Date(Date.now() - 12 * 3600_000).toISOString(),
    fullnessPercent: 49,
    hoursType: 'location_dependant_hours',
    inventory: [
      { category: 'Grains', items: ['Long Grain White Rice', 'Spaghetti', 'Cornbread Mix', 'Cream of Wheat'] },
      { category: 'Snacks', items: ['Peanut Butter Crackers', 'Fruit Cups', 'Popcorn', 'Rice Cakes', 'Graham Crackers'] },
      { category: 'Canned Goods', items: ['Chicken Noodle Soup', 'Pinto Beans', 'Crushed Tomatoes', 'Green Beans', 'Peaches in Syrup'] },
    ],
  },
];

const favoritePantryIds = new Set<number>();

function loadSeed() {
  const capturedAt = new Date().toISOString();
  for (const p of PANTRY_SEED_DATA) {
    const id = nextPantryId++;
    pantries.push({
      id,
      name: p.name,
      address: p.address,
      lat: p.lat,
      lng: p.lng,
      description: p.description,
      lastUpdated: new Date().toISOString(),
      fullnessPercent: p.fullnessPercent,
      hoursType: p.hoursType ?? inferPantryHoursType(p),
    });
    for (const inv of p.inventory) {
      inventory.push({ id: nextInventoryId++, pantry_id: id, category: inv.category, items: JSON.stringify(inv.items), captured_at: capturedAt });
    }
  }
  migrationsVersion = 1;
}

loadSeed();

// ── query implementation ──────────────────────────────────────────────────

function like(value: string, pattern: string): boolean {
  const regex = new RegExp('^' + pattern.replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
  return regex.test(value);
}

function execQuery<T>(sql: string, params: unknown[] = []): T[] {
  const s = sql.trim().replace(/\s+/g, ' ');

  // _migrations
  if (/SELECT MAX\(version\)/i.test(s)) {
    return [{ version: migrationsVersion }] as T[];
  }
  if (/INSERT INTO _migrations/i.test(s)) {
    migrationsVersion = params[0] as number;
    return [];
  }

  // pantries — search (DISTINCT with JOIN)
  if (/SELECT DISTINCT p\.\*/i.test(s)) {
    const term = (params[0] as string ?? '').replace(/%/g, '');
    const matched = pantries.filter((p) => {
      if (like(String(p.name), `%${term}%`)) return true;
      return inventory.some(
        (i) => i.pantry_id === p.id && (like(String(i.items), `%${term}%`) || like(String(i.category), `%${term}%`))
      );
    });
    return [...new Map(matched.map((p) => [p.id, p])).values()].sort((a, b) => String(a.name).localeCompare(String(b.name))) as T[];
  }

  // pantries — all
  if (/SELECT \* FROM pantries ORDER BY name/i.test(s)) {
    return [...pantries].sort((a, b) => String(a.name).localeCompare(String(b.name))) as T[];
  }

  // pantries — by id
  if (/SELECT \* FROM pantries WHERE id = \?/i.test(s)) {
    const found = pantries.find((p) => p.id === params[0]);
    return found ? [found as T] : [];
  }

  // inventory — by pantry_id
  if (/SELECT \* FROM inventory WHERE pantry_id = \?/i.test(s)) {
    return inventory.filter((i) => i.pantry_id === params[0]).sort((a, b) => String(a.category).localeCompare(String(b.category))) as T[];
  }

  // inventory — items LIKE
  if (/SELECT \* FROM inventory WHERE items LIKE \?/i.test(s)) {
    return inventory.filter((i) => like(String(i.items), params[0] as string)) as T[];
  }

  // inventory — category IN (...)
  if (/SELECT \* FROM inventory WHERE category IN/i.test(s)) {
    const cats = params.map(String);
    return inventory.filter((i) => cats.includes(String(i.category))) as T[];
  }

  // favorites — all
  if (/SELECT pantry_id FROM favorites$/i.test(s)) {
    return [...favoritePantryIds].map((id) => ({ pantry_id: id })) as T[];
  }

  // favorites — by pantry_id
  if (/SELECT pantry_id FROM favorites WHERE pantry_id/i.test(s)) {
    const id = params[0] as number;
    return favoritePantryIds.has(id) ? [{ pantry_id: id }] as T[] : [];
  }

  if (/SELECT u\.\* FROM users u JOIN auth_session s/i.test(s)) {
    const found = users.find((u) => u.id === currentUserId);
    return found ? [found as T] : [];
  }

  if (/SELECT \* FROM users WHERE provider = 'password'/i.test(s)) {
    const [email, username, passwordHash] = params;
    const found = users.find(
      (u) =>
        u.provider === 'password' &&
        (u.email === email || u.username === username) &&
        u.password_hash === passwordHash
    );
    return found ? [found as T] : [];
  }

  if (/SELECT \* FROM users WHERE provider = 'google' AND email = \?/i.test(s)) {
    const found = users.find((u) => u.provider === 'google' && u.email === params[0]);
    return found ? [found as T] : [];
  }

  if (/SELECT \* FROM users WHERE username = \?/i.test(s)) {
    const found = users.find((u) => u.username === params[0]);
    return found ? [found as T] : [];
  }

  if (/SELECT \* FROM users WHERE id = \?/i.test(s)) {
    const found = users.find((u) => u.id === params[0]);
    return found ? [found as T] : [];
  }

  return [];
}

function execMutation(sql: string, params: unknown[] = []): number {
  const s = sql.trim().replace(/\s+/g, ' ');

  if (/INSERT INTO pantries/i.test(s)) {
    const id = nextPantryId++;
    pantries.push({
      id,
      name: params[0],
      address: params[1],
      lat: params[2],
      lng: params[3],
      description: params[4],
      lastUpdated: params[5],
      fullnessPercent: params.length >= 8 ? params[6] : 50,
      hoursType: params.length >= 8
        ? params[7]
        : params.length >= 7
          ? params[6]
          : 'location_dependant_hours',
    });
    return id;
  }

  if (/UPDATE pantries SET hoursType = \? WHERE id = \?/i.test(s)) {
    const row = pantries.find((p) => p.id === params[1]);
    if (row) row.hoursType = params[0];
    return 0;
  }

  if (/INSERT INTO inventory/i.test(s)) {
    const id = nextInventoryId++;
    inventory.push({ id, pantry_id: params[0], category: params[1], items: params[2], captured_at: params[3] });
    return id;
  }

  if (/UPDATE pantries SET lastUpdated = \?, fullnessPercent = \?/i.test(s)) {
    const row = pantries.find((p) => p.id === params[2]);
    if (row) {
      row.lastUpdated = params[0];
      row.fullnessPercent = params[1];
    }
    return 0;
  }

  if (/UPDATE pantries SET lastUpdated/i.test(s)) {
    const row = pantries.find((p) => p.id === params[1]);
    if (row) row.lastUpdated = params[0];
    return 0;
  }

  if (/DELETE FROM favorites$/i.test(s)) {
    favoritePantryIds.clear();
    return 0;
  }

  if (/DELETE FROM inventory$/i.test(s)) {
    const count = inventory.length;
    inventory.splice(0, inventory.length);
    return count;
  }

  if (/DELETE FROM pantries$/i.test(s)) {
    const count = pantries.length;
    pantries.splice(0, pantries.length);
    nextPantryId = 1;
    return count;
  }

  if (/DELETE FROM inventory WHERE pantry_id/i.test(s)) {
    const before = inventory.length;
    const toRemove = inventory.filter((i) => i.pantry_id === params[0]);
    toRemove.forEach((i) => inventory.splice(inventory.indexOf(i), 1));
    return before - inventory.length;
  }

  // favorites — add
  if (/INSERT OR IGNORE INTO favorites/i.test(s)) {
    favoritePantryIds.add(params[0] as number);
    return 0;
  }

  // favorites — remove
  if (/DELETE FROM favorites WHERE pantry_id/i.test(s)) {
    favoritePantryIds.delete(params[0] as number);
    return 0;
  }

  if (/INSERT INTO users/i.test(s)) {
    const id = nextUserId++;
    const hasPasswordHashParam = params.length >= 7;
    users.push({
      id,
      provider: params[0],
      name: params[1],
      username: params[2],
      email: params[3],
      password_hash: hasPasswordHashParam ? params[4] : '',
      score: 0,
      created_at: hasPasswordHashParam ? params[5] : params[4],
      updated_at: hasPasswordHashParam ? params[6] : params[5],
    });
    return id;
  }

  if (/INSERT OR REPLACE INTO auth_session/i.test(s)) {
    currentUserId = params[0] as number;
    return 0;
  }

  if (/DELETE FROM auth_session WHERE id = 1/i.test(s)) {
    currentUserId = null;
    return 0;
  }

  if (/UPDATE users SET score = score \+ \?/i.test(s)) {
    const row = users.find((u) => u.id === params[2]);
    if (row) {
      row.score = Number(row.score) + Number(params[0]);
      row.updated_at = params[1];
    }
    return 0;
  }

  return 0;
}

// ── mock DB object ────────────────────────────────────────────────────────

const mockDb: MockDB = {
  execSync: () => {},
  runSync: (sql, params = []) => ({ lastInsertRowId: execMutation(sql, params) }),
  getAllSync: <T>(sql: string, params: unknown[] = []) => execQuery<T>(sql, params),
  getFirstSync: <T>(sql: string, params: unknown[] = []) => execQuery<T>(sql, params)[0] ?? null,
  withTransactionSync: (fn) => fn(),
};

export function getDb(): MockDB {
  return mockDb;
}
