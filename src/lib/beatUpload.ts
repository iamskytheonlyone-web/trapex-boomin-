// Hybrid MP3/WAV/Stems/Artwork beat uploader supporting both the Express backend
// (live progress + HTTP Range streaming) and Firebase Storage (for static web hosts).

import { User } from 'firebase/auth';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './firebase';
import { MAX_FIRESTORE_MEDIA_BYTES, uploadFileToFirestoreMedia } from './firestoreAudio';

export type BeatAssetType = 'artwork' | 'preview' | 'mp3' | 'wav' | 'stems';

export interface BeatUploadResult {
  fileName: string;
  previewFileName: string;
  url: string;
  sizeBytes: number;
  format: string;
  storageTarget: 'server' | 'firebase_storage' | 'firestore_cloud';
}

export interface ParsedAudioMeta {
  title: string;
  bpm?: number;
  musicalKey?: string;
}

export const MAX_UPLOAD_BYTES = 120 * 1024 * 1024; // 120 MB

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateBeatFileClient(file: File, assetType: BeatAssetType): string | null {
  if (file.size > MAX_UPLOAD_BYTES) {
    return `File is ${formatBytes(file.size)}. Maximum allowed size is 120 MB.`;
  }
  const lowerName = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (assetType === 'preview' || assetType === 'mp3') {
    const okExt = lowerName.endsWith('.mp3') || lowerName.endsWith('.wav');
    const okMime =
      mime === 'audio/mpeg' ||
      mime === 'audio/mp3' ||
      mime === 'audio/x-mpeg' ||
      mime === 'audio/wav' ||
      mime === 'audio/x-wav' ||
      mime === 'audio/wave' ||
      mime === 'audio/vnd.wave';
    if (!okExt && !okMime) {
      return 'Please select an MP3 or WAV audio file.';
    }
  } else if (assetType === 'wav') {
    const okExt = lowerName.endsWith('.wav');
    const okMime =
      mime === 'audio/wav' ||
      mime === 'audio/x-wav' ||
      mime === 'audio/wave' ||
      mime === 'audio/vnd.wave';
    if (!okExt && !okMime) {
      return 'Please select a .WAV audio file for the 24-bit WAV Master slot.';
    }
  } else if (assetType === 'stems') {
    const okExt = lowerName.endsWith('.zip') || lowerName.endsWith('.wav');
    const okMime =
      mime === 'application/zip' ||
      mime === 'application/x-zip-compressed' ||
      mime === 'audio/wav' ||
      mime === 'audio/x-wav';
    if (!okExt && !okMime) {
      return 'Please select a .ZIP or .WAV file for Trackout Stems.';
    }
  } else if (assetType === 'artwork') {
    const okExt =
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.webp');
    if (!okExt && !mime.startsWith('image/')) {
      return 'Please select a JPG, PNG, or WEBP cover image.';
    }
  }
  return null;
}

export function inferAudioExt(file: File): '.mp3' | '.wav' {
  const lower = (file.name || '').toLowerCase();
  if (lower.endsWith('.wav')) return '.wav';
  if (lower.endsWith('.mp3')) return '.mp3';
  const mime = (file.type || '').toLowerCase();
  if (mime.includes('wav')) return '.wav';
  return '.mp3';
}

export function parseBeatMetadataFromFileName(fileName: string): ParsedAudioMeta {
  const withoutExt = (fileName || '').replace(/\.(mp3|wav|m4a|ogg|flac)$/i, '');
  const normalized = withoutExt.replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Extract BPM e.g. "142bpm", "142 bpm"
  let bpm: number | undefined;
  const bpmMatch = /\b(\d{2,3})\s*bpm\b/i.exec(normalized);
  if (bpmMatch) {
    const candidate = Number(bpmMatch[1]);
    if (candidate >= 60 && candidate <= 220) {
      bpm = candidate;
    }
  }

  // Extract Musical Key e.g. "C# Minor", "F#m", "Am", "Bb Major"
  let musicalKey: string | undefined;
  const keyMatch = /\b([A-G][#b]?)\s*(minor|major|min|maj|m)\b/i.exec(normalized);
  if (keyMatch) {
    const note = keyMatch[1].charAt(0).toUpperCase() + keyMatch[1].slice(1);
    const qualRaw = keyMatch[2].toLowerCase();
    const qual = qualRaw.startsWith('maj') ? 'Major' : 'Minor';
    musicalKey = `${note} ${qual}`;
  }

  const cleanedTitle = normalized
    .replace(/\b\d{2,3}\s*bpm\b/gi, '')
    .replace(/\b([A-G][#b]?)\s*(minor|major|min|maj)\b/gi, '')
    .replace(/\((tagged|untagged|master|final|24bit|wav|mp3|beat|prod\.?[^)]*)\)/gi, '')
    .replace(/\[(tagged|untagged|master|final|24bit|wav|mp3|beat)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: cleanedTitle
      ? cleanedTitle
          .split(' ')
          .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
          .join(' ')
          .slice(0, 120)
      : '',
    bpm,
    musicalKey,
  };
}

function uploadViaExpress(
  file: File,
  assetType: BeatAssetType,
  idToken: string,
  alsoUseAsPreview: boolean,
  onProgress?: (percent: number) => void
): Promise<{ status: 'ok'; result: BeatUploadResult } | { status: 'unavailable' } | { status: 'error'; message: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload', true);
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onerror = () => resolve({ status: 'unavailable' });
    xhr.ontimeout = () => resolve({ status: 'unavailable' });

    xhr.onload = () => {
      const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
      // Static hosts (Netlify) return index.html (200 text/html) for /api/* paths
      if (!contentType.includes('application/json')) {
        resolve({ status: 'unavailable' });
        return;
      }
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        resolve({ status: 'unavailable' });
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        resolve({
          status: 'error',
          message: typeof data.error === 'string' ? data.error : `Upload failed (${xhr.status}).`,
        });
        return;
      }

      if (onProgress) onProgress(100);
      resolve({
        status: 'ok',
        result: {
          fileName: String(data.fileName || ''),
          previewFileName: String(data.previewFileName || ''),
          url: String(data.url || ''),
          sizeBytes: Number(data.sizeBytes || file.size),
          format: String(data.format || '').toUpperCase(),
          storageTarget: 'server',
        },
      });
    };

    const form = new FormData();
    form.append('file', file);
    form.append('assetType', assetType);
    if (alsoUseAsPreview) {
      form.append('alsoUseAsPreview', '1');
    }
    xhr.send(form);
  });
}

async function uploadViaFirebaseStorage(
  file: File,
  assetType: BeatAssetType,
  onProgress?: (percent: number) => void
): Promise<BeatUploadResult> {
  const safeBase = (file.name || `${assetType}-file`)
    .replace(/[^a-zA-Z0-9._\-]+/g, '_')
    .slice(0, 80);
  const stamp = Date.now();
  const safeName = `${assetType}-${stamp}-${safeBase}`;
  const storageRef = ref(storage, `beats/${assetType}/${safeName}`);

  const task = uploadBytesResumable(storageRef, file, {
    contentType:
      file.type ||
      (safeBase.toLowerCase().endsWith('.wav')
        ? 'audio/wav'
        : safeBase.toLowerCase().endsWith('.mp3')
          ? 'audio/mpeg'
          : undefined),
  });

  const downloadUrl = await new Promise<string>((resolve, reject) => {
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0 && onProgress) {
          onProgress(Math.min(99, Math.round((snap.bytesTransferred / snap.totalBytes) * 100)));
        }
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });

  if (onProgress) onProgress(100);
  const extMatch = /\.([a-z0-9]+)$/i.exec(safeName);
  return {
    fileName: safeName,
    previewFileName: assetType === 'preview' ? safeName : '',
    url: downloadUrl,
    sizeBytes: file.size,
    format: (extMatch?.[1] || (assetType === 'wav' ? 'wav' : 'mp3')).toUpperCase(),
    storageTarget: 'firebase_storage',
  };
}

let firebaseStorageAvailable: boolean | null = null;

async function isFirebaseStorageBucketReady(): Promise<boolean> {
  if (firebaseStorageAvailable !== null) return firebaseStorageAvailable;
  const bucket = storage.app.options.storageBucket || '';
  if (!bucket) {
    firebaseStorageAvailable = false;
    return false;
  }
  try {
    const res = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
      { signal: AbortSignal.timeout(2500) }
    );
    // 404 means the bucket has not been created/enabled in Firebase Console.
    // 401/403/200 means the bucket exists (rules will authorize the signed-in admin upload).
    firebaseStorageAvailable = res.status !== 404;
  } catch {
    firebaseStorageAvailable = false;
  }
  return firebaseStorageAvailable;
}

export async function uploadBeatAssetHybrid(params: {
  user: User;
  file: File;
  assetType: BeatAssetType;
  beatId?: string;
  alsoUseAsPreview?: boolean;
  onProgress?: (percent: number) => void;
}): Promise<BeatUploadResult> {
  const { user, file, assetType, beatId, alsoUseAsPreview = false, onProgress } = params;

  const validationError = validateBeatFileClient(file, assetType);
  if (validationError) {
    throw new Error(validationError);
  }

  const supportsFirestoreCloud =
    (assetType === 'preview' ||
      assetType === 'mp3' ||
      assetType === 'wav' ||
      assetType === 'artwork') &&
    file.size <= MAX_FIRESTORE_MEDIA_BYTES;

  // 1. Prefer permanent cloud storage for files <= 12 MB so audio & artwork never vanish
  //    when preview containers restart or when viewed on trapexboomin.com vs AI Studio.
  if (supportsFirestoreCloud) {
    const bucketReady = await isFirebaseStorageBucketReady();
    if (bucketReady) {
      try {
        return await uploadViaFirebaseStorage(file, assetType, onProgress);
      } catch {
        // Fall through cleanly to built-in Firestore cloud upload
      }
    }

    try {
      const cloudRes = await uploadFileToFirestoreMedia({
        user,
        file,
        assetType,
        beatId,
        onProgress,
      });
      return {
        fileName: cloudRes.fileName,
        previewFileName: assetType === 'preview' ? cloudRes.fileName : '',
        url: cloudRes.url,
        sizeBytes: cloudRes.sizeBytes,
        format: cloudRes.format,
        storageTarget: 'firestore_cloud',
      };
    } catch {
      // Fall back to Express server if Firestore cloud upload is temporarily unavailable
    }
  }

  // 2. Live Express server (for large > 12 MB files, .zip stems, or cloud fallback)
  const idToken = await user.getIdToken();
  const expressAttempt = await uploadViaExpress(
    file,
    assetType,
    idToken,
    alsoUseAsPreview,
    onProgress
  );

  if (expressAttempt.status === 'ok') {
    return expressAttempt.result;
  }

  if (expressAttempt.status === 'error') {
    throw new Error(expressAttempt.message);
  }

  // 3. Firebase Cloud Storage (for large files on static hosts if bucket is enabled)
  const bucketReady = await isFirebaseStorageBucketReady();
  if (bucketReady) {
    try {
      return await uploadViaFirebaseStorage(file, assetType, onProgress);
    } catch {
      // Fall through to error message below
    }
  }

  throw new Error(
    assetType === 'stems'
      ? 'Large Trackout ZIP archives need the live server or Firebase Storage enabled. You can still attach a Dropbox or Google Drive link below.'
      : 'This file is larger than 12 MB and could not be uploaded without the live server or Firebase Storage. Export as MP3 (under 12 MB), or attach a Dropbox / Google Drive link below.'
  );
}
