import { useState, useEffect, useCallback } from 'react';
import { getAllPantriesWithSource, getPantriesNearWithSource } from '../db/pantries';
import type { ReadSource } from '../db/pantryCache';
import { usePantryStore } from '../store/pantryStore';
import type { Pantry } from '../types/pantry';

interface UsePantriesOptions {
  center?: { lat: number; lng: number };
  radiusKm?: number;
  limit?: number;
  enabled?: boolean;
}

export function usePantries(search?: string, options: UsePantriesOptions = {}) {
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
    if (options.enabled === false) {
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setError(null);
    const trimmedSearch = search?.trim();
    const request = !trimmedSearch && options.center
      ? getPantriesNearWithSource(
          options.center.lat,
          options.center.lng,
          options.radiusKm,
          options.limit
        )
      : getAllPantriesWithSource(search);

    request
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
  }, [
    search,
    options.center?.lat,
    options.center?.lng,
    options.radiusKm,
    options.limit,
    options.enabled,
    globalVersion,
  ]);

  return { pantries, loading, error, source, cachedAt, isCacheFallback: source === 'cache', invalidate };
}
