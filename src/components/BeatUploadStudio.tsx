import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Disc3,
  FileAudio,
  FolderArchive,
  Image as ImageIcon,
  Layers,
  Music2,
  Pause,
  Play,
  Plus,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Beat, Genre } from '../types';
import {
  buildPreviewUrl,
  formatDuration,
  formatMoney,
  GENRES,
  MOOD_PRESETS,
  MUSICAL_KEYS,
  ugxToUsd,
  usdToUgx,
} from '../data/initialCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  getInstantPlayableAudioUrl,
  normalizeWebAudioUrl,
} from '../lib/clientAudio';
import {
  BeatAssetType,
  formatBytes,
  inferAudioExt,
  parseBeatMetadataFromFileName,
  uploadBeatAssetHybrid,
} from '../lib/beatUpload';
import {
  extractFirestoreMediaId,
  isFirestoreMediaUrl,
  resolveFirestoreMediaBytes,
} from '../lib/firestoreAudio';
import { createTrimmedPreviewFile, fetchProtectedServerPreview } from '../lib/previewClip';
import { BeatCard } from './BeatCard';

interface BeatUploadStudioProps {
  user: User | null;
  beats: Beat[];
  editingBeat: Beat | null;
  onCancelEdit: () => void;
  onSaved: (beat: Beat, message: string) => void;
}

const SUGGESTED_TAGS = [
  'Dark 808',
  'Sliding 808',
  'Hard Trap',
  'UK/EA Drill',
  'Log Drum',
  'Analog Synth',
  'Club Anthem',
  'Melodic',
  'Guitar Loop',
  'Late Night',
  'Stadium Brass',
  'Vinyl Drums',
];

export const BeatUploadStudio: React.FC<BeatUploadStudioProps> = ({
  user,
  beats,
  editingBeat,
  onCancelEdit,
  onSaved,
}) => {
  const [title, setTitle] = useState('');
  const [producer, setProducer] = useState('TRAPEX BOOMIN');
  const [genre, setGenre] = useState<Genre>('Trap');
  const [mood, setMood] = useState('Dark & Aggressive');
  const [description, setDescription] = useState('');
  const [bpm, setBpm] = useState(140);
  const [musicalKey, setMusicalKey] = useState('C# Minor');
  const [durationSec, setDurationSec] = useState(175);
  const [priceUgx, setPriceUgx] = useState('100000');
  const parsePriceUgx = (raw: string): number => {
    const cleaned = String(raw || '').replace(/,/g, '').trim();
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  };
  const numericPriceUgx = parsePriceUgx(priceUgx);
  const [tags, setTags] = useState<string[]>(['Dark 808', 'Club Anthem']);
  const [tagInput, setTagInput] = useState('');

  const [artworkUrl, setArtworkUrl] = useState('');
  const [customPreviewUrl, setCustomPreviewUrl] = useState('');
  const [mp3FileName, setMp3FileName] = useState('');
  const [wavFileName, setWavFileName] = useState('');
  const [stemFileName, setStemFileName] = useState('');
  const [hasWav, setHasWav] = useState(true);
  const [hasStems, setHasStems] = useState(true);

  const [featured, setFeatured] = useState(true);
  const [trending, setTrending] = useState(false);
  const [isNewRelease, setIsNewRelease] = useState(true);
  const [isPublished, setIsPublished] = useState(true);
  const [isComingSoon, setIsComingSoon] = useState(false);

  const [uploadingSlot, setUploadingSlot] = useState<
    '' | 'artwork' | 'premiere' | 'mp3' | 'wav' | 'stems'
  >('');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadError, setUploadError] = useState('');
  const [uploadNotice, setUploadNotice] = useState('');
  const [premiereDisplayLabel, setPremiereDisplayLabel] = useState('');
  const [mp3DisplayLabel, setMp3DisplayLabel] = useState('');
  const [wavDisplayLabel, setWavDisplayLabel] = useState('');
  const [stemDisplayLabel, setStemDisplayLabel] = useState('');
  const [localAuditionUrl, setLocalAuditionUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [dragTarget, setDragTarget] = useState<string>('');
  const [isAuditioning, setIsAuditioning] = useState(false);

  const auditionCtxRef = useRef<AudioContext | null>(null);
  const auditionSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const localAuditionRef = useRef<string>('');
  const stableNewBeatIdRef = useRef<string>(
    `beat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  );

  const replaceLocalAuditionUrl = (nextUrl: string) => {
    if (localAuditionRef.current && localAuditionRef.current !== nextUrl) {
      URL.revokeObjectURL(localAuditionRef.current);
    }
    localAuditionRef.current = nextUrl;
    setLocalAuditionUrl(nextUrl);
  };

  useEffect(() => {
    return () => {
      if (localAuditionRef.current) {
        URL.revokeObjectURL(localAuditionRef.current);
      }
    };
  }, []);

  const isCustomPremiereUrl = (raw?: string): boolean => {
    const val = (raw || '').trim();
    return (
      /^https?:\/\//i.test(val) ||
      isFirestoreMediaUrl(val) ||
      val.startsWith('/api/media/preview/')
    );
  };

  const describePremiereUrl = (raw?: string): string => {
    const val = (raw || '').trim();
    if (!val) return '';
    if (isFirestoreMediaUrl(val)) return 'Uploaded Premiere (Cloud)';
    if (val.startsWith('/api/media/preview/')) {
      return decodeURIComponent(val.replace('/api/media/preview/', '')) || 'Uploaded Premiere';
    }
    try {
      const parsed = new URL(val);
      const last = parsed.pathname.split('/').filter(Boolean).pop();
      return last ? decodeURIComponent(last) : parsed.hostname;
    } catch {
      return 'Custom Premiere URL';
    }
  };

  useEffect(() => {
    if (editingBeat) {
      setTitle(editingBeat.title);
      setProducer(editingBeat.producer || 'TRAPEX BOOMIN');
      setGenre(editingBeat.genre);
      setMood(editingBeat.mood || 'Dark & Aggressive');
      setDescription(editingBeat.description || '');
      setBpm(editingBeat.bpm);
      setMusicalKey(editingBeat.musicalKey);
      setDurationSec(editingBeat.durationSec || 175);
      setPriceUgx(String(usdToUgx(editingBeat.basePrice ?? ugxToUsd(100000))));
      setTags(editingBeat.tags || []);
      setArtworkUrl(editingBeat.artworkUrl || '');
      const hydratedPremiere = isCustomPremiereUrl(editingBeat.previewUrl)
        ? editingBeat.previewUrl
        : '';
      setCustomPreviewUrl(hydratedPremiere);
      setPremiereDisplayLabel(describePremiereUrl(hydratedPremiere));
      setMp3FileName(editingBeat.mp3FileName || '');
      setWavFileName(editingBeat.wavFileName || '');
      setStemFileName(editingBeat.stemFileName || '');
      setHasWav(editingBeat.hasWav);
      setHasStems(editingBeat.hasStems);
      setFeatured(editingBeat.featured);
      setTrending(editingBeat.trending);
      setIsNewRelease(editingBeat.isNewRelease);
      setIsPublished(editingBeat.isPublished);
      setIsComingSoon(Boolean(editingBeat.isComingSoon));
      setUploadError('');
      setUploadNotice('');
      setUploadProgress(0);
      setMp3DisplayLabel(editingBeat.mp3FileName || '');
      setWavDisplayLabel(editingBeat.wavFileName || '');
      setStemDisplayLabel(editingBeat.stemFileName || '');
      replaceLocalAuditionUrl('');
      setIsAuditioning(false);
    } else {
      resetFields();
    }
  }, [editingBeat]);

  const resetFields = () => {
    setTitle('');
    setProducer('TRAPEX BOOMIN');
    setGenre('Trap');
    setMood('Dark & Aggressive');
    setDescription('');
    setBpm(140);
    setMusicalKey('C# Minor');
    setDurationSec(175);
    setPriceUgx('100000');
    setTags(['Dark 808', 'Club Anthem']);
    setTagInput('');
    setArtworkUrl('');
    setCustomPreviewUrl('');
    setPremiereDisplayLabel('');
    setMp3FileName('');
    setWavFileName('');
    setStemFileName('');
    setMp3DisplayLabel('');
    setWavDisplayLabel('');
    setStemDisplayLabel('');
    setHasWav(true);
    setHasStems(true);
    setFeatured(true);
    setTrending(false);
    setIsNewRelease(true);
    setIsPublished(true);
    setIsComingSoon(false);
    setUploadError('');
    setUploadNotice('');
    setUploadProgress(0);
    replaceLocalAuditionUrl('');
    setIsAuditioning(false);
    stableNewBeatIdRef.current = `beat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  };

  const detectAudioDuration = (file: File) => {
    try {
      const objectUrl = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = 'metadata';
      audio.src = objectUrl;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration >= 10 && audio.duration <= 900) {
          setDurationSec(Math.round(audio.duration));
        }
        URL.revokeObjectURL(objectUrl);
      };
      audio.onerror = () => URL.revokeObjectURL(objectUrl);
    } catch {
      // Ignore metadata extraction failures
    }
  };

  const applyFilenameMetaIfEmpty = (file: File) => {
    const meta = parseBeatMetadataFromFileName(file.name);
    if (meta.title && !title.trim()) {
      setTitle(meta.title);
    }
    if (meta.bpm) {
      setBpm(meta.bpm);
    }
    if (meta.musicalKey) {
      setMusicalKey(meta.musicalKey);
    }
  };

  type UploadSlot = 'artwork' | 'premiere' | 'mp3' | 'wav' | 'stems';

  const handleUploadAsset = async (file: File | undefined, slot: UploadSlot) => {
    if (!file) return;
    if (!user) {
      setUploadError('Please sign in with an approved Producer or Admin account to upload files.');
      return;
    }

    const targetBeatId = editingBeat?.id || stableNewBeatIdRef.current;

    const assetType: BeatAssetType =
      slot === 'premiere' ? 'preview' : slot;

    setUploadError('');
    setUploadNotice('');
    setUploadingSlot(slot);
    setUploadProgress(0);

    const isAudioSlot = slot === 'premiere' || slot === 'mp3' || slot === 'wav';
    const fileLabel = `${file.name} (${formatBytes(file.size)})`;

    if (isAudioSlot) {
      // Only update track length from full MP3/WAV masters, or from Premiere if no full master exists yet
      if (slot !== 'premiere' || (!mp3FileName && !wavFileName)) {
        detectAudioDuration(file);
      }
      applyFilenameMetaIfEmpty(file);
    }

    try {
      let fileToUpload: File = file;
      let autoTrimmedNote = '';

      // Enforce max 30s duration on any file uploaded directly to the Premiere slot
      if (slot === 'premiere') {
        try {
          const clipped = await createTrimmedPreviewFile(file, 30);
          fileToUpload = clipped.file;
          if (clipped.wasTrimmed) {
            autoTrimmedNote = ' (auto-trimmed to 30s preview with fade-out)';
          }
          replaceLocalAuditionUrl(URL.createObjectURL(fileToUpload));
        } catch {
          // Server ffmpeg will also enforce 30s cap; still avoid storing full audio when possible
          replaceLocalAuditionUrl(URL.createObjectURL(file));
        }
      }

      const result = await uploadBeatAssetHybrid({
        user,
        file: fileToUpload,
        assetType,
        beatId: targetBeatId,
        alsoUseAsPreview: false,
        onProgress: (pct) => setUploadProgress(pct),
      });

      const targetLabel =
        result.storageTarget === 'firebase_storage'
          ? 'cloud storage'
          : result.storageTarget === 'firestore_cloud'
            ? 'built-in cloud storage'
            : 'studio server';

      if (slot === 'artwork') {
        setArtworkUrl(result.url);
        setUploadNotice(`Cover artwork uploaded (${fileLabel}) to ${targetLabel}.`);
      }

      if (slot === 'premiere') {
        const ext = inferAudioExt(fileToUpload);
        const premiereUrl = result.url || (result.fileName ? `/api/media/preview/${result.fileName}` : '');
        setCustomPreviewUrl(premiereUrl);
        setPremiereDisplayLabel(`${fileLabel}${autoTrimmedNote}`);
        setIsAuditioning(false);
        setUploadNotice(
          `Protected 30s Premiere ${ext === '.wav' ? 'WAV' : 'MP3'} uploaded (${fileLabel})${autoTrimmedNote} to ${targetLabel}.`
        );
      }

      if (slot === 'mp3' || slot === 'wav') {
        const ext = slot === 'wav' ? '.wav' : inferAudioExt(file);
        if (slot === 'mp3') {
          setMp3FileName(result.fileName);
          setMp3DisplayLabel(fileLabel);
          if (ext === '.wav' && !wavFileName) setHasWav(true);
        } else {
          setWavFileName(result.fileName);
          setWavDisplayLabel(fileLabel);
          setHasWav(true);
        }

        const hasDedicatedPremiere = Boolean(
          customPreviewUrl.trim() && !premiereDisplayLabel.includes('Auto 30s Preview')
        );

        let autoPreviewMsg = '';
        if (!hasDedicatedPremiere) {
          try {
            const clipped = await createTrimmedPreviewFile(file, 30, {
              allowPassthroughIfShort: false,
            });
            const previewRes = await uploadBeatAssetHybrid({
              user,
              file: clipped.file,
              assetType: 'preview',
              onProgress: (pct) => setUploadProgress(pct),
            });
            const safePreviewUrl =
              previewRes.url ||
              (previewRes.fileName ? `/api/media/preview/${previewRes.fileName}` : '');
            if (safePreviewUrl) {
              setCustomPreviewUrl(safePreviewUrl);
              setPremiereDisplayLabel(`${file.name} · Auto 30s Preview`);
              replaceLocalAuditionUrl(URL.createObjectURL(clipped.file));
              autoPreviewMsg = ' A separate protected 30s preview clip was auto-created for the store player.';
            }
          } catch {
            autoPreviewMsg = ' Please upload a separate 30s Premiere clip so buyers can hear this beat safely.';
          }
        }

        setIsAuditioning(false);
        setUploadNotice(
          `Private full ${ext === '.wav' ? 'WAV' : 'MP3'} master uploaded (${fileLabel}) to ${targetLabel}.${autoPreviewMsg}`
        );
      }

      if (slot === 'stems') {
        setStemFileName(result.fileName);
        setStemDisplayLabel(fileLabel);
        setHasStems(true);
        setUploadNotice(`Trackout stems uploaded (${fileLabel}) to ${targetLabel}.`);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : `Could not upload ${slot} file.`
      );
    } finally {
      setUploadingSlot('');
      setUploadProgress(0);
      setDragTarget('');
    }
  };

  const handleDrop = (e: React.DragEvent, slot: UploadSlot) => {
    e.preventDefault();
    setDragTarget('');
    const file = e.dataTransfer.files?.[0];
    if (file) handleUploadAsset(file, slot);
  };

  const addTag = (raw: string) => {
    const clean = raw.trim().slice(0, 32);
    if (!clean || tags.includes(clean) || tags.length >= 8) return;
    setTags((prev) => [...prev, clean]);
    setTagInput('');
  };

  const removeTag = (target: string) => {
    setTags((prev) => prev.filter((t) => t !== target));
  };

  const draftId =
    editingBeat?.id ||
    `beat-${(title || 'untitled').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'track'}`;

  const normalizedExternalAudio = customPreviewUrl.trim()
    ? normalizeWebAudioUrl(customPreviewUrl.trim())
    : '';

  const previewUrl = buildPreviewUrl({
    id: draftId,
    genre,
    bpm: Number(bpm) || 140,
    musicalKey: musicalKey || 'C# Minor',
    mp3FileName,
    wavFileName,
    previewUrl: normalizedExternalAudio,
  });

  const previewBeat: Beat = {
    id: draftId,
    title: title.trim() || 'Untitled Studio Beat',
    producer: producer.trim() || 'TRAPEX BOOMIN',
    genre,
    bpm: Number(bpm) || 140,
    musicalKey: musicalKey.trim() || 'C# Minor',
    durationSec: Number(durationSec) || 175,
    basePrice: Math.max(0, Math.min(50000, ugxToUsd(numericPriceUgx))),
    artworkUrl: artworkUrl.trim(),
    previewUrl,
    mood: mood.trim(),
    description: description.trim(),
    hasWav,
    hasStems,
    mp3FileName,
    wavFileName,
    stemFileName,
    tags,
    featured,
    trending,
    isNewRelease,
    isExclusiveSold: editingBeat?.isExclusiveSold || false,
    exclusiveOrderId: editingBeat?.exclusiveOrderId || '',
    isPublished,
    isComingSoon,
    plays: editingBeat?.plays || 0,
  };

  useEffect(() => {
    const stopAudition = () => {
      if (auditionSourceRef.current) {
        try { auditionSourceRef.current.stop(); } catch { /* ignore */ }
        try { auditionSourceRef.current.disconnect(); } catch { /* ignore */ }
        auditionSourceRef.current = null;
      }
    };

    if (!isAuditioning) {
      stopAudition();
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const playBytes = async () => {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) {
        setIsAuditioning(false);
        return;
      }
      if (!auditionCtxRef.current || auditionCtxRef.current.state === 'closed') {
        auditionCtxRef.current = new Ctx();
      }
      const ctx = auditionCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      let bytes: ArrayBuffer | null = null;
      if (localAuditionUrl) {
        const res = await fetch(localAuditionUrl, { signal: controller.signal }).catch(() => null);
        if (res?.ok) bytes = await res.arrayBuffer();
      } else if (isFirestoreMediaUrl(previewUrl)) {
        const mediaId = extractFirestoreMediaId(previewUrl);
        bytes = await resolveFirestoreMediaBytes(mediaId);
      } else if (previewUrl.startsWith('/api/')) {
        bytes = await fetchProtectedServerPreview(previewUrl, controller.signal);
      } else {
        const directUrl = getInstantPlayableAudioUrl({
          id: draftId,
          genre,
          bpm: Number(bpm) || 140,
          musicalKey: musicalKey || 'C# Minor',
          previewUrl,
          mp3FileName,
          wavFileName,
        });
        if (directUrl) {
          const res = await fetch(directUrl, { cache: 'no-store', signal: controller.signal }).catch(() => null);
          if (res?.ok) bytes = await res.arrayBuffer();
        }
      }

      if (cancelled || !bytes || bytes.byteLength === 0) {
        if (!cancelled) setIsAuditioning(false);
        return;
      }

      try {
        const copy = bytes.slice(0);
        new Uint8Array(bytes).fill(0);
        const decoded = await ctx.decodeAudioData(copy);
        if (cancelled) return;
        stopAudition();
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.connect(ctx.destination);
        src.onended = () => {
          if (auditionSourceRef.current === src) {
            auditionSourceRef.current = null;
            setIsAuditioning(false);
          }
        };
        auditionSourceRef.current = src;
        src.start(0, 0, Math.min(decoded.duration, 30));
      } catch {
        if (!cancelled) setIsAuditioning(false);
      }
    };

    void playBytes();

    return () => {
      cancelled = true;
      controller.abort();
      stopAudition();
    };
  }, [isAuditioning, localAuditionUrl, draftId, genre, bpm, musicalKey, previewUrl, mp3FileName, wavFileName]);

  useEffect(() => {
    return () => {
      if (auditionCtxRef.current && auditionCtxRef.current.state !== 'closed') {
        auditionCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setUploadError('Please enter a beat title before publishing.');
      return;
    }

    setSaving(true);
    setUploadError('');
    const id = editingBeat?.id || stableNewBeatIdRef.current;

    const existingBeat = beats.find((b) => b.id === editingBeat?.id);
    const finalPreviewUrl = buildPreviewUrl({
      id,
      genre,
      bpm: Number(bpm) || 140,
      musicalKey: musicalKey.trim() || 'C# Minor',
      mp3FileName,
      wavFileName,
      previewUrl: normalizedExternalAudio,
    });

    const payload: Record<string, unknown> = {
      id,
      title: title.trim().slice(0, 120),
      producer: (producer.trim() || 'TRAPEX BOOMIN').slice(0, 80),
      genre,
      bpm: Math.max(40, Math.min(240, Number(bpm) || 140)),
      musicalKey: (musicalKey.trim() || 'C# Minor').slice(0, 24),
      durationSec: Math.max(10, Math.min(900, Number(durationSec) || 175)),
      basePrice: Math.max(0, Math.min(50000, ugxToUsd(numericPriceUgx))),
      artworkUrl: artworkUrl.trim().slice(0, 500),
      previewUrl: finalPreviewUrl,
      mood: mood.trim().slice(0, 60),
      description: description.trim().slice(0, 400),
      hasWav,
      hasStems,
      mp3FileName: mp3FileName.trim().slice(0, 200),
      wavFileName: wavFileName.trim().slice(0, 200),
      stemFileName: stemFileName.trim().slice(0, 200),
      tags: tags.slice(0, 8),
      featured,
      trending,
      isNewRelease,
      isExclusiveSold: existingBeat?.isExclusiveSold || false,
      exclusiveOrderId: existingBeat?.exclusiveOrderId || '',
      isPublished,
      isComingSoon,
      plays: existingBeat?.plays || 0,
      updatedAt: serverTimestamp(),
    };

    const savedBeat: Beat = {
      id,
      title: String(payload.title),
      producer: String(payload.producer),
      genre,
      bpm: Number(payload.bpm),
      musicalKey: String(payload.musicalKey),
      durationSec: Number(payload.durationSec),
      basePrice: Number(payload.basePrice),
      artworkUrl: String(payload.artworkUrl),
      previewUrl: finalPreviewUrl,
      mood: String(payload.mood),
      description: String(payload.description),
      hasWav,
      hasStems,
      mp3FileName: String(payload.mp3FileName),
      wavFileName: String(payload.wavFileName),
      stemFileName: String(payload.stemFileName),
      tags: payload.tags as string[],
      featured,
      trending,
      isNewRelease,
      isExclusiveSold: Boolean(payload.isExclusiveSold),
      exclusiveOrderId: String(payload.exclusiveOrderId),
      isPublished,
      isComingSoon,
      plays: Number(payload.plays),
    };

    try {
      if (editingBeat) {
        await updateDoc(doc(db, 'beats', id), payload);
        onSaved(savedBeat, `Updated "${savedBeat.title}" in the marketplace.`);
        onCancelEdit();
      } else {
        await setDoc(doc(db, 'beats', id), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        onSaved(savedBeat, `Published "${savedBeat.title}" live to the TRAPEX BOOMIN store.`);
        resetFields();
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? `Could not save beat: ${err.message}` : 'Could not save beat changes.'
      );
      handleFirestoreError(err, OperationType.WRITE, `beats/${id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-8 items-start">
      {/* Left 8 Columns: Full Producer Release Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-8 min-w-0 bg-[#111114] border border-white/[0.08] rounded-2xl p-4 sm:p-8 space-y-8"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-5">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#EF4444]">
              Producer Release Studio
            </p>
            <h2 className="font-display font-bold text-xl sm:text-2xl text-[#F4F4F6]">
              {editingBeat ? `Editing "${editingBeat.title}"` : 'Publish New Beat Release'}
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Complete all sonic specs, artwork, audio masters, and artist notes shown to buyers.
            </p>
          </div>
          {editingBeat && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3.5 py-2 text-xs font-semibold text-[#A1A1AA] hover:text-white bg-white/5 border border-white/10 rounded-lg self-start"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {uploadError && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
            {uploadError}
          </div>
        )}

        {uploadNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{uploadNotice}</span>
          </div>
        )}

        {!editingBeat && (artworkUrl || customPreviewUrl || mp3FileName || wavFileName || stemFileName) && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
            <strong>Not published yet:</strong> your files are attached. Fill in the beat title and click{' '}
            <strong>Publish Beat to Buyer Store</strong> at the bottom of this form to save this beat live.
          </div>
        )}

        {uploadingSlot && (
          <div className="p-3.5 rounded-xl bg-[#0A0A0C] border border-[#E53935]/40 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-[#D4D4D8]">
              <span>
                Uploading {uploadingSlot === 'premiere' ? '30S PREMIERE' : uploadingSlot.toUpperCase()} file...
              </span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#E53935] to-[#3B82F6] transition-all duration-150"
                style={{ width: `${Math.max(4, uploadProgress)}%` }}
              />
            </div>
          </div>
        )}

        {/* Quick Premiere / MP3 / WAV Beat Drop */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragTarget('quick-beat');
          }}
          onDragLeave={() => setDragTarget('')}
          onDrop={(e) => {
            e.preventDefault();
            setDragTarget('');
            const file = e.dataTransfer.files?.[0];
            if (!file) return;
            const ext = inferAudioExt(file);
            handleUploadAsset(file, ext === '.wav' ? 'wav' : 'mp3');
          }}
          className={`rounded-xl border border-dashed p-4 sm:p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            dragTarget === 'quick-beat'
              ? 'border-[#E53935] bg-[#E53935]/15'
              : 'border-[#E53935]/40 bg-[#E53935]/[0.06]'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-[#F4F4F6] flex items-center gap-2">
              <FileAudio className="w-4 h-4 text-[#EF4444] shrink-0" />
              <span>Quick Upload: Premiere, MP3 or WAV</span>
            </p>
            <p className="text-xs text-[#A1A1AA]">
              Upload your tagged 30s premiere clip, full .MP3 beat, or .WAV master to get started fast.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="cursor-pointer inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg min-h-[42px]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Upload Premiere</span>
              <input
                type="file"
                accept=".mp3,.wav,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/wave"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  handleUploadAsset(file, 'premiere');
                }}
              />
            </label>
            <label className="cursor-pointer inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] border border-white/15 text-white rounded-lg min-h-[42px]">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload MP3</span>
              <input
                type="file"
                accept=".mp3,audio/mpeg,audio/mp3"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  handleUploadAsset(file, 'mp3');
                }}
              />
            </label>
            <label className="cursor-pointer inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg min-h-[42px]">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload WAV</span>
              <input
                type="file"
                accept=".wav,audio/wav,audio/x-wav,audio/wave"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  handleUploadAsset(file, 'wav');
                }}
              />
            </label>
          </div>
        </div>

        {/* 1. Identity & Buyer Notes */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4D4D8]">
            <Music2 className="w-4 h-4 text-[#EF4444]" />
            <span>1. Track Identity &amp; Buyer Story</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="studio-beat-title" className="text-xs text-[#A1A1AA]">
                Beat Title *
              </label>
              <input
                id="studio-beat-title"
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Dark Nights 808"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-producer-credit" className="text-xs text-[#A1A1AA]">
                Producer Credit *
              </label>
              <input
                id="studio-producer-credit"
                type="text"
                required
                maxLength={80}
                value={producer}
                onChange={(e) => setProducer(e.target.value)}
                placeholder="TRAPEX BOOMIN"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] outline-none"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="studio-genre" className="text-xs text-[#A1A1AA]">
                Primary Genre * ({GENRES.length} genres · A–Z)
              </label>
              <select
                id="studio-genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value as Genre)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] outline-none"
              >
                {GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(['Dancehall', 'Afrobeat', 'Amapiano', 'Trap', 'Drill', 'Hip-Hop', 'Reggae', 'R&B'] as Genre[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenre(g)}
                    className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                      genre === g
                        ? 'bg-[#E53935] border-[#E53935] text-white'
                        : 'bg-[#0A0A0C] border-white/10 text-[#A1A1AA] hover:text-white hover:border-white/25'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-mood" className="text-xs text-[#A1A1AA]">
                Mood / Atmosphere (Shown to Buyers)
              </label>
              <input
                id="studio-mood"
                type="text"
                list="mood-presets"
                maxLength={60}
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                placeholder="e.g. Dark & Aggressive"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] outline-none"
              />
              <datalist id="mood-presets">
                {MOOD_PRESETS.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <label htmlFor="studio-description">
                Artist Notes &amp; Arrangement Details (Visible on License Sheet)
              </label>
              <span className="font-mono text-[11px]">{description.length}/400</span>
            </div>
            <textarea
              id="studio-description"
              rows={3}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the 808 pocket, hook energy, vocal headroom, or artist style fit (e.g. Built at 142 BPM with sliding subs and open hook space)."
              className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] outline-none"
            />
          </div>
        </div>

        {/* 2. Sonic Specs, Price & Tags */}
        <div className="space-y-4 border-t border-white/[0.08] pt-6">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4D4D8]">
            <Disc3 className="w-4 h-4 text-[#3B82F6]" />
            <span>2. Sonic Specs, Pricing &amp; Search Tags</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="studio-bpm" className="text-xs text-[#A1A1AA]">
                Tempo (BPM) *
              </label>
              <div className="flex items-center bg-[#0A0A0C] border border-white/10 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setBpm((v) => Math.max(40, v - 1))}
                  className="px-2.5 py-2 text-xs text-[#A1A1AA] hover:text-white hover:bg-white/5"
                  aria-label="Decrease BPM"
                >
                  -
                </button>
                <input
                  id="studio-bpm"
                  type="number"
                  min={40}
                  max={240}
                  required
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="w-full py-2 text-center text-sm bg-transparent text-[#F4F4F6] font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => setBpm((v) => Math.min(240, v + 1))}
                  className="px-2.5 py-2 text-xs text-[#A1A1AA] hover:text-white hover:bg-white/5"
                  aria-label="Increase BPM"
                >
                  +
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-key" className="text-xs text-[#A1A1AA]">
                Musical Key *
              </label>
              <input
                id="studio-key"
                type="text"
                list="musical-keys-list"
                required
                maxLength={24}
                value={musicalKey}
                onChange={(e) => setMusicalKey(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] outline-none"
              />
              <datalist id="musical-keys-list">
                {MUSICAL_KEYS.map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-duration" className="text-xs text-[#A1A1AA]">
                Length ({formatDuration(durationSec)})
              </label>
              <input
                id="studio-duration"
                type="number"
                min={10}
                max={900}
                required
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-price" className="text-xs text-[#A1A1AA]">
                MP3 Price (UGX) *
              </label>
              <input
                id="studio-price"
                type="text"
                inputMode="decimal"
                required
                placeholder="Enter any price (e.g. 50000 or 125000)"
                value={priceUgx}
                onChange={(e) => {
                  const next = e.target.value;
                  if (/^[0-9,.\s]*$/.test(next)) {
                    setPriceUgx(next);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
              <p className="text-[11px] font-mono text-[#EF4444]">
                ≈ {formatMoney(ugxToUsd(numericPriceUgx), 'USD')}
              </p>
            </div>
          </div>

          {/* Interactive Tag Builder */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span className="inline-flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#EF4444]" />
                <span>Search &amp; Style Tags ({tags.length}/8)</span>
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag(tagInput);
                  }
                }}
                placeholder="Type a tag (e.g. Sliding 808, Guitar) and press Add"
                className="flex-1 px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] outline-none"
              />
              <button
                type="button"
                onClick={() => addTag(tagInput)}
                className="px-4 py-2 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-white border border-white/10 rounded-lg whitespace-nowrap"
              >
                Add Tag
              </button>
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E53935]/15 border border-[#E53935]/40 text-xs text-[#E4E4E7]"
                  >
                    <span>{t}</span>
                    <button
                      type="button"
                      onClick={() => removeTag(t)}
                      aria-label={`Remove tag ${t}`}
                      className="text-[#A1A1AA] hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 pt-1">
              {SUGGESTED_TAGS.filter((s) => !tags.includes(s)).slice(0, 7).map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => addTag(suggestion)}
                  className="text-[11px] font-mono px-2 py-1 rounded bg-[#0A0A0C] hover:bg-white/5 border border-white/[0.07] text-[#A1A1AA] hover:text-white"
                >
                  + {suggestion}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Drag & Drop Studio Asset Uploads */}
        <div className="space-y-4 border-t border-white/[0.08] pt-6">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4D4D8]">
            <Upload className="w-4 h-4 text-[#EF4444]" />
            <span>3. Cover Artwork, 30s Premiere &amp; Master Audio Files</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {/* Cover Artwork Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('artwork');
              }}
              onDragLeave={() => setDragTarget('')}
              onDrop={(e) => handleDrop(e, 'artwork')}
              className={`rounded-xl border border-dashed p-4 transition-colors space-y-3 ${
                dragTarget === 'artwork'
                  ? 'border-[#E53935] bg-[#E53935]/10'
                  : 'border-white/15 bg-[#0A0A0C]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <ImageIcon className="w-4 h-4 text-[#EF4444]" />
                  <span>Beat Cover Picture *</span>
                </div>
                {artworkUrl && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              </div>

              {artworkUrl && (
                <div className="flex items-center gap-3 p-2 rounded-lg bg-[#14141F] border border-white/10">
                  <img
                    src={artworkUrl}
                    alt="Uploaded beat cover"
                    className="w-12 h-12 rounded-md object-cover border border-white/10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-emerald-400">Cover pic added</p>
                    <p className="text-[10px] font-mono text-[#A1A1AA] truncate">{artworkUrl}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setArtworkUrl('')}
                    aria-label="Remove beat cover picture"
                    className="p-1 text-[#A1A1AA] hover:text-red-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#14141F] hover:bg-[#1B1B2A] border border-white/10 text-xs text-[#D4D4D8]">
                {uploadingSlot === 'artwork'
                  ? 'Uploading Cover Pic...'
                  : artworkUrl
                    ? 'Change / Upload New Pic'
                    : 'Upload Beat Pic (JPG/PNG/WEBP)'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleUploadAsset(e.target.files?.[0], 'artwork')}
                />
              </label>

              <input
                type="text"
                value={artworkUrl}
                onChange={(e) => setArtworkUrl(e.target.value)}
                placeholder="Or paste cover image URL"
                className="w-full px-2.5 py-1.5 text-xs bg-[#111114] border border-white/10 rounded text-[#A1A1AA]"
              />
            </div>

            {/* Dedicated 30s Premiere Audio Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('premiere');
              }}
              onDragLeave={() => setDragTarget('')}
              onDrop={(e) => handleDrop(e, 'premiere')}
              className={`rounded-xl border border-dashed p-4 transition-colors space-y-3 ${
                dragTarget === 'premiere'
                  ? 'border-[#E53935] bg-[#E53935]/15'
                  : 'border-[#E53935]/40 bg-[#E53935]/[0.04]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <Sparkles className="w-4 h-4 text-[#EF4444]" />
                  <span>30s Premiere Audio (Store Player)</span>
                </div>
                {customPreviewUrl.trim() && (
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <button
                      type="button"
                      onClick={() => {
                        setCustomPreviewUrl('');
                        setPremiereDisplayLabel('');
                        replaceLocalAuditionUrl('');
                        setIsAuditioning(false);
                      }}
                      aria-label="Remove uploaded 30s premiere"
                      className="p-0.5 text-[#A1A1AA] hover:text-red-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#E53935]/15 hover:bg-[#E53935]/25 border border-[#E53935]/40 text-xs text-[#F4F4F6] font-medium truncate">
                {uploadingSlot === 'premiere'
                  ? `Uploading Premiere (${uploadProgress}%)...`
                  : premiereDisplayLabel
                  ? `Ready: ${premiereDisplayLabel}`
                  : 'Drop 30s Premiere MP3 or WAV'}
                <input
                  type="file"
                  accept=".mp3,.wav,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/wave"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    handleUploadAsset(file, 'premiere');
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customPreviewUrl}
                  onChange={(e) => {
                    setCustomPreviewUrl(e.target.value);
                    setPremiereDisplayLabel(describePremiereUrl(e.target.value));
                  }}
                  placeholder="Or paste Premiere audio URL (https://...)"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#111114] border border-white/10 rounded text-[#A1A1AA]"
                />
                {customPreviewUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => setIsAuditioning((p) => !p)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#E53935] hover:bg-[#D32F2F] text-white text-[11px] font-semibold shrink-0"
                  >
                    {isAuditioning ? (
                      <>
                        <Pause className="w-3 h-3 fill-current" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <p className="text-[11px] font-mono text-[#A1A1AA]">
                {customPreviewUrl.trim()
                  ? 'Plays as the 30-second premiere in the storefront player.'
                  : 'Upload a tagged 30s teaser clip separately from the full downloadable beat.'}
              </p>
            </div>

            {/* Full MP3 Lease Download Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('mp3');
              }}
              onDragLeave={() => setDragTarget('')}
              onDrop={(e) => handleDrop(e, 'mp3')}
              className={`rounded-xl border border-dashed p-4 transition-colors space-y-3 ${
                dragTarget === 'mp3'
                  ? 'border-[#E53935] bg-[#E53935]/10'
                  : 'border-white/15 bg-[#0A0A0C]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <FileAudio className="w-4 h-4 text-[#EF4444]" />
                  <span>Full MP3 Beat (Lease Download)</span>
                </div>
                {mp3FileName && (
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <button
                      type="button"
                      onClick={() => {
                        setMp3FileName('');
                        setMp3DisplayLabel('');
                      }}
                      aria-label="Remove uploaded MP3 beat"
                      className="p-0.5 text-[#A1A1AA] hover:text-red-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#14141F] hover:bg-[#1B1B2A] border border-white/10 text-xs text-[#D4D4D8] truncate">
                {uploadingSlot === 'mp3'
                  ? `Uploading Full MP3 (${uploadProgress}%)...`
                  : mp3DisplayLabel || mp3FileName
                  ? `Ready: ${mp3DisplayLabel || mp3FileName}`
                  : 'Drop Full .MP3 Beat (max 12 MB cloud / 120 MB server)'}
                <input
                  type="file"
                  accept=".mp3,.wav,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/wave"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    handleUploadAsset(file, 'mp3');
                  }}
                />
              </label>

              <p className="text-[11px] font-mono text-[#71717A] truncate">
                {mp3FileName
                  ? 'Private full MP3 ready for paid buyer downloads.'
                  : 'Auto-creates a separate protected 30s preview clip if no Premiere is uploaded.'}
              </p>
            </div>

            {/* 24-Bit WAV Master Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('wav');
              }}
              onDragLeave={() => setDragTarget('')}
              onDrop={(e) => handleDrop(e, 'wav')}
              className={`rounded-xl border border-dashed p-4 transition-colors space-y-3 ${
                dragTarget === 'wav'
                  ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                  : 'border-white/15 bg-[#0A0A0C]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <Layers className="w-4 h-4 text-[#3B82F6]" />
                  <span>24-Bit WAV Master File</span>
                </div>
                {wavFileName && (
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <button
                      type="button"
                      onClick={() => {
                        setWavFileName('');
                        setWavDisplayLabel('');
                      }}
                      aria-label="Remove uploaded WAV master"
                      className="p-0.5 text-[#A1A1AA] hover:text-red-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#14141F] hover:bg-[#1B1B2A] border border-white/10 text-xs text-[#D4D4D8] truncate">
                {uploadingSlot === 'wav'
                  ? `Uploading WAV (${uploadProgress}%)...`
                  : wavDisplayLabel || wavFileName
                  ? `Ready: ${wavDisplayLabel || wavFileName}`
                  : 'Drop 24-Bit .WAV Master (max 12 MB cloud / 120 MB server)'}
                <input
                  type="file"
                  accept=".wav,audio/wav,audio/x-wav,audio/wave"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    handleUploadAsset(file, 'wav');
                  }}
                />
              </label>

              <p className="text-[11px] font-mono text-[#71717A] truncate">
                {wavFileName
                  ? 'Private full WAV ready for WAV, Trackout & Exclusive buyers.'
                  : 'Auto-creates a separate protected 30s preview clip if no Premiere is uploaded.'}
              </p>
            </div>

            {/* Trackout Stems ZIP Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('stems');
              }}
              onDragLeave={() => setDragTarget('')}
              onDrop={(e) => handleDrop(e, 'stems')}
              className={`sm:col-span-2 rounded-xl border border-dashed p-4 transition-colors space-y-3 ${
                dragTarget === 'stems'
                  ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                  : 'border-white/15 bg-[#0A0A0C]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <FolderArchive className="w-4 h-4 text-[#3B82F6]" />
                  <span>Trackout Stems Archive</span>
                </div>
                {stemFileName && (
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <button
                      type="button"
                      onClick={() => {
                        setStemFileName('');
                        setStemDisplayLabel('');
                      }}
                      aria-label="Remove uploaded stems archive"
                      className="p-0.5 text-[#A1A1AA] hover:text-red-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#14141F] hover:bg-[#1B1B2A] border border-white/10 text-xs text-[#D4D4D8] truncate">
                {uploadingSlot === 'stems'
                  ? `Uploading Stems (${uploadProgress}%)...`
                  : stemDisplayLabel || stemFileName
                  ? `Ready: ${stemDisplayLabel || stemFileName}`
                  : 'Drop Stems .ZIP / .WAV (max 120 MB)'}
                <input
                  type="file"
                  accept=".zip,.wav,application/zip,audio/wav"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    handleUploadAsset(file, 'stems');
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        {/* 4. Storefront Placement & Deliverable Flags */}
        <div className="space-y-4 border-t border-white/[0.08] pt-6">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4D4D8]">
            <Sparkles className="w-4 h-4 text-[#EF4444]" />
            <span>4. Storefront Visibility &amp; Deliverables</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-[#D4D4D8]">
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#0A0A0C] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="accent-[#E53935]"
              />
              <span>Featured Showcase</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#0A0A0C] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={trending}
                onChange={(e) => setTrending(e.target.checked)}
                className="accent-[#E53935]"
              />
              <span>Trending Rotation</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#0A0A0C] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={isNewRelease}
                onChange={(e) => setIsNewRelease(e.target.checked)}
                className="accent-[#E53935]"
              />
              <span>New Release</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#0A0A0C] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={hasWav}
                onChange={(e) => setHasWav(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              <span>WAV Master Ready</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#0A0A0C] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={hasStems}
                onChange={(e) => setHasStems(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              <span>Stems Available</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#0A0A0C] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Published Live</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-amber-500/[0.08] border border-amber-500/35 cursor-pointer sm:col-span-2">
              <input
                type="checkbox"
                checked={isComingSoon}
                onChange={(e) => setIsComingSoon(e.target.checked)}
                className="accent-amber-400"
              />
              <div>
                <span className="font-semibold text-amber-300">Coming Soon Tag</span>
                <p className="text-[11px] text-[#A1A1AA]">
                  Shows a Coming Soon badge and pauses checkout until you turn it off.
                </p>
              </div>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || Boolean(uploadingSlot)}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-50 text-white rounded-xl transition-colors min-h-[48px]"
        >
          <Plus className="w-4 h-4" />
          <span>
            {saving
              ? 'Saving to Catalog...'
              : editingBeat
              ? 'Save Beat Changes'
              : 'Publish Beat to Buyer Store'}
          </span>
        </button>
      </form>

      {/* Right 4 Columns: Live Buyer Card & License Sheet Preview */}
      <aside className="lg:col-span-4 min-w-0 space-y-4 lg:sticky lg:top-24">
        <div className="bg-[#111114] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#EF4444]">
                Live Buyer Preview
              </p>
              <h3 className="font-semibold text-base text-[#F4F4F6]">
                Marketplace Card View
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsAuditioning((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#17171C] hover:bg-[#22222A] text-white border border-white/10 rounded-lg"
            >
              {isAuditioning ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-[#EF4444]" />
                  <span>Stop Audio</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-[#EF4444]" />
                  <span>Test Audio</span>
                </>
              )}
            </button>
          </div>

          <BeatCard
            beat={previewBeat}
            isPlaying={isAuditioning}
            isCurrentTrack={isAuditioning}
            currency="UGX"
            onTogglePlay={() => setIsAuditioning((p) => !p)}
            onBuyBeat={() => {}}
          />

          <div className="p-3.5 rounded-xl bg-[#0A0A0C] border border-white/[0.06] space-y-2 text-xs">
            <p className="font-mono uppercase tracking-wider text-[11px] text-[#A1A1AA]">
              Buyer License Sheet Details
            </p>
            <p className="text-[#D4D4D8] leading-relaxed">
              {description.trim() || 'Add artist notes above to highlight hook pockets, 808 style, or vocal fit for buyers.'}
            </p>
            <div className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-[#EF4444]">
              <span>Mood: {mood || '—'}</span>
              <span>·</span>
              <span>Duration: {formatDuration(durationSec)}</span>
              <span>·</span>
              <span>{isPublished ? 'Visible in Store' : 'Saved as Draft'}</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
