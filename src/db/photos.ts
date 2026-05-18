import { addDoc, collection } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { getFirebaseDb, getFirebaseStorage } from '../firebase/client';
import type { Gemma4Response } from '../types/gemma4';
import { currentWriterUid, requireWritePermission } from './writePolicy';

export type PantryPhotoMode = 'inventory' | 'completion' | 'donation' | 'pantry';

export interface PantryPhotoRecord {
  id: string;
  storagePath: string;
  downloadUrl: string;
}

function fileExtension(uri: string): string {
  const match = uri.match(/\.([a-z0-9]+)(?:\?|#|$)/i);
  const ext = match?.[1]?.toLowerCase();
  return ext && ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
}

function contentTypeForExtension(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export async function savePantryPhoto(options: {
  pantryId: string;
  imageUri: string;
  mode: PantryPhotoMode;
  fullnessPercent?: number;
  analysis?: Gemma4Response;
}): Promise<PantryPhotoRecord> {
  requireWritePermission();

  const ext = fileExtension(options.imageUri);
  const photoId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const storagePath = `pantries/${options.pantryId}/uploads/${photoId}.${ext}`;
  const storageRef = ref(getFirebaseStorage(), storagePath);
  const response = await fetch(options.imageUri);
  const blob = await response.blob();

  await uploadBytes(storageRef, blob, { contentType: contentTypeForExtension(ext) });
  const downloadUrl = await getDownloadURL(storageRef);

  const metadataRef = await addDoc(collection(getFirebaseDb(), 'pantries', options.pantryId, 'photos'), {
    storagePath,
    downloadUrl,
    uploadedBy: currentWriterUid(),
    createdAt: new Date().toISOString(),
    analysisMode: options.mode,
    fullnessPercent: options.fullnessPercent ?? options.analysis?.fullnessPercent ?? null,
    analysisSummary: options.analysis
      ? {
          rawCaption: options.analysis.rawCaption,
          categories: options.analysis.categories.map((category) => ({
            name: category.name,
            itemCount: category.items.length,
            confidence: category.confidence,
          })),
        }
      : null,
  });

  return {
    id: metadataRef.id,
    storagePath,
    downloadUrl,
  };
}
