import { getDb } from './client';
import type { Pantry } from '../types/pantry';

interface RawPantry {
  id: number;
  name: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  lastUpdated: string;
}

export function getAllPantries(search?: string): Pantry[] {
  const db = getDb();
  if (search && search.trim()) {
    const term = `%${search.trim()}%`;
    const rows = db.getAllSync<RawPantry>(
      `SELECT DISTINCT p.*
       FROM pantries p
       LEFT JOIN inventory i ON i.pantry_id = p.id
       WHERE p.name LIKE ? OR i.items LIKE ? OR i.category LIKE ?
       ORDER BY p.name`,
      [term, term, term]
    );
    return rows;
  }
  return db.getAllSync<RawPantry>('SELECT * FROM pantries ORDER BY name');
}

export function getPantryById(id: number): Pantry | null {
  const db = getDb();
  return db.getFirstSync<RawPantry>('SELECT * FROM pantries WHERE id = ?', [id]) ?? null;
}

export function getPantriesNear(lat: number, lng: number, radiusKm = 20): Pantry[] {
  return getAllPantries();
}

export function insertPantry(
  name: string,
  address: string,
  lat: number,
  lng: number,
  description: string
): number {
  const db = getDb();
  const result = db.runSync(
    `INSERT INTO pantries (name, address, lat, lng, description, lastUpdated)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [name, address, lat, lng, description, new Date().toISOString()]
  );
  return result.lastInsertRowId;
}

export function updatePantryTimestamp(id: number): void {
  const db = getDb();
  db.runSync('UPDATE pantries SET lastUpdated = ? WHERE id = ?', [
    new Date().toISOString(),
    id,
  ]);
}
