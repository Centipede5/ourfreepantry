import type { ChatMessage, ToolCall, ToolName } from '../types/chat';
import { getAllPantries, getPantriesNear, getPantryById } from '../db/pantries';
import { getInventoryForPantry, searchInventoryByItem } from '../db/inventory';
import { llmChat, llmChatStream } from './llmClient';
import type { LlmMessage, LlmTool, LlmToolCall } from './llmClient';
import type { Pantry } from '../types/pantry';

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
      description: 'Get the full inventory for a specific pantry by pantry document ID.',
      parameters: {
        type: 'object',
        properties: {
          pantry_id: { type: 'string', description: 'Pantry document ID.' },
        },
        required: ['pantry_id'],
      },
    },
  },
];

const TOOL_CALLS_ENABLED = false;

const SYSTEM_PROMPT = `You are a helpful food assistance AI for OurFreePantry.
You help people find free food at nearby food pantries.
Prefer answering from the nearest pantry context already provided in the conversation.
***DO NOT CALL TOOLS UNLESS YOU HAVE A GOOD REASON.*** Only call a tool if the user asks for something that cannot be answered from existing context, as tool calls are slow and may return incomplete or outdated information. If you do call a tool, call only one tool per user message, and use the most relevant tool for the user's request.
The app already knows the user's approximate location, so do not ask for their location before using available pantry data.
The local pantry database is the source of truth. Do not invent inventory, addresses, hours, or other details.
The user is on a phone, so keep replies concise.
When you reference a pantry, include its name, distance, and address.`;

const FINAL_ANSWER_PROMPT =
  'Write the final answer for the user using only the tool results above. Keep it short for mobile. Do not mention tools, JSON, schemas, or reasoning.';

const TOOL_NAMES: ToolName[] = ['search_items', 'search_pantries', 'get_inventory'];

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

type UserLocation = {
  lat: number;
  lng: number;
};

type PantryToolResult = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  lastUpdated: string;
  fullnessPercent: number;
  hoursType: Pantry['hoursType'];
  distanceKm: number;
  distanceMiles: number;
  inventory: Array<{
    category: string;
    items: string[];
    capturedAt: string;
  }>;
};

type CompletedToolCall = {
  call: AgentToolCall;
  result: unknown;
};

function isToolName(name: string): name is ToolName {
  return TOOL_NAMES.includes(name as ToolName);
}

function roundDistance(value: number): number {
  return Math.round(value * 100) / 100;
}

function getDistanceKm(pantry: Pick<Pantry, 'lat' | 'lng'>, userLocation: UserLocation): number {
  const radiusKm = 6371;
  const dLat = ((pantry.lat - userLocation.lat) * Math.PI) / 180;
  const dLng = ((pantry.lng - userLocation.lng) * Math.PI) / 180;
  const fromLat = (userLocation.lat * Math.PI) / 180;
  const toLat = (pantry.lat * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(fromLat) * Math.cos(toLat) * Math.sin(dLng / 2) ** 2;
  return radiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sortPantriesByDistance(pantries: Pantry[], userLocation: UserLocation): Pantry[] {
  return [...pantries].sort((a, b) => getDistanceKm(a, userLocation) - getDistanceKm(b, userLocation));
}

async function pantryToolResult(pantry: Pantry, userLocation: UserLocation): Promise<PantryToolResult> {
  const distanceKm = getDistanceKm(pantry, userLocation);
  return {
    id: pantry.id,
    name: pantry.name,
    address: pantry.address,
    lat: pantry.lat,
    lng: pantry.lng,
    description: pantry.description,
    lastUpdated: pantry.lastUpdated,
    fullnessPercent: pantry.fullnessPercent,
    hoursType: pantry.hoursType,
    distanceKm: roundDistance(distanceKm),
    distanceMiles: roundDistance(distanceKm * 0.621371),
    inventory: (await getInventoryForPantry(pantry.id)).map((category) => ({
      category: category.category,
      items: category.items,
      capturedAt: category.capturedAt,
    })),
  };
}

async function nearestPantryContext(userLocation: UserLocation): Promise<PantryToolResult[]> {
  const pantries = await getPantriesNear(userLocation.lat, userLocation.lng, 50, 4, { minResults: 4 });
  return Promise.all(
    sortPantriesByDistance(pantries, userLocation)
      .slice(0, 4)
      .map((pantry) => pantryToolResult(pantry, userLocation))
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timeout = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function executeTool(name: ToolName, args: Record<string, string>, userLocation: UserLocation): Promise<unknown> {
  if (name === 'search_items') {
    const matches = await searchInventoryByItem(args.item_name ?? '');
    const matchedByPantry = new Map<string, Array<{ category: string; items: string[] }>>();
    for (const match of matches) {
      const pantryMatches = matchedByPantry.get(match.pantryId) ?? [];
      pantryMatches.push({ category: match.category, items: match.items });
      matchedByPantry.set(match.pantryId, pantryMatches);
    }

    const pantries = (await Promise.all(
      [...matchedByPantry.keys()]
        .map((pantryId) => getPantryById(pantryId))
    ))
      .filter((pantry): pantry is Pantry => Boolean(pantry));

    return Promise.all(sortPantriesByDistance(pantries, userLocation).slice(0, 8).map(async (pantry) => {
      const matchingInventory = matchedByPantry.get(pantry.id) ?? [];
      return {
        ...(await pantryToolResult(pantry, userLocation)),
        pantryId: pantry.id,
        pantry: pantry.name,
        matchingInventory,
        matchingItems: matchingInventory.flatMap((match) => match.items),
      };
    }));
  }

  if (name === 'search_pantries') {
    const pantries = await getAllPantries(args.query);
    return Promise.all(
      sortPantriesByDistance(pantries, userLocation)
        .slice(0, 8)
        .map((pantry) => pantryToolResult(pantry, userLocation))
    );
  }

  if (name === 'get_inventory') {
    const pantryId = String(args.pantry_id ?? '').trim();
    if (!pantryId) {
      return { error: 'pantry_id is required.' };
    }
    const pantry = await getPantryById(pantryId);
    const pantryResult = pantry ? await pantryToolResult(pantry, userLocation) : null;
    return {
      pantry: pantryResult,
      inventory: pantryResult?.inventory ?? [],
    };
  }
}

async function runToolCall(
  call: AgentToolCall,
  userLocation: UserLocation,
  callbacks: Pick<AgentCallbacks, 'onToolStart' | 'onToolDone'>
): Promise<unknown> {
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
    const result = await executeTool(call.name, call.arguments, userLocation);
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

async function formatFallbackAnswer(completed: CompletedToolCall[]): Promise<string> {
  const first = completed[0];
  if (!first) return 'I had trouble finding that information. Try rephrasing your question.';

  function distanceLabel(row: { distanceMiles?: number; distanceKm?: number }): string {
    if (typeof row.distanceMiles === 'number') return `${row.distanceMiles} mi`;
    if (typeof row.distanceKm === 'number') return `${row.distanceKm} km`;
    return '';
  }

  if (first.call.name === 'search_items') {
    const rows = first.result as { pantry?: string; address?: string; distanceMiles?: number; distanceKm?: number; matchingItems: string[] }[];
    if (!rows.length) {
      const pantries = (await getAllPantries()).slice(0, 3);
      if (!pantries.length) return `I couldn't find ${first.call.arguments.item_name} in the pantry database.`;
      return [
        `No uploaded match for ${first.call.arguments.item_name} yet. Try these pantries:`,
        ...pantries.map((pantry) => `- ${pantry.name} - ${pantry.address}`),
      ].join('\n');
    }
    return rows
      .slice(0, 3)
      .map((row) => {
        const distance = distanceLabel(row);
        return `- ${row.pantry ?? 'Unknown pantry'}${distance ? ` (${distance})` : ''} - ${row.address ?? 'Address unavailable'}: ${row.matchingItems.slice(0, 4).join(', ')}`;
      })
      .join('\n');
  }

  if (first.call.name === 'search_pantries') {
    const rows = first.result as { name: string; address: string; distanceMiles?: number; distanceKm?: number }[];
    if (!rows.length) return 'I could not find matching pantries in the current database.';
      return rows.slice(0, 3).map((row) => {
      const distance = distanceLabel(row);
      return `- ${row.name}${distance ? ` (${distance})` : ''} - ${row.address}`;
    }).join('\n');
  }

  if (first.call.name === 'get_inventory') {
    const result = first.result as { pantry?: { name: string; address: string; distanceMiles?: number; distanceKm?: number } | null; inventory?: { category: string; items: string[] }[] };
    const rows = result.inventory ?? [];
    if (!rows.length) return 'I could not find inventory for that pantry.';
    const distance = result.pantry ? distanceLabel(result.pantry) : '';
    const heading = result.pantry ? `${result.pantry.name}${distance ? ` (${distance})` : ''} - ${result.pantry.address}` : 'Inventory';
      return [heading, ...rows.slice(0, 3).map((row) => `- ${row.category}: ${row.items.slice(0, 5).join(', ')}`)].join('\n');
  }

  return 'I had trouble finding that information. Try rephrasing your question.';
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
  callbacks.onReplyChunk(replyId, isUsableModelAnswer(normalized) ? normalized : await formatFallbackAnswer(completed));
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

  const userLocation = { lat, lng };
  const nearestPantries = needsPantryData(userText)
    ? await withTimeout(nearestPantryContext(userLocation), 8000, [])
    : [];
  const llmMessages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'system',
      content: `Current approximate user coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}.`,
    },
    {
      role: 'system',
      content: `Nearest pantry context, sorted nearest first. These are the four nearest pantries to the user and include distance plus full inventory. Use this context before deciding whether a tool call is needed: ${JSON.stringify(nearestPantries)}`,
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
    const response = await llmChat(llmMessages, TOOL_CALLS_ENABLED ? TOOLS : undefined);
    const toolCalls = response.tool_calls?.map(normalizeToolCall).filter((call): call is AgentToolCall => Boolean(call)) ?? [];

    llmMessages.push({
      role: 'assistant',
      content: response.content,
      ...(response.tool_calls?.length ? { tool_calls: response.tool_calls } : {}),
    });

    if (TOOL_CALLS_ENABLED && toolCalls.length > 0) {
      for (const call of toolCalls) {
        const result = await runToolCall(call, userLocation, callbacks);
        completed.push({ call, result });
        llmMessages.push(toolResultMessage(call, result));
      }
      continue;
    }

    if (TOOL_CALLS_ENABLED && !completed.length && needsPantryData(userText) && !enforcedToolUse) {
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
