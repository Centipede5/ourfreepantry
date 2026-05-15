// Ollama local API client.
// Ollama must be running on the same machine as the browser (expo web).
// For native builds, change OLLAMA_BASE to your machine's LAN IP.

export const OLLAMA_BASE = 'http://localhost:11434';
export const OLLAMA_MODEL = 'gemma4';

export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: string[];         // raw base64 strings (no data-URI prefix)
  tool_calls?: OllamaToolCall[];
}

export interface OllamaToolCall {
  function: {
    name: string;
    arguments: Record<string, string>;
  };
}

export interface OllamaTool {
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

export async function ollamaChat(
  messages: OllamaMessage[],
  tools?: OllamaTool[],
): Promise<OllamaMessage> {
  const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: OLLAMA_MODEL, messages, tools, stream: false }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  const data = await res.json() as { message: OllamaMessage };
  return data.message;
}

export async function ollamaChatStream(
  messages: OllamaMessage[],
  tools: OllamaTool[] | undefined,
  onChunk: (content: string, chunk: string) => void,
): Promise<OllamaMessage> {
  const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: OLLAMA_MODEL, messages, tools, stream: true }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  if (!res.body) return ollamaChat(messages, tools);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.trim()) continue;
      const payload = JSON.parse(line) as { message?: OllamaMessage; done?: boolean };
      const chunk = payload.message?.content ?? '';
      if (chunk) {
        content += chunk;
        onChunk(content, chunk);
      }
    }
  }

  return { role: 'assistant', content };
}
