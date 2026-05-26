import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit as queryLimit,
  orderBy,
  query,
  startAt,
  updateDoc,
  where,
  endAt,
} from 'firebase/firestore';
import { geohashQueryBounds } from 'geofire-common';
import { getFirebaseDb } from '../firebase/client';
import type { Pantry, PantryHoursType, PantryLatestPhoto } from '../types/pantry';
import {
  distanceKm,
  expandedPantrySearchRadii,
  filterPantriesByDistance,
  pantryGeohash,
  sortPantriesByDistance,
} from '../utils/pantryGeo';
import {
  getCachedPantryById,
  patchCachedPantry,
  readCachedPantries,
  type ReadWithSource,
  upsertCachedPantry,
  upsertCachedPantryRows,
  writeCachedPantries,
} from './pantryCache';
import { buildPantrySearchKeywords as buildPantryKeywords, buildSearchKeywordsFromText } from './pantrySummary';
import {
  getBundledPantryFallbackById,
  getBundledPantryFallbackNearby,
  getBundledPantryFallbackRows,
} from './pantrySeedFallback';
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
  geohash?: string;
}

const SEARCH_TOKEN_LIMIT = 10;
const DEFAULT_NEARBY_MIN_RESULTS = 1;

export function buildPantrySearchKeywords(input: Pick<PantryDoc, 'name' | 'address' | 'description'>): string[] {
  return buildPantryKeywords(input);
}

function matchesSearch(pantry: Pantry, search?: string): boolean {
  const queryText = search?.trim().toLowerCase();
  if (!queryText) return true;
  const inventoryCategories = Array.isArray(pantry.inventoryCategories) ? pantry.inventoryCategories : [];
  const inventoryPreview = Array.isArray(pantry.inventoryPreview) ? pantry.inventoryPreview : [];
  const inventoryKeywords = Array.isArray(pantry.inventoryKeywords) ? pantry.inventoryKeywords : [];
  const haystack = [
    pantry.name,
    pantry.address,
    pantry.description,
    ...inventoryCategories,
    ...inventoryPreview,
    ...inventoryKeywords,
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

async function getServerPantries(resultLimit?: number): Promise<Pantry[]> {
  const constraints = resultLimit ? [orderBy('name'), queryLimit(resultLimit)] : [orderBy('name')];
  const snap = await getDocsFromServer(query(collection(getFirebaseDb(), 'pantries'), ...constraints));
  return snap.docs.map((row) => toPantry(row.id, row.data() as PantryDoc));
}

async function getServerPantriesMatchingSearch(search: string): Promise<Pantry[]> {
  const tokens = buildSearchKeywordsFromText(search).slice(0, SEARCH_TOKEN_LIMIT);
  if (tokens.length === 0) return [];

  const pantryCollection = collection(getFirebaseDb(), 'pantries');
  const [pantrySnap, inventorySnap] = await Promise.all([
    getDocsFromServer(query(pantryCollection, where('searchKeywords', 'array-contains-any', tokens))),
    getDocsFromServer(query(pantryCollection, where('inventoryKeywords', 'array-contains-any', tokens))),
  ]);
  const byId = new Map<string, Pantry>();
  [...pantrySnap.docs, ...inventorySnap.docs].forEach((row) => {
    byId.set(row.id, toPantry(row.id, row.data() as PantryDoc));
  });

  return filterPantries([...byId.values()], search).sort((a, b) => a.name.localeCompare(b.name));
}

function isActivePantry(pantry: Pantry, nowMs = Date.now()): boolean {
  const createdAt = pantry.latestPhoto?.createdAt;
  if (!createdAt) return false;
  const photoTime = new Date(createdAt).getTime();
  return Number.isFinite(photoTime) && nowMs - photoTime <= 7 * 24 * 60 * 60 * 1000;
}

async function getServerPantriesInGeohashRadius(
  lat: number,
  lng: number,
  radiusKm: number,
  resultLimit: number
): Promise<Pantry[]> {
  const bounds = geohashQueryBounds([lat, lng], radiusKm * 1000);
  const pantryCollection = collection(getFirebaseDb(), 'pantries');
  const snapshots = await Promise.all(
    bounds.map(([start, end]) =>
      getDocsFromServer(query(pantryCollection, orderBy('geohash'), startAt(start), endAt(end), queryLimit(resultLimit)))
    )
  );
  const byId = new Map<string, Pantry>();
  snapshots.flatMap((snap) => snap.docs).forEach((row) => {
    byId.set(row.id, toPantry(row.id, row.data() as PantryDoc));
  });
  return [...byId.values()];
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

export async function getCachedAllPantriesWithSource(search?: string): Promise<ReadWithSource<Pantry[]> | null> {
  const cached = await readCachedPantries();
  if (!cached) return null;
  return {
    data: search?.trim() ? filterPantries(cached.rows, search) : cached.rows,
    source: 'cache',
    cachedAt: cached.savedAt,
  };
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
    if (!cached) {
      return {
        data: getBundledPantryFallbackRows(search),
        source: 'cache',
        error,
      };
    }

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
  resultLimit = 120,
  options: { activeOnly?: boolean; minResults?: number } = {}
): Promise<ReadWithSource<Pantry[]>> {
  const cacheKey = [
    'pantries:near',
    lat.toFixed(4),
    lng.toFixed(4),
    Math.round(radiusKm),
    resultLimit,
    options.activeOnly ? 'active' : 'all',
    options.minResults ?? DEFAULT_NEARBY_MIN_RESULTS,
  ].join(':');
  return cachedRequest(
    cacheKey,
    () => getPantriesNearWithSourceUncached(lat, lng, radiusKm, resultLimit, options),
    { shouldCache: (result) => result.source === 'server' }
  );
}

export async function getCachedPantriesNearWithSource(
  lat: number,
  lng: number,
  radiusKm = 50,
  resultLimit = 120,
  options: { activeOnly?: boolean; minResults?: number } = {}
): Promise<ReadWithSource<Pantry[]> | null> {
  const cached = await readCachedPantries();
  if (!cached) return null;
  const predicate = options.activeOnly ? isActivePantry : undefined;
  const minResults = options.minResults ?? DEFAULT_NEARBY_MIN_RESULTS;
  const radii = expandedPantrySearchRadii(radiusKm);
  const lastRadius = radii[radii.length - 1] ?? radiusKm;

  for (const searchRadius of radii) {
    const data = filterPantriesByDistance(cached.rows, lat, lng, searchRadius, resultLimit, predicate);
    if (data.length >= minResults || searchRadius === lastRadius) {
      return {
        data,
        source: 'cache',
        cachedAt: cached.savedAt,
        isDistanceFallback: searchRadius > radiusKm && data.length > 0,
        resultRadiusKm: searchRadius,
        requestedRadiusKm: radiusKm,
      };
    }
  }

  return {
    data: [],
    source: 'cache',
    cachedAt: cached.savedAt,
    requestedRadiusKm: radiusKm,
    resultRadiusKm: radiusKm,
  };
}

async function getPantriesNearWithSourceUncached(
  lat: number,
  lng: number,
  radiusKm = 50,
  resultLimit = 120,
  options: { activeOnly?: boolean; minResults?: number } = {}
): Promise<ReadWithSource<Pantry[]>> {
  const predicate = options.activeOnly ? isActivePantry : undefined;
  const minResults = options.minResults ?? DEFAULT_NEARBY_MIN_RESULTS;
  try {
    const radii = expandedPantrySearchRadii(radiusKm);
    const lastRadius = radii[radii.length - 1] ?? radiusKm;
    for (const searchRadius of radii) {
      const geohashRows = await getServerPantriesInGeohashRadius(lat, lng, searchRadius, resultLimit);
      const rows = filterPantriesByDistance(geohashRows, lat, lng, searchRadius, resultLimit, predicate);
      if (rows.length >= minResults || searchRadius === lastRadius) {
        const data = rows.length > 0
          ? rows
          : sortPantriesByDistance((await getServerPantries(resultLimit)).filter((row) => predicate?.(row) ?? true), lat, lng)
            .slice(0, resultLimit);
        await upsertCachedPantryRows(data);
        return {
          data,
          source: 'server',
          isDistanceFallback: searchRadius > radiusKm && data.length > 0,
          resultRadiusKm: data.length > 0 ? searchRadius : undefined,
          requestedRadiusKm: radiusKm,
        };
      }
    }

    return {
      data: [],
      source: 'server',
      requestedRadiusKm: radiusKm,
    };
  } catch (error) {
    const cached = await getCachedPantriesNearWithSource(lat, lng, radiusKm, resultLimit, options);
    if (!cached) {
      const fallback = getBundledPantryFallbackNearby(lat, lng, radiusKm, resultLimit, options);
      return {
        ...fallback,
        source: 'cache',
        error,
      };
    }
    return { ...cached, error };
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
    const snap = await getDocFromServer(doc(getFirebaseDb(), 'pantries', id));
    const pantry = snap.exists() ? toPantry(snap.id, snap.data() as PantryDoc) : null;
    if (pantry) await upsertCachedPantry(pantry);
    return { data: pantry, source: 'server' };
  } catch (error) {
    const cached = await getCachedPantryById(id);
    if (!cached.cachedAt) {
      return {
        data: getBundledPantryFallbackById(id),
        source: 'cache',
        error,
      };
    }
    return { data: cached.pantry, source: 'cache', cachedAt: cached.cachedAt, error };
  }
}

export async function getPantryById(id: string): Promise<Pantry | null> {
  return (await getPantryByIdWithSource(id)).data;
}

export async function getPantriesNear(
  lat: number,
  lng: number,
  radiusKm = 20,
  resultLimit = 120,
  options: { activeOnly?: boolean; minResults?: number } = {}
): Promise<Pantry[]> {
  return (await getPantriesNearWithSource(lat, lng, radiusKm, resultLimit, options)).data;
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
    geohash: pantryGeohash(lat, lng),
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
