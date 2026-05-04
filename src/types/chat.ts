export type ToolName = 'search_pantries' | 'search_items' | 'get_inventory' | 'plan_meal';

export interface ToolCall {
  id: string;
  name: ToolName;
  arguments: Record<string, string>;
  result?: unknown;
  status: 'pending' | 'running' | 'done' | 'error';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'thinking';
  content: string;
  toolCalls?: ToolCall[];
  timestamp: number;
}
