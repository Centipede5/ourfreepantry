import type { Pantry, PantryHoursType } from '../types/pantry';

export function inferPantryHoursType(
  pantry: Pick<Pantry, 'name' | 'description'> | { name: string; description?: string }
): PantryHoursType {
  const text = `${pantry.name} ${pantry.description ?? ''}`;
  if (/\b(little free pantry|blessing box|free fridge|pantry cabinets?)\b/i.test(text)) {
    return 'always_open';
  }
  return 'location_dependant_hours';
}

export function pantryHoursLabel(hoursType: PantryHoursType): string {
  return hoursType === 'always_open' ? 'Always open' : 'Location dependant';
}
