import { Platform } from 'react-native';
import type { ChatMessage, ToolCall, ToolName } from '../types/chat';
import { getAllPantries, getPantryById } from '../db/pantries';
import { searchInventoryByItem, searchInventoryByCategories, getInventoryForPantry } from '../db/inventory';
import { llmChat, llmChatStream } from './llmClient';
import type { LlmMessage, LlmTool } from './llmClient';

function uid(): string {
  return Math.random().toString(36).slice(2);
}

// ── tool definitions sent to the model ───────────────────────────────────

const TOOLS: LlmTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_items',
      description: 'Search all pantry inventories for a specific food item by name.',
      parameters: {
        type: 'object',
        properties: {
          item_name: { type: 'string', description: 'The food item to search for, e.g. "rice", "peanut butter"' },
        },
        required: ['item_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_pantries',
      description: 'Search for food pantries by name, address, or description.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query, e.g. "Elkins Park" or "open Saturday"' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_inventory',
      description: 'Get the full inventory for a specific pantry by its ID.',
      parameters: {
        type: 'object',
        properties: {
          pantry_id: { type: 'string', description: 'The numeric ID of the pantry' },
        },
        required: ['pantry_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'plan_meal',
      description: 'Find ingredients available across nearby pantries to plan a meal.',
      parameters: {
        type: 'object',
        properties: {
          meal_type: { type: 'string', description: 'Type of meal: breakfast, lunch, or dinner' },
          dietary_restrictions: { type: 'string', description: 'Optional dietary restrictions, e.g. "vegan", "vegetarian", "gluten-free"' },
        },
        required: ['meal_type'],
      },
    },
  },
];

const SYSTEM_PROMPT = `You are a helpful food assistance AI for a free food pantry finder app.
You help people find free food at nearby food pantries.
Always use the provided tools to search the database before answering questions about food or pantries.
The app already knows the user's approximate location, so do not ask for their location before using available pantry data.
Be concise and warm. Use bullet points when listing items or pantries.
Keep final answers under 100 words unless the user asks for detail.
When you reference a pantry, include its name and address.`;

// ── tool execution (real DB queries) ─────────────────────────────────────

function executeTool(name: ToolName, args: Record<string, string>): unknown {
  if (name === 'search_items') {
    const matches = searchInventoryByItem(args.item_name ?? '');
    return matches.map((m) => {
      const pantry = getPantryById(m.pantryId);
      return { pantry: pantry?.name, address: pantry?.address, category: m.category, matchingItems: m.items };
    });
  }

  if (name === 'search_pantries') {
    return getAllPantries(args.query).slice(0, 5).map((p) => ({
      id: p.id,
      name: p.name,
      address: p.address,
      description: p.description,
      lastUpdated: p.lastUpdated,
    }));
  }

  if (name === 'get_inventory') {
    return getInventoryForPantry(parseInt(args.pantry_id ?? '0', 10));
  }

  if (name === 'plan_meal') {
    const results = searchInventoryByCategories(['Grains', 'Protein', 'Produce', 'Canned Goods', 'Dairy']);
    const grouped: Record<string, { pantryId: number; items: string[] }[]> = {};
    for (const r of results) {
      if (!grouped[r.category]) grouped[r.category] = [];
      grouped[r.category].push({ pantryId: r.pantryId, items: r.items });
    }
    return grouped;
  }

  return null;
}

type RoutedToolCall = {
  name: ToolName;
  arguments: Record<string, string>;
};

type CompletedToolCall = {
  call: RoutedToolCall;
  result: unknown;
};

function cleanQuery(value: string): string {
  return value
    .replace(/[?.!,]+$/g, '')
    .replace(/\b(near me|nearby|around me|please|for free|free)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractItemQuery(text: string): string | null {
  const patterns = [
    /\bwhere can i (?:get|find)\s+(.+?)(?:\s+(?:near me|nearby|around me))?[?.!]*$/i,
    /\b(?:find|search for|look for)\s+(.+?)(?:\s+(?:near me|nearby|around me))?[?.!]*$/i,
    /\b(?:i need|need|looking for)\s+(.+?)(?:\s+(?:near me|nearby|around me))?[?.!]*$/i,
    /\b(?:any|which|what)\s+pantr(?:y|ies)\s+(?:have|has|carry|carries)\s+(.+?)[?.!]*$/i,
    /\b(?:do|does)\s+.+\s+(?:have|carry)\s+(.+?)[?.!]*$/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    const query = match?.[1] ? cleanQuery(match[1]) : '';
    if (query && !/\b(pantry|pantries|food pantry|meal|dinner|lunch|breakfast)\b/i.test(query)) {
      return query;
    }
  }

  return null;
}

function extractMealType(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('breakfast')) return 'breakfast';
  if (lower.includes('lunch')) return 'lunch';
  if (lower.includes('dinner')) return 'dinner';
  return 'meal';
}

function extractDietaryRestrictions(text: string): string {
  return ['vegan', 'vegetarian', 'gluten-free', 'dairy-free', 'halal', 'kosher']
    .filter((restriction) => text.toLowerCase().includes(restriction))
    .join(', ');
}

function routeMobileToolCalls(userText: string): RoutedToolCall[] {
  const lower = userText.toLowerCase();

  if (/\b(plan|make|cook|meal|breakfast|lunch|dinner)\b/.test(lower)) {
    const dietaryRestrictions = extractDietaryRestrictions(userText);
    return [{
      name: 'plan_meal',
      arguments: {
        meal_type: extractMealType(userText),
        ...(dietaryRestrictions ? { dietary_restrictions: dietaryRestrictions } : {}),
      },
    }];
  }

  const inventoryMatch = lower.match(/\b(?:inventory|stock|items)\b.*\b(?:pantry\s*)?#?(\d+)\b/);
  if (inventoryMatch?.[1]) {
    return [{ name: 'get_inventory', arguments: { pantry_id: inventoryMatch[1] } }];
  }

  const itemQuery = extractItemQuery(userText);
  if (itemQuery) {
    return [{ name: 'search_items', arguments: { item_name: itemQuery } }];
  }

  if (/\b(pantry|pantries|nearby|open|food bank|free food)\b/.test(lower)) {
    return [{ name: 'search_pantries', arguments: { query: cleanQuery(userText) } }];
  }

  return [];
}

function runToolCall(
  call: RoutedToolCall,
  callbacks: {
    onToolStart: (msg: ChatMessage) => void;
    onToolDone: (id: string, result: unknown) => void;
  }
): unknown {
  const toolMsgId = uid();
  const toolCall: ToolCall = {
    id: uid(),
    name: call.name,
    arguments: call.arguments,
    status: 'running',
  };

  callbacks.onToolStart({
    id: toolMsgId,
    role: 'assistant',
    content: '',
    toolCalls: [toolCall],
    timestamp: Date.now(),
  });

  const result = executeTool(call.name, call.arguments);
  callbacks.onToolDone(toolMsgId, result);
  return result;
}

function looksLikeLocationRequest(content: string): boolean {
  return /\b(zip code|address|your location|current location|where are you|tell me your location)\b/i.test(content);
}

function looksMalformed(content: string): boolean {
  return (
    /[.!?][A-Z]/.test(content) ||
    /\bat\d/i.test(content) ||
    /\b[A-Z]{2}\d{5}\b/.test(content) ||
    /[:.]\*[A-Z0-9]/.test(content)
  );
}

function isUsableModelAnswer(content: string): boolean {
  if (!content.trim() || looksLikeLocationRequest(content)) return false;
  if (looksMalformed(content)) return false;
  return content.replace(/[\s`*_>#\-\u2022.,:;!?()[\]{}]/g, '').length >= 10;
}

function normalizeAssistantContent(content: string): string {
  return content
    .replace(/([.!?])(?=[A-Z])/g, '$1 ')
    .replace(/\bat(?=\d)/gi, 'at ')
    .replace(/\b([A-Z]{2})(?=\d{5}\b)/g, '$1 ')
    .replace(/([:.])\*(?=[A-Z0-9])/g, '$1\n- ')
    .replace(/\s+\n/g, '\n')
    .trim();
}

function formatFallbackAnswer(completed: CompletedToolCall[]): string {
  const first = completed[0];
  if (!first) return 'I had trouble finding that information. Try rephrasing your question.';

  if (first.call.name === 'search_items') {
    const rows = first.result as { pantry?: string; address?: string; matchingItems: string[] }[];
    if (!rows.length) return `I couldn't find ${first.call.arguments.item_name} in the current pantry inventory.`;
    return rows
      .map((row) => `- ${row.pantry ?? 'Unknown pantry'} - ${row.address ?? 'Address unavailable'}: ${row.matchingItems.join(', ')}`)
      .join('\n');
  }

  if (first.call.name === 'search_pantries') {
    const rows = first.result as { name: string; address: string; description: string }[];
    if (!rows.length) return 'I could not find matching pantries in the current database.';
    return rows.map((row) => `- ${row.name} - ${row.address}: ${row.description}`).join('\n');
  }

  if (first.call.name === 'get_inventory') {
    const rows = first.result as { category: string; items: string[] }[];
    if (!rows.length) return 'I could not find inventory for that pantry.';
    return rows.map((row) => `- ${row.category}: ${row.items.join(', ')}`).join('\n');
  }

  const grouped = first.result as Record<string, { items: string[] }[]>;
  return Object.entries(grouped)
    .map(([category, rows]) => `- ${category}: ${rows.flatMap((row) => row.items).slice(0, 6).join(', ')}`)
    .join('\n');
}

// ── main sendMessage ──────────────────────────────────────────────────────

export async function sendMessage(
  userText: string,
  history: ChatMessage[],
  lat: number,
  lng: number,
  callbacks: {
    onThinking: (msg: ChatMessage) => void;
    onToolStart: (msg: ChatMessage) => void;
    onToolDone: (id: string, result: unknown) => void;
    onReplyStart: (msg: ChatMessage) => void;
    onReplyChunk: (id: string, content: string) => void;
    onReply: (msg: ChatMessage) => void;
  }
): Promise<void> {
  callbacks.onThinking({
    id: uid(),
    role: 'thinking',
    content: 'Thinking...',
    timestamp: Date.now(),
  });

  // Build model message history from chat history
  const llmMessages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'system',
      content: `Current approximate user coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}. The local pantry database is the source of truth.`,
    },
    ...history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m): LlmMessage => ({ role: m.role as 'user' | 'assistant', content: m.content })),
    { role: 'user', content: userText },
  ];

  const routedToolCalls = Platform.OS === 'web' ? [] : routeMobileToolCalls(userText);
  if (routedToolCalls.length > 0) {
    const completed: CompletedToolCall[] = routedToolCalls.map((call) => {
      const result = runToolCall(call, callbacks);
      llmMessages.push({
        role: 'tool',
        content: JSON.stringify({ tool: call.name, arguments: call.arguments, result }),
      });
      return { call, result };
    });

    llmMessages.push({
      role: 'system',
      content: 'Answer the user directly using the TOOL result above. Do not ask for location; the app already has it. If no rows matched, say that clearly.',
    });

    const replyId = uid();
    callbacks.onReplyStart({
      id: replyId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    });
    const response = await llmChatStream(llmMessages, undefined, (content) => {
      callbacks.onReplyChunk(replyId, content);
    });
    const content = normalizeAssistantContent(response.content);
    callbacks.onReplyChunk(replyId, isUsableModelAnswer(content) ? content : formatFallbackAnswer(completed));
    return;
  }

  if (Platform.OS !== 'web') {
    const replyId = uid();
    callbacks.onReplyStart({
      id: replyId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    });
    const response = await llmChatStream(llmMessages, undefined, (content) => {
      callbacks.onReplyChunk(replyId, content);
    });
    callbacks.onReplyChunk(replyId, normalizeAssistantContent(response.content));
    return;
  }

  // Agentic loop: call model → execute tool calls → call again until final reply
  const MAX_ITERATIONS = 5;
  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await llmChat(llmMessages, TOOLS);
    llmMessages.push(response);

    if (!response.tool_calls || response.tool_calls.length === 0) {
      // Final text reply
      callbacks.onReply({
        id: uid(),
        role: 'assistant',
        content: response.content,
        timestamp: Date.now(),
      });
      return;
    }

    // Execute each tool call and report to UI
    for (const tc of response.tool_calls) {
      const toolName = tc.function.name as ToolName;
      const toolArgs = tc.function.arguments;
      const result = runToolCall({ name: toolName, arguments: toolArgs }, callbacks);

      // Feed result back to the model
      llmMessages.push({
        role: 'tool',
        content: JSON.stringify(result),
      });
    }
  }

  // Fallback if loop limit hit
  callbacks.onReply({
    id: uid(),
    role: 'assistant',
    content: 'I had trouble finding that information. Try rephrasing your question.',
    timestamp: Date.now(),
  });
}
