import { LEGAL_LINKS } from '../../src/legal/policies';

describe('Play review metadata checklist', () => {
  it('has non-placeholder contact and deletion metadata', () => {
    expect(LEGAL_LINKS.contactEmail).toMatch(/@/);
    expect(LEGAL_LINKS.contactEmail).not.toContain('example');
    expect(LEGAL_LINKS.dataDeletionUrl).toMatch(/^https:\/\//);
    expect(LEGAL_LINKS.appName).toBe('OurFreePantry');
  });
});

