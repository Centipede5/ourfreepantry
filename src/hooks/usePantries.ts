import { useState, useEffect, useCallback } from 'react';
import { getAllPantries } from '../db/pantries';
import { usePantryStore } from '../store/pantryStore';
import type { Pantry } from '../types/pantry';

export function usePantries(search?: string) {
  const [pantries, setPantries] = useState<Pantry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const globalVersion = usePantryStore((s) => s.version);
  const bumpGlobal = usePantryStore((s) => s.bump);

  const invalidate = useCallback(() => bumpGlobal(), [bumpGlobal]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getAllPantries(search)
      .then((rows) => {
        if (!cancelled) setPantries(rows);
      })
      .catch((error) => {
        console.warn('Failed to load pantries', error);
        if (!cancelled) setError('Failed to load pantries');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [search, globalVersion]);

  return { pantries, loading, error, invalidate };
}
