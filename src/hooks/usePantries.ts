import { useState, useEffect, useCallback } from 'react';
import { getAllPantriesWithSource } from '../db/pantries';
import type { ReadSource } from '../db/pantryCache';
import { usePantryStore } from '../store/pantryStore';
import type { Pantry } from '../types/pantry';

export function usePantries(search?: string) {
  const [pantries, setPantries] = useState<Pantry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<ReadSource | null>(null);
  const [cachedAt, setCachedAt] = useState<string | undefined>();

  const globalVersion = usePantryStore((s) => s.version);
  const bumpGlobal = usePantryStore((s) => s.bump);

  const invalidate = useCallback(() => bumpGlobal(), [bumpGlobal]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getAllPantriesWithSource(search)
      .then((result) => {
        if (!cancelled) {
          setPantries(result.data);
          setSource(result.source);
          setCachedAt(result.cachedAt);
        }
      })
      .catch((error) => {
        console.warn('Failed to load pantries', error);
        if (!cancelled) {
          setError('Failed to load pantries');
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
  }, [search, globalVersion]);

  return { pantries, loading, error, source, cachedAt, isCacheFallback: source === 'cache', invalidate };
}
