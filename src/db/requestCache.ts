const DEFAULT_TTL_MS = 45_000;

interface CacheEntry<T> {
  savedAt: number;
  value: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function cachedRequest<T>(
  key: string,
  loader: () => Promise<T>,
  options: {
    ttlMs?: number;
    shouldCache?: (value: T) => boolean;
  } = {}
): Promise<T> {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const cached = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (cached && Date.now() - cached.savedAt < ttlMs) {
    return Promise.resolve(cached.value);
  }

  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const request = loader()
    .then((value) => {
      if (options.shouldCache?.(value) ?? true) {
        memoryCache.set(key, { savedAt: Date.now(), value });
      }
      return value;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, request);
  return request;
}

export function invalidateRequestCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }

  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) memoryCache.delete(key);
  }
}

