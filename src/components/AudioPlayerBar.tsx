import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, ShoppingBag, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { Beat, CurrencyCode } from '../types';
import { formatMoney } from '../data/initialCatalog';
import {
  getInstantPlayableAudioUrl,
  getSynthesizedBeatBlobUrl,
  probeBackendAudioSupport,
} from '../lib/clientAudio';
import { BeatArtwork } from './BeatArtwork';
import {
  extractFirestoreMediaId,
  getCachedFirestoreMediaBlobUrl,
  isFirestoreMediaUrl,
  resolveFirestoreMedia,
} from '../lib/firestoreAudio';

const PREVIEW_LIMIT_SEC = 30;

interface AudioPlayerBarProps {
  currentBeat: Beat | null;
  isPlaying: boolean;
  currency: CurrencyCode;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onBuyCurrent: (beat: Beat) => void;
  onPreviewLimitReached?: (beat: Beat) => void;
  onPlayCountIncrement?: (beatId: string) => void;
  hiddenUi?: boolean;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  currentBeat,
  isPlaying,
  currency,
  onTogglePlay,
  onPrev,
  onNext,
  onBuyCurrent,
  onPreviewLimitReached,
  onPlayCountIncrement,
  hiddenUi = false,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);
  const lastTrackedBeatRef = useRef<string | null>(null);
  const previewReachedRef = useRef<boolean>(false);
  const fallbackUsedRef = useRef<boolean>(false);
  const loadingMediaKeyRef = useRef<string | null>(null);
  const isPlayingRef = useRef<boolean>(isPlaying);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    probeBackendAudioSupport().then((hasBackend) => {
      const el = audioRef.current;
      const hasUploaded = Boolean(currentBeat?.mp3FileName || currentBeat?.wavFileName);
      if (hasBackend && el && hasUploaded && el.paused && currentBeat?.previewUrl.startsWith('/api/')) {
        el.src = currentBeat.previewUrl;
        el.load();
      }
    });
  }, [currentBeat]);

  const previewDuration = useMemo(() => {
    if (!currentBeat) return PREVIEW_LIMIT_SEC;
    if (duration > 0) return Math.min(duration, PREVIEW_LIMIT_SEC);
    return Math.min(currentBeat.durationSec || PREVIEW_LIMIT_SEC, PREVIEW_LIMIT_SEC);
  }, [currentBeat, duration]);

  // Deterministic waveform profile per beat
  const waveformBars = useMemo(() => {
    const id = currentBeat?.id || 'default';
    let seed = 0;
    for (let i = 0; i < id.length; i++) seed += id.charCodeAt(i) * (i + 1);
    return Array.from({ length: 44 }).map((_, idx) => {
      const val = Math.abs(Math.sin((idx + 1) * 0.45 + seed * 0.13) * 0.7 + Math.cos(idx * 0.9) * 0.3);
      return Math.max(0.22, Math.min(1, val));
    });
  }, [currentBeat?.id]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !currentBeat) return;

    const trackKey = `${currentBeat.id}|${currentBeat.previewUrl}`;
    const isFsMedia = isFirestoreMediaUrl(currentBeat.previewUrl);

    if (el.getAttribute('data-beat-key') !== trackKey) {
      el.setAttribute('data-beat-key', trackKey);
      fallbackUsedRef.current = false;
      loadingMediaKeyRef.current = null;
      setIsLoadingMedia(false);
      setCurrentTime(0);
      setDuration(0);
      setPreviewEnded(false);
      previewReachedRef.current = false;

      if (isFsMedia) {
        const mediaId = extractFirestoreMediaId(currentBeat.previewUrl);
        const cachedBlobUrl = getCachedFirestoreMediaBlobUrl(mediaId);
        if (cachedBlobUrl) {
          el.src = cachedBlobUrl;
          el.load();
        } else {
          el.removeAttribute('src');
          loadingMediaKeyRef.current = trackKey;
          setIsLoadingMedia(true);
          resolveFirestoreMedia(mediaId).then((resolved) => {
            if (el.getAttribute('data-beat-key') !== trackKey) return;
            loadingMediaKeyRef.current = null;
            setIsLoadingMedia(false);
            if (resolved?.blobUrl) {
              el.src = resolved.blobUrl;
              el.load();
            } else {
              fallbackUsedRef.current = true;
              el.src = getSynthesizedBeatBlobUrl(currentBeat, PREVIEW_LIMIT_SEC);
              el.load();
            }
            if (isPlayingRef.current) {
              el.play().catch(() => {
                // Ignore autoplay restriction until next gesture
              });
            }
          });
        }
      } else {
        el.src = getInstantPlayableAudioUrl(currentBeat);
        el.load();
      }
    }

    if (isPlaying) {
      if (loadingMediaKeyRef.current === trackKey) {
        // Wait for async Firestore media resolution to start playback
        if (lastTrackedBeatRef.current !== currentBeat.id) {
          lastTrackedBeatRef.current = currentBeat.id;
          onPlayCountIncrement?.(currentBeat.id);
        }
        return;
      }
      if (el.currentTime >= previewDuration - 0.35 || el.ended) {
        try {
          el.currentTime = 0;
        } catch {
          // ignore if stream not ready
        }
        setCurrentTime(0);
        setPreviewEnded(false);
        previewReachedRef.current = false;
      }
      el.play().catch(() => {
        // Fallback to browser-synthesized WAV if direct route failed before error fired
        if (!fallbackUsedRef.current && loadingMediaKeyRef.current !== trackKey) {
          fallbackUsedRef.current = true;
          el.src = getSynthesizedBeatBlobUrl(currentBeat, PREVIEW_LIMIT_SEC);
          el.load();
          el.play().catch(() => {
            // Ignore autoplay block until next user gesture
          });
        }
      });
      if (lastTrackedBeatRef.current !== currentBeat.id) {
        lastTrackedBeatRef.current = currentBeat.id;
        onPlayCountIncrement?.(currentBeat.id);
      }
    } else {
      el.pause();
    }
  }, [currentBeat, isPlaying, previewDuration, onPlayCountIncrement]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  const finishPreview = (el: HTMLAudioElement, targetTime: number) => {
    if (!currentBeat || previewReachedRef.current) return;
    previewReachedRef.current = true;
    el.pause();
    try {
      el.currentTime = targetTime;
    } catch {
      // ignore seek edge cases
    }
    setCurrentTime(targetTime);
    setPreviewEnded(true);
    onPreviewLimitReached?.(currentBeat);
  };

  const handleAudioError = (el: HTMLAudioElement) => {
    if (!currentBeat || fallbackUsedRef.current) return;
    const trackKey = `${currentBeat.id}|${currentBeat.previewUrl}`;
    if (loadingMediaKeyRef.current === trackKey) return;
    fallbackUsedRef.current = true;
    const blobUrl = getSynthesizedBeatBlobUrl(currentBeat, PREVIEW_LIMIT_SEC);
    if (el.src !== blobUrl) {
      el.src = blobUrl;
      el.load();
      if (isPlaying) {
        el.play().catch(() => {
          // Ignore autoplay restriction
        });
      }
    }
  };

  const handleSeekRatio = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !previewDuration) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const targetSec = clamped * previewDuration;
    el.currentTime = targetSec;
    setCurrentTime(targetSec);
    if (targetSec < previewDuration - 0.5) {
      previewReachedRef.current = false;
      setPreviewEnded(false);
    }
  };

  if (!currentBeat) {
    return null;
  }

  const clampedTime = Math.min(currentTime, previewDuration);
  const progressRatio = previewDuration > 0 ? clampedTime / previewDuration : 0;

  return (
    <aside
      aria-label="Audio Preview Player"
      className={
        hiddenUi
          ? 'hidden'
          : 'player-bar fixed bottom-0 inset-x-0 z-40 shadow-2xl'
      }
    >
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          if (t >= previewDuration) {
            finishPreview(e.currentTarget, previewDuration);
            return;
          }
          setCurrentTime(t);
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || currentBeat.durationSec)}
        onEnded={(e) => finishPreview(e.currentTarget, previewDuration)}
        onError={(e) => handleAudioError(e.currentTarget)}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-0 sm:h-[74px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-1.5 sm:gap-6">
        {/* Track Info */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 sm:flex-none sm:w-60">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-md overflow-hidden bg-[#17171C] shrink-0 border border-white/10">
            <BeatArtwork beat={currentBeat} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-semibold text-[#F4F4F6] truncate">
              {currentBeat.title}
            </p>
            <p
              className={`text-[10px] sm:text-[11px] font-mono truncate ${
                previewEnded ? 'text-amber-300 font-semibold' : 'text-[#9A9AA4]'
              }`}
            >
              {isLoadingMedia
                ? 'Loading audio preview…'
                : previewEnded
                  ? '30s Premiere Ended · Purchase Beat'
                  : `30s Premiere · ${currentBeat.genre} · ${currentBeat.bpm} BPM`}
            </p>
          </div>
        </div>

        {/* Transport Controls (compact top row on mobile, centered on desktop) */}
        <div className="flex items-center gap-1.5 sm:gap-3 sm:order-2 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous beat"
            className="p-2 text-[#9A9AA4] hover:text-white transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : previewEnded ? 'Replay 30s premiere' : 'Play 30s premiere'}
            title={isPlaying ? 'Pause' : previewEnded ? 'Replay 30s premiere' : 'Play 30s premiere'}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-[#E53935] hover:bg-[#D32F2F] text-white flex items-center justify-center transition-colors shadow-md shadow-[#E53935]/30"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : previewEnded ? (
              <RotateCcw className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next beat"
            className="p-2 text-[#9A9AA4] hover:text-white transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive 30s Waveform Scrubber */}
        <div className="order-4 sm:order-2 w-full sm:w-auto sm:flex-1 flex items-center gap-2 min-w-0 sm:max-w-xl">
          <span className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[#9A9AA4] w-8 sm:w-9 text-right shrink-0">
            {formatSeconds(clampedTime)}
          </span>

          <div
            role="slider"
            tabIndex={0}
            aria-label="Seek 30-second beat premiere position"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressRatio * 100)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              handleSeekRatio((e.clientX - rect.left) / rect.width);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') handleSeekRatio(progressRatio + 0.05);
              if (e.key === 'ArrowLeft') handleSeekRatio(progressRatio - 0.05);
            }}
            className="flex-1 h-5 flex items-center gap-[2px] cursor-pointer group"
          >
            {waveformBars.map((heightNorm, idx) => {
              const barRatio = (idx + 1) / waveformBars.length;
              const played = barRatio <= progressRatio;
              return (
                <span
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    played
                      ? 'bg-[#E53935]'
                      : 'bg-white/15 group-hover:bg-white/25'
                  }`}
                  style={{ height: `${Math.round(heightNorm * 100)}%` }}
                />
              );
            })}
          </div>

          <span className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[#9A9AA4] w-8 sm:w-9 shrink-0">
            {formatSeconds(previewDuration)}
          </span>
        </div>

        {/* Volume + Quick License Buy CTA */}
        <div className="flex items-center gap-3 sm:order-3 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="p-1.5 text-[#9A9AA4] hover:text-white transition-colors"
            >
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setMuted(false);
                setVolume(Number(e.target.value));
              }}
              aria-label="Volume"
              className="w-20 accent-[#E53935] cursor-pointer"
            />
          </div>

          <button
            type="button"
            disabled={currentBeat.isExclusiveSold}
            onClick={() => onBuyCurrent(currentBeat)}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold disabled:bg-white/10 text-white rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              previewEnded && !currentBeat.isExclusiveSold
                ? 'bg-emerald-600 hover:bg-emerald-500 ring-2 ring-emerald-400/50'
                : 'bg-[#E53935] hover:bg-[#D32F2F]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mono tabular-nums">
              {currentBeat.isExclusiveSold
                ? 'Sold'
                : previewEnded
                  ? `Purchase · ${formatMoney(currentBeat.basePrice, currency)}`
                  : formatMoney(currentBeat.basePrice, currency)}
            </span>
            <span className="sm:hidden">{currentBeat.isExclusiveSold ? 'Sold' : previewEnded ? 'Purchase' : 'Buy'}</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
