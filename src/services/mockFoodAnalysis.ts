import type { Gemma4Response } from '../types/gemma4';

export const MOCK_DONATION_ANALYSIS: Gemma4Response = {
  rawCaption: 'A donation bag with canned beans, tuna, rice, pasta, and peanut butter.',
  categories: [
    {
      name: 'Canned Goods',
      items: ['Black beans', 'Canned tuna', 'Diced tomatoes'],
      confidence: 0.96,
    },
    {
      name: 'Grains',
      items: ['White rice', 'Pasta'],
      confidence: 0.93,
    },
    {
      name: 'Protein',
      items: ['Peanut butter'],
      confidence: 0.88,
    },
  ],
  analyzedAt: new Date().toISOString(),
};

export const MOCK_PANTRY_PHOTO_ANALYSIS: Gemma4Response = {
  rawCaption: 'A pantry shelf with canned goods, grains, produce, and snack items.',
  fullnessPercent: 72,
  categories: [
    {
      name: 'Canned Goods',
      items: ['Kidney beans', 'Tomato soup', 'Green beans', 'Peaches'],
      confidence: 0.94,
    },
    {
      name: 'Grains',
      items: ['White rice', 'Spaghetti', 'Oatmeal packets'],
      confidence: 0.9,
    },
    {
      name: 'Snacks',
      items: ['Granola bars', 'Crackers', 'Fruit cups'],
      confidence: 0.86,
    },
  ],
  analyzedAt: new Date().toISOString(),
};

export function getMockDonationAnalysis(): Gemma4Response {
  return {
    ...MOCK_DONATION_ANALYSIS,
    analyzedAt: new Date().toISOString(),
    categories: MOCK_DONATION_ANALYSIS.categories.map((category) => ({
      ...category,
      items: [...category.items],
    })),
  };
}

export function getMockPantryPhotoAnalysis(): Gemma4Response {
  return {
    ...MOCK_PANTRY_PHOTO_ANALYSIS,
    analyzedAt: new Date().toISOString(),
    categories: MOCK_PANTRY_PHOTO_ANALYSIS.categories.map((category) => ({
      ...category,
      items: [...category.items],
    })),
  };
}
