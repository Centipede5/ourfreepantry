import { Platform } from 'react-native';
import { getDb } from '../db/client';
import type { LlmMessage, LlmTool } from './llmTypes';

const CACHE_PREFIX = 'ourfreepantry:model-cache:';
const CACHE_TABLE = 'model_cache';
const inflight = new Map<string, Promise<unknown>>();
const memoryCache = new Map<string, unknown>();
let cacheTableReady = false;

function truthyEnv(value: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on', 'enabled'].includes((value ?? '').trim().toLowerCase());
}

export function isModelCacheEnabled(): boolean {
  return truthyEnv(process.env.ENABLE_MODEL_CACHE) || truthyEnv(process.env.EXPO_PUBLIC_ENABLE_MODEL_CACHE);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;

  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

export function hashText(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;

  for (let index = 0; index < input.length; index++) {
    const ch = input.charCodeAt(index);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function hashValue(value: unknown): string {
  return hashText(stableStringify(value));
}

function normalizeMessages(messages: LlmMessage[]) {
  return messages.map((message) => ({
    ...message,
    images: message.images?.map((image) => hashText(image)),
  }));
}

export function buildLlmCacheKey(options: {
  provider: string;
  model: string;
  messages: LlmMessage[];
  tools?: LlmTool[];
}): string {
  const inputHash = hashValue({
    messages: normalizeMessages(options.messages),
    tools: options.tools ?? [],
  });
  return `llm:${options.provider}:${options.model}:${inputHash}`;
}

function localStorageForCache(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function ensureCacheTable(): void {
  if (cacheTableReady) return;
  const db = getDb();
  db.execSync(`
    CREATE TABLE IF NOT EXISTS ${CACHE_TABLE} (
      key TEXT PRIMARY KEY NOT NULL,
      response TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );
  `);
  cacheTableReady = true;
}

export function getCachedModelResponse<T>(key: string): T | null {
  if (!isModelCacheEnabled()) return null;

  const memoryHit = memoryCache.get(key);
  if (memoryHit !== undefined) return memoryHit as T;

  const storage = localStorageForCache();
  if (storage) {
    try {
      const raw = storage.getItem(`${CACHE_PREFIX}${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { response: T };
      memoryCache.set(key, parsed.response);
      return parsed.response;
    } catch {
      return null;
    }
  }

  try {
    ensureCacheTable();
    const row = getDb().getFirstSync<{ response: string }>(
      `SELECT response FROM ${CACHE_TABLE} WHERE key = ?`,
      [key]
    );
    if (!row) return null;
    const parsed = JSON.parse(row.response) as T;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function setCachedModelResponse<T>(key: string, response: T): void {
  if (!isModelCacheEnabled()) return;

  memoryCache.set(key, response);
  const createdAt = new Date().toISOString();
  const serialized = JSON.stringify({ response, createdAt });

  const storage = localStorageForCache();
  if (storage) {
    try {
      storage.setItem(`${CACHE_PREFIX}${key}`, serialized);
    } catch {
      // Cache failures should never break model calls.
    }
    return;
  }

  try {
    ensureCacheTable();
    getDb().runSync(
      `INSERT OR REPLACE INTO ${CACHE_TABLE} (key, response, createdAt) VALUES (?, ?, ?)`,
      [key, JSON.stringify(response), createdAt]
    );
  } catch {
    // Cache failures should never break model calls.
  }
}

export async function withModelCache<T>(key: string, produce: () => Promise<T>): Promise<T> {
  if (!isModelCacheEnabled()) return produce();

  const cached = getCachedModelResponse<T>(key);
  if (cached) return cached;

  const active = inflight.get(key);
  if (active) return active as Promise<T>;

  const request = produce()
    .then((response) => {
      setCachedModelResponse(key, response);
      return response;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, request);
  return request;
}
