import type { LlmMessage, LlmTool, LlmToolCall } from './llmTypes';

export const GOOGLE_GENERATIVE_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GOOGLE_GENERATIVE_MODEL =
  process.env.EXPO_PUBLIC_GOOGLE_GENERATIVE_MODEL || 'gemma-4-26b-a4b-it';
export const GOOGLE_GENERATIVE_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_GENERATIVE_API_KEY || '';

interface GooglePart {
  text?: string;
  inline_data?: {
    mime_type: string;
    data: string;
  };
  functionCall?: {
    name: string;
    args?: Record<string, unknown>;
    id?: string;
  };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
  thought?: boolean;
  thoughtSignature?: string;
}

interface GoogleContent {
  role?: 'user' | 'model';
  parts: GooglePart[];
}

interface GoogleResponse {
  candidates?: Array<{
    content?: {
      parts?: GooglePart[];
    };
  }>;
}

function assertGoogleApiKey(): string {
  if (!GOOGLE_GENERATIVE_API_KEY) {
    throw new Error(
      'Missing EXPO_PUBLIC_GOOGLE_GENERATIVE_API_KEY. Set it in .env.local, or set EXPO_PUBLIC_LLM_PROVIDER=litert to use on-device LiteRT-LM.'
    );
  }
  return GOOGLE_GENERATIVE_API_KEY;
}

function messageRole(role: LlmMessage['role']): 'user' | 'model' {
  return role === 'assistant' ? 'model' : 'user';
}

function googleSchemaType(type: string): string {
  if (type.toLowerCase() === 'object') return 'OBJECT';
  if (type.toLowerCase() === 'array') return 'ARRAY';
  if (type.toLowerCase() === 'number') return 'NUMBER';
  if (type.toLowerCase() === 'integer') return 'INTEGER';
  if (type.toLowerCase() === 'boolean') return 'BOOLEAN';
  return 'STRING';
}

function toGoogleTools(tools?: LlmTool[]) {
  if (!tools?.length) return undefined;

  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.function.name,
        description: tool.function.description,
        parameters: {
          type: googleSchemaType(tool.function.parameters.type),
          properties: Object.fromEntries(
            Object.entries(tool.function.parameters.properties).map(([name, spec]) => [
              name,
              {
                type: googleSchemaType(spec.type),
                description: spec.description,
              },
            ])
          ),
          required: tool.function.parameters.required ?? [],
        },
      })),
    },
  ];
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

function toGoogleContents(messages: LlmMessage[], promptTools?: LlmTool[]): GoogleContent[] {
  const promptToolInstructions = promptTools?.length ? toolInstructions(promptTools) : '';

  return messages.map((message, index) => {
    if (message.role === 'tool') {
      const toolMessage = parseToolMessage(message.content);
      if (toolMessage) {
        return {
          role: 'user',
          parts: [{ functionResponse: toolMessage }],
        };
      }
    }

    const parts: GooglePart[] = message.tool_calls?.length
      ? message.tool_calls.map((toolCall) => ({
          functionCall: {
            name: toolCall.function.name,
            args: toolCall.function.arguments,
          },
        }))
      : [{ text: `${message.content}${index === 0 ? promptToolInstructions : ''}` }];

    for (const image of message.images ?? []) {
      parts.push({
        inline_data: {
          mime_type: 'image/jpeg',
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

function parseGoogleResponseText(data: GoogleResponse): string {
  return data.candidates?.[0]?.content?.parts
    ?.filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('')
    .trim() ?? '';
}

function normalizeToolArguments(args: Record<string, unknown> | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(args ?? {}).map(([key, value]) => [
      key,
      typeof value === 'string' ? value : JSON.stringify(value),
    ])
  );
}

function parseNativeToolCalls(data: GoogleResponse): LlmToolCall[] | undefined {
  const calls = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.functionCall)
    .filter((call): call is NonNullable<GooglePart['functionCall']> => Boolean(call?.name))
    .map((call) => ({
      function: {
        name: call.name,
        arguments: normalizeToolArguments(call.args),
      },
    }));

  return calls?.length ? calls : undefined;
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

export async function googleChat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmMessage> {
  const apiKey = assertGoogleApiKey();
  const url = `${GOOGLE_GENERATIVE_BASE}/models/${GOOGLE_GENERATIVE_MODEL}:generateContent`;

  async function request(nativeTools: boolean) {
    const body: Record<string, unknown> = {
      contents: toGoogleContents(messages, nativeTools ? undefined : tools),
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 512,
      },
    };

    if (nativeTools && tools?.length) {
      body.tools = toGoogleTools(tools);
      body.toolConfig = {
        functionCallingConfig: {
          mode: 'AUTO',
        },
      };
    }

    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    });
  }

  let response = await request(Boolean(tools?.length));
  if (!response.ok && tools?.length) {
    response = await request(false);
  }
  if (!response.ok) {
    throw new Error(`Google Generative Language ${response.status}: ${await response.text()}`);
  }

  const data = (await response.json()) as GoogleResponse;
  const content = parseGoogleResponseText(data);
  const toolCalls = parseNativeToolCalls(data) ?? parseToolCalls(content);
  if (!content && !toolCalls?.length) {
    throw new Error('Google Generative Language response did not contain text or tool calls.');
  }
  return {
    role: 'assistant',
    content,
    ...(toolCalls ? { tool_calls: toolCalls } : {}),
  };
}

export async function googleChatStream(
  messages: LlmMessage[],
  tools: LlmTool[] | undefined,
  onChunk: (content: string, chunk: string) => void
): Promise<LlmMessage> {
  const message = await googleChat(messages, tools);
  onChunk(message.content, message.content);
  return message;
}
