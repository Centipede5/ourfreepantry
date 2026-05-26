import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  where,
} from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import type { InventoryCategory } from '../types/pantry';
import {
  getCachedInventoryForPantry,
  inventoryMatchesText,
  patchCachedPantry,
  readCachedInventory,
  replaceCachedInventoryForPantry,
  type ReadWithSource,
  upsertCachedInventoryRows,
} from './pantryCache';
import { buildInventorySummary, buildSearchKeywordsFromText } from './pantrySummary';
import { getBundledInventoryForPantry, getBundledInventoryRows } from './pantrySeedFallback';
import { invalidateRequestCache, cachedRequest } from './requestCache';
import { requireWritePermission } from './writePolicy';

interface InventoryDoc {
  category: string;
  items: string[];
  capturedAt: string;
  updatedBy?: string | null;
  photoId?: string | null;
}

function categoryId(category: string): string {
  const slug = category
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'uncategorized';
}

function toInventory(id: string, pantryId: string, data: InventoryDoc): InventoryCategory {
  return {
    id,
    pantryId,
    category: data.category,
    items: Array.isArray(data.items) ? data.items : [],
    capturedAt: data.capturedAt,
  };
}

type InventorySearchResult = { pantryId: string; category: string; items: string[] };

function toInventorySearchResult(row: InventoryCategory): InventorySearchResult {
  return {
    pantryId: row.pantryId,
    category: row.category,
    items: row.items,
  };
}

export async function getInventoryForPantryWithSource(
  pantryId: string
): Promise<ReadWithSource<InventoryCategory[]>> {
  return cachedRequest(
    `inventory:pantry:${pantryId}`,
    () => getInventoryForPantryWithSourceUncached(pantryId),
    { shouldCache: (result) => result.source === 'server' }
  );
}

const SEARCH_TOKEN_LIMIT = 10;

async function getInventoryForPantryWithSourceUncached(
  pantryId: string
): Promise<ReadWithSource<InventoryCategory[]>> {
  try {
    const rows = await getServerInventoryForPantry(pantryId);
    await replaceCachedInventoryForPantry(pantryId, rows);
    return { data: rows, source: 'server' };
  } catch (error) {
    const cached = await getCachedInventoryForPantry(pantryId);
    if (!cached.cachedAt) {
      return {
        data: getBundledInventoryForPantry(pantryId),
        source: 'cache',
        error,
      };
    }
    return { data: cached.rows, source: 'cache', cachedAt: cached.cachedAt, error };
  }
}

async function getServerInventoryForPantry(pantryId: string): Promise<InventoryCategory[]> {
  const snap = await getDocs(query(collection(getFirebaseDb(), 'pantries', pantryId, 'inventory'), orderBy('category')));
  return snap.docs.map((row) => toInventory(row.id, pantryId, row.data() as InventoryDoc));
}

async function updateParentInventorySummary(
  pantryId: string,
  rows: Array<Pick<InventoryCategory, 'category' | 'items'>>
): Promise<void> {
  const summary = buildInventorySummary(rows);
  await updateDoc(doc(getFirebaseDb(), 'pantries', pantryId), {
    ...summary,
    lastInventoryUpdatedAt: new Date().toISOString(),
  });
  await patchCachedPantry(pantryId, summary);
  invalidateRequestCache('pantries:');
  invalidateRequestCache(`inventory:pantry:${pantryId}`);
}

export async function getInventoryForPantry(pantryId: string): Promise<InventoryCategory[]> {
  return (await getInventoryForPantryWithSource(pantryId)).data;
}

export async function insertInventory(
  pantryId: string,
  category: string,
  items: string[],
  photoId?: string | null
): Promise<void> {
  const writer = requireWritePermission();
  const id = categoryId(category);
  const payload = {
    category,
    items,
    capturedAt: new Date().toISOString(),
    updatedBy: writer,
    photoId: photoId ?? null,
  } satisfies InventoryDoc;
  await setDoc(doc(getFirebaseDb(), 'pantries', pantryId, 'inventory', id), payload);
  const rows = await getServerInventoryForPantry(pantryId);
  await updateParentInventorySummary(pantryId, rows);
  await replaceCachedInventoryForPantry(pantryId, rows);
}

export async function replaceInventoryForPantry(
  pantryId: string,
  categories: { category: string; items: string[] }[],
  photoId?: string | null
): Promise<void> {
  const writer = requireWritePermission();
  const db = getFirebaseDb();
  const inventoryRef = collection(db, 'pantries', pantryId, 'inventory');
  const existing = await getDocs(inventoryRef);
  const batch = writeBatch(db);
  const capturedAt = new Date().toISOString();

  existing.docs.forEach((row) => batch.delete(row.ref));
  categories.forEach(({ category, items }) => {
    batch.set(doc(inventoryRef, categoryId(category)), {
      category,
      items,
      capturedAt,
      updatedBy: writer,
      photoId: photoId ?? null,
    } satisfies InventoryDoc);
  });

  await batch.commit();
  const rows = categories.map(({ category, items }) =>
    toInventory(categoryId(category), pantryId, {
        category,
        items,
        capturedAt,
        updatedBy: writer,
        photoId: photoId ?? null,
      })
  );
  await updateParentInventorySummary(pantryId, rows);
  await replaceCachedInventoryForPantry(pantryId, rows);
}

export async function searchInventoryByItem(
  itemName: string
): Promise<InventorySearchResult[]> {
  const queryText = itemName.trim().toLowerCase();
  if (!queryText) return [];

  try {
    const tokens = buildSearchKeywordsFromText(queryText).slice(0, SEARCH_TOKEN_LIMIT);
    if (tokens.length === 0) return [];
    const pantrySnap = await getDocs(
      query(collection(getFirebaseDb(), 'pantries'), where('inventoryKeywords', 'array-contains-any', tokens))
    );
    const rows = (await Promise.all(pantrySnap.docs.map((row) => getServerInventoryForPantry(row.id)))).flat();
    await upsertCachedInventoryRows(rows);
    return rows.filter((row) => inventoryMatchesText(row, queryText)).map(toInventorySearchResult);
  } catch (error) {
    const cached = await readCachedInventory();
    const rows = cached?.rows ?? getBundledInventoryRows();
    return rows.filter((row) => inventoryMatchesText(row, queryText)).map(toInventorySearchResult);
  }
}

export async function searchInventoryByCategories(
  categories: string[]
): Promise<InventorySearchResult[]> {
  if (categories.length === 0) return [];

  const limitedCategories = categories.slice(0, 10);

  try {
    const snap = await getDocs(
      query(collection(getFirebaseDb(), 'pantries'), where('inventoryCategories', 'array-contains-any', limitedCategories))
    );
    const rows = (await Promise.all(snap.docs.map((row) => getServerInventoryForPantry(row.id))))
      .flat()
      .filter((row) => limitedCategories.includes(row.category));
    await upsertCachedInventoryRows(rows);
    return rows.map(toInventorySearchResult);
  } catch (error) {
    const cached = await readCachedInventory();
    const rows = cached?.rows ?? getBundledInventoryRows();
    return rows
      .filter((row) => limitedCategories.includes(row.category))
      .map(toInventorySearchResult);
  }
}
