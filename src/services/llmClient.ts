import { NativeModules, Platform } from 'react-native';

export const LLM_MODEL = 'gemma-4-E2B-it-litert-lm';
export const LLM_BASE = 'litert-lm://on-device';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: string[];
  tool_calls?: LlmToolCall[];
}

export interface LlmToolCall {
  function: {
    name: string;
    arguments: Record<string, string>;
  };
}

export interface LlmTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, { type: string; description: string }>;
      required?: string[];
    };
  };
}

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
}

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

export async function llmChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  const module = assertNativeRuntime();
  await ensureModelLoaded(module);

  const response = await module.chat({
    model: LLM_MODEL,
    messages,
    prompt: formatPrompt(messages, tools),
    tools,
    stream: false,
    temperature: 0.2,
    maxTokens: 1024,
  });

  return parseLiteRTResponse(response);
}
