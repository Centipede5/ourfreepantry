export const LEGAL_POLICY_VERSION = '2026-05-23';

export const LEGAL_LINKS = {
  appName: 'OurFreePantry',
  developerName: 'OurFreePantry',
  contactEmail: 'ourfreepantry@gmail.com',
  privacyUrl: 'https://ourfreepantry.web.app/privacy',
  termsUrl: 'https://ourfreepantry.web.app/terms',
  supportUrl: 'https://ourfreepantry.web.app/support',
  dataDeletionUrl: 'https://ourfreepantry.web.app/delete-account',
} as const;

// Data Safety source inventory: Firebase Auth, Firestore, Storage, Firebase
// Analytics, Firebase AI, Resend moderation emails, and Microsoft Clarity only
// when EXPO_PUBLIC_CLARITY_ENABLED=true.
export const DATA_SAFETY_DISCLOSURES = [
  'account info',
  'email address',
  'user id',
  'approximate location',
  'precise location',
  'photos and images',
  'user-generated pantry content',
  'AI chat prompts and responses',
  'app interactions',
  'diagnostics',
  'Firebase Auth',
  'Cloud Firestore',
  'Cloud Storage',
  'Firebase Analytics',
  'Firebase AI',
  'Resend moderation email',
  'Microsoft Clarity optional session analytics',
] as const;

export const UGC_TERMS_SUMMARY = [
  'Only upload pantry photos and pantry details that help people find or donate food.',
  'Do not upload abusive, explicit, misleading, illegal, private, or privacy-violating content.',
  'Photos and pantry edits may be visible to other users and can be reported for moderation.',
  'OurFreePantry may remove content or restrict accounts that violate these terms.',
] as const;
