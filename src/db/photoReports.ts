import { addDoc, collection } from 'firebase/firestore';
import { getFirebaseDb } from '../firebase/client';
import type { PantryPhotoMode } from './photos';
import { currentWriterUid, requireWritePermission } from './writePolicy';

export type PhotoReportReporterType = 'authenticated' | 'guest';
export type PhotoReportStatus = 'new';
export type PhotoReportSourceScreen = 'pantry_detail';

export interface PhotoReportInput {
  pantryId: string;
  pantryName: string;
  pantryAddress: string;
  photoId: string;
  photoStoragePath: string;
  photoDownloadUrl: string;
  photoCreatedAt?: string | null;
  photoAnalysisMode?: PantryPhotoMode | null;
}

export interface PhotoReportRecord extends PhotoReportInput {
  reporterUid: string | null;
  reporterType: PhotoReportReporterType;
  status: PhotoReportStatus;
  createdAt: string;
  sourceScreen: PhotoReportSourceScreen;
}

export async function submitPhotoReport(input: PhotoReportInput): Promise<void> {
  requireWritePermission();

  const reporterUid = currentWriterUid();
  const payload: PhotoReportRecord = {
    pantryId: input.pantryId,
    pantryName: input.pantryName,
    pantryAddress: input.pantryAddress,
    photoId: input.photoId,
    photoStoragePath: input.photoStoragePath,
    photoDownloadUrl: input.photoDownloadUrl,
    photoCreatedAt: input.photoCreatedAt ?? null,
    photoAnalysisMode: input.photoAnalysisMode ?? null,
    reporterUid,
    reporterType: reporterUid ? 'authenticated' : 'guest',
    status: 'new',
    createdAt: new Date().toISOString(),
    sourceScreen: 'pantry_detail',
  };

  await addDoc(collection(getFirebaseDb(), 'imageReports'), payload);
}
