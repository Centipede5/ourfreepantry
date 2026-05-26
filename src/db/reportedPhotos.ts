import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const REPORTED_PHOTOS_KEY = 'ourfreepantry:reported-photos:v1';

export interface ReportedPhotoRecord {
  photoKey: string;
  pantryId: string;
  photoId: string;
  photoStoragePath: string;
  photoDownloadUrl: string;
  reportedAt: string;
}

export function reportedPhotoKey(input: {
  pantryId: string;
  photoId: string;
  photoStoragePath?: string | null;
  photoDownloadUrl?: string | null;
}): string {
  return input.photoStoragePath?.trim()
    || input.photoDownloadUrl?.trim()
    || `${input.pantryId}:${input.photoId}`;
}

function localStorageForCache(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

async function getStoredValue(): Promise<string | null> {
  const storage = localStorageForCache();
  if (storage) return storage.getItem(REPORTED_PHOTOS_KEY);
  return AsyncStorage.getItem(REPORTED_PHOTOS_KEY);
}

async function setStoredValue(value: string): Promise<void> {
  const storage = localStorageForCache();
  if (storage) {
    storage.setItem(REPORTED_PHOTOS_KEY, value);
    return;
  }
  await AsyncStorage.setItem(REPORTED_PHOTOS_KEY, value);
}

export async function readReportedPhotos(): Promise<Record<string, ReportedPhotoRecord>> {
  try {
    const raw = await getStoredValue();
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, ReportedPhotoRecord] => {
        const value = entry[1] as Partial<ReportedPhotoRecord>;
        return typeof value.photoKey === 'string' && typeof value.reportedAt === 'string';
      })
    );
  } catch {
    return {};
  }
}

export async function isPhotoReported(photoKey: string): Promise<boolean> {
  const records = await readReportedPhotos();
  return Boolean(records[photoKey]);
}

export async function markPhotoReported(record: Omit<ReportedPhotoRecord, 'reportedAt'>): Promise<void> {
  const records = await readReportedPhotos();
  records[record.photoKey] = {
    ...record,
    reportedAt: new Date().toISOString(),
  };
  await setStoredValue(JSON.stringify(records));
}
