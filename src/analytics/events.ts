export type AnalyticsParams = Record<string, string | number | boolean | null | undefined>;

const MAX_EVENT_NAME_LENGTH = 40;
const MAX_PARAM_NAME_LENGTH = 40;

export function normalizeEventName(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, MAX_EVENT_NAME_LENGTH);
  return normalized || 'app_event';
}

export function normalizeParams(params?: AnalyticsParams): Record<string, string | number | boolean> | undefined {
  if (!params) return undefined;

  const entries = Object.entries(params).flatMap(([key, value]) => {
    if (value === null || value === undefined) return [];
    const normalizedKey = key
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, MAX_PARAM_NAME_LENGTH);
    if (!normalizedKey) return [];
    return [[normalizedKey, value]] as const;
  });

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}
