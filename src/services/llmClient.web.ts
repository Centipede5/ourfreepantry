export {
  GOOGLE_GENERATIVE_BASE as LLM_BASE,
  GOOGLE_GENERATIVE_MODEL as LLM_MODEL,
} from './googleGenerativeClient';
import {
  GOOGLE_GENERATIVE_MODEL,
  googleChat,
  googleChatStream,
} from './googleGenerativeClient';
import type { LlmMessage, LlmTool } from './llmTypes';
import {
  buildLlmCacheKey,
  getCachedModelResponse,
  setCachedModelResponse,
  withModelCache,
} from './modelCache';

function googleCacheKey(messages: LlmMessage[], tools?: LlmTool[]): string {
  return buildLlmCacheKey({
    provider: 'google',
    model: GOOGLE_GENERATIVE_MODEL,
    messages,
    tools,
  });
}

export async function llmChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  return withModelCache(googleCacheKey(messages, tools), () => googleChat(messages, tools));
}

export async function llmChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void
): Promise<LlmMessage> {
  const cacheKey = googleCacheKey(messages, tools);
  const cached = await getCachedModelResponse<LlmMessage>(cacheKey);
  if (cached) {
    onChunk(cached.content, cached.content);
    return cached;
  }

  const message = await googleChatStream(messages, tools, onChunk);
  void setCachedModelResponse(cacheKey, message);
  return message;
}

export type { LlmMessage, LlmToolCall, LlmTool } from './llmTypes';
