import { addDoc, collection, doc, getDocs, limit, orderBy, query, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { getFirebaseDb, getFirebaseStorage } from '../firebase/client';
import type { PantryLatestPhoto } from '../types/pantry';
import type { Gemma4Response } from '../types/gemma4';
import { patchCachedPantry } from './pantryCache';
import { invalidateRequestCache } from './requestCache';
import { currentWriterUid, requireWritePermission } from './writePolicy';

export type PantryPhotoMode = 'inventory' | 'completion' | 'donation' | 'pantry';

export interface PantryPhotoRecord {
  id: string;
  storagePath: string;
  downloadUrl: string;
  createdAt?: string;
  analysisMode?: PantryPhotoMode;
}

const PANTRY_PHOTO_MODES = new Set<PantryPhotoMode>(['inventory', 'completion', 'pantry']);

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
  const createdAt = new Date().toISOString();

  const metadataRef = await addDoc(collection(getFirebaseDb(), 'pantries', options.pantryId, 'photos'), {
    storagePath,
    downloadUrl,
    uploadedBy: currentWriterUid(),
    createdAt,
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

  const record = {
    id: metadataRef.id,
    storagePath,
    downloadUrl,
    createdAt,
    analysisMode: options.mode,
  };
  if (PANTRY_PHOTO_MODES.has(options.mode)) {
    const latestPhoto: PantryLatestPhoto = {
      storagePath,
      downloadUrl,
      createdAt,
      analysisMode: options.mode,
    };
    await updateDoc(doc(getFirebaseDb(), 'pantries', options.pantryId), { latestPhoto });
    await patchCachedPantry(options.pantryId, { latestPhoto });
    invalidateRequestCache('pantries:');
  }

  return record;
}

export async function getLatestPantryPhoto(pantryId: string): Promise<PantryPhotoRecord | null> {
  const snap = await getDocs(
    query(collection(getFirebaseDb(), 'pantries', pantryId, 'photos'), orderBy('createdAt', 'desc'), limit(1))
  );
  const photos = snap.docs
    .map((docSnap) => {
      const data = docSnap.data() as {
        storagePath?: string;
        downloadUrl?: string;
        createdAt?: string;
        analysisMode?: PantryPhotoMode;
      };
      return {
        id: docSnap.id,
        storagePath: data.storagePath ?? '',
        downloadUrl: data.downloadUrl ?? '',
        createdAt: data.createdAt ?? '',
        analysisMode: data.analysisMode,
      };
    })
    .filter((photo) => {
      return (
        photo.downloadUrl &&
        photo.analysisMode &&
        PANTRY_PHOTO_MODES.has(photo.analysisMode)
      );
    })
    .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());

  return photos[0] ?? null;
}
