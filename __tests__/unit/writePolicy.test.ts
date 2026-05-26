import { hasWritePermission } from '../../src/db/writePolicyCore';

describe('write policy', () => {
  it('denies unauthenticated shared writes when guest writes are disabled', () => {
    expect(hasWritePermission(null, false)).toBe(false);
  });

  it('allows authenticated shared writes', () => {
    expect(hasWritePermission('user-1', false)).toBe(true);
  });

  it('can allow guest writes only when explicitly enabled', () => {
    expect(hasWritePermission(null, true)).toBe(true);
  });
});
