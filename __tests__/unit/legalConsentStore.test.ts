import { hasAcceptedTermsVersion } from '../../src/store/legalConsentStore';
import { LEGAL_POLICY_VERSION } from '../../src/legal/policies';

describe('legal consent policy versioning', () => {
  it('accepts only the current terms version', () => {
    expect(hasAcceptedTermsVersion(LEGAL_POLICY_VERSION)).toBe(true);
    expect(hasAcceptedTermsVersion(null)).toBe(false);
    expect(hasAcceptedTermsVersion('2025-01-01')).toBe(false);
  });
});

