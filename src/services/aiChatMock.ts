import type { ChatMessage, ToolCall, ToolName } from '../types/chat';
import { getAllPantries, getPantryById } from '../db/pantries';
import { searchInventoryByItem, searchInventoryByCategories, getInventoryForPantry } from '../db/inventory';
import { ollamaChat } from './ollamaClient';
import type { OllamaMessage, OllamaTool } from './ollamaClient';

function uid(): string {
  return Math.random().toString(36).slice(2);
}

// ── tool definitions sent to the model ───────────────────────────────────

const TOOLS: OllamaTool[] = [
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
Be concise and warm. Use bullet points when listing items or pantries.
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
    onReply: (msg: ChatMessage) => void;
  }
): Promise<void> {
  callbacks.onThinking({
    id: uid(),
    role: 'thinking',
    content: 'Thinking…',
    timestamp: Date.now(),
  });

  // Build Ollama message history from chat history
  const ollamaMessages: OllamaMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m): OllamaMessage => ({ role: m.role as 'user' | 'assistant', content: m.content })),
    { role: 'user', content: userText },
  ];

  // Agentic loop: call model → execute tool calls → call again until final reply
  const MAX_ITERATIONS = 5;
  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await ollamaChat(ollamaMessages, TOOLS);
    ollamaMessages.push(response);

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
      const toolMsgId = uid();

      const toolCall: ToolCall = {
        id: uid(),
        name: toolName,
        arguments: toolArgs,
        status: 'running',
      };

      callbacks.onToolStart({
        id: toolMsgId,
        role: 'assistant',
        content: '',
        toolCalls: [toolCall],
        timestamp: Date.now(),
      });

      const result = executeTool(toolName, toolArgs);
      callbacks.onToolDone(toolMsgId, result);

      // Feed result back to Ollama
      ollamaMessages.push({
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
