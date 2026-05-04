import { useState, useEffect, useCallback } from 'react';
import { getInventoryForPantry } from '../db/inventory';
import type { InventoryCategory } from '../types/pantry';

export function useInventory(pantryId: number) {
  const [inventory, setInventory] = useState<InventoryCategory[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);

  const invalidate = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    setLoading(true);
    try {
      setInventory(getInventoryForPantry(pantryId));
    } finally {
      setLoading(false);
    }
  }, [pantryId, refreshKey]);

  return { inventory, loading, invalidate };
}
