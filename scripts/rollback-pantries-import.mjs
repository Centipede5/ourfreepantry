#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const SOURCE = 'pantries_json';
const DOCUMENT_ID_PREFIX = 'source_lfp_';
const DEFAULT_MANIFEST_DIR = 'import-manifests';
const DELETE_BATCH_SIZE = 450;

function parseArgs(argv) {
  const args = {
    commit: false,
    manifest: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--commit') {
      args.commit = true;
    } else if (arg === '--dry-run') {
      args.commit = false;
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

function latestManifestPath() {
  const manifestDir = path.resolve(DEFAULT_MANIFEST_DIR);
  if (!fs.existsSync(manifestDir)) {
    throw new Error(`No manifest directory found at ${manifestDir}. Pass --manifest <path>.`);
  }

  const candidates = fs
    .readdirSync(manifestDir)
    .filter((name) => /^pantries-import-.*\.json$/.test(name))
    .map((name) => path.join(manifestDir, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);

  if (!candidates[0]) {
    throw new Error(`No pantry import manifests found in ${manifestDir}. Pass --manifest <path>.`);
  }

  return candidates[0];
}

function readManifest(manifestPath) {
  const resolved = path.resolve(manifestPath);
  const manifest = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  if (manifest.source !== SOURCE) {
    throw new Error(`Manifest source must be ${SOURCE}; got ${manifest.source ?? 'missing'}.`);
  }
  if (!Array.isArray(manifest.docIds)) {
    throw new Error('Manifest must contain a docIds array.');
  }

  return {
    path: resolved,
    createdAt: manifest.createdAt,
    source: manifest.source,
    projectId: manifest.projectId,
    databaseId: manifest.databaseId || '(default)',
    docIds: [...new Set(manifest.docIds.map((id) => String(id)).filter(Boolean))],
  };
}

function serviceAccountCredential() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) return applicationDefault();

  const json = raw.startsWith('{')
    ? raw
    : Buffer.from(raw, 'base64').toString('utf8');
  return cert(JSON.parse(json));
}

function initAdmin(manifest) {
  if (getApps().length > 0) return;
  initializeApp({
    credential: serviceAccountCredential(),
    projectId: manifest.projectId || process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  });
}

async function inspectRollbackTargets(db, docIds) {
  const eligible = [];
  const skipped = {
    missingDocs: 0,
    invalidDocIds: 0,
    nonImportedDocs: 0,
  };

  for (const docId of docIds) {
    if (!docId.startsWith(DOCUMENT_ID_PREFIX)) {
      skipped.invalidDocIds += 1;
      continue;
    }

    const ref = db.collection('pantries').doc(docId);
    const snapshot = await ref.get();
    if (!snapshot.exists) {
      skipped.missingDocs += 1;
      continue;
    }

    const data = snapshot.data() ?? {};
    if (data.source !== SOURCE) {
      skipped.nonImportedDocs += 1;
      continue;
    }

    eligible.push({ docId, ref });
  }

  return { eligible, skipped };
}

async function deleteEligibleDocs(db, targets) {
  let deleted = 0;

  for (let i = 0; i < targets.length; i += DELETE_BATCH_SIZE) {
    const batch = db.batch();
    const chunk = targets.slice(i, i + DELETE_BATCH_SIZE);
    chunk.forEach((target) => batch.delete(target.ref));
    await batch.commit();
    deleted += chunk.length;
  }

  return deleted;
}

function printReport(report) {
  console.log(JSON.stringify(report, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadLocalEnv();

  const manifest = readManifest(args.manifest ?? latestManifestPath());
  initAdmin(manifest);
  const db = getFirestore(manifest.databaseId);
  const { eligible, skipped } = await inspectRollbackTargets(db, manifest.docIds);

  const report = {
    mode: args.commit ? 'commit' : 'dry-run',
    manifestPath: manifest.path,
    manifestCreatedAt: manifest.createdAt,
    manifestDocIds: manifest.docIds.length,
    eligibleToDelete: eligible.length,
    skipped,
    deleted: 0,
  };

  if (!args.commit) {
    printReport(report);
    return;
  }

  report.deleted = await deleteEligibleDocs(db, eligible);
  printReport(report);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
