import type { ChatMessage } from '../types/chat';

const MAX_EXCERPT_LENGTH = 1200;

export interface AiReportPayload {
  messageId: string;
  conversationExcerpt: string;
  reporterUid: string | null;
  reporterType: 'authenticated' | 'guest';
  createdAt: string;
  status: 'new';
  sourceScreen: 'chat';
}

export function buildAiReportPayload(
  message: Pick<ChatMessage, 'id' | 'content'>,
  conversation: Array<Pick<ChatMessage, 'role' | 'content'>>,
  reporterUid: string | null,
  createdAt = new Date().toISOString()
): AiReportPayload {
  const excerpt = conversation
    .slice(-8)
    .map((row) => `${row.role}: ${row.content}`)
    .join('\n\n')
    .slice(0, MAX_EXCERPT_LENGTH);

  return {
    messageId: message.id,
    conversationExcerpt: excerpt || `assistant: ${message.content.slice(0, MAX_EXCERPT_LENGTH)}`,
    reporterUid,
    reporterType: reporterUid ? 'authenticated' : 'guest',
    createdAt,
    status: 'new',
    sourceScreen: 'chat',
  };
}

