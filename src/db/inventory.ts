import { getDb } from './client';
import type { InventoryCategory } from '../types/pantry';

interface RawInventory {
  id: number;
  pantry_id: number;
  category: string;
  items: string;
  captured_at: string;
}

function parse(row: RawInventory): InventoryCategory {
  return {
    id: row.id,
    pantryId: row.pantry_id,
    category: row.category,
    items: JSON.parse(row.items) as string[],
    capturedAt: row.captured_at,
  };
}

export function getInventoryForPantry(pantryId: number): InventoryCategory[] {
  const db = getDb();
  const rows = db.getAllSync<RawInventory>(
    'SELECT * FROM inventory WHERE pantry_id = ? ORDER BY category',
    [pantryId]
  );
  return rows.map(parse);
}

export function insertInventory(
  pantryId: number,
  category: string,
  items: string[]
): void {
  const db = getDb();
  db.runSync(
    `INSERT INTO inventory (pantry_id, category, items, captured_at)
     VALUES (?, ?, ?, ?)`,
    [pantryId, category, JSON.stringify(items), new Date().toISOString()]
  );
}

export function replaceInventoryForPantry(
  pantryId: number,
  categories: { category: string; items: string[] }[]
): void {
  const db = getDb();
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM inventory WHERE pantry_id = ?', [pantryId]);
    const capturedAt = new Date().toISOString();
    for (const { category, items } of categories) {
      db.runSync(
        `INSERT INTO inventory (pantry_id, category, items, captured_at)
         VALUES (?, ?, ?, ?)`,
        [pantryId, category, JSON.stringify(items), capturedAt]
      );
    }
  });
}

export function searchInventoryByItem(itemName: string): { pantryId: number; category: string; items: string[] }[] {
  const db = getDb();
  const query = itemName.trim();
  if (!query) return [];

  const term = `%${query}%`;
  const rows = db.getAllSync<RawInventory>(
    'SELECT * FROM inventory WHERE items LIKE ? OR category LIKE ?',
    [term, term]
  );
  return rows.map((r) => ({
    pantryId: r.pantry_id,
    category: r.category,
    items: JSON.parse(r.items) as string[],
  }));
}

export function searchInventoryByCategories(
  categories: string[]
): { pantryId: number; category: string; items: string[] }[] {
  const db = getDb();
  const placeholders = categories.map(() => '?').join(', ');
  const rows = db.getAllSync<RawInventory>(
    `SELECT * FROM inventory WHERE category IN (${placeholders})`,
    categories
  );
  return rows.map((r) => ({
    pantryId: r.pantry_id,
    category: r.category,
    items: JSON.parse(r.items) as string[],
  }));
}
