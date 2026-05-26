import type { AppUser } from '../types/user';

export interface AccountDeletionRequest {
  uid: string;
  email: string;
  provider: AppUser['provider'];
  requestedAt: string;
  status: 'new';
}

export function buildAccountDeletionRequest(
  user: AppUser,
  requestedAt = new Date().toISOString()
): AccountDeletionRequest {
  return {
    uid: user.uid,
    email: user.email,
    provider: user.provider,
    requestedAt,
    status: 'new',
  };
}

