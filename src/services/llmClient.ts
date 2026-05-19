import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { FIREBASE_AI_MODEL, firebaseAiChat, firebaseAiChatStream } from './firebaseAiClient';
import { GOOGLE_GENERATIVE_MODEL, googleChat, googleChatStream } from './googleGenerativeClient';
import { hostedProviderName, isLiteRtProvider } from './llmConfig';
import {
  buildLlmCacheKey,
  getCachedModelResponse,
  setCachedModelResponse,
  withModelCache,
} from './modelCache';
import type { LlmMessage, LlmTool, LlmToolCall } from './llmTypes';

export const LLM_MODEL = 'gemma-4-E2B-it-litert-lm';
export const LLM_BASE = 'litert-lm://on-device';
export type { LlmMessage, LlmTool, LlmToolCall } from './llmTypes';

interface LiteRTLMNativeModule {
  loadModel?: (options: {
    model: string;
    backend: 'auto' | 'cpu' | 'gpu' | 'npu';
  }) => Promise<void>;
  chat: (request: {
    model: string;
    messages: LlmMessage[];
    prompt: string;
    tools?: LlmTool[];
    stream: false;
    temperature: number;
    maxTokens: number;
  }) => Promise<string | LlmMessage>;
  chatStream?: (request: {
    requestId: string;
    model: string;
    messages: LlmMessage[];
    prompt: string;
    tools?: LlmTool[];
    stream: true;
    temperature: number;
    maxTokens: number;
    maxStreamChars: number;
    maxStreamMs: number;
  }) => Promise<string>;
  cancelStream?: (requestId: string) => Promise<void>;
}

type LiteRTStreamEvent =
  | { requestId: string; type: 'chunk'; text: string; elapsedMs?: number }
  | { requestId: string; type: 'done'; elapsedMs?: number }
  | { requestId: string; type: 'error'; error?: string; elapsedMs?: number };

const LiteRTLM = NativeModules.LiteRTLM as LiteRTLMNativeModule | undefined;
let modelLoadPromise: Promise<void> | null = null;

function assertNativeRuntime(): LiteRTLMNativeModule {
  if (Platform.OS === 'web') {
    throw new Error('LiteRT-LM is only used by native mobile builds. Web uses Ollama.');
  }

  if (!LiteRTLM?.chat) {
    throw new Error(
      'LiteRT-LM native bridge is not installed. Add a native module named LiteRTLM that loads gemma-4-E2B-it-litert-lm.',
    );
  }

  return LiteRTLM;
}

async function ensureModelLoaded(module: LiteRTLMNativeModule): Promise<void> {
  if (!module.loadModel) return;
  modelLoadPromise ??= module.loadModel({ model: LLM_MODEL, backend: 'auto' });
  await modelLoadPromise;
}

function formatTools(tools?: LlmTool[]): string {
  if (!tools?.length) return '';

  return tools
    .map((tool) => {
      const required = tool.function.parameters.required?.join(', ') || 'none';
      const args = Object.entries(tool.function.parameters.properties)
        .map(([name, spec]) => `- ${name} (${spec.type}): ${spec.description}`)
        .join('\n');
      return `${tool.function.name}: ${tool.function.description}\nRequired: ${required}\nArguments:\n${args}`;
    })
    .join('\n\n');
}

function formatPrompt(messages: LlmMessage[], tools?: LlmTool[]): string {
  const transcript = messages
    .map((message) => {
      const imageNote = message.images?.length ? `\n[${message.images.length} image(s) attached]` : '';
      return `${message.role.toUpperCase()}: ${message.content}${imageNote}`;
    })
    .join('\n\n');

  if (!tools?.length) return transcript;

  return `${transcript}

TOOLS:
${formatTools(tools)}

When a tool is needed, respond with exactly this JSON shape and no markdown:
{"tool_calls":[{"function":{"name":"tool_name","arguments":{"arg_name":"arg_value"}}}],"content":""}

When no tool is needed, answer normally.`;
}

function parseLiteRTResponse(raw: string | LlmMessage): LlmMessage {
  if (typeof raw !== 'string') return raw;

  const cleaned = raw.replace(/```json|```/g, '').trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);

  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Partial<LlmMessage> & { tool_calls?: LlmToolCall[] };
      if (parsed.tool_calls?.length) {
        return {
          role: 'assistant',
          content: parsed.content ?? '',
          tool_calls: parsed.tool_calls,
        };
      }
    } catch {
      // Fall through to plain text.
    }
  }

  return { role: 'assistant', content: cleaned };
}

function mergeNativeChunk(current: string, chunk: string): string {
  if (!current) return chunk;
  if (chunk.startsWith(current)) return chunk;
  return `${current}${chunk}`;
}

function hostedModel(): string {
  return hostedProviderName() === 'google' ? GOOGLE_GENERATIVE_MODEL : FIREBASE_AI_MODEL;
}

function hostedChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  return hostedProviderName() === 'google'
    ? googleChat(messages, tools)
    : firebaseAiChat(messages, tools);
}

function hostedChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void,
): Promise<LlmMessage> {
  return hostedProviderName() === 'google'
    ? googleChatStream(messages, tools, onChunk)
    : firebaseAiChatStream(messages, tools, onChunk);
}

export async function llmChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  if (!isLiteRtProvider()) {
    return withModelCache(
      buildLlmCacheKey({
        provider: hostedProviderName(),
        model: hostedModel(),
        messages,
        tools,
      }),
      () => hostedChat(messages, tools)
    );
  }

  return withModelCache(
    buildLlmCacheKey({
      provider: 'litert',
      model: LLM_MODEL,
      messages,
      tools,
    }),
    async () => {
      const module = assertNativeRuntime();
      await ensureModelLoaded(module);

      const response = await module.chat({
        model: LLM_MODEL,
        messages,
        prompt: formatPrompt(messages, tools),
        tools,
        stream: false,
        temperature: 0.2,
        maxTokens: 512,
      });

      return parseLiteRTResponse(response);
    }
  );
}

export async function llmChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void,
): Promise<LlmMessage> {
  if (!isLiteRtProvider()) {
    const cacheKey = buildLlmCacheKey({
      provider: hostedProviderName(),
      model: hostedModel(),
      messages,
      tools,
    });
    const cached = await getCachedModelResponse<LlmMessage>(cacheKey);
    if (cached) {
      onChunk(cached.content, cached.content);
      return cached;
    }
    const message = await hostedChatStream(messages, tools, onChunk);
    void setCachedModelResponse(cacheKey, message);
    return message;
  }

  const cacheKey = buildLlmCacheKey({
    provider: 'litert',
    model: LLM_MODEL,
    messages,
    tools,
  });
  const cached = await getCachedModelResponse<LlmMessage>(cacheKey);
  if (cached) {
    onChunk(cached.content, cached.content);
    return cached;
  }

  const module = assertNativeRuntime();
  if (!module.chatStream) {
    const message = await llmChat(messages, tools);
    onChunk(message.content, message.content);
    return message;
  }
  const chatStream = module.chatStream.bind(module);

  await ensureModelLoaded(module);

  const requestId = Math.random().toString(36).slice(2);
  let content = '';

  return new Promise<LlmMessage>((resolve, reject) => {
    const subscription = DeviceEventEmitter.addListener('LiteRTLMStream', (event: LiteRTStreamEvent) => {
      if (!event || event.requestId !== requestId) return;

      if (event.type === 'chunk') {
        content = mergeNativeChunk(content, event.text);
        onChunk(content, event.text);
        return;
      }

      subscription.remove();
      if (event.type === 'error') {
        reject(new Error(event.error ?? 'LiteRT-LM stream failed.'));
        return;
      }

      const parsed = parseLiteRTResponse(content);
      void setCachedModelResponse(cacheKey, parsed);
      resolve(parsed);
    });

    chatStream({
        requestId,
        model: LLM_MODEL,
        messages,
        prompt: formatPrompt(messages, tools),
        tools,
        stream: true,
        temperature: 0.2,
        maxTokens: 512,
        maxStreamChars: 1800,
        maxStreamMs: 25000,
      })
      .catch((error) => {
        subscription.remove();
        reject(error);
      });
  });
}
