import { create } from 'zustand';
import { addFavorite, removeFavorite, getFavoritePantryIds } from '../db/favorites';

interface FavoritesStore {
  ids: Set<string>;
  loading: boolean;
  load: () => Promise<void>;
  toggle: (pantryId: string) => Promise<void>;
  isFav: (pantryId: string) => boolean;
}

export const useFavoritesStore = create<FavoritesStore>((set, get) => ({
  ids: new Set(),
  loading: false,
  load: async () => {
    set({ loading: true });
    try {
      set({ ids: new Set(await getFavoritePantryIds()) });
    } finally {
      set({ loading: false });
    }
  },
  toggle: async (pantryId) => {
    const { ids } = get();
    const next = new Set(ids);
    if (next.has(pantryId)) {
      next.delete(pantryId);
      set({ ids: next });
      await removeFavorite(pantryId);
    } else {
      next.add(pantryId);
      set({ ids: next });
      await addFavorite(pantryId);
    }
  },
  isFav: (pantryId) => get().ids.has(pantryId),
}));
