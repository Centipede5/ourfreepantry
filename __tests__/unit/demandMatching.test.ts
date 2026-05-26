import {
  donationRankValueMiles,
  getDemandMatches,
  getDonationSpotBadgeLabels,
  getDonationSpotHighlights,
} from '../../src/services/demandMatching';
import type { Pantry } from '../../src/types/pantry';

const MI_TO_KM = 1 / 0.621371;

function pantry(id: string, distanceMiles: number, fullnessPercent: number): Pantry {
  return {
    id,
    name: id,
    address: `${id} address`,
    lat: distanceMiles,
    lng: 0,
    description: '',
    lastUpdated: '2026-05-23T00:00:00.000Z',
    fullnessPercent,
    hoursType: 'always_open',
    inventoryCategories: [],
    inventoryPreview: [],
    inventoryKeywords: [],
    latestPhoto: null,
  };
}

function distanceForTest(lat: number): number {
  return lat * MI_TO_KM;
}

describe('donation matching', () => {
  it('computes rank value as distance plus extra miles times fullness ratio', () => {
    expect(donationRankValueMiles(2 * MI_TO_KM, 40, 1.5)).toBeCloseTo(2.6);
  });

  it('ranks lower-fullness pantries higher when the user is willing to travel farther', () => {
    const matches = getDemandMatches(
      [
        pantry('closest-full', 1, 100),
        pantry('farther-empty', 1.5, 0),
      ],
      [],
      distanceForTest,
      {},
      1
    );

    expect(matches.map((match) => match.pantry.id)).toEqual(['farther-empty', 'closest-full']);
    expect(matches.map((match) => match.donationRankValueMiles)).toEqual([1.5, 2]);
  });

  it('uses the default one-mile preference when no account setting is supplied', () => {
    const matches = getDemandMatches(
      [
        pantry('closest-full', 1, 100),
        pantry('farther-empty', 1.5, 0),
      ],
      [],
      distanceForTest
    );

    expect(matches[0].pantry.id).toBe('farther-empty');
  });

  it('identifies the best donation spot and closest pantry separately', () => {
    const matches = getDemandMatches(
      [
        pantry('closest-full', 1, 100),
        pantry('farther-empty', 1.5, 0),
      ],
      [],
      distanceForTest
    );

    expect(getDonationSpotHighlights(matches)).toEqual({
      bestDonationSpotId: 'farther-empty',
      closestPantryId: 'closest-full',
    });
  });

  it('returns best and closest badge labels only when the pantries differ', () => {
    const differentHighlights = {
      bestDonationSpotId: 'farther-empty',
      closestPantryId: 'closest-full',
    };

    expect(getDonationSpotBadgeLabels('farther-empty', differentHighlights)).toEqual([
      'best donation spot',
    ]);
    expect(getDonationSpotBadgeLabels('closest-full', differentHighlights)).toEqual([
      'closest to you',
    ]);

    const sameHighlights = {
      bestDonationSpotId: 'closest-empty',
      closestPantryId: 'closest-empty',
    };

    expect(getDonationSpotBadgeLabels('closest-empty', sameHighlights)).toEqual([
      'best donation spot',
    ]);
  });
});
