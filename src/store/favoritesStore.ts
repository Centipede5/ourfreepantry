import { create } from 'zustand';
import { addFavorite, removeFavorite, getFavoritePantryIds } from '../db/favorites';

interface FavoritesStore {
  ids: Set<number>;
  load: () => void;
  toggle: (pantryId: number) => void;
  isFav: (pantryId: number) => boolean;
}

export const useFavoritesStore = create<FavoritesStore>((set, get) => ({
  ids: new Set(),
  load: () => {
    const ids = new Set(getFavoritePantryIds());
    set({ ids });
  },
  toggle: (pantryId) => {
    const { ids } = get();
    const next = new Set(ids);
    if (next.has(pantryId)) {
      removeFavorite(pantryId);
      next.delete(pantryId);
    } else {
      addFavorite(pantryId);
      next.add(pantryId);
    }
    set({ ids: next });
  },
  isFav: (pantryId) => get().ids.has(pantryId),
}));
