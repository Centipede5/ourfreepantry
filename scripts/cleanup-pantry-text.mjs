#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { geohashForLocation } from 'geofire-common';

const SOURCE = 'pantries_json';
const DEFAULT_SAMPLE_SIZE = 20;
const DEFAULT_TARGET_SAMPLE_SIZE = 12;
const WRITE_CHUNK_SIZE = 450;
const US_STATES =
  'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|IA|ID|IL|IN|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY|DC';
const US_STATE_NAMES =
  'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming';
const STREET_SUFFIXES =
  'Alley|Ave|Avenue|Blvd|Boulevard|Cir|Circle|Court|Ct|Dr|Drive|Highway|Hwy|Lane|Ln|Parkway|Pkwy|Place|Pl|Plaza|Road|Rd|Street|St|Terrace|Ter|Trail|Way';
const STATE_RE = new RegExp(`\\b(${US_STATES})\\b`, 'g');
const CANADA_PROVINCES = 'AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT';
const CANADA_PROVINCE_NAMES =
  'Alberta|British Columbia|Manitoba|New Brunswick|Newfoundland and Labrador|Nova Scotia|Ontario|Prince Edward Island|Quebec|Saskatchewan|Yukon';

function parseArgs(argv) {
  const args = {
    commit: false,
    sampleSize: DEFAULT_SAMPLE_SIZE,
    targetSampleSize: DEFAULT_TARGET_SAMPLE_SIZE,
    seed: 421337,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--commit') {
      args.commit = true;
    } else if (arg === '--dry-run') {
      args.commit = false;
    } else if (arg === '--sample-size') {
      args.sampleSize = positiveInt(argv[++i], DEFAULT_SAMPLE_SIZE);
    } else if (arg.startsWith('--sample-size=')) {
      args.sampleSize = positiveInt(arg.slice('--sample-size='.length), DEFAULT_SAMPLE_SIZE);
    } else if (arg === '--target-sample-size') {
      args.targetSampleSize = positiveInt(argv[++i], DEFAULT_TARGET_SAMPLE_SIZE);
    } else if (arg.startsWith('--target-sample-size=')) {
      args.targetSampleSize = positiveInt(arg.slice('--target-sample-size='.length), DEFAULT_TARGET_SAMPLE_SIZE);
    } else if (arg === '--seed') {
      args.seed = positiveInt(argv[++i], args.seed);
    } else if (arg.startsWith('--seed=')) {
      args.seed = positiveInt(arg.slice('--seed='.length), args.seed);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return args;
}

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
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

function firebaseCliAccessToken() {
  const configPath = path.join(process.env.USERPROFILE ?? '', '.config', 'configstore', 'firebase-tools.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const token = config.tokens?.access_token;
  if (!token) throw new Error(`No Firebase CLI access token found in ${configPath}. Run firebase login first.`);
  return token;
}

function normalizeText(value) {
  return String(value ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/\u00a0/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function titleCaseState(value) {
  return value
    .replace(new RegExp(`\\b(${US_STATES}),\\s*(\\d{5}(?:-\\d{4})?)\\b`, 'gi'), (_, state, zip) => `${state.toUpperCase()} ${zip}`)
    .replace(new RegExp(`([,\\s])(${US_STATES})(?=\\s*(?:\\d{5}(?:-\\d{4})?|$))`, 'gi'), (_, prefix, state) => `${prefix}${state.toUpperCase()}`)
    .replace(STATE_RE, (match) => match.toUpperCase());
}

function cleanupAddress(value) {
  let text = normalizeText(value);
  if (!text) return text;

  const urlNearMatch = text.match(/^https?:\/\/\S+.*?\bnear\s+(.+)$/i);
  if (urlNearMatch) {
    text = urlNearMatch[1].replace(/[.。]+$/, '');
  }

  text = text
    .replace(/\bKELLY DR,\s*IVE AT BOLLING CIRCLENOVATO\b/g, 'KELLY DRIVE AT BOLLING CIRCLE, NOVATO')
    .replace(/\bKELLY DRIVE AT BOLLING CIRCLENOVATO\b/g, 'KELLY DRIVE AT BOLLING CIRCLE, NOVATO')
    .replace(/\bAVE,\s*NUE\b/g, 'AVENUE')
    .replace(/\bDR,\s*IVE\b/g, 'DRIVE')
    .replace(/\bST,\s*REET\b/g, 'STREET')
    .replace(/^Address:\s*/i, '')
    .replace(/^Opening\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4}!\s*/i, '')
    .replace(/^Opening\s+\d{1,2}\/\d{1,2}\/\d{2,4}!\s*/i, '')
    .replace(/\s*!\s*/g, ', ')
    .replace(/\s*\*\s*/g, ' - ');

  text = text
    .replace(new RegExp(`\\b(${US_STATES})and(?=\\d|[A-Z])`, 'gi'), '$1 and ')
    .replace(new RegExp(`\\b(${US_STATES}),\\s*(\\d{5}(?:-\\d{4})?)(?=[A-Z])`, 'gi'), '$1 $2 - ')
    .replace(new RegExp(`\\b(${US_STATES}|${CANADA_PROVINCES})\\(([^)]+)\\)`, 'g'), '$1 ($2)')
    .replace(new RegExp(`\\b(${US_STATES})(\\d{5}(?:-\\d{4})?)\\b`, 'gi'), '$1 $2')
    .replace(/\bI[’']d\s+(\d{5}(?:-\d{4})?)\b/g, 'ID $1')
    .replace(new RegExp(`\\b(${US_STATES})\\.?\\s*(\\d{5}(?:-\\d{4})?)([A-Z][a-z].*)$`, 'gi'), '$1 $2 - $3')
    .replace(new RegExp(`\\b(${US_STATES})\\.\\s*(\\d{5}(?:-\\d{4})?)\\b`, 'gi'), '$1 $2')
    .replace(new RegExp(`\\b(${CANADA_PROVINCES})(Canada)(?=[A-Z]\\d[A-Z]\\s?\\d[A-Z]\\d)`, 'g'), '$1 $2 ')
    .replace(new RegExp(`\\b(${CANADA_PROVINCES}|${CANADA_PROVINCE_NAMES}|Canada)(?=[A-Z]\\d[A-Z]\\s?\\d[A-Z]\\d)`, 'g'), '$1 ')
    .replace(new RegExp(`\\b(${US_STATE_NAMES})(\\d{5}(?:-\\d{4})?)\\b`, 'g'), '$1 $2');

  text = text
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\.?([A-Z][a-z])`, 'g'), '$1, $2')
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\.\\s+([A-Z][a-z])`, 'g'), '$1, $2')
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\s+(NE|NW|SE|SW|N|S|E|W)([A-Z][a-z])`, 'g'), '$1 $2, $3')
    .replace(/\b(st|street|ave|avenue|rd|road|dr|drive|ln|lane|ct|court|pl|place|blvd|hwy|highway|pkwy|parkway)\s+(ne|nw|se|sw)([A-Z][a-z])/g, '$1 $2, $3')
    .replace(/\b(AVE|AVENUE|BLVD|BOULEVARD|CIRCLE|CIR|COURT|CT|DRIVE|DR|LANE|LN|PLACE|PL|ROAD|RD|STREET|ST)\s+(NE|NW|SE|SW|N|S|E|W)([A-Z][a-z])/g, '$1 $2, $3')
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\s+(North|South|East|West|Northeast|Northwest|Southeast|Southwest)([A-Z][a-z])`, 'g'), '$1 $2, $3')
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\s+([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2}),?\\s+(${US_STATES}|${US_STATE_NAMES})\\.?\\s+(\\d{5}(?:-\\d{4})?)\\b`, 'g'), '$1, $2, $3 $4')
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\s+([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2})\\s+(${US_STATES})\\b`, 'g'), '$1, $2, $3')
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\s+([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2}),\\s*(${US_STATES})\\b`, 'g'), '$1, $2, $3')
    .replace(new RegExp(`\\b(AVENUE|AVE|BOULEVARD|BLVD|CIRCLE|CIR|COURT|CT|DRIVE|DR|LANE|LN|PLACE|PL|ROAD|RD|STREET|ST)\\s*([A-Z][A-Z]+(?:\\s+[A-Z][A-Z]+){0,3}|[A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2}),?\\s+(${US_STATES}|${US_STATE_NAMES})\\.?\\s*(\\d{5}(?:-\\d{4})?)?\\b`, 'g'), (_, suffix, city, state, zip = '') => `${suffix}, ${city}, ${state}${zip ? ` ${zip}` : ''}`)
    .replace(/\b(AVENUE|AVE|BOULEVARD|BLVD|CIRCLE|CIR|COURT|CT|DRIVE|DR|LANE|LN|PLACE|PL|ROAD|RD|STREET|ST),\s+(AT|AND)\s+/g, '$1 $2 ')
    .replace(new RegExp(`\\b(AVENUE|AVE|BOULEVARD|BLVD|CIRCLE|CIR|COURT|CT|DRIVE|DR|LANE|LN|PLACE|PL|ROAD|RD|STREET|ST)([A-Z][A-Z]+(?:\\s+[A-Z][A-Z]+){0,3},\\s*(?:${US_STATES}|${US_STATE_NAMES})\\.?\\s*\\d{5}(?:-\\d{4})?)\\b`, 'g'), '$1, $2')
    .replace(new RegExp(`\\b(${STREET_SUFFIXES})\\.?\\s*,\\s*`, 'g'), '$1, ')
    .replace(/(\d)([A-Z][a-z]+,)/g, '$1, $2')
    .replace(/([a-z)])(\d{2,6}\s+(?:(?:\d+(?:st|nd|rd|th)?\s+)|[A-Z]|N\b|S\b|E\b|W\b))/g, '$1, $2')
    .replace(/([a-z)])(\d{2,6}\s*[A-Z][a-z])/g, '$1, $2')
    .replace(new RegExp(`\\b(Broadway|Main Street|Market Street|Church Street|State Street)\\s+([A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?)\\s+(${US_STATES})\\b`, 'g'), '$1, $2, $3');

  text = text
    .replace(new RegExp(`\\b(${US_STATES})\\s+(\\d{5}(?:-\\d{4})?)\\s*(?:United States|USA)\\b`, 'gi'), '$1 $2')
    .replace(new RegExp(`\\b(${US_STATES})\\s+(\\d{5}(?:-\\d{4})?)([A-Z][a-z].*)$`, 'gi'), '$1 $2 - $3')
    .replace(new RegExp(`([A-Za-z])\\s+(${US_STATES})\\s+(\\d{5}(?:-\\d{4})?)\\b`, 'gi'), '$1, $2 $3')
    .replace(new RegExp(`([A-Za-z])\\s+(${US_STATE_NAMES})\\s+(\\d{5}(?:-\\d{4})?)\\b`, 'g'), '$1, $2 $3')
    .replace(new RegExp(`(\\d{4,6})([A-Z][a-z]+)\\s+(${US_STATES})\\.?\\s+(\\d{5}(?:-\\d{4})?)\\b`, 'g'), '$1, $2, $3 $4')
    .replace(new RegExp(`,\\s*,+`, 'g'), ', ')
    .replace(/\s+,/g, ',')
    .replace(/,\s*/g, ', ')
    .replace(/\s+-\s+/g, ' - ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  text = text.replace(
    new RegExp(`^(.+?\\b(?:${US_STATES})\\s+\\d{5}(?:-\\d{4})?)\\s*-\\s*(?:Across|At|Behind|Between|In|In-between|Pantry|Cabinet|Located|Please|The)\\b.*$`, 'i'),
    '$1'
  );
  text = text.replace(
    new RegExp(`^(.+?,\\s*(?:${US_STATES}))\\s*-\\s*(?:Across|At|Behind|Between|In|In-between|Located|Please|The)\\b.*$`, 'i'),
    '$1'
  );
  text = text.replace(
    new RegExp(`^(.+?\\b(?:${US_STATE_NAMES})\\s+\\d{5}(?:-\\d{4})?)\\s*-\\s*(?:Across|At|Behind|Between|In|In-between|Located|Please|The)\\b.*$`, 'i'),
    '$1'
  );
  text = text.replace(
    new RegExp(`^(.+?\\b(?:${US_STATES}|${US_STATE_NAMES})\\s+\\d{5}(?:-\\d{4})?)\\s*(?:https?:\\/\\/|www\\.).*$`, 'i'),
    '$1'
  );

  text = text.replace(/\s+-\s+(?:United States|USA)$/i, '');
  text = text.replace(
    /(^|,\s+)St,\s+(Augustine|Charles|Clair|Cloud|George|Helens|John|Joseph|Louis|Mary|Paul|Petersburg|Thomas)\b/g,
    '$1St. $2'
  );

  return titleCaseState(text).replace(/\s{2,}/g, ' ').trim();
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

function buildPantryDedupeKey(address, lat, lng) {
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

function addressPlace(address) {
  let parts = normalizeText(address)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (/^(?:USA|United States)$/i.test(parts[parts.length - 1] ?? '')) {
    parts = parts.slice(0, -1);
  }

  if (
    parts.length >= 3 &&
    new RegExp(`^(?:${US_STATES})$`, 'i').test(parts[parts.length - 2]) &&
    /^\d{5}(?:-\d{4})?$/.test(parts[parts.length - 1])
  ) {
    const zip = parts.pop();
    const state = parts.pop().toUpperCase();
    const city = parts[parts.length - 1].replace(/\s+/g, ' ');
    return `${city}, ${state} ${zip}`.slice(0, 64).trim();
  }

  if (parts.length >= 2) {
    const stateOrCountry = parts[parts.length - 1].replace(/\s+/g, ' ');
    const city = parts[parts.length - 2].replace(/\s+/g, ' ');
    return `${city}, ${stateOrCountry}`.slice(0, 64).trim();
  }

  return normalizeText(address).slice(0, 64).trim();
}

function leadingVenue(address) {
  const text = normalizeText(address);
  const match = text.match(/^(.{4,80}?),\s+\d{1,6}\s+/);
  if (!match) return '';

  const venue = match[1].trim();
  if (/^\d/.test(venue)) return '';
  if (new RegExp(`\\b(?:${STREET_SUFFIXES})\\.?$`, 'i').test(venue)) return '';
  if (/^(near|across|between|in front of|corner of)\b/i.test(venue)) return '';
  return venue;
}

function pantryName(type, address) {
  let typeLabel = normalizeText(type).replace(/^Other:\s*/i, '');
  if (/https?:\/\//i.test(typeLabel)) typeLabel = 'Pantry';
  typeLabel = typeLabel || 'Pantry';
  const venue = leadingVenue(address);
  return `${typeLabel} - ${venue || addressPlace(address)}`.slice(0, 120).trim();
}

function cleanupDoc(doc) {
  if (doc.source !== SOURCE) return null;

  const originalName = normalizeText(doc.name);
  const originalAddress = normalizeText(doc.address);
  const sourceType = normalizeText(doc.sourceType) || originalName.split(' - ')[0] || 'Pantry';
  const address = cleanupAddress(originalAddress);
  const name = pantryName(sourceType, address);
  const lat = Number(doc.lat);
  const lng = Number(doc.lng);
  const description = normalizeText(doc.description);
  const searchKeywords = buildSearchKeywords({ name, address, description });
  const dedupeKey = Number.isFinite(lat) && Number.isFinite(lng)
    ? buildPantryDedupeKey(address, lat, lng)
    : doc.dedupeKey;

  if (name === originalName && address === originalAddress) {
    return null;
  }

  return {
    name,
    address,
    searchKeywords,
    dedupeKey,
    geohash: Number.isFinite(lat) && Number.isFinite(lng) ? geohashForLocation([lat, lng]) : doc.geohash,
    textCleanedAt: new Date().toISOString(),
    sourceRawName: doc.sourceRawName || originalName,
    sourceRawAddress: doc.sourceRawAddress || originalAddress,
  };
}

function fromFirestoreValue(value) {
  if (!value || typeof value !== 'object') return undefined;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(fromFirestoreValue);
  if ('mapValue' in value) {
    return Object.fromEntries(
      Object.entries(value.mapValue.fields ?? {}).map(([key, child]) => [key, fromFirestoreValue(child)])
    );
  }
  return undefined;
}

function fromFirestoreDocument(document) {
  const data = Object.fromEntries(
    Object.entries(document.fields ?? {}).map(([key, value]) => [key, fromFirestoreValue(value)])
  );
  return {
    path: document.name,
    docId: document.name.split('/').pop(),
    data,
  };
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

function updateWrite(change) {
  const fields = Object.fromEntries(
    Object.entries(change.patch)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, toFirestoreValue(value)])
  );
  return {
    update: {
      name: change.path,
      fields,
    },
    updateMask: {
      fieldPaths: Object.keys(fields),
    },
    currentDocument: {
      exists: true,
    },
  };
}

async function fetchImportedPantries({ projectId, databaseId, token }) {
  const documents = [];
  let pageToken = '';
  do {
    const url = new URL(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/pantries`
    );
    url.searchParams.set('pageSize', '500');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-goog-user-project': projectId,
      },
    });
    if (!response.ok) throw new Error(await response.text());

    const body = await response.json();
    for (const document of body.documents ?? []) {
      const parsed = fromFirestoreDocument(document);
      if (parsed.data.source === SOURCE) documents.push(parsed);
    }
    pageToken = body.nextPageToken ?? '';
  } while (pageToken);

  return documents;
}

async function commitChanges({ projectId, databaseId, token, changes }) {
  let updated = 0;
  for (let i = 0; i < changes.length; i += WRITE_CHUNK_SIZE) {
    const chunk = changes.slice(i, i + WRITE_CHUNK_SIZE);
    const response = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:commit`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-goog-user-project': projectId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ writes: chunk.map(updateWrite) }),
      }
    );
    if (!response.ok) throw new Error(await response.text());
    updated += chunk.length;
  }
  return updated;
}

function mulberry32(seed) {
  let value = seed;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sample(items, size, seed) {
  const random = mulberry32(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, size);
}

function compactChange(change) {
  return {
    docId: change.docId,
    before: {
      name: change.before.name,
      address: change.before.address,
    },
    after: {
      name: change.patch.name,
      address: change.patch.address,
    },
  };
}

function issueTags(change) {
  const before = `${change.before.name} ${change.before.address}`;
  const tags = [];
  if (/NJand41|Opening November 9|West Windsor Arts|Paul Robeson/i.test(before)) tags.push('user_example');
  if (new RegExp(`\\b(?:${STREET_SUFFIXES})\\.?[A-Z][a-z]`).test(before)) tags.push('street_suffix_join');
  if (new RegExp(`\\b(?:${US_STATES})(?:and|\\d{5})\\b`).test(before)) tags.push('state_join');
  if (/[a-z)]\d{2,6}\s+[A-Z]/.test(before)) tags.push('venue_street_join');
  if (/\d[A-Z][a-z]+,/.test(before)) tags.push('digit_city_join');
  return tags;
}

function printReport(report) {
  console.log(JSON.stringify(report, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadLocalEnv();

  const projectId = requiredEnv('EXPO_PUBLIC_FIREBASE_PROJECT_ID');
  const databaseId = process.env.EXPO_PUBLIC_FIRESTORE_DATABASE_ID?.trim() || '(default)';
  const token = firebaseCliAccessToken();
  const documents = await fetchImportedPantries({ projectId, databaseId, token });
  const changes = documents
    .map((doc) => {
      const patch = cleanupDoc(doc.data);
      return patch
        ? {
            path: doc.path,
            docId: doc.docId,
            before: doc.data,
            patch,
          }
        : null;
    })
    .filter(Boolean);

  const unchanged = documents.filter((doc) => !changes.some((change) => change.docId === doc.docId));
  const targetChanges = changes.filter((change) => issueTags(change).length > 0);
  const report = {
    mode: args.commit ? 'commit' : 'dry-run',
    projectId,
    databaseId,
    source: SOURCE,
    importedDocsScanned: documents.length,
    docsWithCleanupChanges: changes.length,
    unchangedDocs: unchanged.length,
    committedUpdates: 0,
    exampleFixes: changes
      .filter((change) => issueTags(change).includes('user_example'))
      .map(compactChange),
    targetSample: sample(targetChanges, args.targetSampleSize, args.seed).map((change) => ({
      ...compactChange(change),
      tags: issueTags(change),
    })),
    randomChangedSample: sample(changes, args.sampleSize, args.seed + 1).map(compactChange),
    randomUnchangedSample: sample(unchanged, args.sampleSize, args.seed + 2).map((doc) => ({
      docId: doc.docId,
      name: doc.data.name,
      address: doc.data.address,
    })),
  };

  if (args.commit) {
    report.committedUpdates = await commitChanges({ projectId, databaseId, token, changes });
  }

  printReport(report);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
