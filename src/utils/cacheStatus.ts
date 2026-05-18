export function cachedDataLabel(cachedAt?: string): string {
  if (!cachedAt) return 'Showing saved pantry data.';

  const timestamp = new Date(cachedAt).getTime();
  if (!Number.isFinite(timestamp)) return 'Showing saved pantry data.';

  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Showing saved pantry data from just now.';
  if (mins < 60) return `Showing saved pantry data from ${mins}m ago.`;

  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Showing saved pantry data from ${hrs}h ago.`;

  return `Showing saved pantry data from ${Math.floor(hrs / 24)}d ago.`;
}
