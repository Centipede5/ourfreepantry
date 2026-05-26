#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { geohashForLocation } from 'geofire-common';

const BATCH_SIZE = 450;
const PANTRY_PHOTO_MODES = new Set(['inventory', 'completion', 'pantry']);

function parseArgs(argv) {
  const args = { commit: false, limit: null };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--commit') {
      args.commit = true;
    } else if (arg === '--dry-run') {
      args.commit = false;
    } else if (arg === '--limit') {
      const value = Number(argv[++i]);
      args.limit = Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
    } else if (arg.startsWith('--limit=')) {
      const value = Number(arg.slice('--limit='.length));
      args.limit = Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return args;
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex < 1) continue;

    const key = trimmed.slice(0, equalsIndex).trim();
    let value = trimmed.slice(equalsIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] ??= value;
  }
}

function loadLocalEnv() {
  loadEnvFile(path.resolve('.env.local'));
  loadEnvFile(path.resolve('.env'));
}

function serviceAccountCredential() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) return applicationDefault();

  const json = raw.startsWith('{')
    ? raw
    : Buffer.from(raw, 'base64').toString('utf8');
  return cert(JSON.parse(json));
}

function initAdmin() {
  if (getApps().length > 0) return;
  initializeApp({
    credential: serviceAccountCredential(),
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  });
}

function buildSearchKeywordsFromText(text) {
  return [
    ...new Set(
      String(text ?? '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .map((word) => word.trim())
        .filter((word) => word.length >= 2)
    ),
  ];
}

function buildPantrySearchKeywords(data) {
  return buildSearchKeywordsFromText(`${data.name ?? ''} ${data.address ?? ''} ${data.description ?? ''}`);
}

function buildInventorySummary(rows) {
  const categories = [
    ...new Set(rows.map((row) => String(row.category ?? '').trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));
  const itemText = rows.flatMap((row) => (Array.isArray(row.items) ? row.items : [])).join(' ');

  return {
    inventoryCategories: categories,
    inventoryPreview: categories.slice(0, 3),
    inventoryKeywords: buildSearchKeywordsFromText(`${categories.join(' ')} ${itemText}`),
  };
}

function pantryGeohash(data) {
  const lat = Number(data.lat);
  const lng = Number(data.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? geohashForLocation([lat, lng]) : null;
}

async function readInventoryRows(pantryRef) {
  const snapshot = await pantryRef.collection('inventory').orderBy('category').get();
  return snapshot.docs.map((row) => {
    const data = row.data();
    return {
      category: data.category,
      items: Array.isArray(data.items) ? data.items : [],
    };
  });
}

async function readLatestPhoto(pantryRef) {
  const snapshot = await pantryRef.collection('photos').orderBy('createdAt', 'desc').limit(10).get();
  const row = snapshot.docs.find((photoDoc) => {
    const data = photoDoc.data();
    return data.downloadUrl && data.analysisMode && PANTRY_PHOTO_MODES.has(data.analysisMode);
  });
  if (!row) return null;

  const data = row.data();
  return {
    storagePath: data.storagePath ?? '',
    downloadUrl: data.downloadUrl ?? '',
    createdAt: data.createdAt ?? '',
    analysisMode: data.analysisMode ?? '',
  };
}

function summaryNeedsWrite(data, next) {
  return (
    JSON.stringify(data.searchKeywords ?? []) !== JSON.stringify(next.searchKeywords) ||
    JSON.stringify(data.inventoryCategories ?? []) !== JSON.stringify(next.inventoryCategories) ||
    JSON.stringify(data.inventoryPreview ?? []) !== JSON.stringify(next.inventoryPreview) ||
    JSON.stringify(data.inventoryKeywords ?? []) !== JSON.stringify(next.inventoryKeywords) ||
    JSON.stringify(data.latestPhoto ?? null) !== JSON.stringify(next.latestPhoto ?? null) ||
    (next.geohash !== undefined && data.geohash !== next.geohash)
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadLocalEnv();
  initAdmin();

  const databaseId = process.env.EXPO_PUBLIC_FIRESTORE_DATABASE_ID?.trim() || '(default)';
  const db = getFirestore(databaseId);
  const pantrySnap = await db.collection('pantries').get();
  const docs = args.limit ? pantrySnap.docs.slice(0, args.limit) : pantrySnap.docs;

  const report = {
    mode: args.commit ? 'commit' : 'dry-run',
    databaseId,
    scanned: docs.length,
    needsUpdate: 0,
    updated: 0,
  };

  let batch = db.batch();
  let batchCount = 0;

  async function commitBatch() {
    if (!batchCount) return;
    await batch.commit();
    report.updated += batchCount;
    batch = db.batch();
    batchCount = 0;
  }

  for (const pantryDoc of docs) {
    const data = pantryDoc.data();
    const inventoryRows = await readInventoryRows(pantryDoc.ref);
    const latestPhoto = await readLatestPhoto(pantryDoc.ref);
    const geohash = pantryGeohash(data);
    const next = {
      searchKeywords: buildPantrySearchKeywords(data),
      ...buildInventorySummary(inventoryRows),
      ...(geohash ? { geohash } : {}),
      ...(latestPhoto ? { latestPhoto } : { latestPhoto: FieldValue.delete() }),
    };

    if (!summaryNeedsWrite(data, { ...next, latestPhoto })) continue;
    report.needsUpdate += 1;

    if (!args.commit) continue;
    batch.update(pantryDoc.ref, next);
    batchCount += 1;
    if (batchCount >= BATCH_SIZE) await commitBatch();
  }

  if (args.commit) await commitBatch();
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
