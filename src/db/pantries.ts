import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import type { Pantry, PantryHoursType, PantryLatestPhoto } from '../types/pantry';
import {
  getCachedPantryById,
  patchCachedPantry,
  readCachedPantries,
  type ReadWithSource,
  upsertCachedPantry,
  writeCachedPantries,
} from './pantryCache';
import { buildPantrySearchKeywords as buildPantryKeywords, buildSearchKeywordsFromText } from './pantrySummary';
import { cachedRequest, invalidateRequestCache } from './requestCache';
import { requireWritePermission } from './writePolicy';

interface PantryDoc {
  name: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  lastUpdated: string;
  fullnessPercent: number;
  hoursType: PantryHoursType;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
  searchKeywords?: string[];
  source?: string;
  sourceId?: string;
  sourceType?: string;
  sourceEmail?: string;
  sourceContact?: string;
  sourceShippingAddress?: string;
  dedupeKey?: string;
  inventoryCategories?: string[];
  inventoryPreview?: string[];
  inventoryKeywords?: string[];
  latestPhoto?: PantryLatestPhoto | null;
}

const KM_PER_LAT_DEGREE = 111.32;
const SEARCH_TOKEN_LIMIT = 10;

export function buildPantrySearchKeywords(input: Pick<PantryDoc, 'name' | 'address' | 'description'>): string[] {
  return buildPantryKeywords(input);
}

function matchesSearch(pantry: Pantry, search?: string): boolean {
  const queryText = search?.trim().toLowerCase();
  if (!queryText) return true;
  const haystack = [
    pantry.name,
    pantry.address,
    pantry.description,
    ...pantry.inventoryCategories,
    ...pantry.inventoryPreview,
    ...pantry.inventoryKeywords,
  ]
    .join(' ')
    .toLowerCase();
  if (haystack.includes(queryText)) return true;

  const tokens = buildSearchKeywordsFromText(queryText);
  return tokens.length > 0 && tokens.some((token) => haystack.includes(token));
}

function toPantry(id: string, data: PantryDoc): Pantry {
  return {
    id,
    name: data.name,
    address: data.address,
    lat: Number(data.lat) || 0,
    lng: Number(data.lng) || 0,
    description: data.description ?? '',
    lastUpdated: data.lastUpdated ?? data.updatedAt ?? '',
    fullnessPercent: Number.isFinite(data.fullnessPercent) ? data.fullnessPercent : 50,
    hoursType: data.hoursType ?? 'location_dependant_hours',
    inventoryCategories: Array.isArray(data.inventoryCategories) ? data.inventoryCategories : [],
    inventoryPreview: Array.isArray(data.inventoryPreview) ? data.inventoryPreview : [],
    inventoryKeywords: Array.isArray(data.inventoryKeywords) ? data.inventoryKeywords : [],
    latestPhoto: data.latestPhoto ?? null,
  };
}

function filterPantries(rows: Pantry[], search: string | undefined): Pantry[] {
  return rows.filter((pantry) => matchesSearch(pantry, search));
}

async function getServerPantries(): Promise<Pantry[]> {
  const snap = await getDocs(query(collection(getFirebaseDb(), 'pantries'), orderBy('name')));
  return snap.docs.map((row) => toPantry(row.id, row.data() as PantryDoc));
}

async function getServerPantriesMatchingSearch(search: string): Promise<Pantry[]> {
  const tokens = buildSearchKeywordsFromText(search).slice(0, SEARCH_TOKEN_LIMIT);
  if (tokens.length === 0) return [];

  const pantryCollection = collection(getFirebaseDb(), 'pantries');
  const [pantrySnap, inventorySnap] = await Promise.all([
    getDocs(query(pantryCollection, where('searchKeywords', 'array-contains-any', tokens))),
    getDocs(query(pantryCollection, where('inventoryKeywords', 'array-contains-any', tokens))),
  ]);
  const byId = new Map<string, Pantry>();
  [...pantrySnap.docs, ...inventorySnap.docs].forEach((row) => {
    byId.set(row.id, toPantry(row.id, row.data() as PantryDoc));
  });

  return filterPantries([...byId.values()], search).sort((a, b) => a.name.localeCompare(b.name));
}

function distanceKm(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const radiusKm = 6371;
  const dLat = ((toLat - fromLat) * Math.PI) / 180;
  const dLng = ((toLng - fromLng) * Math.PI) / 180;
  const startLat = (fromLat * Math.PI) / 180;
  const endLat = (toLat * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(startLat) * Math.cos(endLat) * Math.sin(dLng / 2) ** 2;
  return radiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nearbyRows(rows: Pantry[], lat: number, lng: number, radiusKm: number, resultLimit?: number): Pantry[] {
  return rows
    .map((pantry) => ({ ...pantry, distance: distanceKm(lat, lng, pantry.lat, pantry.lng) }))
    .filter((pantry) => pantry.distance !== undefined && pantry.distance <= radiusKm)
    .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))
    .slice(0, resultLimit ?? rows.length);
}

async function getServerPantriesNear(
  lat: number,
  lng: number,
  radiusKm: number,
  resultLimit?: number
): Promise<Pantry[]> {
  const latDelta = radiusKm / KM_PER_LAT_DEGREE;
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  const lngDelta = radiusKm / (KM_PER_LAT_DEGREE * cosLat);
  const snap = await getDocs(
    query(
      collection(getFirebaseDb(), 'pantries'),
      where('lat', '>=', lat - latDelta),
      where('lat', '<=', lat + latDelta),
      orderBy('lat')
    )
  );
  return nearbyRows(
    snap.docs
      .map((row) => toPantry(row.id, row.data() as PantryDoc))
      .filter((pantry) => Math.abs(pantry.lng - lng) <= lngDelta),
    lat,
    lng,
    radiusKm,
    resultLimit
  );
}

export async function getAllPantriesWithSource(search?: string): Promise<ReadWithSource<Pantry[]>> {
  const normalizedSearch = search?.trim() ?? '';
  const cacheKey = normalizedSearch
    ? `pantries:search:${normalizedSearch.toLowerCase()}`
    : 'pantries:all';
  return cachedRequest(
    cacheKey,
    () => getAllPantriesWithSourceUncached(normalizedSearch),
    { shouldCache: (result) => result.source === 'server' }
  );
}

async function getAllPantriesWithSourceUncached(search?: string): Promise<ReadWithSource<Pantry[]>> {
  try {
    if (!search?.trim()) {
      const rows = await getServerPantries();
      await writeCachedPantries(rows);
      return { data: rows, source: 'server' };
    }
    const rows = await getServerPantriesMatchingSearch(search);
    return { data: rows, source: 'server' };
  } catch (error) {
    const cached = await readCachedPantries();
    if (!cached) throw error;

    if (!search?.trim()) {
      return { data: cached.rows, source: 'cache', cachedAt: cached.savedAt, error };
    }

    return {
      data: filterPantries(cached.rows, search),
      source: 'cache',
      cachedAt: cached.savedAt,
      error,
    };
  }
}

export async function getAllPantries(search?: string): Promise<Pantry[]> {
  return (await getAllPantriesWithSource(search)).data;
}

export async function getPantriesNearWithSource(
  lat: number,
  lng: number,
  radiusKm = 50,
  resultLimit = 120
): Promise<ReadWithSource<Pantry[]>> {
  const cacheKey = `pantries:near:${lat.toFixed(4)}:${lng.toFixed(4)}:${Math.round(radiusKm)}:${resultLimit}`;
  return cachedRequest(
    cacheKey,
    () => getPantriesNearWithSourceUncached(lat, lng, radiusKm, resultLimit),
    { shouldCache: (result) => result.source === 'server' }
  );
}

async function getPantriesNearWithSourceUncached(
  lat: number,
  lng: number,
  radiusKm = 50,
  resultLimit = 120
): Promise<ReadWithSource<Pantry[]>> {
  try {
    return {
      data: await getServerPantriesNear(lat, lng, radiusKm, resultLimit),
      source: 'server',
    };
  } catch (error) {
    const cached = await readCachedPantries();
    if (!cached) throw error;
    return {
      data: nearbyRows(cached.rows, lat, lng, radiusKm, resultLimit),
      source: 'cache',
      cachedAt: cached.savedAt,
      error,
    };
  }
}

export async function getPantryByIdWithSource(id: string): Promise<ReadWithSource<Pantry | null>> {
  return cachedRequest(
    `pantries:id:${id}`,
    () => getPantryByIdWithSourceUncached(id),
    { shouldCache: (result) => result.source === 'server' }
  );
}

async function getPantryByIdWithSourceUncached(id: string): Promise<ReadWithSource<Pantry | null>> {
  try {
    const snap = await getDoc(doc(getFirebaseDb(), 'pantries', id));
    const pantry = snap.exists() ? toPantry(snap.id, snap.data() as PantryDoc) : null;
    if (pantry) await upsertCachedPantry(pantry);
    return { data: pantry, source: 'server' };
  } catch (error) {
    const cached = await getCachedPantryById(id);
    if (!cached.cachedAt) throw error;
    return { data: cached.pantry, source: 'cache', cachedAt: cached.cachedAt, error };
  }
}

export async function getPantryById(id: string): Promise<Pantry | null> {
  return (await getPantryByIdWithSource(id)).data;
}

export async function getPantriesNear(lat: number, lng: number, radiusKm = 20): Promise<Pantry[]> {
  return (await getPantriesNearWithSource(lat, lng, radiusKm)).data;
}

export async function insertPantry(
  name: string,
  address: string,
  lat: number,
  lng: number,
  description: string,
  hoursType: PantryHoursType = 'location_dependant_hours'
): Promise<string> {
  const writer = requireWritePermission();
  const timestamp = new Date().toISOString();
  const payload = {
    name,
    address,
    lat,
    lng,
    description,
    lastUpdated: timestamp,
    fullnessPercent: 50,
    hoursType,
    createdBy: writer,
    updatedBy: writer,
    createdAt: timestamp,
    updatedAt: timestamp,
    searchKeywords: buildPantrySearchKeywords({ name, address, description }),
    inventoryCategories: [],
    inventoryPreview: [],
    inventoryKeywords: [],
    latestPhoto: null,
  } satisfies PantryDoc;
  const result = await addDoc(collection(getFirebaseDb(), 'pantries'), payload);
  await upsertCachedPantry(toPantry(result.id, payload));
  invalidateRequestCache('pantries:');
  return result.id;
}

export async function updatePantryTimestamp(id: string, fullnessPercent?: number): Promise<void> {
  const writer = requireWritePermission();
  const timestamp = new Date().toISOString();
  const patch: Partial<PantryDoc> = {
    lastUpdated: timestamp,
    updatedAt: timestamp,
    updatedBy: writer,
  };

  if (typeof fullnessPercent === 'number' && Number.isFinite(fullnessPercent)) {
    patch.fullnessPercent = Math.max(0, Math.min(100, Math.round(fullnessPercent)));
  }

  await updateDoc(doc(getFirebaseDb(), 'pantries', id), patch);
  await patchCachedPantry(id, {
    lastUpdated: timestamp,
    ...(typeof patch.fullnessPercent === 'number' ? { fullnessPercent: patch.fullnessPercent } : {}),
  });
  invalidateRequestCache('pantries:');
}
