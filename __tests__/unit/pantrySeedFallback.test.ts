import {
  getBundledInventoryForPantry,
  getBundledPantryFallbackById,
  getBundledPantryFallbackNearby,
  getBundledPantryFallbackRows,
} from '../../src/db/pantrySeedFallback';

describe('bundled pantry fallback', () => {
  it('provides pantry rows with stable seed ids for first-load failures', () => {
    const rows = getBundledPantryFallbackRows();

    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toMatchObject({
      id: '1',
      name: 'Little Free Pantry - Spring Garden',
      hoursType: 'always_open',
      latestPhoto: null,
    });
  });

  it('filters fallback rows by pantry text and inventory text', () => {
    expect(getBundledPantryFallbackRows('Spring Garden').map((row) => row.id)).toContain('1');
    expect(getBundledPantryFallbackRows('granola').length).toBeGreaterThan(0);
  });

  it('sorts nearby fallback rows by distance', () => {
    const result = getBundledPantryFallbackNearby(39.9526, -75.1652, 50, 5);

    expect(result.data.length).toBeGreaterThan(0);
    expect(result.data[0].distance).toBeLessThanOrEqual(result.data[1].distance ?? Number.POSITIVE_INFINITY);
    expect(result.requestedRadiusKm).toBe(50);
  });

  it('supports fallback pantry detail and inventory lookups', () => {
    const pantry = getBundledPantryFallbackById('1');
    const inventory = getBundledInventoryForPantry('1');

    expect(pantry?.name).toBe('Little Free Pantry - Spring Garden');
    expect(inventory.map((row) => row.category)).toEqual(
      expect.arrayContaining(['Canned Goods', 'Grains', 'Snacks'])
    );
  });
});
