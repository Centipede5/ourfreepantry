import { useState, useEffect, useCallback } from 'react';
import { getInventoryForPantryWithSource } from '../db/inventory';
import type { ReadSource } from '../db/pantryCache';
import type { InventoryCategory } from '../types/pantry';

export function useInventory(pantryId: string) {
  const [inventory, setInventory] = useState<InventoryCategory[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<ReadSource | null>(null);
  const [cachedAt, setCachedAt] = useState<string | undefined>();

  const invalidate = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    if (!pantryId) {
      setInventory([]);
      setSource(null);
      setCachedAt(undefined);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }
    setLoading(true);
    getInventoryForPantryWithSource(pantryId)
      .then((result) => {
        if (!cancelled) {
          setInventory(result.data);
          setSource(result.source);
          setCachedAt(result.cachedAt);
        }
      })
      .catch((error) => {
        console.warn('Failed to load inventory', error);
        if (!cancelled) {
          setInventory([]);
          setSource(null);
          setCachedAt(undefined);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pantryId, refreshKey]);

  return { inventory, loading, source, cachedAt, isCacheFallback: source === 'cache', invalidate };
}
