import type { ChatMessage, ToolCall, ToolName } from '../types/chat';
import { getAllPantries, getPantryById } from '../db/pantries';
import { getInventoryForPantry, searchInventoryByCategories, searchInventoryByItem } from '../db/inventory';
import { llmChat, llmChatStream } from './llmClient';
import type { LlmMessage, LlmTool, LlmToolCall } from './llmClient';

function uid(): string {
  return Math.random().toString(36).slice(2);
}

const TOOLS: LlmTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_items',
      description: 'Search all pantry inventories for a specific food item by name.',
      parameters: {
        type: 'object',
        properties: {
          item_name: { type: 'string', description: 'Food item to search for, e.g. rice or peanut butter.' },
        },
        required: ['item_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_pantries',
      description: 'Search for food pantries by name, address, food category, or inventory keyword.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query, e.g. Elkins Park, canned goods, or open Saturday.' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_inventory',
      description: 'Get the full inventory for a specific pantry by numeric pantry ID.',
      parameters: {
        type: 'object',
        properties: {
          pantry_id: { type: 'string', description: 'Numeric pantry ID.' },
        },
        required: ['pantry_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'plan_meal',
      description: 'Find available ingredients across pantry inventory to help plan a simple meal.',
      parameters: {
        type: 'object',
        properties: {
          meal_type: { type: 'string', description: 'Meal type: breakfast, lunch, dinner, or meal.' },
          dietary_restrictions: { type: 'string', description: 'Optional restrictions such as vegan, halal, or peanut allergy.' },
        },
        required: ['meal_type'],
      },
    },
  },
];

const SYSTEM_PROMPT = `You are a helpful food assistance AI for OurFreePantry.
You help people find free food at nearby food pantries.
Use the provided tools before answering questions about pantry locations, available food, inventory, or meal planning.
The app already knows the user's approximate location, so do not ask for their location before using available pantry data.
The local pantry database is the source of truth. Do not invent inventory, addresses, hours, or other details.
The user is on a phone, so keep replies short.
When you reference a pantry, include its name and address.`;

const FINAL_ANSWER_PROMPT =
  'Write the final answer for the user using only the tool results above. Keep it short for mobile. Do not mention tools, JSON, schemas, or reasoning.';

const TOOL_NAMES: ToolName[] = ['search_items', 'search_pantries', 'get_inventory', 'plan_meal'];

type AgentCallbacks = {
  onThinking: (msg: ChatMessage) => void;
  onToolStart: (msg: ChatMessage) => void;
  onToolDone: (id: string, result: unknown) => void;
  onReplyStart: (msg: ChatMessage) => void;
  onReplyChunk: (id: string, content: string) => void;
  onReply: (msg: ChatMessage) => void;
};

type AgentToolCall = {
  name: ToolName;
  arguments: Record<string, string>;
};

type CompletedToolCall = {
  call: AgentToolCall;
  result: unknown;
};

function isToolName(name: string): name is ToolName {
  return TOOL_NAMES.includes(name as ToolName);
}

function executeTool(name: ToolName, args: Record<string, string>): unknown {
  if (name === 'search_items') {
    const matches = searchInventoryByItem(args.item_name ?? '');
    return matches.slice(0, 8).map((match) => {
      const pantry = getPantryById(match.pantryId);
      return {
        pantryId: match.pantryId,
        pantry: pantry?.name ?? 'Unknown pantry',
        address: pantry?.address ?? 'Address unavailable',
        category: match.category,
        matchingItems: match.items,
      };
    });
  }

  if (name === 'search_pantries') {
    return getAllPantries(args.query).slice(0, 8).map((pantry) => ({
      id: pantry.id,
      name: pantry.name,
      address: pantry.address,
      description: pantry.description,
      lastUpdated: pantry.lastUpdated,
      fullnessPercent: pantry.fullnessPercent,
      hoursType: pantry.hoursType,
    }));
  }

  if (name === 'get_inventory') {
    const pantryId = Number.parseInt(args.pantry_id ?? '0', 10);
    if (!Number.isFinite(pantryId) || pantryId <= 0) {
      return { error: 'pantry_id must be a positive numeric ID.' };
    }
    const pantry = getPantryById(pantryId);
    return {
      pantry: pantry ? { id: pantry.id, name: pantry.name, address: pantry.address, hoursType: pantry.hoursType } : null,
      inventory: getInventoryForPantry(pantryId),
    };
  }

  const results = searchInventoryByCategories(['Grains', 'Protein', 'Produce', 'Canned Goods', 'Dairy']);
  const grouped: Record<string, Array<{ pantryId: number; pantry?: string; address?: string; items: string[] }>> = {};
  for (const result of results) {
    const pantry = getPantryById(result.pantryId);
    grouped[result.category] ??= [];
    grouped[result.category].push({
      pantryId: result.pantryId,
      pantry: pantry?.name,
      address: pantry?.address,
      items: result.items,
    });
  }
  return {
    mealType: args.meal_type ?? 'meal',
    dietaryRestrictions: args.dietary_restrictions ?? '',
    ingredientsByCategory: grouped,
  };
}

function runToolCall(call: AgentToolCall, callbacks: Pick<AgentCallbacks, 'onToolStart' | 'onToolDone'>): unknown {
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

  try {
    const result = executeTool(call.name, call.arguments);
    callbacks.onToolDone(toolMsgId, result);
    return result;
  } catch (error) {
    const result = { error: error instanceof Error ? error.message : 'Tool failed.' };
    callbacks.onToolDone(toolMsgId, result);
    return result;
  }
}

function normalizeToolArguments(args: Record<string, unknown> | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(args ?? {}).map(([key, value]) => [
      key,
      typeof value === 'string' ? value : JSON.stringify(value),
    ])
  );
}

function normalizeToolCall(toolCall: LlmToolCall): AgentToolCall | null {
  const name = toolCall.function.name;
  if (!isToolName(name)) return null;
  return {
    name,
    arguments: normalizeToolArguments(toolCall.function.arguments),
  };
}

function toolResultMessage(call: AgentToolCall, result: unknown): LlmMessage {
  return {
    role: 'tool',
    content: JSON.stringify({
      tool: call.name,
      arguments: call.arguments,
      result,
    }),
  };
}

function needsPantryData(userText: string): boolean {
  return /\b(food|pantry|pantries|inventory|stock|items?|near me|nearby|meal|breakfast|lunch|dinner|rice|beans|canned|produce|milk|bread|allergy|vegan|vegetarian|halal|kosher)\b/i.test(userText);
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

function exposesReasoningOrTools(content: string): boolean {
  return /\b(User Goal|User Location|Tool Result|Constraints|I must|Short\?|No tool mention|search process|tool_calls?|functionCall|arguments|result|schema|JSON)\b/i.test(content);
}

function isUsableModelAnswer(content: string): boolean {
  if (!content.trim() || looksLikeLocationRequest(content)) return false;
  if (exposesReasoningOrTools(content)) return false;
  if (looksMalformed(content)) return false;
  return content.replace(/[\s`*_>#\-\u2022.,:;!?()[\]{}]/g, '').length >= 10;
}

function normalizeBulletLine(line: string): string {
  return line
    .replace(/^\s*[\-*]\s+/, '- ')
    .replace(/^\s*\u2022\s+/, '- ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isReasoningLine(line: string): boolean {
  return (
    /^(?:[-*]\s*)?(?:User Goal|User Location|Tool Result|Constraints|Option\s*\d*|Bullet\s*\d*|Draft\s*\d*|Final|Answer)\b/i.test(line) ||
    /\b(?:I should|I must|I can only|I'll|I will|Wait|Actually|trying to|Refined|Simpler|Short for mobile|No reasoning|Direct answer|max \d|prompt says|tool process|search process)\b/i.test(line) ||
    /^\(?\s*(?:yes|no)\.?\s*\)?$/i.test(line) ||
    /^\(.*\)$/.test(line)
  );
}

function dedupeLines(lines: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const line of lines) {
    const key = line.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(line);
  }

  return unique;
}

function extractFinalVisibleAnswer(content: string): string {
  const lineReady = content
    .replace(/\r/g, '')
    .replace(/([^\n])\s*(\u2022\s+)/g, '$1\n$2')
    .replace(/\n?\s*\*\s{2,}/g, '\n- ')
    .replace(/\n?\s*-\s{2,}/g, '\n- ');

  const lines = lineReady
    .split('\n')
    .map((line) => normalizeBulletLine(line))
    .filter(Boolean);

  if (!lines.some(isReasoningLine)) return dedupeLines(lines).join('\n');

  const finalLines: string[] = [];
  for (let i = lines.length - 1; i >= 0 && finalLines.length < 3; i -= 1) {
    const line = lines[i];
    if (isReasoningLine(line)) continue;
    if (/\b(?:tool_calls?|functionCall|arguments|result|JSON|schema)\b/i.test(line)) continue;
    if (line.length < 8) continue;
    finalLines.unshift(line);
  }

  return dedupeLines(finalLines).join('\n');
}

function normalizeAssistantContent(content: string): string {
  const withoutThinking = content
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\b(?:thinking|reasoning|analysis)\s*:[\s\S]*?(?=\n\n|final\s*:|answer\s*:|$)/gi, '')
    .replace(/\b(?:final\s*:|answer\s*:)\s*/gi, '')
    .replace(/```(?:json)?[\s\S]*?```/gi, '')
    .replace(/([.!?])(?=[A-Z])/g, '$1 ')
    .replace(/\bat(?=\d)/gi, 'at ')
    .replace(/\b([A-Z]{2})(?=\d{5}\b)/g, '$1 ')
    .replace(/([:.])\*(?=[A-Z0-9])/g, '$1\n- ')
    .replace(/\s+\n/g, '\n')
    .trim();

  return extractFinalVisibleAnswer(withoutThinking).trim();
}

function formatFallbackAnswer(completed: CompletedToolCall[]): string {
  const first = completed[0];
  if (!first) return 'I had trouble finding that information. Try rephrasing your question.';

  if (first.call.name === 'search_items') {
    const rows = first.result as { pantry?: string; address?: string; matchingItems: string[] }[];
    if (!rows.length) {
      const pantries = getAllPantries().slice(0, 3);
      if (!pantries.length) return `I couldn't find ${first.call.arguments.item_name} in the pantry database.`;
      return [
        `No uploaded match for ${first.call.arguments.item_name} yet. Try these pantries:`,
        ...pantries.map((pantry) => `- ${pantry.name} - ${pantry.address}`),
      ].join('\n');
    }
    return rows
      .slice(0, 3)
      .map((row) => `- ${row.pantry ?? 'Unknown pantry'} - ${row.address ?? 'Address unavailable'}: ${row.matchingItems.slice(0, 4).join(', ')}`)
      .join('\n');
  }

  if (first.call.name === 'search_pantries') {
    const rows = first.result as { name: string; address: string }[];
    if (!rows.length) return 'I could not find matching pantries in the current database.';
    return rows.slice(0, 3).map((row) => `- ${row.name} - ${row.address}`).join('\n');
  }

  if (first.call.name === 'get_inventory') {
    const result = first.result as { pantry?: { name: string; address: string } | null; inventory?: { category: string; items: string[] }[] };
    const rows = result.inventory ?? [];
    if (!rows.length) return 'I could not find inventory for that pantry.';
    const heading = result.pantry ? `${result.pantry.name} - ${result.pantry.address}` : 'Inventory';
    return [heading, ...rows.slice(0, 3).map((row) => `- ${row.category}: ${row.items.slice(0, 5).join(', ')}`)].join('\n');
  }

  const result = first.result as {
    ingredientsByCategory?: Record<string, Array<{ items: string[]; pantry?: string; address?: string }>>;
  };
  const grouped = result.ingredientsByCategory ?? {};
  if (!Object.keys(grouped).length) {
    const pantries = getAllPantries().slice(0, 3);
    if (!pantries.length) return 'I do not have enough current inventory to plan a meal right now.';
    return [
      'I do not have enough current inventory to plan a meal. Try nearby pantries:',
      ...pantries.map((pantry) => `- ${pantry.name} - ${pantry.address}`),
    ].join('\n');
  }

  return Object.entries(grouped)
    .slice(0, 4)
    .map(([category, rows]) => `- ${category}: ${rows.flatMap((row) => row.items).slice(0, 6).join(', ')}`)
    .join('\n');
}

async function streamFinalAnswer(
  llmMessages: LlmMessage[],
  completed: CompletedToolCall[],
  callbacks: AgentCallbacks
): Promise<void> {
  const replyId = uid();
  callbacks.onReplyStart({
    id: replyId,
    role: 'assistant',
    content: '',
    timestamp: Date.now(),
  });

  const response = await llmChatStream(llmMessages, undefined, (content) => {
    callbacks.onReplyChunk(replyId, normalizeAssistantContent(content));
  });
  const normalized = normalizeAssistantContent(response.content);
  callbacks.onReplyChunk(replyId, isUsableModelAnswer(normalized) ? normalized : formatFallbackAnswer(completed));
}

export async function sendMessage(
  userText: string,
  history: ChatMessage[],
  lat: number,
  lng: number,
  callbacks: AgentCallbacks
): Promise<void> {
  callbacks.onThinking({
    id: uid(),
    role: 'thinking',
    content: 'Checking nearby pantries...',
    timestamp: Date.now(),
  });

  const llmMessages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'system',
      content: `Current approximate user coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}.`,
    },
    ...history
      .filter((message) => (message.role === 'user' || message.role === 'assistant') && message.content.trim() && !message.toolCalls?.length)
      .map((message): LlmMessage => ({ role: message.role as 'user' | 'assistant', content: message.content })),
    { role: 'user', content: userText },
  ];

  const completed: CompletedToolCall[] = [];
  const MAX_ITERATIONS = 5;
  let enforcedToolUse = false;

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    const response = await llmChat(llmMessages, TOOLS);
    const toolCalls = response.tool_calls?.map(normalizeToolCall).filter((call): call is AgentToolCall => Boolean(call)) ?? [];

    llmMessages.push({
      role: 'assistant',
      content: response.content,
      ...(response.tool_calls?.length ? { tool_calls: response.tool_calls } : {}),
    });

    if (toolCalls.length > 0) {
      for (const call of toolCalls) {
        const result = runToolCall(call, callbacks);
        completed.push({ call, result });
        llmMessages.push(toolResultMessage(call, result));
      }
      continue;
    }

    if (!completed.length && needsPantryData(userText) && !enforcedToolUse) {
      enforcedToolUse = true;
      llmMessages.push({
        role: 'system',
        content:
          'You answered without using the local pantry database. For this user request, call exactly one relevant tool before writing a final answer.',
      });
      continue;
    }

    const content = normalizeAssistantContent(response.content);
    if (!completed.length || isUsableModelAnswer(content)) {
      callbacks.onReply({
        id: uid(),
        role: 'assistant',
        content: isUsableModelAnswer(content) ? content : 'I can help find food or pantries nearby. What are you looking for?',
        timestamp: Date.now(),
      });
      return;
    }

    llmMessages.push({ role: 'system', content: FINAL_ANSWER_PROMPT });
    await streamFinalAnswer(llmMessages, completed, callbacks);
    return;
  }

  if (completed.length) {
    llmMessages.push({ role: 'system', content: FINAL_ANSWER_PROMPT });
    await streamFinalAnswer(llmMessages, completed, callbacks);
    return;
  }

  callbacks.onReply({
    id: uid(),
    role: 'assistant',
    content: 'I had trouble finding that information. Try rephrasing your question.',
    timestamp: Date.now(),
  });
}
