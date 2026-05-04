import { getDb } from './client';

export function getFavoritePantryIds(): number[] {
  const rows = getDb().getAllSync<{ pantry_id: number }>(
    'SELECT pantry_id FROM favorites'
  );
  return rows.map((r) => r.pantry_id);
}

export function isFavorite(pantryId: number): boolean {
  const row = getDb().getFirstSync<{ pantry_id: number }>(
    'SELECT pantry_id FROM favorites WHERE pantry_id = ?',
    [pantryId]
  );
  return row !== null;
}

export function addFavorite(pantryId: number): void {
  getDb().runSync(
    'INSERT OR IGNORE INTO favorites (pantry_id) VALUES (?)',
    [pantryId]
  );
}

export function removeFavorite(pantryId: number): void {
  getDb().runSync('DELETE FROM favorites WHERE pantry_id = ?', [pantryId]);
}
