import {
  collection,
  collectionGroup,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
  writeBatch,
  where,
} from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import type { InventoryCategory } from '../types/pantry';
import {
  getCachedInventoryForPantry,
  inventoryMatchesText,
  readCachedInventory,
  replaceCachedInventoryForPantry,
  type ReadWithSource,
  upsertCachedInventoryRows,
  writeCachedInventory,
} from './pantryCache';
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

function inventoryFromCollectionGroupDoc(row: { id: string; data: () => unknown; ref: { parent: { parent?: { id: string } | null } } }) {
  const data = row.data() as InventoryDoc;
  const pantryId = row.ref.parent.parent?.id;
  if (!pantryId) return null;
  return toInventory(row.id, pantryId, data);
}

export async function getInventoryForPantryWithSource(
  pantryId: string
): Promise<ReadWithSource<InventoryCategory[]>> {
  try {
    const rows = await getServerInventoryForPantry(pantryId);
    await replaceCachedInventoryForPantry(pantryId, rows);
    return { data: rows, source: 'server' };
  } catch (error) {
    const cached = await getCachedInventoryForPantry(pantryId);
    if (!cached.cachedAt) throw error;
    return { data: cached.rows, source: 'cache', cachedAt: cached.cachedAt, error };
  }
}

async function getServerInventoryForPantry(pantryId: string): Promise<InventoryCategory[]> {
  const snap = await getDocs(query(collection(getFirebaseDb(), 'pantries', pantryId, 'inventory'), orderBy('category')));
  return snap.docs.map((row) => toInventory(row.id, pantryId, row.data() as InventoryDoc));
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
  await upsertCachedInventoryRows([toInventory(id, pantryId, payload)]);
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
  await replaceCachedInventoryForPantry(
    pantryId,
    categories.map(({ category, items }) =>
      toInventory(categoryId(category), pantryId, {
        category,
        items,
        capturedAt,
        updatedBy: writer,
        photoId: photoId ?? null,
      })
    )
  );
}

export async function searchInventoryByItem(
  itemName: string
): Promise<InventorySearchResult[]> {
  const queryText = itemName.trim().toLowerCase();
  if (!queryText) return [];

  try {
    const snap = await getDocs(collectionGroup(getFirebaseDb(), 'inventory'));
    const rows = snap.docs
      .map(inventoryFromCollectionGroupDoc)
      .filter((row): row is InventoryCategory => Boolean(row));
    await writeCachedInventory(rows);
    return rows.filter((row) => inventoryMatchesText(row, queryText)).map(toInventorySearchResult);
  } catch (error) {
    const cached = await readCachedInventory();
    if (!cached) throw error;
    return cached.rows.filter((row) => inventoryMatchesText(row, queryText)).map(toInventorySearchResult);
  }
}

export async function searchInventoryByCategories(
  categories: string[]
): Promise<InventorySearchResult[]> {
  if (categories.length === 0) return [];

  const limitedCategories = categories.slice(0, 10);

  try {
    const snap = await getDocs(
      query(collectionGroup(getFirebaseDb(), 'inventory'), where('category', 'in', limitedCategories))
    );
    const rows = snap.docs
      .map(inventoryFromCollectionGroupDoc)
      .filter((row): row is InventoryCategory => Boolean(row));
    await upsertCachedInventoryRows(rows);
    return rows.map(toInventorySearchResult);
  } catch (error) {
    const cached = await readCachedInventory();
    if (!cached) throw error;
    return cached.rows
      .filter((row) => limitedCategories.includes(row.category))
      .map(toInventorySearchResult);
  }
}
