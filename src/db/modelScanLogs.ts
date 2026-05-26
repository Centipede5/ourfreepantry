import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { addDoc, collection } from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '../firebase/client';
import { LLM_MODEL } from '../services/llmClient';
import { LLM_PROVIDER } from '../services/llmConfig';
import type { Gemma4Response } from '../types/gemma4';
import {
  buildModelScanLog,
  type ModelScanLogKind,
  type ModelScanLogMode,
} from './modelScanLogsCore';

export interface SaveModelScanLogInput {
  mode: ModelScanLogMode;
  kind: ModelScanLogKind;
  result: Gemma4Response;
  context?: Record<string, unknown>;
  sourceScreen?: string | null;
  pantryId?: string | null;
  pantryName?: string | null;
}

function contextValue(
  context: Record<string, unknown> | undefined,
  key: string
): unknown {
  return context ? context[key] : undefined;
}

function appVersion(): string | null {
  return Constants.expoConfig?.version ?? null;
}

export async function saveModelScanLog(input: SaveModelScanLogInput): Promise<string> {
  const context = input.context;
  const log = buildModelScanLog({
    createdAt: new Date().toISOString(),
    reporterUid: getFirebaseAuth().currentUser?.uid ?? null,
    mode: input.mode,
    kind: input.kind,
    sourceScreen: input.sourceScreen ?? contextValue(context, 'sourceScreen'),
    pantryId: input.pantryId ?? contextValue(context, 'pantryId'),
    pantryName: input.pantryName ?? contextValue(context, 'pantryName'),
    modelProvider: LLM_PROVIDER,
    modelName: LLM_MODEL,
    platform: Platform.OS,
    appVersion: appVersion(),
    result: input.result,
  });

  const ref = await addDoc(collection(getFirebaseDb(), 'modelScanLogs'), log);
  return ref.id;
}
