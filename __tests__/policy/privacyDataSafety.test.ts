import { DATA_SAFETY_DISCLOSURES, LEGAL_LINKS } from '../../src/legal/policies';

describe('privacy and Data Safety source of truth', () => {
  it('lists the enabled services and collected data categories', () => {
    expect(DATA_SAFETY_DISCLOSURES).toEqual(
      expect.arrayContaining([
        'account info',
        'email address',
        'approximate location',
        'precise location',
        'photos and images',
        'AI chat prompts and responses',
        'Firebase Auth',
        'Cloud Firestore',
        'Cloud Storage',
        'Firebase Analytics',
        'Firebase AI',
        'Resend moderation email',
      ])
    );
  });

  it('has public legal URLs', () => {
    expect(LEGAL_LINKS.privacyUrl).toMatch(/^https:\/\//);
    expect(LEGAL_LINKS.termsUrl).toMatch(/^https:\/\//);
    expect(LEGAL_LINKS.supportUrl).toMatch(/^https:\/\//);
  });
});

