import { useState, useEffect, useCallback } from 'react';
import {
  getAllPantriesWithSource,
  getCachedAllPantriesWithSource,
  getCachedPantriesNearWithSource,
  getPantriesNearWithSource,
} from '../db/pantries';
import type { ReadSource } from '../db/pantryCache';
import { usePantryStore } from '../store/pantryStore';
import type { Pantry } from '../types/pantry';

interface UsePantriesOptions {
  center?: { lat: number; lng: number };
  radiusKm?: number;
  limit?: number;
  enabled?: boolean;
  activeOnly?: boolean;
  minResults?: number;
}

const FIRST_LOAD_RETRY_DELAYS_MS = [1_200, 2_500, 5_000];

export function usePantries(search?: string, options: UsePantriesOptions = {}) {
  const [pantries, setPantries] = useState<Pantry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<ReadSource | null>(null);
  const [cachedAt, setCachedAt] = useState<string | undefined>();
  const [isDistanceFallback, setIsDistanceFallback] = useState(false);

  const globalVersion = usePantryStore((s) => s.version);
  const bumpGlobal = usePantryStore((s) => s.bump);

  const invalidate = useCallback(() => bumpGlobal(), [bumpGlobal]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    if (options.enabled === false) {
      setLoading(false);
      setError(null);
      return () => {
        cancelled = true;
        if (retryTimer) clearTimeout(retryTimer);
      };
    }

    setLoading(true);
    setError(null);
    setIsDistanceFallback(false);
    const trimmedSearch = search?.trim();
    const center = options.center;
    const loadCachedPreview = () => !trimmedSearch && center
      ? getCachedPantriesNearWithSource(
          center.lat,
          center.lng,
          options.radiusKm,
          options.limit,
          { activeOnly: options.activeOnly, minResults: options.minResults }
        )
      : getCachedAllPantriesWithSource(search);
    const loadServer = () => !trimmedSearch && center
      ? getPantriesNearWithSource(
          center.lat,
          center.lng,
          options.radiusKm,
          options.limit,
          { activeOnly: options.activeOnly, minResults: options.minResults }
        )
      : getAllPantriesWithSource(search);

    let renderedCache = false;
    let hasVisibleRows = pantries.length > 0;
    let retryAttempt = 0;

    loadCachedPreview().then((result) => {
      if (!result || cancelled) return;
      renderedCache = true;
      hasVisibleRows = result.data.length > 0;
      setPantries(result.data);
      setSource(result.source);
      setCachedAt(result.cachedAt);
      setIsDistanceFallback(Boolean(result.isDistanceFallback));
      setLoading(false);
    }).catch(() => {
      // Cache reads are best-effort; the server path below owns visible errors.
    });

    const scheduleRetry = () => {
      if (renderedCache || hasVisibleRows) return false;
      const delayMs = FIRST_LOAD_RETRY_DELAYS_MS[retryAttempt];
      if (delayMs === undefined) return false;

      retryAttempt += 1;
      setLoading(true);
      setError(null);
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void loadServerResult();
      }, delayMs);
      return true;
    };

    const loadServerResult = async () => {
      try {
        const result = await loadServer();
        if (cancelled) return;
        hasVisibleRows = result.data.length > 0;
        setPantries(result.data);
        setSource(result.source);
        setCachedAt(result.cachedAt);
        setIsDistanceFallback(Boolean(result.isDistanceFallback));
        setError(null);
      } catch (error) {
        console.warn('Failed to load pantries', error);
        if (cancelled) return;
        if (scheduleRetry()) return;

        setError('Failed to load pantries');
        if (!renderedCache && !hasVisibleRows) {
          setSource(null);
          setCachedAt(undefined);
          setIsDistanceFallback(false);
        }
      } finally {
        if (!cancelled && !renderedCache && !retryTimer) setLoading(false);
      }
    };

    void loadServerResult();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [
    search,
    options.center?.lat,
    options.center?.lng,
    options.radiusKm,
    options.limit,
    options.enabled,
    options.activeOnly,
    options.minResults,
    globalVersion,
  ]);

  return { pantries, loading, error, source, cachedAt, isCacheFallback: source === 'cache', isDistanceFallback, invalidate };
}
