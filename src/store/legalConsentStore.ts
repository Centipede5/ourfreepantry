import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { LEGAL_POLICY_VERSION } from '../legal/policies';

const TERMS_STORAGE_KEY = 'ourfreepantry:legal-consent:v1';

interface LegalConsentSnapshot {
  acceptedTermsVersion: string | null;
}

interface LegalConsentState extends LegalConsentSnapshot {
  loaded: boolean;
  load: () => Promise<void>;
  acceptTerms: () => Promise<void>;
  hasAcceptedCurrentTerms: () => boolean;
}

export function hasAcceptedTermsVersion(
  acceptedTermsVersion: string | null,
  currentTermsVersion = LEGAL_POLICY_VERSION
): boolean {
  return acceptedTermsVersion === currentTermsVersion;
}

export const useLegalConsentStore = create<LegalConsentState>((set, get) => ({
  acceptedTermsVersion: null,
  loaded: false,
  load: async () => {
    const raw = await AsyncStorage.getItem(TERMS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<LegalConsentSnapshot>) : {};
    set({
      acceptedTermsVersion: parsed.acceptedTermsVersion ?? null,
      loaded: true,
    });
  },
  acceptTerms: async () => {
    const snapshot: LegalConsentSnapshot = {
      acceptedTermsVersion: LEGAL_POLICY_VERSION,
    };
    await AsyncStorage.setItem(TERMS_STORAGE_KEY, JSON.stringify(snapshot));
    set({ ...snapshot, loaded: true });
  },
  hasAcceptedCurrentTerms: () => hasAcceptedTermsVersion(get().acceptedTermsVersion),
}));

