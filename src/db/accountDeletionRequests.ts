import { doc, setDoc } from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import type { AppUser } from '../types/user';
import { buildAccountDeletionRequest, type AccountDeletionRequest } from './accountDeletionRequestsCore';

export { buildAccountDeletionRequest, type AccountDeletionRequest } from './accountDeletionRequestsCore';

export async function requestAccountDeletion(user: AppUser | null): Promise<AccountDeletionRequest> {
  if (!user) throw new Error('Sign in before requesting account deletion.');
  const payload = buildAccountDeletionRequest(user);
  await setDoc(doc(getFirebaseDb(), 'accountDeletionRequests', user.uid), payload, { merge: true });
  return payload;
}
