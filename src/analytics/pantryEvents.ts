import { trackEvent } from './firebaseAnalytics';
import type { Pantry } from '../types/pantry';

type PantryEventSource =
  | 'discovery_list'
  | 'discovery_card'
  | 'discovery_map'
  | 'pantry_detail'
  | 'donation_detail'
  | 'nearby_prompt';

function pantryParams(pantry: Pantry, source: PantryEventSource) {
  return {
    pantry_id: pantry.id,
    pantry_name: pantry.name,
    source,
    distance_miles: pantry.distance === undefined ? undefined : Number((pantry.distance * 0.621371).toFixed(2)),
    fullness_percent: pantry.fullnessPercent,
    hours_type: pantry.hoursType,
    has_latest_photo: Boolean(pantry.latestPhoto),
  };
}

export function trackPantryClicked(pantry: Pantry, source: PantryEventSource): Promise<void> {
  return trackEvent('pantry_clicked', pantryParams(pantry, source));
}

export function trackPantryViewed(pantry: Pantry, source: PantryEventSource): Promise<void> {
  return trackEvent('pantry_viewed', pantryParams(pantry, source));
}

export function trackPantryDirectionsClicked(pantry: Pantry, source: PantryEventSource): Promise<void> {
  return trackEvent('pantry_directions_clicked', pantryParams(pantry, source));
}

export function trackPantryBackClicked(pantry: Pantry, source: PantryEventSource): Promise<void> {
  return trackEvent('pantry_back_clicked', pantryParams(pantry, source));
}

export function trackPantryListScrolledBottom(resultCount: number, source: 'discovery_list'): Promise<void> {
  return trackEvent('pantry_list_scrolled_bottom', {
    result_count: resultCount,
    source,
  });
}

export function trackPantryDetailScrolledBottom(pantry: Pantry, source: PantryEventSource): Promise<void> {
  return trackEvent('pantry_detail_scrolled_bottom', pantryParams(pantry, source));
}

export function trackPantrySearchChanged(searchTerm: string): Promise<void> {
  return trackEvent('search', {
    search_term: searchTerm.trim().slice(0, 100),
    source: 'discovery',
  });
}

export function trackPantryPhotoAction(
  pantry: Pantry,
  source: PantryEventSource,
  action: 'take_photo' | 'upload_photo' | 'report_photo'
): Promise<void> {
  return trackEvent('pantry_photo_action', {
    ...pantryParams(pantry, source),
    action,
  });
}
