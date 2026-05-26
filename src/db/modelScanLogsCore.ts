import type { Gemma4Response } from '../types/gemma4';

export type ModelScanLogMode = 'donation' | 'inventory' | 'completion';
export type ModelScanLogKind = 'take' | 'upload';
export type ModelScanReporterType = 'authenticated' | 'guest';

export interface ModelScanLogResultCategory {
  name: string;
  items: string[];
  confidence: number;
}

export interface ModelScanLogRecord {
  schemaVersion: 1;
  createdAt: string;
  reporterUid: string | null;
  reporterType: ModelScanReporterType;
  mode: ModelScanLogMode;
  kind: ModelScanLogKind;
  sourceScreen: string | null;
  pantryId: string | null;
  pantryName: string | null;
  modelProvider: string;
  modelName: string;
  platform: string;
  appVersion: string | null;
  result: {
    rawCaption: string;
    fullnessPercent: number | null;
    analyzedAt: string;
    categories: ModelScanLogResultCategory[];
  };
}

export interface BuildModelScanLogInput {
  createdAt: string;
  reporterUid?: string | null;
  mode: ModelScanLogMode;
  kind: ModelScanLogKind;
  sourceScreen?: unknown;
  pantryId?: unknown;
  pantryName?: unknown;
  modelProvider: string;
  modelName: string;
  platform: string;
  appVersion?: string | null;
  result: Gemma4Response;
}

function optionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function buildModelScanLog(input: BuildModelScanLogInput): ModelScanLogRecord {
  const reporterUid = optionalString(input.reporterUid) ?? null;

  return {
    schemaVersion: 1,
    createdAt: input.createdAt,
    reporterUid,
    reporterType: reporterUid ? 'authenticated' : 'guest',
    mode: input.mode,
    kind: input.kind,
    sourceScreen: optionalString(input.sourceScreen),
    pantryId: optionalString(input.pantryId),
    pantryName: optionalString(input.pantryName),
    modelProvider: input.modelProvider,
    modelName: input.modelName,
    platform: input.platform,
    appVersion: optionalString(input.appVersion),
    result: {
      rawCaption: input.result.rawCaption,
      fullnessPercent: finiteNumberOrNull(input.result.fullnessPercent),
      analyzedAt: input.result.analyzedAt,
      categories: input.result.categories.map((category) => ({
        name: category.name,
        items: category.items,
        confidence: category.confidence,
      })),
    },
  };
}
