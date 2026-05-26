import type { Gemma4Category } from '../types/gemma4';
import type { InventoryCategory, Pantry } from '../types/pantry';
import {
  DEFAULT_DONATION_TRAVEL_DISTANCE_MI,
  normalizeDonationTravelDistanceMiles,
} from '../utils/donationPreferences';

export interface DonationItem {
  category: string;
  items: string[];
  confidence: number;
}

export interface DemandProfile {
  globalActivityScore: number;
  categoryDemand: Record<string, number>;
  keywordBoosts: Record<string, number>;
}

export interface DemandMatch {
  pantry: Pantry;
  distanceKm: number;
  donationRankValueMiles: number;
  donationTravelDistanceMiles: number;
  fullnessRatio: number;
  globalActivityScore: number;
  globalLabel: string;
  specificDemandScore: number | null;
  specificLabel: string;
  overallScore: number;
  markerColor: string;
  matchedCategories: string[];
}

export interface DonationSpotHighlights {
  bestDonationSpotId: string | null;
  closestPantryId: string | null;
}

export type DonationSpotBadgeLabel = 'best donation spot' | 'closest to you';

const DEFAULT_PROFILE: DemandProfile = {
  globalActivityScore: 62,
  categoryDemand: {
    'Canned Goods': 66,
    Grains: 62,
    Protein: 70,
    Produce: 58,
    Snacks: 50,
  },
  keywordBoosts: {
    beans: 8,
    rice: 7,
    pasta: 6,
    tuna: 10,
    peanut: 8,
    formula: 12,
  },
};

const DEMAND_PROFILES_BY_NAME: Record<string, DemandProfile> = {
  'Arm in Arm Princeton Food Pantry': {
    globalActivityScore: 94,
    categoryDemand: {
      'Canned Goods': 93,
      Protein: 88,
      Grains: 86,
      Produce: 74,
      'Baby & Kids': 70,
    },
    keywordBoosts: {
      tuna: 10,
      beans: 10,
      rice: 8,
      pasta: 7,
      peanut: 9,
    },
  },
  'Princeton Mobile Food Pantry': {
    globalActivityScore: 90,
    categoryDemand: {
      Produce: 92,
      Dairy: 78,
      'Canned Goods': 84,
      Grains: 76,
      Protein: 80,
    },
    keywordBoosts: {
      milk: 8,
      fruit: 8,
      vegetables: 8,
      beans: 7,
      cereal: 7,
    },
  },
  'Cornerstone Community Kitchen': {
    globalActivityScore: 86,
    categoryDemand: {
      'Prepared Meals': 96,
      Produce: 82,
      'Bread & Bakery': 74,
      Protein: 72,
      Beverages: 64,
    },
    keywordBoosts: {
      meals: 12,
      soup: 9,
      bread: 7,
      fruit: 6,
      vegetables: 7,
    },
  },
  'Princeton Kindness Food Project': {
    globalActivityScore: 78,
    categoryDemand: {
      'Canned Goods': 88,
      Snacks: 82,
      'Baby & Kids': 80,
      Grains: 74,
      Protein: 76,
    },
    keywordBoosts: {
      soup: 8,
      beans: 9,
      crackers: 6,
      pouches: 8,
      pasta: 7,
    },
  },
  'JFCS Kosher Food Pantry': {
    globalActivityScore: 80,
    categoryDemand: {
      'Canned Goods': 86,
      Protein: 84,
      Grains: 82,
      Condiments: 66,
      Snacks: 62,
    },
    keywordBoosts: {
      kosher: 12,
      tuna: 9,
      rice: 8,
      pasta: 7,
      soup: 7,
    },
  },
  'Princeton Alliance Church Food Pantry': {
    globalActivityScore: 76,
    categoryDemand: {
      Produce: 88,
      Protein: 84,
      Grains: 82,
      'Canned Goods': 78,
      Dairy: 66,
    },
    keywordBoosts: {
      potatoes: 8,
      apples: 7,
      chicken: 9,
      beans: 8,
      rice: 7,
    },
  },
  'Elkins Park Demo Pantry': {
    globalActivityScore: 90,
    categoryDemand: {
      'Canned Goods': 91,
      Grains: 87,
      Protein: 84,
      Produce: 66,
      Snacks: 62,
    },
    keywordBoosts: {
      beans: 10,
      tuna: 10,
      rice: 8,
      pasta: 7,
      peanut: 8,
    },
  },
  'Cheltenham Township Food Pantry': {
    globalActivityScore: 91,
    categoryDemand: {
      'Canned Goods': 94,
      Grains: 88,
      Protein: 78,
      Produce: 60,
      'Baby & Kids': 58,
    },
    keywordBoosts: {
      beans: 10,
      tuna: 9,
      rice: 8,
      pasta: 7,
      soup: 8,
    },
  },
  'Abington SHARE Food Program': {
    globalActivityScore: 82,
    categoryDemand: {
      Protein: 92,
      Dairy: 76,
      Snacks: 68,
      'Canned Goods': 72,
      Grains: 62,
    },
    keywordBoosts: {
      peanut: 9,
      tuna: 11,
      chicken: 10,
      lentils: 9,
      eggs: 6,
    },
  },
  'Elkins Park Free Fridge': {
    globalActivityScore: 88,
    categoryDemand: {
      Produce: 91,
      'Prepared Meals': 84,
      Beverages: 65,
      Dairy: 62,
      Protein: 70,
    },
    keywordBoosts: {
      milk: 7,
      meals: 8,
      soup: 6,
      fruit: 7,
      vegetables: 8,
    },
  },
  'La Salle University Community Pantry': {
    globalActivityScore: 74,
    categoryDemand: {
      Grains: 90,
      'Bread & Bakery': 75,
      Condiments: 58,
      Protein: 78,
      Snacks: 66,
    },
    keywordBoosts: {
      rice: 10,
      pasta: 10,
      oatmeal: 7,
      peanut: 9,
      sauce: 5,
    },
  },
  'Olney Neighbors Mutual Aid': {
    globalActivityScore: 93,
    categoryDemand: {
      'Baby & Kids': 96,
      Protein: 88,
      Frozen: 72,
      'Canned Goods': 86,
      Produce: 68,
    },
    keywordBoosts: {
      formula: 14,
      diapers: 12,
      tuna: 9,
      beans: 9,
      chicken: 8,
    },
  },
  'Glenside Food Cupboard': {
    globalActivityScore: 79,
    categoryDemand: {
      Protein: 89,
      Dairy: 80,
      Produce: 73,
      Grains: 70,
      'Canned Goods': 74,
    },
    keywordBoosts: {
      salmon: 10,
      peanut: 9,
      lentils: 9,
      rice: 6,
      beans: 8,
    },
  },
  'Jenkintown Food Pantry': {
    globalActivityScore: 67,
    categoryDemand: {
      Grains: 82,
      Snacks: 77,
      'Canned Goods': 83,
      Protein: 70,
      'Baby & Kids': 64,
    },
    keywordBoosts: {
      rice: 8,
      pasta: 8,
      crackers: 6,
      beans: 8,
      soup: 7,
    },
  },
};

const CATEGORY_ALIASES: Record<string, string> = {
  canned: 'Canned Goods',
  cans: 'Canned Goods',
  'canned goods': 'Canned Goods',
  grains: 'Grains',
  grain: 'Grains',
  pasta: 'Grains',
  rice: 'Grains',
  protein: 'Protein',
  proteins: 'Protein',
  dairy: 'Dairy',
  produce: 'Produce',
  snacks: 'Snacks',
  snack: 'Snacks',
  'baby & kids': 'Baby & Kids',
  baby: 'Baby & Kids',
  kids: 'Baby & Kids',
  frozen: 'Frozen',
  beverages: 'Beverages',
  drinks: 'Beverages',
  'prepared meals': 'Prepared Meals',
  meals: 'Prepared Meals',
  'bread & bakery': 'Bread & Bakery',
  bakery: 'Bread & Bakery',
  condiments: 'Condiments',
};

const KM_TO_MI = 0.621371;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeCategory(category: string): string {
  const key = category.trim().toLowerCase();
  return CATEGORY_ALIASES[key] ?? category.trim();
}

function distanceScore(distanceKm: number): number {
  return clamp(100 - distanceKm * 10, 20, 100);
}

function fullnessRatio(fullnessPercent: number): number {
  return clamp(Number.isFinite(fullnessPercent) ? fullnessPercent / 100 : 0.5, 0, 1);
}

export function donationRankValueMiles(
  distanceKm: number,
  fullnessPercent: number,
  donationTravelDistanceMiles = DEFAULT_DONATION_TRAVEL_DISTANCE_MI
): number {
  const distanceMiles = Math.max(0, distanceKm * KM_TO_MI);
  const travelDistanceMiles = normalizeDonationTravelDistanceMiles(donationTravelDistanceMiles);
  return distanceMiles + travelDistanceMiles * fullnessRatio(fullnessPercent);
}

function displayScoreFromRankValue(rankValueMiles: number): number {
  return Math.round(clamp(100 - rankValueMiles * 12, 0, 100));
}

function globalLabel(score: number): string {
  if (score >= 88) return 'Very active pantry';
  if (score >= 74) return 'Active pantry';
  return 'Steady pantry';
}

function demandLabel(score: number | null, categories: string[]): string {
  const category = categories[0] ?? 'donations';
  if (score === null) return `${category} most needed`;
  if (score >= 88) return `${category} popular here`;
  if (score >= 74) return `High need for ${category.toLowerCase()}`;
  if (score >= 60) return `Useful match for ${category.toLowerCase()}`;
  return 'Good general donation spot';
}

function topDemandCategory(profile: DemandProfile): string {
  const [category] = Object.entries(profile.categoryDemand).sort((a, b) => b[1] - a[1])[0] ?? [
    'Donations',
    0,
  ];
  return category;
}

function markerColor(score: number): string {
  if (score >= 82) return '#16A34A';
  if (score >= 68) return '#D97706';
  return '#849089';
}

function getProfile(pantry: Pantry): DemandProfile {
  return DEMAND_PROFILES_BY_NAME[pantry.name] ?? DEFAULT_PROFILE;
}

function normalizeDonationItems(items: DonationItem[]): DonationItem[] {
  return items.map((item) => ({
    ...item,
    category: normalizeCategory(item.category),
    items: item.items.map((food) => food.trim()).filter(Boolean),
  }));
}

function currentInventoryCount(
  pantryId: string,
  category: string,
  inventoryByPantry: Record<string, InventoryCategory[]>
): number {
  const inv = (inventoryByPantry[pantryId] ?? []).find(
    (row) => normalizeCategory(row.category) === category
  );
  return inv?.items.length ?? 0;
}

function keywordBoost(profile: DemandProfile, itemNames: string[]): number {
  const haystack = itemNames.join(' ').toLowerCase();
  return Object.entries(profile.keywordBoosts).reduce((total, [keyword, boost]) => {
    return haystack.includes(keyword.toLowerCase()) ? total + boost : total;
  }, 0);
}

function computeSpecificDemand(
  pantry: Pantry,
  profile: DemandProfile,
  donationItems: DonationItem[],
  inventoryByPantry: Record<string, InventoryCategory[]>
): { score: number | null; categories: string[] } {
  if (!donationItems.length) return { score: null, categories: [] };

  let weightedTotal = 0;
  let confidenceTotal = 0;
  const categories = new Set<string>();

  for (const donation of donationItems) {
    const confidence = clamp(donation.confidence || 0.75, 0.25, 1);
    const categoryDemand = profile.categoryDemand[donation.category] ?? 58;
    const saturationPenalty = Math.min(
      currentInventoryCount(pantry.id, donation.category, inventoryByPantry) * 2.25,
      18
    );
    const boost = Math.min(keywordBoost(profile, donation.items), 16);
    const score = clamp(categoryDemand + boost - saturationPenalty, 0, 100);
    weightedTotal += score * confidence;
    confidenceTotal += confidence;
    categories.add(donation.category);
  }

  return {
    score: Math.round(weightedTotal / Math.max(confidenceTotal, 0.1)),
    categories: [...categories],
  };
}

export function categoriesToDonationItems(categories: Gemma4Category[]): DonationItem[] {
  return categories.map((category) => ({
    category: category.name,
    items: category.items,
    confidence: category.confidence,
  }));
}

export function getDemandMatches(
  pantries: Pantry[],
  donationItems: DonationItem[],
  getDistance: (lat: number, lng: number) => number,
  inventoryByPantry: Record<string, InventoryCategory[]> = {},
  donationTravelDistanceMiles = DEFAULT_DONATION_TRAVEL_DISTANCE_MI
): DemandMatch[] {
  const normalizedItems = normalizeDonationItems(donationItems);
  const normalizedTravelDistanceMiles = normalizeDonationTravelDistanceMiles(donationTravelDistanceMiles);

  return pantries
    .map((pantry) => {
      const profile = getProfile(pantry);
      const distanceKm = getDistance(pantry.lat, pantry.lng);
      const rankValueMiles = donationRankValueMiles(
        distanceKm,
        pantry.fullnessPercent,
        normalizedTravelDistanceMiles
      );
      const specific = computeSpecificDemand(pantry, profile, normalizedItems, inventoryByPantry);
      const labelCategories = specific.score === null ? [topDemandCategory(profile)] : specific.categories;
      const proximityScore = distanceScore(distanceKm);
      const hasItems = specific.score !== null;
      const legacyDemandScore = hasItems
        ? specific.score! * 0.55 + profile.globalActivityScore * 0.25 + proximityScore * 0.2
        : profile.globalActivityScore * 0.55 + proximityScore * 0.45;
      const overallScore = displayScoreFromRankValue(rankValueMiles);

      return {
        pantry,
        distanceKm,
        donationRankValueMiles: rankValueMiles,
        donationTravelDistanceMiles: normalizedTravelDistanceMiles,
        fullnessRatio: fullnessRatio(pantry.fullnessPercent),
        globalActivityScore: profile.globalActivityScore,
        globalLabel: globalLabel(profile.globalActivityScore),
        specificDemandScore: specific.score,
        specificLabel: demandLabel(specific.score, labelCategories),
        overallScore: Math.round(overallScore),
        markerColor: markerColor(Math.max(overallScore, legacyDemandScore * 0.25)),
        matchedCategories: labelCategories,
      };
    })
    .sort((a, b) => {
      const rankCompare = a.donationRankValueMiles - b.donationRankValueMiles;
      if (rankCompare !== 0) return rankCompare;

      const distanceCompare = a.distanceKm - b.distanceKm;
      if (distanceCompare !== 0) return distanceCompare;

      return a.pantry.name.localeCompare(b.pantry.name);
    });
}

export function getDonationSpotHighlights(matches: DemandMatch[]): DonationSpotHighlights {
  const bestDonationSpotId = matches[0]?.pantry.id ?? null;
  const closestPantryId = matches.reduce<string | null>((closestId, match) => {
    if (!closestId) return match.pantry.id;

    const currentClosest = matches.find((candidate) => candidate.pantry.id === closestId);
    if (!currentClosest) return match.pantry.id;

    return match.distanceKm < currentClosest.distanceKm ? match.pantry.id : closestId;
  }, null);

  return { bestDonationSpotId, closestPantryId };
}

export function getDonationSpotBadgeLabels(
  pantryId: string,
  highlights: DonationSpotHighlights
): DonationSpotBadgeLabel[] {
  return [
    ...(pantryId === highlights.bestDonationSpotId ? ['best donation spot' as const] : []),
    ...(highlights.closestPantryId !== highlights.bestDonationSpotId
      && pantryId === highlights.closestPantryId
      ? ['closest to you' as const]
      : []),
  ];
}
