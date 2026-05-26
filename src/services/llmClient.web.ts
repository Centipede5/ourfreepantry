import {
  FIREBASE_AI_BASE,
  FIREBASE_AI_MODEL,
  firebaseAiChat,
  firebaseAiChatStream,
} from './firebaseAiClient';
import type { LlmMessage, LlmTool } from './llmTypes';
import {
  buildLlmCacheKey,
  getCachedModelResponse,
  setCachedModelResponse,
  withModelCache,
} from './modelCache';

export const LLM_MODEL = FIREBASE_AI_MODEL;
export const LLM_BASE = FIREBASE_AI_BASE;

function hostedChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  return firebaseAiChat(messages, tools);
}

function hostedChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void
): Promise<LlmMessage> {
  return firebaseAiChatStream(messages, tools, onChunk);
}

function hostedCacheKey(messages: LlmMessage[], tools?: LlmTool[]): string {
  return buildLlmCacheKey({
    provider: 'firebase',
    model: FIREBASE_AI_MODEL,
    messages,
    tools,
  });
}

export async function llmChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  return withModelCache(hostedCacheKey(messages, tools), () => hostedChat(messages, tools));
}

export async function llmChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void
): Promise<LlmMessage> {
  const cacheKey = hostedCacheKey(messages, tools);
  const cached = await getCachedModelResponse<LlmMessage>(cacheKey);
  if (cached) {
    onChunk(cached.content, cached.content);
    return cached;
  }

  const message = await hostedChatStream(messages, tools, onChunk);
  void setCachedModelResponse(cacheKey, message);
  return message;
}

export type { LlmMessage, LlmToolCall, LlmTool } from './llmTypes';
