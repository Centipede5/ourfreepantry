#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { initializeApp } from 'firebase/app';
import { collection, getDocs, getFirestore } from 'firebase/firestore';
import { geohashForLocation } from 'geofire-common';

const DEFAULT_JSON_PATH = 'pantries.json';
const SOURCE = 'pantries_json';
const DOCUMENT_ID_PREFIX = 'source_lfp_';
const COMMIT_CHUNK_SIZE = 450;
const DEFAULT_MANIFEST_DIR = 'import-manifests';

function parseArgs(argv) {
  const args = {
    commit: false,
    jsonPath: DEFAULT_JSON_PATH,
    limit: null,
    manifest: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--commit') {
      args.commit = true;
    } else if (arg === '--dry-run') {
      args.commit = false;
    } else if (arg === '--json') {
      args.jsonPath = argv[++i] ?? DEFAULT_JSON_PATH;
    } else if (arg.startsWith('--json=')) {
      args.jsonPath = arg.slice('--json='.length) || DEFAULT_JSON_PATH;
    } else if (arg === '--limit') {
      const value = Number(argv[++i]);
      args.limit = Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
    } else if (arg.startsWith('--limit=')) {
      const value = Number(arg.slice('--limit='.length));
      args.limit = Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
    } else if (arg === '--manifest') {
      args.manifest = argv[++i] ?? null;
    } else if (arg.startsWith('--manifest=')) {
      args.manifest = arg.slice('--manifest='.length) || null;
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

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment value: ${name}`);
  return value;
}

function firebaseConfig() {
  return {
    apiKey: requiredEnv('EXPO_PUBLIC_FIREBASE_API_KEY'),
    authDomain: requiredEnv('EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'),
    projectId: requiredEnv('EXPO_PUBLIC_FIREBASE_PROJECT_ID'),
    storageBucket: requiredEnv('EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: requiredEnv('EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID'),
    appId: requiredEnv('EXPO_PUBLIC_FIREBASE_APP_ID'),
  };
}

function normalizeText(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeForKey(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function roundCoord(value) {
  return Number(value).toFixed(6);
}

export function buildPantryDedupeKey(address, lat, lng) {
  return `${normalizeForKey(address)}|${roundCoord(lat)}|${roundCoord(lng)}`;
}

function buildSearchKeywords(input) {
  const text = `${input.name} ${input.address} ${input.description}`.toLowerCase();
  const words = text
    .split(/[^a-z0-9]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 2);
  return [...new Set(words)];
}

function inferPantryHoursType(input) {
  const text = `${input.name} ${input.description ?? ''}`;
  if (/\b(little free pantry|blessing box|free fridge|pantry cabinets?)\b/i.test(text)) {
    return 'always_open';
  }
  return 'location_dependant_hours';
}

function rowTable(row) {
  return Object.fromEntries(
    (row.table ?? [])
      .filter((entry) => Array.isArray(entry) && entry.length >= 2)
      .map(([key, value]) => [normalizeText(key), normalizeText(value)])
  );
}

function sourceDocumentId(sourceId) {
  return `${DOCUMENT_ID_PREFIX}${String(sourceId).replace(/[^a-zA-Z0-9_-]+/g, '_')}`;
}

function addressPlace(address) {
  const parts = normalizeText(address)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const stateOrCountry = parts[parts.length - 1].replace(/\s+/g, ' ');
    const city = parts[parts.length - 2].replace(/\s+/g, ' ');
    return `${city}, ${stateOrCountry}`.slice(0, 64);
  }

  return normalizeText(address).slice(0, 64);
}

function pantryName(type, address) {
  const typeLabel = normalizeText(type).replace(/^Other:\s*/i, '') || 'Pantry';
  return `${typeLabel} - ${addressPlace(address)}`.slice(0, 120);
}

function readPantriesJson(jsonPath, limit) {
  const rows = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  if (!Array.isArray(rows)) throw new Error(`${jsonPath} must contain a JSON array.`);
  return typeof limit === 'number' ? rows.slice(0, limit) : rows;
}

function mapJsonRow(row) {
  const table = rowTable(row);
  const address = normalizeText(table.Address);
  const lat = Number(row.latln?.[0]);
  const lng = Number(row.latln?.[1]);
  const sourceId = normalizeText(row.i);

  if (!sourceId || !address || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const sourceType = normalizeText(table.Type);
  const description = normalizeText(table.Description);
  const name = pantryName(sourceType, address);
  const timestamp = new Date().toISOString();
  const dedupeKey = buildPantryDedupeKey(address, lat, lng);
  const payload = {
    name,
    address,
    lat,
    lng,
    description,
    lastUpdated: timestamp,
    fullnessPercent: 50,
    hoursType: inferPantryHoursType({ name: `${sourceType} ${name}`, description }),
    createdBy: null,
    updatedBy: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    searchKeywords: buildSearchKeywords({ name, address, description }),
    inventoryCategories: [],
    inventoryPreview: [],
    inventoryKeywords: [],
    latestPhoto: null,
    geohash: geohashForLocation([lat, lng]),
    source: SOURCE,
    sourceId,
    sourceType,
    sourceEmail: normalizeText(row.email),
    dedupeKey,
  };

  const sourceContact = normalizeText(table.Contact);
  const sourceShippingAddress = normalizeText(table['Shipping Address']);
  if (sourceContact) payload.sourceContact = sourceContact;
  if (sourceShippingAddress) payload.sourceShippingAddress = sourceShippingAddress;

  return {
    docId: sourceDocumentId(sourceId),
    dedupeKey,
    sourceId,
    payload,
  };
}

function uniqueImportCandidates(rows) {
  const seenDedupeKeys = new Set();
  const seenSourceIds = new Set();
  const candidates = [];
  const skipped = {
    invalidRows: 0,
    duplicateRows: 0,
    duplicateSourceIds: 0,
  };

  for (const row of rows) {
    const candidate = mapJsonRow(row);
    if (!candidate) {
      skipped.invalidRows += 1;
      continue;
    }
    if (seenSourceIds.has(candidate.sourceId)) {
      skipped.duplicateSourceIds += 1;
      continue;
    }
    if (seenDedupeKeys.has(candidate.dedupeKey)) {
      skipped.duplicateRows += 1;
      continue;
    }
    seenSourceIds.add(candidate.sourceId);
    seenDedupeKeys.add(candidate.dedupeKey);
    candidates.push(candidate);
  }

  return { candidates, skipped };
}

async function readExistingPantryKeys(db) {
  const snapshot = await getDocs(collection(db, 'pantries'));
  const ids = new Set();
  const sourceIds = new Set();
  const dedupeKeys = new Set();
  const addressCoordKeys = new Set();

  snapshot.docs.forEach((row) => {
    const data = row.data();
    ids.add(row.id);
    if (data.sourceId !== undefined && data.sourceId !== null && String(data.sourceId).trim()) {
      sourceIds.add(String(data.sourceId).trim());
    }
    if (typeof data.dedupeKey === 'string' && data.dedupeKey.trim()) {
      dedupeKeys.add(data.dedupeKey.trim());
    }
    if (typeof data.address === 'string' && Number.isFinite(Number(data.lat)) && Number.isFinite(Number(data.lng))) {
      addressCoordKeys.add(buildPantryDedupeKey(data.address, Number(data.lat), Number(data.lng)));
    }
  });

  return { count: snapshot.size, ids, sourceIds, dedupeKeys, addressCoordKeys };
}

function toFirestoreValue(value) {
  if (value === null) return { nullValue: null };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  return { stringValue: String(value) };
}

function toFirestoreDocument(fields) {
  return {
    fields: Object.fromEntries(
      Object.entries(fields)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, toFirestoreValue(value)])
    ),
  };
}

function documentName(projectId, databaseId, docId) {
  return `projects/${projectId}/databases/${databaseId}/documents/pantries/${docId}`;
}

function commitUrl(projectId, databaseId, apiKey) {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:commit?key=${encodeURIComponent(apiKey)}`;
}

function createWrite(projectId, databaseId, candidate) {
  const name = documentName(projectId, databaseId, candidate.docId);
  return {
    update: {
      name,
      ...toFirestoreDocument(candidate.payload),
    },
    currentDocument: {
      exists: false,
    },
  };
}

async function commitWrites(projectId, databaseId, apiKey, writeEntries) {
  if (writeEntries.length === 0) {
    return { inserted: 0, skippedRaceDuplicates: 0, insertedDocIds: [] };
  }

  const response = await fetch(commitUrl(projectId, databaseId, apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: writeEntries.map((entry) => entry.write) }),
  });

  if (response.ok) {
    return {
      inserted: writeEntries.length,
      skippedRaceDuplicates: 0,
      insertedDocIds: writeEntries.map((entry) => entry.docId),
    };
  }

  const errorText = await response.text();
  throw new Error(errorText || `Firestore commit failed with ${response.status}`);
}

async function commitWithFallback(projectId, databaseId, apiKey, writeEntries) {
  try {
    return await commitWrites(projectId, databaseId, apiKey, writeEntries);
  } catch (error) {
    if (writeEntries.length === 1) {
      if (String(error.message).includes('ALREADY_EXISTS') || String(error.message).includes('exists')) {
        return { inserted: 0, skippedRaceDuplicates: 1, insertedDocIds: [] };
      }
      throw error;
    }

    let inserted = 0;
    let skippedRaceDuplicates = 0;
    const insertedDocIds = [];
    for (const writeEntry of writeEntries) {
      const result = await commitWithFallback(projectId, databaseId, apiKey, [writeEntry]);
      inserted += result.inserted;
      skippedRaceDuplicates += result.skippedRaceDuplicates;
      insertedDocIds.push(...result.insertedDocIds);
    }
    return { inserted, skippedRaceDuplicates, insertedDocIds };
  }
}

function filterExisting(candidates, existing) {
  const skipped = {
    existingDocIds: 0,
    existingSourceIds: 0,
    existingDedupeKeys: 0,
    existingAddressCoordKeys: 0,
  };
  const inserts = [];

  for (const candidate of candidates) {
    if (existing.ids.has(candidate.docId)) {
      skipped.existingDocIds += 1;
      continue;
    }
    if (existing.sourceIds.has(candidate.sourceId)) {
      skipped.existingSourceIds += 1;
      continue;
    }
    if (existing.dedupeKeys.has(candidate.dedupeKey)) {
      skipped.existingDedupeKeys += 1;
      continue;
    }
    if (existing.addressCoordKeys.has(candidate.dedupeKey)) {
      skipped.existingAddressCoordKeys += 1;
      continue;
    }
    inserts.push(candidate);
  }

  return { inserts, skipped };
}

function printReport(report) {
  console.log(JSON.stringify(report, null, 2));
}

function defaultManifestPath() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.resolve(DEFAULT_MANIFEST_DIR, `pantries-import-${stamp}.json`);
}

function writeManifest(filePath, manifest) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function importManifest({
  status,
  source,
  config,
  databaseId,
  jsonPath,
  rows,
  report,
  insertedDocIds,
}) {
  return {
    status,
    updatedAt: new Date().toISOString(),
    createdAt: report.importStartedAt,
    source,
    projectId: config.projectId,
    databaseId,
    jsonPath,
    totalJsonRows: rows.length,
    inserted: report.inserted,
    skippedRaceDuplicates: report.skippedRaceDuplicates,
    inventoryDocumentsCreated: 0,
    docIds: insertedDocIds,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadLocalEnv();

  const config = firebaseConfig();
  const databaseId = process.env.EXPO_PUBLIC_FIRESTORE_DATABASE_ID?.trim() || '(default)';
  const app = initializeApp(config);
  const db = getFirestore(app, databaseId);
  const jsonPath = path.resolve(args.jsonPath);

  const rows = readPantriesJson(jsonPath, args.limit);
  const { candidates, skipped: jsonSkipped } = uniqueImportCandidates(rows);
  const existing = await readExistingPantryKeys(db);
  const { inserts, skipped: existingSkipped } = filterExisting(candidates, existing);

  const report = {
    mode: args.commit ? 'commit' : 'dry-run',
    jsonPath,
    totalJsonRows: rows.length,
    existingFirestorePantries: existing.count,
    uniqueImportCandidates: candidates.length,
    importStartedAt: new Date().toISOString(),
    skipped: {
      ...jsonSkipped,
      ...existingSkipped,
    },
    recordsToInsert: inserts.length,
    inserted: 0,
    skippedRaceDuplicates: 0,
    inventoryDocumentsCreated: 0,
    manifestPath: args.commit ? path.resolve(args.manifest ?? defaultManifestPath()) : null,
  };

  if (!args.commit) {
    printReport(report);
    return;
  }

  const insertedDocIds = [];
  for (let i = 0; i < inserts.length; i += COMMIT_CHUNK_SIZE) {
    const chunk = inserts.slice(i, i + COMMIT_CHUNK_SIZE);
    const writeEntries = chunk.map((candidate) => ({
      docId: candidate.docId,
      write: createWrite(config.projectId, databaseId, candidate),
    }));
    const result = await commitWithFallback(config.projectId, databaseId, config.apiKey, writeEntries);
    report.inserted += result.inserted;
    report.skippedRaceDuplicates += result.skippedRaceDuplicates;
    insertedDocIds.push(...result.insertedDocIds);
    if (report.manifestPath) {
      writeManifest(report.manifestPath, importManifest({
        status: 'running',
        source: SOURCE,
        config,
        databaseId,
        jsonPath,
        rows,
        report,
        insertedDocIds,
      }));
    }
  }
  report.manifestDocIds = insertedDocIds.length;

  if (report.manifestPath) {
    writeManifest(report.manifestPath, importManifest({
      status: 'complete',
      source: SOURCE,
      config,
      databaseId,
      jsonPath,
      rows,
      report,
      insertedDocIds,
    }));
  }

  printReport(report);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
