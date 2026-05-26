import { act, renderHook, waitFor } from '@testing-library/react-native';
import { usePantries } from '../../src/hooks/usePantries';
import type { Pantry } from '../../src/types/pantry';

jest.mock('../../src/db/pantries', () => ({
  getAllPantriesWithSource: jest.fn(),
  getCachedAllPantriesWithSource: jest.fn(),
  getCachedPantriesNearWithSource: jest.fn(),
  getPantriesNearWithSource: jest.fn(),
}));

const pantryDb = jest.requireMock('../../src/db/pantries') as {
  getAllPantriesWithSource: jest.Mock;
  getCachedAllPantriesWithSource: jest.Mock;
  getCachedPantriesNearWithSource: jest.Mock;
  getPantriesNearWithSource: jest.Mock;
};

function pantry(id: string): Pantry {
  return {
    id,
    name: id,
    address: `${id} address`,
    lat: 39.9526,
    lng: -75.1652,
    description: '',
    lastUpdated: '2026-05-23T00:00:00.000Z',
    fullnessPercent: 50,
    hoursType: 'always_open',
    inventoryCategories: [],
    inventoryPreview: [],
    inventoryKeywords: [],
    latestPhoto: null,
  };
}

describe('usePantries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('renders cached nearby pantries before the server refresh finishes', async () => {
    let resolveServer: (value: unknown) => void = () => undefined;
    pantryDb.getCachedPantriesNearWithSource.mockResolvedValue({
      data: [pantry('cached')],
      source: 'cache',
      cachedAt: '2026-05-23T00:00:00.000Z',
    });
    pantryDb.getPantriesNearWithSource.mockReturnValue(new Promise((resolve) => {
      resolveServer = resolve;
    }));

    const { result } = renderHook(() =>
      usePantries(undefined, {
        center: { lat: 39.9526, lng: -75.1652 },
        radiusKm: 50,
        limit: 10,
      })
    );

    await waitFor(() => expect(result.current.pantries.map((row) => row.id)).toEqual(['cached']));
    expect(result.current.loading).toBe(false);
    expect(result.current.isCacheFallback).toBe(true);

    act(() => {
      resolveServer({ data: [pantry('server')], source: 'server' });
    });

    await waitFor(() => expect(result.current.pantries.map((row) => row.id)).toEqual(['server']));
    expect(result.current.isCacheFallback).toBe(false);
  });

  it('retries a transient uncached first-load failure before showing an empty result', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    pantryDb.getCachedPantriesNearWithSource.mockResolvedValue(null);
    pantryDb.getPantriesNearWithSource
      .mockRejectedValueOnce(new Error('Backend did not respond within 10 seconds'))
      .mockResolvedValueOnce({ data: [pantry('server')], source: 'server' });

    const { result } = renderHook(() =>
      usePantries(undefined, {
        center: { lat: 39.9526, lng: -75.1652 },
        radiusKm: 50,
        limit: 10,
      })
    );

    await waitFor(() => expect(pantryDb.getPantriesNearWithSource).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.pantries).toEqual([]);

    await act(async () => {
      jest.runOnlyPendingTimers();
      await Promise.resolve();
    });

    await waitFor(() => expect(result.current.pantries.map((row) => row.id)).toEqual(['server']));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });
});
