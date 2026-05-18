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

export async function getInventoryForPantry(pantryId: string): Promise<InventoryCategory[]> {
  const snap = await getDocs(query(collection(getFirebaseDb(), 'pantries', pantryId, 'inventory'), orderBy('category')));
  return snap.docs.map((row) => toInventory(row.id, pantryId, row.data() as InventoryDoc));
}

export async function insertInventory(
  pantryId: string,
  category: string,
  items: string[],
  photoId?: string | null
): Promise<void> {
  const writer = requireWritePermission();
  await setDoc(doc(getFirebaseDb(), 'pantries', pantryId, 'inventory', categoryId(category)), {
    category,
    items,
    capturedAt: new Date().toISOString(),
    updatedBy: writer,
    photoId: photoId ?? null,
  } satisfies InventoryDoc);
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
}

export async function searchInventoryByItem(
  itemName: string
): Promise<{ pantryId: string; category: string; items: string[] }[]> {
  const queryText = itemName.trim().toLowerCase();
  if (!queryText) return [];

  const snap = await getDocs(collectionGroup(getFirebaseDb(), 'inventory'));
  return snap.docs
    .map((row) => {
      const data = row.data() as InventoryDoc;
      const pantryId = row.ref.parent.parent?.id;
      if (!pantryId) return null;
      return {
        pantryId,
        category: data.category,
        items: data.items ?? [],
      };
    })
    .filter((row): row is { pantryId: string; category: string; items: string[] } => Boolean(row))
    .filter((row) => `${row.category} ${row.items.join(' ')}`.toLowerCase().includes(queryText));
}

export async function searchInventoryByCategories(
  categories: string[]
): Promise<{ pantryId: string; category: string; items: string[] }[]> {
  if (categories.length === 0) return [];

  const snap = await getDocs(
    query(collectionGroup(getFirebaseDb(), 'inventory'), where('category', 'in', categories.slice(0, 10)))
  );
  return snap.docs
    .map((row) => {
      const data = row.data() as InventoryDoc;
      const pantryId = row.ref.parent.parent?.id;
      if (!pantryId) return null;
      return {
        pantryId,
        category: data.category,
        items: data.items ?? [],
      };
    })
    .filter((row): row is { pantryId: string; category: string; items: string[] } => Boolean(row));
}
