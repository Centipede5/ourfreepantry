import { useState, useEffect, useCallback } from 'react';
import { getInventoryForPantry } from '../db/inventory';
import type { InventoryCategory } from '../types/pantry';

export function useInventory(pantryId: string) {
  const [inventory, setInventory] = useState<InventoryCategory[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);

  const invalidate = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    if (!pantryId) {
      setInventory([]);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }
    setLoading(true);
    getInventoryForPantry(pantryId)
      .then((rows) => {
        if (!cancelled) setInventory(rows);
      })
      .catch((error) => {
        console.warn('Failed to load inventory', error);
        if (!cancelled) setInventory([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pantryId, refreshKey]);

  return { inventory, loading, invalidate };
}
