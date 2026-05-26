import { doc, getDoc, writeBatch } from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import { pantryGeohash } from '../utils/pantryGeo';
import { inferPantryHoursType } from '../utils/pantryHours';
import { buildPantrySearchKeywords } from './pantries';
import { getSeedInventoryForPantry } from './pantrySeedFallback';
import { PANTRY_SEED_DATA } from './pantrySeedData';

function categoryId(category: string): string {
  return category
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'uncategorized';
}

export async function seedDatabase(): Promise<void> {
  const db = getFirebaseDb();
  const firstPantry = await getDoc(doc(db, 'pantries', '1'));
  if (firstPantry.exists()) return;

  const batch = writeBatch(db);
  const timestamp = new Date().toISOString();

  PANTRY_SEED_DATA.forEach((pantry, index) => {
    const id = String(index + 1);
    const pantryRef = doc(db, 'pantries', id);
    const hoursType = pantry.hoursType ?? inferPantryHoursType(pantry);

    batch.set(pantryRef, {
      name: pantry.name,
      address: pantry.address,
      lat: pantry.lat,
      lng: pantry.lng,
      description: pantry.description,
      lastUpdated: timestamp,
      fullnessPercent: pantry.fullnessPercent,
      hoursType,
      createdBy: null,
      updatedBy: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      searchKeywords: buildPantrySearchKeywords(pantry),
      geohash: pantryGeohash(pantry.lat, pantry.lng),
    });

    getSeedInventoryForPantry(pantry).forEach((inventory) => {
      batch.set(doc(db, 'pantries', id, 'inventory', categoryId(inventory.category)), {
        category: inventory.category,
        items: inventory.items,
        capturedAt: timestamp,
        updatedBy: null,
        photoId: null,
      });
    });
  });

  await batch.commit();
}
