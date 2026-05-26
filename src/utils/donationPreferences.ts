export const DEFAULT_DONATION_TRAVEL_DISTANCE_MI = 1;
export const MIN_DONATION_TRAVEL_DISTANCE_MI = 0;
export const MAX_DONATION_TRAVEL_DISTANCE_MI = 25;

export function normalizeDonationTravelDistanceMiles(value: unknown): number {
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numericValue)) return DEFAULT_DONATION_TRAVEL_DISTANCE_MI;

  return Math.max(
    MIN_DONATION_TRAVEL_DISTANCE_MI,
    Math.min(MAX_DONATION_TRAVEL_DISTANCE_MI, numericValue)
  );
}

export function formatDonationTravelDistanceMiles(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
}
