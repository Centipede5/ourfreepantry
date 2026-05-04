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
    setLoading(true);
    setError(null);
    try {
      setPantries(getAllPantries(search));
    } catch {
      setError('Failed to load pantries');
    } finally {
      setLoading(false);
    }
  }, [search, globalVersion]);

  return { pantries, loading, error, invalidate };
}
