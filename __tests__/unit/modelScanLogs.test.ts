import { buildModelScanLog } from '../../src/db/modelScanLogsCore';
import type { Gemma4Response } from '../../src/types/gemma4';

const analysis: Gemma4Response = {
  rawCaption: 'A shelf with canned beans and rice.',
  fullnessPercent: 42,
  analyzedAt: '2026-05-26T00:00:00.000Z',
  categories: [
    {
      name: 'Canned Goods',
      items: ['Beans'],
      confidence: 0.93,
    },
    {
      name: 'Grains',
      items: ['Rice'],
      confidence: 0.88,
    },
  ],
};

describe('model scan logs', () => {
  it('builds an authenticated inventory scan log with pantry context', () => {
    expect(buildModelScanLog({
      createdAt: '2026-05-26T00:01:00.000Z',
      reporterUid: 'uid-1',
      mode: 'inventory',
      kind: 'upload',
      sourceScreen: 'pantry_detail',
      pantryId: 'pantry-1',
      pantryName: 'Test Pantry',
      modelProvider: 'firebase',
      modelName: 'gemma-test',
      platform: 'web',
      appVersion: '1.0.0',
      result: analysis,
    })).toEqual({
      schemaVersion: 1,
      createdAt: '2026-05-26T00:01:00.000Z',
      reporterUid: 'uid-1',
      reporterType: 'authenticated',
      mode: 'inventory',
      kind: 'upload',
      sourceScreen: 'pantry_detail',
      pantryId: 'pantry-1',
      pantryName: 'Test Pantry',
      modelProvider: 'firebase',
      modelName: 'gemma-test',
      platform: 'web',
      appVersion: '1.0.0',
      result: {
        rawCaption: 'A shelf with canned beans and rice.',
        fullnessPercent: 42,
        analyzedAt: '2026-05-26T00:00:00.000Z',
        categories: [
          { name: 'Canned Goods', items: ['Beans'], confidence: 0.93 },
          { name: 'Grains', items: ['Rice'], confidence: 0.88 },
        ],
      },
    });
  });

  it('builds a guest donation log without pantry context', () => {
    const log = buildModelScanLog({
      createdAt: '2026-05-26T00:01:00.000Z',
      reporterUid: null,
      mode: 'donation',
      kind: 'take',
      modelProvider: 'firebase',
      modelName: 'gemma-test',
      platform: 'ios',
      result: {
        ...analysis,
        fullnessPercent: undefined,
      },
    });

    expect(log.reporterType).toBe('guest');
    expect(log.reporterUid).toBeNull();
    expect(log.sourceScreen).toBeNull();
    expect(log.pantryId).toBeNull();
    expect(log.result.fullnessPercent).toBeNull();
  });
});
