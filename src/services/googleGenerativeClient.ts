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
}

interface GoogleContent {
  role?: 'user' | 'model';
  parts: GooglePart[];
}

interface GoogleResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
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

function toGoogleContents(messages: LlmMessage[], tools?: LlmTool[]): GoogleContent[] {
  const toolInstructions = tools?.length
    ? `\n\nAvailable tools:\n${tools
        .map((tool) => {
          const required = tool.function.parameters.required?.join(', ') || 'none';
          const args = Object.entries(tool.function.parameters.properties)
            .map(([name, spec]) => `- ${name} (${spec.type}): ${spec.description}`)
            .join('\n');
          return `${tool.function.name}: ${tool.function.description}\nRequired: ${required}\nArguments:\n${args}`;
        })
        .join('\n\n')}\n\nWhen a tool is needed, respond with exactly this JSON shape and no markdown:\n{"tool_calls":[{"function":{"name":"tool_name","arguments":{"arg_name":"arg_value"}}}],"content":""}`
    : '';

  return messages.map((message, index) => {
    const parts: GooglePart[] = [{ text: `${message.content}${index === 0 ? toolInstructions : ''}` }];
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
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim();
  if (!text) throw new Error('Google Generative Language response did not contain text.');
  return text;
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
  const response = await fetch(
    `${GOOGLE_GENERATIVE_BASE}/models/${GOOGLE_GENERATIVE_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: toGoogleContents(messages, tools),
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 512,
        },
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Google Generative Language ${response.status}: ${await response.text()}`);
  }

  const content = parseGoogleResponseText((await response.json()) as GoogleResponse);
  const toolCalls = parseToolCalls(content);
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
