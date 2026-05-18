import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteDoc, doc, getDocs, setDoc, collection } from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '../firebase/client';

const GUEST_FAVORITES_KEY = 'ourfreepantry:guest-favorites';

async function guestFavoriteIds(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(GUEST_FAVORITES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

async function setGuestFavoriteIds(ids: string[]): Promise<void> {
  await AsyncStorage.setItem(GUEST_FAVORITES_KEY, JSON.stringify([...new Set(ids)]));
}

function currentUid(): string | null {
  return getFirebaseAuth().currentUser?.uid ?? null;
}

export async function getFavoritePantryIds(): Promise<string[]> {
  const uid = currentUid();
  if (!uid) return guestFavoriteIds();

  const snap = await getDocs(collection(getFirebaseDb(), 'users', uid, 'favorites'));
  return snap.docs.map((row) => row.id);
}

export async function isFavorite(pantryId: string): Promise<boolean> {
  return (await getFavoritePantryIds()).includes(pantryId);
}

export async function addFavorite(pantryId: string): Promise<void> {
  const uid = currentUid();
  if (!uid) {
    await setGuestFavoriteIds([...(await guestFavoriteIds()), pantryId]);
    return;
  }

  await setDoc(doc(getFirebaseDb(), 'users', uid, 'favorites', pantryId), {
    pantryId,
    createdAt: new Date().toISOString(),
  });
}

export async function removeFavorite(pantryId: string): Promise<void> {
  const uid = currentUid();
  if (!uid) {
    await setGuestFavoriteIds((await guestFavoriteIds()).filter((id) => id !== pantryId));
    return;
  }

  await deleteDoc(doc(getFirebaseDb(), 'users', uid, 'favorites', pantryId));
}
