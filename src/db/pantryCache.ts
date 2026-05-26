import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { InventoryCategory, Pantry } from '../types/pantry';

const PANTRIES_CACHE_KEY = 'ourfreepantry:pantry-cache:v1:pantries';
const INVENTORY_CACHE_KEY = 'ourfreepantry:pantry-cache:v1:inventory';

interface CacheRecord<T> {
  savedAt: string;
  rows: T[];
}

export type ReadSource = 'server' | 'cache';

export interface ReadWithSource<T> {
  data: T;
  source: ReadSource;
  cachedAt?: string;
  error?: unknown;
  isDistanceFallback?: boolean;
  requestedRadiusKm?: number;
  resultRadiusKm?: number;
}

function localStorageForCache(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

async function getStoredValue(key: string): Promise<string | null> {
  const storage = localStorageForCache();
  if (storage) return storage.getItem(key);
  return AsyncStorage.getItem(key);
}

async function setStoredValue(key: string, value: string): Promise<void> {
  const storage = localStorageForCache();
  if (storage) {
    storage.setItem(key, value);
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function readCacheRecord<T>(key: string): Promise<CacheRecord<T> | null> {
  try {
    const raw = await getStoredValue(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheRecord<T>>;
    if (!parsed.savedAt || !Array.isArray(parsed.rows)) return null;
    return { savedAt: parsed.savedAt, rows: parsed.rows };
  } catch {
    return null;
  }
}

async function writeCacheRecord<T>(key: string, rows: T[]): Promise<void> {
  try {
    await setStoredValue(key, JSON.stringify({ savedAt: new Date().toISOString(), rows }));
  } catch {
    // Cache failures should never break the Firestore-backed app path.
  }
}

function sortPantries(rows: Pantry[]): Pantry[] {
  return [...rows].sort((a, b) => a.name.localeCompare(b.name));
}

function normalizePantry(row: Partial<Pantry> | null | undefined): Pantry | null {
  if (!row || !row.id || !row.name) return null;

  return {
    id: String(row.id),
    name: String(row.name),
    address: typeof row.address === 'string' ? row.address : '',
    lat: Number(row.lat) || 0,
    lng: Number(row.lng) || 0,
    description: typeof row.description === 'string' ? row.description : '',
    lastUpdated: typeof row.lastUpdated === 'string' ? row.lastUpdated : '',
    fullnessPercent:
      typeof row.fullnessPercent === 'number' && Number.isFinite(row.fullnessPercent)
        ? row.fullnessPercent
        : 50,
    hoursType: row.hoursType === 'always_open' ? 'always_open' : 'location_dependant_hours',
    inventoryCategories: Array.isArray(row.inventoryCategories) ? row.inventoryCategories : [],
    inventoryPreview: Array.isArray(row.inventoryPreview) ? row.inventoryPreview : [],
    inventoryKeywords: Array.isArray(row.inventoryKeywords) ? row.inventoryKeywords : [],
    latestPhoto: row.latestPhoto ?? null,
    ...(typeof row.distance === 'number' && Number.isFinite(row.distance) ? { distance: row.distance } : {}),
  };
}

function sortInventory(rows: InventoryCategory[]): InventoryCategory[] {
  return [...rows].sort((a, b) => {
    const pantryCompare = a.pantryId.localeCompare(b.pantryId);
    return pantryCompare || a.category.localeCompare(b.category);
  });
}

function normalizeInventory(row: Partial<InventoryCategory> | null | undefined): InventoryCategory | null {
  if (!row || !row.id || !row.pantryId || !row.category) return null;

  return {
    id: String(row.id),
    pantryId: String(row.pantryId),
    category: String(row.category),
    items: Array.isArray(row.items) ? row.items : [],
    capturedAt: typeof row.capturedAt === 'string' ? row.capturedAt : '',
  };
}

export function inventoryMatchesText(row: Pick<InventoryCategory, 'category' | 'items'>, search: string): boolean {
  const queryText = search.trim().toLowerCase();
  if (!queryText) return false;
  const items = Array.isArray(row.items) ? row.items : [];
  return `${row.category} ${items.join(' ')}`.toLowerCase().includes(queryText);
}

export async function readCachedPantries(): Promise<CacheRecord<Pantry> | null> {
  const cached = await readCacheRecord<Partial<Pantry>>(PANTRIES_CACHE_KEY);
  if (!cached) return null;
  return {
    savedAt: cached.savedAt,
    rows: cached.rows.map(normalizePantry).filter((row): row is Pantry => row !== null),
  };
}

export async function writeCachedPantries(rows: Pantry[]): Promise<void> {
  await writeCacheRecord(
    PANTRIES_CACHE_KEY,
    sortPantries(rows.map(normalizePantry).filter((row): row is Pantry => row !== null))
  );
}

export async function upsertCachedPantry(row: Pantry): Promise<void> {
  const cached = await readCachedPantries();
  const rows = cached?.rows ?? [];
  const next = rows.some((current) => current.id === row.id)
    ? rows.map((current) => (current.id === row.id ? row : current))
    : [...rows, row];
  await writeCachedPantries(next);
}

export async function upsertCachedPantryRows(rows: Pantry[]): Promise<void> {
  if (rows.length === 0) return;

  const cached = await readCachedPantries();
  const byId = new Map<string, Pantry>();
  (cached?.rows ?? []).forEach((row) => byId.set(row.id, row));
  rows.forEach((row) => byId.set(row.id, row));
  await writeCachedPantries([...byId.values()]);
}

export async function patchCachedPantry(id: string, patch: Partial<Pantry>): Promise<void> {
  const cached = await readCachedPantries();
  if (!cached) return;
  await writeCachedPantries(
    cached.rows.map((row) => (row.id === id ? { ...row, ...patch } : row))
  );
}

export async function getCachedPantryById(id: string): Promise<{ pantry: Pantry | null; cachedAt?: string }> {
  const cached = await readCachedPantries();
  return {
    pantry: cached?.rows.find((row) => row.id === id) ?? null,
    cachedAt: cached?.savedAt,
  };
}

export async function readCachedInventory(): Promise<CacheRecord<InventoryCategory> | null> {
  const cached = await readCacheRecord<Partial<InventoryCategory>>(INVENTORY_CACHE_KEY);
  if (!cached) return null;
  return {
    savedAt: cached.savedAt,
    rows: cached.rows.map(normalizeInventory).filter((row): row is InventoryCategory => row !== null),
  };
}

export async function writeCachedInventory(rows: InventoryCategory[]): Promise<void> {
  await writeCacheRecord(
    INVENTORY_CACHE_KEY,
    sortInventory(rows.map(normalizeInventory).filter((row): row is InventoryCategory => row !== null))
  );
}

export async function replaceCachedInventoryForPantry(
  pantryId: string,
  rows: InventoryCategory[]
): Promise<void> {
  const cached = await readCachedInventory();
  const others = (cached?.rows ?? []).filter((row) => row.pantryId !== pantryId);
  await writeCachedInventory([...others, ...rows]);
}

export async function upsertCachedInventoryRows(rows: InventoryCategory[]): Promise<void> {
  if (rows.length === 0) return;

  const cached = await readCachedInventory();
  const byKey = new Map<string, InventoryCategory>();
  (cached?.rows ?? []).forEach((row) => byKey.set(`${row.pantryId}:${row.id}`, row));
  rows.forEach((row) => byKey.set(`${row.pantryId}:${row.id}`, row));
  await writeCachedInventory([...byKey.values()]);
}

export async function getCachedInventoryForPantry(
  pantryId: string
): Promise<{ rows: InventoryCategory[]; cachedAt?: string }> {
  const cached = await readCachedInventory();
  return {
    rows: (cached?.rows ?? []).filter((row) => row.pantryId === pantryId),
    cachedAt: cached?.savedAt,
  };
}
