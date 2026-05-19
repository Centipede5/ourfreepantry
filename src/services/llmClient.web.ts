import {
  FIREBASE_AI_BASE,
  FIREBASE_AI_MODEL,
  firebaseAiChat,
  firebaseAiChatStream,
} from './firebaseAiClient';
import {
  GOOGLE_GENERATIVE_BASE,
  GOOGLE_GENERATIVE_MODEL,
  googleChat,
  googleChatStream,
} from './googleGenerativeClient';
import { hostedProviderName } from './llmConfig';
import type { LlmMessage, LlmTool } from './llmTypes';
import {
  buildLlmCacheKey,
  getCachedModelResponse,
  setCachedModelResponse,
  withModelCache,
} from './modelCache';

function hostedModel(): string {
  return hostedProviderName() === 'google' ? GOOGLE_GENERATIVE_MODEL : FIREBASE_AI_MODEL;
}

function hostedBase(): string {
  return hostedProviderName() === 'google' ? GOOGLE_GENERATIVE_BASE : FIREBASE_AI_BASE;
}

export const LLM_MODEL = hostedModel();
export const LLM_BASE = hostedBase();

function hostedChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  return hostedProviderName() === 'google'
    ? googleChat(messages, tools)
    : firebaseAiChat(messages, tools);
}

function hostedChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void
): Promise<LlmMessage> {
  return hostedProviderName() === 'google'
    ? googleChatStream(messages, tools, onChunk)
    : firebaseAiChatStream(messages, tools, onChunk);
}

function hostedCacheKey(messages: LlmMessage[], tools?: LlmTool[]): string {
  return buildLlmCacheKey({
    provider: hostedProviderName(),
    model: hostedModel(),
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
