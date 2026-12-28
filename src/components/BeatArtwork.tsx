import React, { useEffect, useState } from 'react';
import { Beat } from '../types';
import {
  extractFirestoreMediaId,
  getCachedFirestoreMediaBlobUrl,
  isFirestoreMediaUrl,
  resolveFirestoreMedia,
} from '../lib/firestoreAudio';

interface BeatArtworkProps {
  beat: Pick<Beat, 'id' | 'title' | 'genre' | 'bpm' | 'musicalKey' | 'artworkUrl'>;
  className?: string;
}

const GENRE_ACCENTS: Record<string, { primary: string; secondary: string }> = {
  Trap: { primary: '#E53935', secondary: '#3B82F6' },
  Drill: { primary: '#6366F1', secondary: '#2563EB' },
  'UK Drill': { primary: '#4F46E5', secondary: '#1D4ED8' },
  'Hip-Hop': { primary: '#EF4444', secondary: '#0EA5E9' },
  Afrobeat: { primary: '#D97706', secondary: '#E53935' },
  Afropop: { primary: '#F59E0B', secondary: '#EC4899' },
  Amapiano: { primary: '#F97316', secondary: '#14B8A6' },
  'Afro-Fusion': { primary: '#EA580C', secondary: '#FACC15' },
  Afroswing: { primary: '#FB923C', secondary: '#6366F1' },
  Dancehall: { primary: '#FACC15', secondary: '#16A34A' },
  Reggae: { primary: '#16A34A', secondary: '#EAB308' },
  Reggaeton: { primary: '#F43F5E', secondary: '#F97316' },
  Soca: { primary: '#EAB308', secondary: '#EF4444' },
  Zouk: { primary: '#EC4899', secondary: '#06B6D4' },
  Latin: { primary: '#F97316', secondary: '#E11D48' },
  'R&B': { primary: '#9333EA', secondary: '#38BDF8' },
  'Boom Bap': { primary: '#A855F7', secondary: '#64748B' },
  'Melodic Trap': { primary: '#E53935', secondary: '#06B6D4' },
  Rage: { primary: '#DC2626', secondary: '#A855F7' },
  Pluggnb: { primary: '#C084FC', secondary: '#38BDF8' },
  Phonk: { primary: '#BE123C', secondary: '#7C3AED' },
  'Lo-Fi': { primary: '#64748B', secondary: '#0EA5E9' },
  Kidandali: { primary: '#F59E0B', secondary: '#E53935' },
  'Bongo Flava': { primary: '#10B981', secondary: '#F59E0B' },
  Gengetone: { primary: '#EF4444', secondary: '#FACC15' },
  Gqom: { primary: '#E11D48', secondary: '#334155' },
  Kwaito: { primary: '#059669', secondary: '#EA580C' },
  Pop: { primary: '#EC4899', secondary: '#8B5CF6' },
  Soul: { primary: '#B45309', secondary: '#9333EA' },
  Gospel: { primary: '#EAB308', secondary: '#38BDF8' },
  Funk: { primary: '#D946EF', secondary: '#F97316' },
  Disco: { primary: '#F472B6', secondary: '#22D3EE' },
  House: { primary: '#06B6D4', secondary: '#8B5CF6' },
  Electronic: { primary: '#0EA5E9', secondary: '#22C55E' },
  EDM: { primary: '#3B82F6', secondary: '#EC4899' },
  Dubstep: { primary: '#7C3AED', secondary: '#14B8A6' },
  'UK Garage': { primary: '#0284C7', secondary: '#F59E0B' },
  Rock: { primary: '#B91C1C', secondary: '#64748B' },
  Jazz: { primary: '#D97706', secondary: '#3B82F6' },
  Acoustic: { primary: '#A16207', secondary: '#10B981' },
  Ambient: { primary: '#0891B2', secondary: '#6366F1' },
  Cinematic: { primary: '#475569', secondary: '#E53935' },
  Country: { primary: '#B45309', secondary: '#CA8A04' },
  Other: { primary: '#E53935', secondary: '#64748B' },
};

export const BeatArtwork: React.FC<BeatArtworkProps> = ({ beat, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [resolvedFsUrl, setResolvedFsUrl] = useState<string>(() => {
    if (isFirestoreMediaUrl(beat.artworkUrl)) {
      return getCachedFirestoreMediaBlobUrl(extractFirestoreMediaId(beat.artworkUrl));
    }
    return '';
  });
  const accent = GENRE_ACCENTS[beat.genre] || GENRE_ACCENTS.Trap;

  useEffect(() => {
    setImgFailed(false);
    if (!isFirestoreMediaUrl(beat.artworkUrl)) {
      setResolvedFsUrl('');
      return;
    }
    const mediaId = extractFirestoreMediaId(beat.artworkUrl);
    const cached = getCachedFirestoreMediaBlobUrl(mediaId);
    if (cached) {
      setResolvedFsUrl(cached);
      return;
    }
    let cancelled = false;
    resolveFirestoreMedia(mediaId).then((resolved) => {
      if (!cancelled && resolved?.blobUrl) {
        setResolvedFsUrl(resolved.blobUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [beat.artworkUrl]);

  const effectiveSrc = isFirestoreMediaUrl(beat.artworkUrl)
    ? resolvedFsUrl
    : beat.artworkUrl;

  if (effectiveSrc && !imgFailed) {
    return (
      <img
        src={effectiveSrc}
        alt={`${beat.title} — ${beat.genre} beat cover artwork by TRAPEX BOOMIN`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  // Bespoke studio geometric vinyl & waveform cover artwork for secondary beats or fallback
  const seed = beat.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const ringCount = 4 + (seed % 3);

  return (
    <div
      className={`relative w-full h-full bg-[#12121A] overflow-hidden flex items-center justify-center select-none ${className}`}
      aria-label={`${beat.title} studio artwork`}
    >
      <svg viewBox="0 0 400 400" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`grad-${beat.id}`} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor={accent.primary} stopOpacity="0.38" />
            <stop offset="55%" stopColor={accent.secondary} stopOpacity="0.14" />
            <stop offset="100%" stopColor="#0A0A0C" stopOpacity="1" />
          </radialGradient>
        </defs>
        <rect width="400" height="400" fill={`url(#grad-${beat.id})`} />
        {Array.from({ length: ringCount }).map((_, idx) => {
          const r = 56 + idx * 32;
          return (
            <circle
              key={idx}
              cx="200"
              cy="200"
              r={r}
              fill="none"
              stroke={idx % 2 === 0 ? accent.primary : accent.secondary}
              strokeOpacity={0.28 - idx * 0.03}
              strokeWidth="1.25"
              strokeDasharray={idx % 2 === 1 ? '6 8' : undefined}
            />
          );
        })}
        <g transform="translate(80, 260)">
          {Array.from({ length: 24 }).map((_, i) => {
            const h = 14 + (((seed * (i + 3)) % 42));
            return (
              <rect
                key={i}
                x={i * 10}
                y={48 - h}
                width="5"
                height={h}
                rx="2"
                fill={i % 3 === 0 ? accent.secondary : accent.primary}
                fillOpacity="0.65"
              />
            );
          })}
        </g>
      </svg>
      <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0C]/90 via-transparent to-transparent flex flex-col justify-end p-4">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#A1A1AA] truncate">
          {beat.genre} · {beat.bpm} BPM
        </p>
        <p className="text-lg font-display font-bold text-[#F4F4F6] truncate leading-tight">
          {beat.title}
        </p>
      </div>
    </div>
  );
};
