import { allowGuestWrites, getFirebaseAuth } from '../firebase/client';

export function currentWriterUid(): string | null {
  return getFirebaseAuth().currentUser?.uid ?? null;
}

export function requireWritePermission(): string | null {
  const uid = currentWriterUid();
  if (uid || allowGuestWrites()) return uid;
  throw new Error('Sign in to update shared pantry data.');
}
