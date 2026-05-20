import type { InventoryCategory } from '../types/pantry';

export interface InventorySummary {
  inventoryCategories: string[];
  inventoryPreview: string[];
  inventoryKeywords: string[];
}

export function buildSearchKeywordsFromText(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .map((word) => word.trim())
        .filter((word) => word.length >= 2)
    ),
  ];
}

export function buildPantrySearchKeywords(input: {
  name: string;
  address: string;
  description: string;
}): string[] {
  return buildSearchKeywordsFromText(`${input.name} ${input.address} ${input.description}`);
}

export function buildInventorySummary(
  rows: Array<Pick<InventoryCategory, 'category' | 'items'>>
): InventorySummary {
  const categories = [...new Set(rows.map((row) => row.category.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
  const itemText = rows.flatMap((row) => row.items).join(' ');

  return {
    inventoryCategories: categories,
    inventoryPreview: categories.slice(0, 3),
    inventoryKeywords: buildSearchKeywordsFromText(`${categories.join(' ')} ${itemText}`),
  };
}

