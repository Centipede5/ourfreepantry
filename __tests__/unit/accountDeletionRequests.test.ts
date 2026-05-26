import { buildAccountDeletionRequest } from '../../src/db/accountDeletionRequestsCore';
import type { AppUser } from '../../src/types/user';

describe('account deletion requests', () => {
  const user: AppUser = {
    uid: 'uid-1',
    email: 'person@example.com',
    provider: 'password',
    name: 'Person',
    username: 'person',
    score: 0,
    donationTravelDistanceMiles: 1,
    createdAt: '2026-05-23T00:00:00.000Z',
    updatedAt: '2026-05-23T00:00:00.000Z',
  };

  it('builds the Play-required deletion request payload', () => {
    expect(buildAccountDeletionRequest(user, '2026-05-23T01:00:00.000Z')).toEqual({
      uid: 'uid-1',
      email: 'person@example.com',
      provider: 'password',
      requestedAt: '2026-05-23T01:00:00.000Z',
      status: 'new',
    });
  });

  it('can represent the provider for Google users', () => {
    expect(buildAccountDeletionRequest({ ...user, provider: 'google' }).provider).toBe('google');
  });
});
