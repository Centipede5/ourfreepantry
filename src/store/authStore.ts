import { create } from 'zustand';
import {
  addUserScore,
  createPasswordUser,
  getCurrentUser,
  signInWithGoogleProfile,
  signInWithPassword,
  signOutUser,
} from '../db/users';
import type { AppUser } from '../types/user';

interface AuthStore {
  currentUser: AppUser | null;
  error: string | null;
  load: () => void;
  clearError: () => void;
  signUp: (name: string, email: string, username: string, password: string) => boolean;
  signIn: (identifier: string, password: string) => boolean;
  signInWithGoogle: (name: string, email: string) => boolean;
  signOut: () => void;
  addScore: (amount: number) => AppUser | null;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  currentUser: null,
  error: null,
  load: () => {
    set({ currentUser: getCurrentUser(), error: null });
  },
  clearError: () => set({ error: null }),
  signUp: (name, email, username, password) => {
    if (!name.trim() || !email.trim() || !username.trim() || password.length < 6) {
      set({ error: 'Enter a name, email, username, and a password with at least 6 characters.' });
      return false;
    }
    try {
      set({ currentUser: createPasswordUser(name, email, username, password), error: null });
      return true;
    } catch {
      set({ error: 'That email or username is already in use.' });
      return false;
    }
  },
  signIn: (identifier, password) => {
    const user = signInWithPassword(identifier, password);
    if (!user) {
      set({ error: 'No matching username/password account was found.' });
      return false;
    }
    set({ currentUser: user, error: null });
    return true;
  },
  signInWithGoogle: (name, email) => {
    if (!email.trim()) {
      set({ error: 'Enter the Google account email to continue.' });
      return false;
    }
    try {
      set({ currentUser: signInWithGoogleProfile(name, email), error: null });
      return true;
    } catch {
      set({ error: 'Could not sign in with that Google account.' });
      return false;
    }
  },
  signOut: () => {
    signOutUser();
    set({ currentUser: null, error: null });
  },
  addScore: (amount) => {
    const user = get().currentUser;
    if (!user) return null;
    const updated = addUserScore(user.id, amount);
    set({ currentUser: updated });
    return updated;
  },
}));
