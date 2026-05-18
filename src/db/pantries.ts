import {
  addDoc,
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import type { Pantry, PantryHoursType } from '../types/pantry';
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
}

export function buildPantrySearchKeywords(input: Pick<PantryDoc, 'name' | 'address' | 'description'>): string[] {
  const text = `${input.name} ${input.address} ${input.description}`.toLowerCase();
  const words = text
    .split(/[^a-z0-9]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 2);
  return [...new Set(words)];
}

function matchesSearch(pantry: Pantry, search?: string): boolean {
  const queryText = search?.trim().toLowerCase();
  if (!queryText) return true;
  return `${pantry.name} ${pantry.address} ${pantry.description}`.toLowerCase().includes(queryText);
}

async function pantryIdsMatchingInventory(search: string): Promise<Set<string>> {
  const queryText = search.trim().toLowerCase();
  if (!queryText) return new Set();

  const snap = await getDocs(collectionGroup(getFirebaseDb(), 'inventory'));
  return snap.docs.reduce<Set<string>>((ids, row) => {
    const data = row.data() as { category?: string; items?: string[] };
    const pantryId = row.ref.parent.parent?.id;
    if (!pantryId) return ids;
    if (`${data.category ?? ''} ${(data.items ?? []).join(' ')}`.toLowerCase().includes(queryText)) {
      ids.add(pantryId);
    }
    return ids;
  }, new Set());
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
  };
}

export async function getAllPantries(search?: string): Promise<Pantry[]> {
  const snap = await getDocs(query(collection(getFirebaseDb(), 'pantries'), orderBy('name')));
  const rows = snap.docs.map((row) => toPantry(row.id, row.data() as PantryDoc));
  if (!search?.trim()) return rows;

  const inventoryMatches = await pantryIdsMatchingInventory(search);
  return rows.filter((pantry) => matchesSearch(pantry, search) || inventoryMatches.has(pantry.id));
}

export async function getPantryById(id: string): Promise<Pantry | null> {
  const snap = await getDoc(doc(getFirebaseDb(), 'pantries', id));
  return snap.exists() ? toPantry(snap.id, snap.data() as PantryDoc) : null;
}

export async function getPantriesNear(lat: number, lng: number, radiusKm = 20): Promise<Pantry[]> {
  void lat;
  void lng;
  void radiusKm;
  return getAllPantries();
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
  const result = await addDoc(collection(getFirebaseDb(), 'pantries'), {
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
  } satisfies PantryDoc);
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
}
