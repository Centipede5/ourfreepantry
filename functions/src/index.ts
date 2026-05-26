import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';

initializeApp();

const RESEND_API_KEY = defineSecret('RESEND_API_KEY');
const REPORT_EMAIL_TO = defineString('REPORT_EMAIL_TO');
const REPORT_EMAIL_FROM = defineString('REPORT_EMAIL_FROM');
const REPORT_FIRESTORE_DATABASE_ID = 'our-free-pantry-database';
const EMAIL_DEDUPE_WINDOW_MS = 60 * 60 * 1000;

interface ImageReport {
  pantryId?: string;
  pantryName?: string;
  pantryAddress?: string;
  photoId?: string;
  photoStoragePath?: string;
  photoDownloadUrl?: string;
  photoCreatedAt?: string | null;
  photoAnalysisMode?: string | null;
  reporterUid?: string | null;
  reporterType?: 'authenticated' | 'guest';
  status?: 'new';
  createdAt?: string;
  sourceScreen?: string;
}

interface AiReport {
  messageId?: string;
  conversationExcerpt?: string;
  reporterUid?: string | null;
  reporterType?: 'authenticated' | 'guest';
  createdAt?: string;
  status?: 'new';
  sourceScreen?: string;
}

function requiredString(value: unknown, fallback = 'Unavailable'): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function dedupeDocId(storagePath: string): string {
  return createHash('sha256').update(storagePath).digest('hex');
}

function firebaseConsoleUrl(projectId: string, databaseId: string, reportId: string): string {
  const encodedPath = encodeURIComponent(`imageReports/${reportId}`);
  const encodedDatabase = encodeURIComponent(databaseId);
  return `https://console.firebase.google.com/project/${projectId}/firestore/databases/${encodedDatabase}/data/~2F${encodedPath}`;
}

function reportEmailHtml(reportId: string, report: RequiredReportFields, consoleUrl: string): string {
  const rows: Array<[string, string]> = [
    ['Report ID', reportId],
    ['Pantry ID', report.pantryId],
    ['Pantry name', report.pantryName],
    ['Pantry address', report.pantryAddress],
    ['Photo ID', report.photoId],
    ['Photo storage path', report.photoStoragePath],
    ['Photo created at', report.photoCreatedAt ?? 'Unavailable'],
    ['Photo analysis mode', report.photoAnalysisMode ?? 'Unavailable'],
    ['Reporter type', report.reporterType],
    ['Reporter UID', report.reporterUid ?? 'Guest'],
    ['Report created at', report.createdAt],
    ['Source screen', report.sourceScreen],
  ];

  return `
    <h2>Inappropriate pantry photo report</h2>
    <p>A user reported a pantry photo for review.</p>
    <p><a href="${report.photoDownloadUrl}">Open reported image</a></p>
    <p><a href="${consoleUrl}">Open report in Firebase Console</a></p>
    <table cellpadding="6" cellspacing="0" border="1" style="border-collapse: collapse;">
      ${rows
        .map(([label, value]) => `<tr><th align="left">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`)
        .join('')}
    </table>
  `;
}

function reportEmailText(reportId: string, report: RequiredReportFields, consoleUrl: string): string {
  return [
    'Inappropriate pantry photo report',
    '',
    'A user reported a pantry photo for review.',
    '',
    `Report ID: ${reportId}`,
    `Pantry ID: ${report.pantryId}`,
    `Pantry name: ${report.pantryName}`,
    `Pantry address: ${report.pantryAddress}`,
    `Photo ID: ${report.photoId}`,
    `Photo storage path: ${report.photoStoragePath}`,
    `Photo URL: ${report.photoDownloadUrl}`,
    `Photo created at: ${report.photoCreatedAt ?? 'Unavailable'}`,
    `Photo analysis mode: ${report.photoAnalysisMode ?? 'Unavailable'}`,
    `Reporter type: ${report.reporterType}`,
    `Reporter UID: ${report.reporterUid ?? 'Guest'}`,
    `Report created at: ${report.createdAt}`,
    `Source screen: ${report.sourceScreen}`,
    `Firebase Console: ${consoleUrl}`,
  ].join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

interface RequiredReportFields {
  pantryId: string;
  pantryName: string;
  pantryAddress: string;
  photoId: string;
  photoStoragePath: string;
  photoDownloadUrl: string;
  photoCreatedAt: string | null;
  photoAnalysisMode: string | null;
  reporterUid: string | null;
  reporterType: 'authenticated' | 'guest';
  createdAt: string;
  sourceScreen: string;
}

function normalizeReport(data: ImageReport): RequiredReportFields {
  return {
    pantryId: requiredString(data.pantryId),
    pantryName: requiredString(data.pantryName),
    pantryAddress: requiredString(data.pantryAddress),
    photoId: requiredString(data.photoId),
    photoStoragePath: requiredString(data.photoStoragePath),
    photoDownloadUrl: requiredString(data.photoDownloadUrl),
    photoCreatedAt: data.photoCreatedAt ?? null,
    photoAnalysisMode: data.photoAnalysisMode ?? null,
    reporterUid: data.reporterUid ?? null,
    reporterType: data.reporterType === 'authenticated' ? 'authenticated' : 'guest',
    createdAt: requiredString(data.createdAt, new Date().toISOString()),
    sourceScreen: requiredString(data.sourceScreen, 'unknown'),
  };
}

async function shouldSendEmail(db: Firestore, reportId: string, storagePath: string): Promise<boolean> {
  const dedupeRef = db.collection('imageReportEmailDedupe').doc(dedupeDocId(storagePath));
  const now = Timestamp.now();
  const cutoffMs = now.toMillis() - EMAIL_DEDUPE_WINDOW_MS;

  return db.runTransaction(async (transaction) => {
    const current = await transaction.get(dedupeRef);
    const lastEmailedAt = current.get('lastEmailedAt') as Timestamp | undefined;
    if (lastEmailedAt && lastEmailedAt.toMillis() > cutoffMs) {
      return false;
    }

    transaction.set(
      dedupeRef,
      {
        photoStoragePath: storagePath,
        lastEmailedAt: now,
        lastReportId: reportId,
        updatedAt: now,
      },
      { merge: true }
    );
    return true;
  });
}

async function sendReportEmail(reportId: string, report: RequiredReportFields): Promise<void> {
  const to = REPORT_EMAIL_TO.value();
  const from = REPORT_EMAIL_FROM.value();
  const apiKey = RESEND_API_KEY.value();
  const projectId = process.env.GCLOUD_PROJECT ?? process.env.GCP_PROJECT ?? 'ourfreepantry';
  const databaseId = REPORT_FIRESTORE_DATABASE_ID;
  const consoleUrl = firebaseConsoleUrl(projectId, databaseId, reportId);

  if (!to || !from) {
    throw new Error('REPORT_EMAIL_TO and REPORT_EMAIL_FROM must be configured.');
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `Image report: ${report.pantryName}`,
      html: reportEmailHtml(reportId, report, consoleUrl),
      text: reportEmailText(reportId, report, consoleUrl),
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend email failed with ${response.status}: ${body}`);
  }
}

function normalizeAiReport(data: AiReport): RequiredAiReportFields {
  return {
    messageId: requiredString(data.messageId),
    conversationExcerpt: requiredString(data.conversationExcerpt),
    reporterUid: data.reporterUid ?? null,
    reporterType: data.reporterType === 'authenticated' ? 'authenticated' : 'guest',
    createdAt: requiredString(data.createdAt, new Date().toISOString()),
    sourceScreen: requiredString(data.sourceScreen, 'chat'),
  };
}

interface RequiredAiReportFields {
  messageId: string;
  conversationExcerpt: string;
  reporterUid: string | null;
  reporterType: 'authenticated' | 'guest';
  createdAt: string;
  sourceScreen: string;
}

async function sendAiReportEmail(reportId: string, report: RequiredAiReportFields): Promise<void> {
  const to = REPORT_EMAIL_TO.value();
  const from = REPORT_EMAIL_FROM.value();
  const apiKey = RESEND_API_KEY.value();
  const projectId = process.env.GCLOUD_PROJECT ?? process.env.GCP_PROJECT ?? 'ourfreepantry';
  const databaseId = REPORT_FIRESTORE_DATABASE_ID;
  const encodedPath = encodeURIComponent(`aiReports/${reportId}`);
  const encodedDatabase = encodeURIComponent(databaseId);
  const consoleUrl = `https://console.firebase.google.com/project/${projectId}/firestore/databases/${encodedDatabase}/data/~2F${encodedPath}`;

  if (!to || !from) {
    throw new Error('REPORT_EMAIL_TO and REPORT_EMAIL_FROM must be configured.');
  }

  const text = [
    'AI response report',
    '',
    `Report ID: ${reportId}`,
    `Message ID: ${report.messageId}`,
    `Reporter type: ${report.reporterType}`,
    `Reporter UID: ${report.reporterUid ?? 'Guest'}`,
    `Created at: ${report.createdAt}`,
    `Source screen: ${report.sourceScreen}`,
    '',
    report.conversationExcerpt,
    '',
    `Firebase Console: ${consoleUrl}`,
  ].join('\n');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'AI response report',
      html: `<h2>AI response report</h2><p><a href="${consoleUrl}">Open report in Firebase Console</a></p><pre>${escapeHtml(report.conversationExcerpt)}</pre>`,
      text,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend email failed with ${response.status}: ${body}`);
  }
}

export const emailImageReport = onDocumentCreated(
  {
    document: 'imageReports/{reportId}',
    database: REPORT_FIRESTORE_DATABASE_ID,
    secrets: [RESEND_API_KEY],
  },
  async (event) => {
    const reportId = event.params.reportId;
    const snapshot = event.data;
    if (!snapshot) return;

    const reportRef = snapshot.ref;
    const db = reportRef.firestore;
    const report = normalizeReport(snapshot.data() as ImageReport);

    try {
      const sendEmail = await shouldSendEmail(db, reportId, report.photoStoragePath);
      if (!sendEmail) {
        await reportRef.update({
          emailStatus: 'suppressed',
          emailSuppressedReason: 'duplicate_photo_within_1h',
          emailSuppressedAt: FieldValue.serverTimestamp(),
        });
        return;
      }

      await sendReportEmail(reportId, report);
      await reportRef.update({
        emailStatus: 'sent',
        emailedAt: FieldValue.serverTimestamp(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to email image report', { reportId, errorMessage: message });
      await reportRef.update({
        emailStatus: 'failed',
        emailFailedAt: FieldValue.serverTimestamp(),
        emailFailureMessage: message.slice(0, 500),
      });
    }
  }
);

export const emailAiReport = onDocumentCreated(
  {
    document: 'aiReports/{reportId}',
    database: REPORT_FIRESTORE_DATABASE_ID,
    secrets: [RESEND_API_KEY],
  },
  async (event) => {
    const reportId = event.params.reportId;
    const snapshot = event.data;
    if (!snapshot) return;

    const reportRef = snapshot.ref;
    const report = normalizeAiReport(snapshot.data() as AiReport);

    try {
      await sendAiReportEmail(reportId, report);
      await reportRef.update({
        emailStatus: 'sent',
        emailedAt: FieldValue.serverTimestamp(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to email AI report', { reportId, errorMessage: message });
      await reportRef.update({
        emailStatus: 'failed',
        emailFailedAt: FieldValue.serverTimestamp(),
        emailFailureMessage: message.slice(0, 500),
      });
    }
  }
);
