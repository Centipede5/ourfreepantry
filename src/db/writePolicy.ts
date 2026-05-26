import { allowGuestWrites, getFirebaseAuth } from '../firebase/client';
import { hasWritePermission } from './writePolicyCore';

export { hasWritePermission } from './writePolicyCore';

export function currentWriterUid(): string | null {
  return getFirebaseAuth().currentUser?.uid ?? null;
}

export function requireWritePermission(): string | null {
  const uid = currentWriterUid();
  if (hasWritePermission(uid, allowGuestWrites())) return uid;
  throw new Error('Sign in to update shared pantry data.');
}
