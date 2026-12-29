// Zero-setup chunked Firestore media storage for uploaded MP3/WAV beats and artwork.
// Used automatically on static hosting (e.g. Netlify) when neither the Express server
// nor a Firebase Storage bucket is available.

import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase';

export const FIRESTORE_MEDIA_PREFIX = 'firestore://media/';
export const MAX_FIRESTORE_MEDIA_BYTES = 12 * 1024 * 1024; // 12 MB raw audio
const RAW_CHUNK_BYTES = 600 * 1024; // 600 KB raw -> ~800 KB base64 (safely under 1 MB doc limit)
const MEDIA_CACHE_NAME = 'trapex-media-v1';

// Purge any legacy audio files cached in Browser Cache Storage on older versions
if (typeof window !== 'undefined' && typeof caches !== 'undefined') {
  caches.open(MEDIA_CACHE_NAME).then(async (cache) => {
    const keys = await cache.keys();
    for (const req of keys) {
      const res = await cache.match(req);
      const ct = (res?.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('audio/') || ct === 'application/octet-stream') {
        await cache.delete(req);
      }
    }
  }).catch(() => {});
}

const blobUrlMemoryCache = new Map<string, string>();
const inFlightBlobLoads = new Map<string, Promise<ResolvedFirestoreMedia | null>>();

export interface ResolvedFirestoreMedia {
  blob: Blob;
  blobUrl: string;
  fileName: string;
  mimeType: string;
}

export function isFirestoreMediaUrl(url?: string | null): boolean {
  return Boolean(url && url.trim().startsWith(FIRESTORE_MEDIA_PREFIX));
}

export function extractFirestoreMediaId(url?: string | null): string {
  const trimmed = (url || '').trim();
  if (!trimmed.startsWith(FIRESTORE_MEDIA_PREFIX)) return '';
  return trimmed.slice(FIRESTORE_MEDIA_PREFIX.length).replace(/[^a-zA-Z0-9_\-]/g, '');
}

export function makeFirestoreMediaUrl(mediaId: string): string {
  return `${FIRESTORE_MEDIA_PREFIX}${mediaId}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readFromBrowserCache(
  mediaId: string
): Promise<{ blob: Blob; fileName: string; mimeType: string } | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const res = await cache.match(`https://trapex-local.cache/media/${encodeURIComponent(mediaId)}`);
    if (!res) return null;
    const blob = await res.blob();
    const mimeType = res.headers.get('content-type') || blob.type || 'audio/mpeg';
    const fileName = decodeURIComponent(res.headers.get('x-file-name') || `${mediaId}.mp3`);
    return { blob, fileName, mimeType };
  } catch {
    return null;
  }
}

async function writeToBrowserCache(
  mediaId: string,
  blob: Blob,
  fileName: string,
  mimeType: string
): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const response = new Response(blob, {
      headers: {
        'Content-Type': mimeType,
        'X-File-Name': encodeURIComponent(fileName),
      },
    });
    await cache.put(
      `https://trapex-local.cache/media/${encodeURIComponent(mediaId)}`,
      response
    );
  } catch {
    // Ignore Cache API quota errors cleanly
  }
}

export async function compressArtworkForFirestore(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.84)
    );
    return blob && blob.size > 0 && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

function inferMimeType(file: File, assetType: 'preview' | 'mp3' | 'wav' | 'artwork'): string {
  if (file.type) {
    if (file.type === 'audio/mp3' || file.type === 'audio/x-mpeg') return 'audio/mpeg';
    if (file.type === 'audio/x-wav' || file.type === 'audio/wave' || file.type === 'audio/vnd.wave') {
      return 'audio/wav';
    }
    return file.type;
  }
  const lower = (file.name || '').toLowerCase();
  if (assetType === 'artwork') {
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }
  if (lower.endsWith('.wav') || assetType === 'wav') return 'audio/wav';
  return 'audio/mpeg';
}

export async function uploadFileToFirestoreMedia(params: {
  user: User;
  file: File;
  assetType: 'preview' | 'mp3' | 'wav' | 'artwork';
  beatId?: string;
  onProgress?: (percent: number) => void;
}): Promise<{
  mediaId: string;
  url: string;
  fileName: string;
  sizeBytes: number;
  format: string;
}> {
  const { user, file, assetType, beatId, onProgress } = params;
  const uploadBlob: Blob =
    assetType === 'artwork' ? await compressArtworkForFirestore(file) : file;

  if (uploadBlob.size > MAX_FIRESTORE_MEDIA_BYTES) {
    const sizeMb = (uploadBlob.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `This file is ${sizeMb} MB. Built-in cloud upload supports files up to 12 MB. Export as MP3 (under 12 MB), or paste a Dropbox / Google Drive link below.`
    );
  }

  const lower = (file.name || '').toLowerCase();
  const ext =
    assetType === 'artwork'
      ? '.jpg'
      : lower.endsWith('.wav') || assetType === 'wav'
        ? '.wav'
        : '.mp3';
  const mimeType =
    assetType === 'artwork' && uploadBlob.type
      ? uploadBlob.type
      : inferMimeType(file, assetType);
  const safeSlug = Math.random().toString(36).slice(2, 8);
  const mediaId = `med_${Date.now()}_${safeSlug}`;
  const storedFileName = `fs_${mediaId}${ext}`;

  const buffer = new Uint8Array(await uploadBlob.arrayBuffer());
  const chunkCount = Math.max(1, Math.ceil(buffer.length / RAW_CHUNK_BYTES));
  if (chunkCount > 24) {
    throw new Error(
      'Audio file is too large for built-in cloud upload (max 12 MB). Please use a compressed MP3 file or paste a hosted link.'
    );
  }

  // Write chunks first so metadata only appears once all chunks are safely persisted
  for (let idx = 0; idx < chunkCount; idx++) {
    const start = idx * RAW_CHUNK_BYTES;
    const end = Math.min(buffer.length, start + RAW_CHUNK_BYTES);
    const slice = buffer.subarray(start, end);
    const base64 = uint8ToBase64(slice);
    const chunkId = `c${String(idx).padStart(3, '0')}`;
    await setDoc(doc(db, 'beatAudio', mediaId, 'chunks', chunkId), {
      index: idx,
      data: base64,
    });
    if (onProgress) {
      onProgress(Math.min(95, Math.round(((idx + 1) / chunkCount) * 95)));
    }
  }

  const metaDoc: Record<string, unknown> = {
    id: mediaId,
    fileName: storedFileName.slice(0, 200),
    assetType,
    mimeType: mimeType.slice(0, 80),
    sizeBytes: buffer.length,
    chunkCount,
    uploadedBy: (user.email || 'admin@trapexboomin.com').toLowerCase().slice(0, 160),
    createdAt: serverTimestamp(),
  };
  const safeBeatId = (beatId || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (safeBeatId && (assetType === 'mp3' || assetType === 'wav')) {
    metaDoc.beatId = safeBeatId;
  }

  await setDoc(doc(db, 'beatAudio', mediaId), metaDoc);

  // Cache only public artwork in browser storage; never cache audio files in DevTools Cache Storage
  if (assetType === 'artwork') {
    const localBlob = new Blob([buffer], { type: mimeType });
    const localBlobUrl = URL.createObjectURL(localBlob);
    blobUrlMemoryCache.set(mediaId, localBlobUrl);
    void writeToBrowserCache(mediaId, localBlob, storedFileName, mimeType);
  }

  if (onProgress) onProgress(100);

  return {
    mediaId,
    url: assetType === 'preview' || assetType === 'artwork' ? makeFirestoreMediaUrl(mediaId) : '',
    fileName: storedFileName,
    sizeBytes: buffer.length,
    format: ext.replace('.', '').toUpperCase(),
  };
}

export async function resolveFirestoreMedia(
  mediaId: string
): Promise<ResolvedFirestoreMedia | null> {
  if (!mediaId) return null;

  const existingPromise = inFlightBlobLoads.get(mediaId);
  if (existingPromise) return existingPromise;

  const loader = (async (): Promise<ResolvedFirestoreMedia | null> => {
    try {
      // 1. Browser Cache API check (0 Firestore reads on repeat sessions)
      const cached = await readFromBrowserCache(mediaId);
      if (cached) {
        let blobUrl = blobUrlMemoryCache.get(mediaId);
        if (!blobUrl) {
          blobUrl = URL.createObjectURL(cached.blob);
          blobUrlMemoryCache.set(mediaId, blobUrl);
        }
        return {
          blob: cached.blob,
          blobUrl,
          fileName: cached.fileName,
          mimeType: cached.mimeType,
        };
      }

      // 2. Fetch metadata + ordered chunks from Firestore
      const metaSnap = await getDoc(doc(db, 'beatAudio', mediaId));
      if (!metaSnap.exists()) return null;
      const meta = metaSnap.data() as {
        fileName?: string;
        mimeType?: string;
        chunkCount?: number;
      };
      const expectedChunks = Math.max(1, Math.min(24, Number(meta.chunkCount) || 1));
      const chunkSnaps = await Promise.all(
        Array.from({ length: expectedChunks }, (_, idx) => {
          const chunkId = `c${String(idx).padStart(3, '0')}`;
          return getDoc(doc(db, 'beatAudio', mediaId, 'chunks', chunkId));
        })
      );

      const byteParts: Uint8Array[] = [];
      let totalLen = 0;
      for (const snap of chunkSnaps) {
        if (!snap.exists()) continue;
        const chunkData = snap.data() as { data?: string };
        if (typeof chunkData.data === 'string' && chunkData.data.length > 0) {
          const decoded = base64ToUint8(chunkData.data);
          byteParts.push(decoded);
          totalLen += decoded.length;
        }
      }
      if (totalLen === 0) return null;

      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const part of byteParts) {
        merged.set(part, offset);
        offset += part.length;
      }

      const mimeType = meta.mimeType || 'audio/mpeg';
      const fileName = meta.fileName || `${mediaId}.mp3`;
      const blob = new Blob([merged], { type: mimeType });
      const blobUrl = URL.createObjectURL(blob);
      blobUrlMemoryCache.set(mediaId, blobUrl);
      if (mimeType.toLowerCase().startsWith('image/')) {
        void writeToBrowserCache(mediaId, blob, fileName, mimeType);
      }

      return { blob, blobUrl, fileName, mimeType };
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code !== 'permission-denied') {
        console.error('Firestore media read error:', err);
      } else {
        console.warn('Firestore media asset unavailable for playback:', mediaId);
      }
      return null;
    } finally {
      inFlightBlobLoads.delete(mediaId);
    }
  })();

  inFlightBlobLoads.set(mediaId, loader);
  return loader;
}

const previewBytesMemoryCache = new Map<string, ArrayBuffer>();
const inFlightBytesLoads = new Map<string, Promise<ArrayBuffer | null>>();
const MAX_RAM_PREVIEW_CACHE = 12;

// Fetch raw Firestore preview bytes straight into volatile RAM (no blob: URL or Cache API entry)
// Caching in RAM avoids re-reading large Firestore chunks every time a user replays a preview.
export async function resolveFirestoreMediaBytes(
  mediaId: string
): Promise<ArrayBuffer | null> {
  if (!mediaId) return null;

  const cached = previewBytesMemoryCache.get(mediaId);
  if (cached) {
    return cached.slice(0);
  }

  const existing = inFlightBytesLoads.get(mediaId);
  if (existing) {
    const shared = await existing;
    return shared ? shared.slice(0) : null;
  }

  const loader = (async (): Promise<ArrayBuffer | null> => {
    try {
      const metaSnap = await getDoc(doc(db, 'beatAudio', mediaId));
      if (!metaSnap.exists()) return null;
      const meta = metaSnap.data() as {
        chunkCount?: number;
      };
      const expectedChunks = Math.max(1, Math.min(24, Number(meta.chunkCount) || 1));
      const chunkSnaps = await Promise.all(
        Array.from({ length: expectedChunks }, (_, idx) => {
          const chunkId = `c${String(idx).padStart(3, '0')}`;
          return getDoc(doc(db, 'beatAudio', mediaId, 'chunks', chunkId));
        })
      );

      const byteParts: Uint8Array[] = [];
      let totalLen = 0;
      for (const snap of chunkSnaps) {
        if (!snap.exists()) continue;
        const chunkData = snap.data() as { data?: string };
        if (typeof chunkData.data === 'string' && chunkData.data.length > 0) {
          const decoded = base64ToUint8(chunkData.data);
          byteParts.push(decoded);
          totalLen += decoded.length;
        }
      }
      if (totalLen === 0) return null;

      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const part of byteParts) {
        merged.set(part, offset);
        offset += part.length;
      }

      if (previewBytesMemoryCache.size >= MAX_RAM_PREVIEW_CACHE) {
        const oldestKey = previewBytesMemoryCache.keys().next().value;
        if (oldestKey) previewBytesMemoryCache.delete(oldestKey);
      }
      previewBytesMemoryCache.set(mediaId, merged.buffer);
      return merged.buffer;
    } catch {
      return null;
    } finally {
      inFlightBytesLoads.delete(mediaId);
    }
  })();

  inFlightBytesLoads.set(mediaId, loader);
  const result = await loader;
  return result ? result.slice(0) : null;
}

export function getCachedFirestoreMediaBlobUrl(mediaId: string): string {
  return blobUrlMemoryCache.get(mediaId) || '';
}
