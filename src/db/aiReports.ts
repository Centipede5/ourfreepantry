import { addDoc, collection } from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import type { ChatMessage } from '../types/chat';
import { currentWriterUid } from './writePolicy';
import { buildAiReportPayload, type AiReportPayload } from './aiReportsCore';

export { buildAiReportPayload, type AiReportPayload } from './aiReportsCore';

export async function submitAiReport(
  message: Pick<ChatMessage, 'id' | 'content'>,
  conversation: Array<Pick<ChatMessage, 'role' | 'content'>>
): Promise<void> {
  const reporterUid = currentWriterUid();
  await addDoc(
    collection(getFirebaseDb(), 'aiReports'),
    buildAiReportPayload(message, conversation, reporterUid)
  );
}
