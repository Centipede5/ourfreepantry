import { create } from 'zustand';

interface PantryStore {
  version: number;
  bump: () => void;
}

export const usePantryStore = create<PantryStore>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));
