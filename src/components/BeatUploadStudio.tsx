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
  getSynthesizedBeatBlobUrl,
  normalizeWebAudioUrl,
} from '../lib/clientAudio';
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
  const [priceUgx, setPriceUgx] = useState(100000);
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

  const [uploadingAsset, setUploadingAsset] = useState<'' | 'artwork' | 'preview' | 'wav' | 'stems'>('');
  const [uploadError, setUploadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dragTarget, setDragTarget] = useState<string>('');
  const [isAuditioning, setIsAuditioning] = useState(false);

  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);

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
      setPriceUgx(usdToUgx(editingBeat.basePrice || ugxToUsd(100000)));
      setTags(editingBeat.tags || []);
      setArtworkUrl(editingBeat.artworkUrl || '');
      setCustomPreviewUrl(
        /^https?:\/\//i.test(editingBeat.previewUrl || '') ? editingBeat.previewUrl : ''
      );
      setMp3FileName(editingBeat.mp3FileName || '');
      setWavFileName(editingBeat.wavFileName || '');
      setStemFileName(editingBeat.stemFileName || '');
      setHasWav(editingBeat.hasWav);
      setHasStems(editingBeat.hasStems);
      setFeatured(editingBeat.featured);
      setTrending(editingBeat.trending);
      setIsNewRelease(editingBeat.isNewRelease);
      setIsPublished(editingBeat.isPublished);
      setUploadError('');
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
    setPriceUgx(100000);
    setTags(['Dark 808', 'Club Anthem']);
    setTagInput('');
    setArtworkUrl('');
    setCustomPreviewUrl('');
    setMp3FileName('');
    setWavFileName('');
    setStemFileName('');
    setHasWav(true);
    setHasStems(true);
    setFeatured(true);
    setTrending(false);
    setIsNewRelease(true);
    setIsPublished(true);
    setUploadError('');
    setIsAuditioning(false);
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

  const handleUploadAsset = async (
    file: File | undefined,
    assetType: 'artwork' | 'preview' | 'wav' | 'stems'
  ) => {
    if (!file || !user) return;
    setUploadError('');
    setUploadingAsset(assetType);

    if (assetType === 'preview' || assetType === 'wav') {
      detectAudioDuration(file);
    }

    try {
      const idToken = await user.getIdToken();
      const form = new FormData();
      form.append('file', file);
      form.append('assetType', assetType);

      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body: form,
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) {
        setUploadError(
          `Direct file upload requires the full-stack server. Paste a hosted web URL instead for ${assetType}.`
        );
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error || `Failed to upload ${assetType}.`);
        return;
      }

      if (assetType === 'artwork') setArtworkUrl(data.url);
      if (assetType === 'preview') {
        setMp3FileName(data.fileName);
        setCustomPreviewUrl('');
        setIsAuditioning(false);
      }
      if (assetType === 'wav') {
        setWavFileName(data.fileName);
        setHasWav(true);
      }
      if (assetType === 'stems') {
        setStemFileName(data.fileName);
        setHasStems(true);
      }
    } catch {
      setUploadError(`Network error uploading ${assetType} file.`);
    } finally {
      setUploadingAsset('');
      setDragTarget('');
    }
  };

  const handleDrop = (
    e: React.DragEvent,
    assetType: 'artwork' | 'preview' | 'wav' | 'stems'
  ) => {
    e.preventDefault();
    setDragTarget('');
    const file = e.dataTransfer.files?.[0];
    if (file) handleUploadAsset(file, assetType);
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
    basePrice: Math.max(1, Math.min(50000, ugxToUsd(priceUgx || 100000))),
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
    plays: editingBeat?.plays || 0,
  };

  useEffect(() => {
    const audio = auditionAudioRef.current;
    if (!audio) return;
    if (isAuditioning) {
      audio.src = getInstantPlayableAudioUrl({
        id: draftId,
        genre,
        bpm: Number(bpm) || 140,
        musicalKey: musicalKey || 'C# Minor',
        previewUrl,
      });
      audio.play().catch(() => setIsAuditioning(false));
    } else {
      audio.pause();
    }
  }, [isAuditioning, draftId, genre, bpm, musicalKey, previewUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setUploadError('Please enter a beat title before publishing.');
      return;
    }

    setSaving(true);
    setUploadError('');
    const id =
      editingBeat?.id ||
      `beat-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`;

    const existingBeat = beats.find((b) => b.id === editingBeat?.id);
    const finalPreviewUrl = buildPreviewUrl({
      id,
      genre,
      bpm: Number(bpm) || 140,
      musicalKey: musicalKey.trim() || 'C# Minor',
      mp3FileName,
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
      basePrice: Math.max(1, Math.min(50000, ugxToUsd(priceUgx || 100000))),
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
      handleFirestoreError(err, OperationType.WRITE, `beats/${id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-8 items-start">
      <audio
        ref={auditionAudioRef}
        onEnded={() => setIsAuditioning(false)}
        onError={(e) => {
          const fallback = getSynthesizedBeatBlobUrl({
            id: draftId,
            genre,
            bpm: Number(bpm) || 140,
            musicalKey: musicalKey || 'C# Minor',
          });
          if (e.currentTarget.src !== fallback) {
            e.currentTarget.src = fallback;
            if (isAuditioning) {
              e.currentTarget.play().catch(() => setIsAuditioning(false));
            }
          }
        }}
        className="hidden"
      />

      {/* Left 8 Columns: Full Producer Release Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-8 min-w-0 bg-[#111118] border border-white/[0.08] rounded-2xl p-4 sm:p-8 space-y-8"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-5">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#8B5CF6]">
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

        {/* 1. Identity & Buyer Notes */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4D4D8]">
            <Music2 className="w-4 h-4 text-[#8B5CF6]" />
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
                placeholder="e.g. Midnight Kampala"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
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
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="studio-genre" className="text-xs text-[#A1A1AA]">
                Primary Genre *
              </label>
              <select
                id="studio-genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value as Genre)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
              >
                {GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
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
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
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
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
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
              <div className="flex items-center bg-[#09090D] border border-white/10 rounded-lg overflow-hidden">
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
                className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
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
                className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="studio-price" className="text-xs text-[#A1A1AA]">
                MP3 Price (UGX) *
              </label>
              <input
                id="studio-price"
                type="number"
                min={3700}
                max={185000000}
                step={1000}
                required
                value={priceUgx}
                onChange={(e) => setPriceUgx(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
              <p className="text-[11px] font-mono text-[#8B5CF6]">
                ≈ {formatMoney(ugxToUsd(priceUgx || 0), 'USD')}
              </p>
            </div>
          </div>

          {/* Interactive Tag Builder */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span className="inline-flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#8B5CF6]" />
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
                className="flex-1 px-3 py-2 text-sm bg-[#09090D] border border-white/10 rounded-lg text-[#F4F4F6] outline-none"
              />
              <button
                type="button"
                onClick={() => addTag(tagInput)}
                className="px-4 py-2 text-xs font-semibold bg-[#181824] hover:bg-[#242436] text-white border border-white/10 rounded-lg whitespace-nowrap"
              >
                Add Tag
              </button>
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#7C3AED]/15 border border-[#7C3AED]/40 text-xs text-[#E4E4E7]"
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
                  className="text-[11px] font-mono px-2 py-1 rounded bg-[#09090D] hover:bg-white/5 border border-white/[0.07] text-[#A1A1AA] hover:text-white"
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
            <Upload className="w-4 h-4 text-[#8B5CF6]" />
            <span>3. Cover Artwork &amp; Master Audio Files</span>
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
                  ? 'border-[#7C3AED] bg-[#7C3AED]/10'
                  : 'border-white/15 bg-[#09090D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <ImageIcon className="w-4 h-4 text-[#8B5CF6]" />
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
                {uploadingAsset === 'artwork'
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#111118] border border-white/10 rounded text-[#A1A1AA]"
              />
            </div>

            {/* MP3 Preview Master Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('preview');
              }}
              onDragLeave={() => setDragTarget('')}
              onDrop={(e) => handleDrop(e, 'preview')}
              className={`rounded-xl border border-dashed p-4 transition-colors space-y-3 ${
                dragTarget === 'preview'
                  ? 'border-[#7C3AED] bg-[#7C3AED]/10'
                  : 'border-white/15 bg-[#09090D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <FileAudio className="w-4 h-4 text-[#8B5CF6]" />
                  <span>Tagged MP3 Preview / Lease</span>
                </div>
                {mp3FileName && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              </div>

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#14141F] hover:bg-[#1B1B2A] border border-white/10 text-xs text-[#D4D4D8]">
                {uploadingAsset === 'preview'
                  ? 'Uploading MP3...'
                  : mp3FileName
                  ? `Uploaded: ${mp3FileName}`
                  : 'Drop MP3/WAV Preview or Browse'}
                <input
                  type="file"
                  accept=".mp3,.wav,audio/*"
                  className="hidden"
                  onChange={(e) => handleUploadAsset(e.target.files?.[0], 'preview')}
                />
              </label>

              <input
                type="text"
                value={customPreviewUrl}
                onChange={(e) => setCustomPreviewUrl(e.target.value)}
                placeholder="Or paste web MP3/WAV audio URL (https://...)"
                className="w-full px-2.5 py-1.5 text-xs bg-[#111118] border border-white/10 rounded text-[#A1A1AA]"
              />

              <p className="text-[11px] font-mono text-[#71717A] truncate">
                {mp3FileName || customPreviewUrl.trim()
                  ? 'Web audio preview linked & ready to stream.'
                  : 'Optional: uses studio synth preview if omitted.'}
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
                  : 'border-white/15 bg-[#09090D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <Layers className="w-4 h-4 text-[#3B82F6]" />
                  <span>24-Bit WAV Master</span>
                </div>
                {wavFileName && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              </div>

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#14141F] hover:bg-[#1B1B2A] border border-white/10 text-xs text-[#D4D4D8]">
                {uploadingAsset === 'wav'
                  ? 'Uploading WAV...'
                  : wavFileName
                  ? `Ready: ${wavFileName}`
                  : 'Drop 24-Bit WAV or Browse'}
                <input
                  type="file"
                  accept=".wav,audio/wav"
                  className="hidden"
                  onChange={(e) => handleUploadAsset(e.target.files?.[0], 'wav')}
                />
              </label>
            </div>

            {/* Trackout Stems ZIP Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('stems');
              }}
              onDragLeave={() => setDragTarget('')}
              onDrop={(e) => handleDrop(e, 'stems')}
              className={`rounded-xl border border-dashed p-4 transition-colors space-y-3 ${
                dragTarget === 'stems'
                  ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                  : 'border-white/15 bg-[#09090D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <FolderArchive className="w-4 h-4 text-[#3B82F6]" />
                  <span>Trackout Stems Archive</span>
                </div>
                {stemFileName && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              </div>

              <label className="block cursor-pointer text-center py-3 px-3 rounded-lg bg-[#14141F] hover:bg-[#1B1B2A] border border-white/10 text-xs text-[#D4D4D8]">
                {uploadingAsset === 'stems'
                  ? 'Uploading Stems...'
                  : stemFileName
                  ? `Ready: ${stemFileName}`
                  : 'Drop Stems .ZIP / .WAV or Browse'}
                <input
                  type="file"
                  accept=".zip,.wav"
                  className="hidden"
                  onChange={(e) => handleUploadAsset(e.target.files?.[0], 'stems')}
                />
              </label>
            </div>
          </div>
        </div>

        {/* 4. Storefront Placement & Deliverable Flags */}
        <div className="space-y-4 border-t border-white/[0.08] pt-6">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D4D4D8]">
            <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
            <span>4. Storefront Visibility &amp; Deliverables</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-[#D4D4D8]">
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09090D] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="accent-[#7C3AED]"
              />
              <span>Featured Showcase</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09090D] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={trending}
                onChange={(e) => setTrending(e.target.checked)}
                className="accent-[#7C3AED]"
              />
              <span>Trending Rotation</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09090D] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={isNewRelease}
                onChange={(e) => setIsNewRelease(e.target.checked)}
                className="accent-[#7C3AED]"
              />
              <span>New Release</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09090D] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={hasWav}
                onChange={(e) => setHasWav(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              <span>WAV Master Ready</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09090D] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={hasStems}
                onChange={(e) => setHasStems(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              <span>Stems Available</span>
            </label>
            <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09090D] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Published Live</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || Boolean(uploadingAsset)}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white rounded-xl transition-colors min-h-[48px]"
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
        <div className="bg-[#111118] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#8B5CF6]">
                Live Buyer Preview
              </p>
              <h3 className="font-display font-bold text-base text-[#F4F4F6]">
                Marketplace Card View
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsAuditioning((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#181824] hover:bg-[#232334] text-white border border-white/10 rounded-lg"
            >
              {isAuditioning ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-[#8B5CF6]" />
                  <span>Stop Audio</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-[#8B5CF6]" />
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

          <div className="p-3.5 rounded-xl bg-[#09090D] border border-white/[0.06] space-y-2 text-xs">
            <p className="font-mono uppercase tracking-wider text-[11px] text-[#A1A1AA]">
              Buyer License Sheet Details
            </p>
            <p className="text-[#D4D4D8] leading-relaxed">
              {description.trim() || 'Add artist notes above to highlight hook pockets, 808 style, or vocal fit for buyers.'}
            </p>
            <div className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-[#8B5CF6]">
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
