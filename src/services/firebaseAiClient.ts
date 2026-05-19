import './abortSignalAnyPolyfill';
import {
  FunctionCallingMode,
  GoogleAIBackend,
  Schema,
  getAI,
  getGenerativeModel,
  type Content,
  type EnhancedGenerateContentResponse,
  type FunctionCall,
  type Part,
  type Tool,
} from 'firebase/ai';
import { getFirebaseApp } from '../firebase/client';
import type { LlmMessage, LlmTool, LlmToolCall } from './llmTypes';

export const FIREBASE_AI_BASE = 'firebase-ai://google-ai';
export const FIREBASE_AI_MODEL =
  process.env.EXPO_PUBLIC_FIREBASE_AI_MODEL ||
  process.env.EXPO_PUBLIC_GOOGLE_GENERATIVE_MODEL ||
  'gemma-4-26b-a4b-it';

function messageRole(role: LlmMessage['role']): Content['role'] {
  if (role === 'assistant') return 'model';
  if (role === 'tool') return 'function';
  if (role === 'system') return 'system';
  return 'user';
}

function toolInstructions(tools?: LlmTool[]): string {
  if (!tools?.length) return '';

  return `\n\nAvailable tools:\n${tools
    .map((tool) => {
      const required = tool.function.parameters.required?.join(', ') || 'none';
      const args = Object.entries(tool.function.parameters.properties)
        .map(([name, spec]) => `- ${name} (${spec.type}): ${spec.description}`)
        .join('\n');
      return `${tool.function.name}: ${tool.function.description}\nRequired: ${required}\nArguments:\n${args}`;
    })
    .join('\n\n')}

When a tool is needed, respond with exactly this JSON shape and no markdown:
{"tool_calls":[{"function":{"name":"tool_name","arguments":{"arg_name":"arg_value"}}}],"content":""}`;
}

function parseToolMessage(content: string): { name: string; response: Record<string, unknown> } | null {
  try {
    const parsed = JSON.parse(content) as {
      tool?: string;
      name?: string;
      arguments?: Record<string, unknown>;
      result?: unknown;
    };
    const name = parsed.tool ?? parsed.name;
    if (!name) return null;
    return {
      name,
      response: {
        arguments: parsed.arguments ?? {},
        result: parsed.result ?? parsed,
      },
    };
  } catch {
    return null;
  }
}

function schemaForType(type: string, description: string): ReturnType<typeof Schema.string> {
  const lower = type.toLowerCase();
  if (lower === 'number') return Schema.number({ description });
  if (lower === 'integer') return Schema.integer({ description });
  if (lower === 'boolean') return Schema.boolean({ description });
  return Schema.string({ description });
}

function toFirebaseTools(tools?: LlmTool[]): Tool[] | undefined {
  if (!tools?.length) return undefined;

  return [
    {
      functionDeclarations: tools.map((tool) => {
        const propertyNames = Object.keys(tool.function.parameters.properties);
        const required = new Set(tool.function.parameters.required ?? []);
        return {
          name: tool.function.name,
          description: tool.function.description,
          parameters: Schema.object({
            properties: Object.fromEntries(
              Object.entries(tool.function.parameters.properties).map(([name, spec]) => [
                name,
                schemaForType(spec.type, spec.description),
              ])
            ),
            optionalProperties: propertyNames.filter((name) => !required.has(name)),
          }),
        };
      }),
    },
  ];
}

function toFirebaseContents(messages: LlmMessage[], promptTools?: LlmTool[]): Content[] {
  const promptToolInstructions = promptTools?.length ? toolInstructions(promptTools) : '';
  let promptToolsAttached = false;

  return messages.map((message) => {
    if (message.role === 'tool') {
      const toolMessage = parseToolMessage(message.content);
      if (toolMessage) {
        return {
          role: 'function',
          parts: [{ functionResponse: toolMessage }],
        };
      }
    }

    const parts: Part[] = message.tool_calls?.length
      ? message.tool_calls.map((toolCall) => ({
          functionCall: {
            name: toolCall.function.name,
            args: toolCall.function.arguments,
          },
        }))
      : [
          {
            text: `${message.content}${
              !promptToolsAttached && promptToolInstructions ? promptToolInstructions : ''
            }`,
          },
        ];

    if (!promptToolsAttached && promptToolInstructions && !message.tool_calls?.length) {
      promptToolsAttached = true;
    }

    for (const image of message.images ?? []) {
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: image,
        },
      });
    }

    return {
      role: messageRole(message.role),
      parts,
    };
  });
}

function normalizeToolArguments(args: object | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries((args ?? {}) as Record<string, unknown>).map(([key, value]) => [
      key,
      typeof value === 'string' ? value : JSON.stringify(value),
    ])
  );
}

function parseNativeToolCalls(calls: FunctionCall[] | undefined): LlmToolCall[] | undefined {
  const toolCalls = calls
    ?.filter((call) => Boolean(call.name))
    .map((call) => ({
      function: {
        name: call.name,
        arguments: normalizeToolArguments(call.args),
      },
    }));

  return toolCalls?.length ? toolCalls : undefined;
}

function parseToolCalls(content: string): LlmToolCall[] | undefined {
  const cleaned = content.replace(/```json|```/g, '').trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return undefined;

  try {
    const parsed = JSON.parse(jsonMatch[0]) as { tool_calls?: LlmToolCall[] };
    return parsed.tool_calls?.length ? parsed.tool_calls : undefined;
  } catch {
    return undefined;
  }
}

function responseText(response: EnhancedGenerateContentResponse): string {
  try {
    return response.text().trim();
  } catch {
    return '';
  }
}

function responseToolCalls(response: EnhancedGenerateContentResponse): LlmToolCall[] | undefined {
  try {
    return parseNativeToolCalls(response.functionCalls());
  } catch {
    return undefined;
  }
}

function parseFirebaseResponse(response: EnhancedGenerateContentResponse): LlmMessage {
  const content = responseText(response);
  const toolCalls = responseToolCalls(response) ?? parseToolCalls(content);
  if (!content && !toolCalls?.length) {
    throw new Error('Firebase AI response did not contain text or tool calls.');
  }

  return {
    role: 'assistant',
    content,
    ...(toolCalls ? { tool_calls: toolCalls } : {}),
  };
}

function modelForRequest(tools?: LlmTool[]) {
  const ai = getAI(getFirebaseApp(), { backend: new GoogleAIBackend() });
  return getGenerativeModel(ai, {
    model: FIREBASE_AI_MODEL,
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 512,
    },
    ...(tools?.length
      ? {
          tools: toFirebaseTools(tools),
          toolConfig: {
            functionCallingConfig: {
              mode: FunctionCallingMode.AUTO,
            },
          },
        }
      : {}),
  });
}

export async function firebaseAiChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  async function request(nativeTools: boolean): Promise<LlmMessage> {
    const model = modelForRequest(nativeTools ? tools : undefined);
    const result = await model.generateContent({
      contents: toFirebaseContents(messages, nativeTools ? undefined : tools),
    });
    return parseFirebaseResponse(result.response);
  }

  try {
    return await request(Boolean(tools?.length));
  } catch (error) {
    if (tools?.length) return request(false);
    throw error;
  }
}

export async function firebaseAiChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void
): Promise<LlmMessage> {
  async function request(nativeTools: boolean): Promise<LlmMessage> {
    const model = modelForRequest(nativeTools ? tools : undefined);
    const result = await model.generateContentStream({
      contents: toFirebaseContents(messages, nativeTools ? undefined : tools),
    });

    let content = '';
    for await (const chunk of result.stream) {
      const text = responseText(chunk);
      if (!text) continue;
      const nextContent = text.startsWith(content) ? text : `${content}${text}`;
      const delta = nextContent.slice(content.length) || text;
      content = nextContent;
      onChunk(content, delta);
    }

    return parseFirebaseResponse(await result.response);
  }

  try {
    return await request(Boolean(tools?.length));
  } catch (error) {
    if (tools?.length) return request(false);
    throw error;
  }
}
