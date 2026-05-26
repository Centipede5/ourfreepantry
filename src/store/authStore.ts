import { create } from 'zustand';
import {
  addUserScore,
  createPasswordUser,
  signInWithGoogleIdToken,
  signInWithGooglePopup,
  signInWithPassword,
  signOutUser,
  subscribeCurrentUser,
  updateUserDonationTravelDistanceMiles,
} from '../db/users';
import { requestAccountDeletion as requestDeletion } from '../db/accountDeletionRequests';
import type { AppUser } from '../types/user';

interface AuthStore {
  currentUser: AppUser | null;
  error: string | null;
  loading: boolean;
  load: () => void;
  clearError: () => void;
  signUp: (name: string, email: string, username: string, password: string) => Promise<boolean>;
  signIn: (identifier: string, password: string) => Promise<boolean>;
  signInWithGoogleToken: (idToken: string) => Promise<boolean>;
  signInWithGooglePopup: () => Promise<boolean>;
  signOut: () => Promise<void>;
  addScore: (amount: number) => Promise<AppUser | null>;
  updateDonationTravelDistance: (miles: number) => Promise<boolean>;
  requestAccountDeletion: () => Promise<boolean>;
}

let unsubscribeAuth: (() => void) | null = null;

export const useAuthStore = create<AuthStore>((set, get) => ({
  currentUser: null,
  error: null,
  loading: true,
  load: () => {
    if (unsubscribeAuth) return;
    try {
      unsubscribeAuth = subscribeCurrentUser((currentUser) => {
        set({ currentUser, loading: false, error: null });
      });
    } catch (error) {
      set({
        currentUser: null,
        loading: false,
        error: error instanceof Error ? error.message : 'Firebase auth is not configured.',
      });
    }
  },
  clearError: () => set({ error: null }),
  signUp: async (name, email, username, password) => {
    if (!name.trim() || !email.trim() || !username.trim() || password.length < 6) {
      set({ error: 'Enter a name, email, username, and a password with at least 6 characters.' });
      return false;
    }
    try {
      set({ loading: true });
      set({ currentUser: await createPasswordUser(name, email, username, password), error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'That email or username is already in use.' });
      return false;
    } finally {
      set({ loading: false });
    }
  },
  signIn: async (identifier, password) => {
    try {
      set({ loading: true });
      const user = await signInWithPassword(identifier, password);
      if (!user) {
        set({ error: 'No matching username/password account was found.' });
        return false;
      }
      set({ currentUser: user, error: null });
      return true;
    } catch {
      set({ error: 'No matching username/password account was found.' });
      return false;
    } finally {
      set({ loading: false });
    }
  },
  signInWithGoogleToken: async (idToken) => {
    try {
      set({ loading: true });
      set({ currentUser: await signInWithGoogleIdToken(idToken), error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not sign in with Google.' });
      return false;
    } finally {
      set({ loading: false });
    }
  },
  signInWithGooglePopup: async () => {
    try {
      set({ loading: true });
      set({ currentUser: await signInWithGooglePopup(), error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not sign in with Google.' });
      return false;
    } finally {
      set({ loading: false });
    }
  },
  signOut: async () => {
    await signOutUser();
    set({ currentUser: null, error: null });
  },
  addScore: async (amount) => {
    const user = get().currentUser;
    if (!user) return null;
    const updated = await addUserScore(user.uid, amount);
    set({ currentUser: updated });
    return updated;
  },
  updateDonationTravelDistance: async (miles) => {
    const user = get().currentUser;
    if (!user) {
      set({ error: 'Sign in before updating donation preferences.' });
      return false;
    }
    try {
      set({ loading: true });
      const updated = await updateUserDonationTravelDistanceMiles(user.uid, miles);
      set({ currentUser: updated, error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not update donation preferences.' });
      return false;
    } finally {
      set({ loading: false });
    }
  },
  requestAccountDeletion: async () => {
    const user = get().currentUser;
    if (!user) {
      set({ error: 'Sign in before requesting account deletion.' });
      return false;
    }
    try {
      set({ loading: true });
      await requestDeletion(user);
      set({ error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not request account deletion.' });
      return false;
    } finally {
      set({ loading: false });
    }
  },
}));
