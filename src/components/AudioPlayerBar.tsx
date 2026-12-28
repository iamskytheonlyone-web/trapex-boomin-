import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, ShoppingBag, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { Beat, CurrencyCode } from '../types';
import { formatMoney } from '../data/initialCatalog';
import { normalizeWebAudioUrl } from '../lib/clientAudio';
import { BeatArtwork } from './BeatArtwork';
import {
  extractFirestoreMediaId,
  isFirestoreMediaUrl,
  resolveFirestoreMediaBytes,
} from '../lib/firestoreAudio';
import { fetchProtectedServerPreview, unmaskPreviewEnvelope } from '../lib/previewClip';

const PREVIEW_LIMIT_SEC = 30;
const FADE_OUT_SEC = 2;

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

function getOrCreateAudioContext(ref: React.MutableRefObject<AudioContext | null>): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ref.current || ref.current.state === 'closed') {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    ref.current = new Ctx();
  }
  return ref.current;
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
  // Web Audio API streaming engine — deliberately avoids HTML <audio src="...">
  // so browser download managers (FDM, IDM, media sniffers) cannot capture beat streams.
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const bufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const activeBufferRef = useRef<AudioBuffer | null>(null);
  const activeTrackKeyRef = useRef<string>('');
  const playbackStartCtxTimeRef = useRef<number>(0);
  const offsetSecRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const volumeRef = useRef<number>(0.85);
  const mutedRef = useRef<boolean>(false);
  const previewReachedRef = useRef<boolean>(false);
  const lastTrackedBeatRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    volumeRef.current = volume;
    mutedRef.current = muted;
    const gain = gainNodeRef.current;
    const ctx = audioCtxRef.current;
    if (gain && ctx) {
      const targetGain = muted ? 0 : volume;
      try {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setValueAtTime(targetGain, ctx.currentTime);
      } catch {
        gain.gain.value = targetGain;
      }
    }
  }, [volume, muted]);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopSourceNode = useCallback(() => {
    const src = sourceNodeRef.current;
    if (src) {
      sourceNodeRef.current = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore if already stopped
      }
      try {
        src.disconnect();
      } catch {
        // Ignore disconnect edge cases
      }
    }
    stopRaf();
  }, [stopRaf]);

  const getPreviewDuration = useCallback(
    (buf?: AudioBuffer | null) => {
      const rawDur = buf?.duration ?? duration;
      if (rawDur > 0) return Math.min(rawDur, PREVIEW_LIMIT_SEC);
      return Math.min(currentBeat?.durationSec || PREVIEW_LIMIT_SEC, PREVIEW_LIMIT_SEC);
    },
    [currentBeat?.durationSec, duration]
  );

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

  const finishPreview = useCallback(
    (targetTime: number) => {
      if (!currentBeat || previewReachedRef.current) return;
      previewReachedRef.current = true;
      stopSourceNode();
      offsetSecRef.current = targetTime;
      setCurrentTime(targetTime);
      setPreviewEnded(true);
      onPreviewLimitReached?.(currentBeat);
    },
    [currentBeat, onPreviewLimitReached, stopSourceNode]
  );

  const startBufferPlayback = useCallback(
    (buffer: AudioBuffer, startOffsetSec: number) => {
      const ctx = getOrCreateAudioContext(audioCtxRef);
      if (!ctx) return;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {
          // Will unlock on next tap/click gesture
        });
      }

      if (!gainNodeRef.current) {
        const g = ctx.createGain();
        g.connect(ctx.destination);
        gainNodeRef.current = g;
      }

      stopSourceNode();

      const maxDur = Math.min(buffer.duration, PREVIEW_LIMIT_SEC);
      const safeStart = Math.max(0, Math.min(startOffsetSec, maxDur));
      const remaining = maxDur - safeStart;
      if (remaining <= 0.05) {
        finishPreview(maxDur);
        return;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const gainNode = gainNodeRef.current;
      const baseVol = mutedRef.current ? 0 : volumeRef.current;
      const now = ctx.currentTime;

      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(baseVol, now);

      // Smooth 2-second fade-out approaching the 30s preview cutoff
      const fadeStartOffset = Math.max(0, maxDur - FADE_OUT_SEC);
      if (safeStart >= fadeStartOffset && FADE_OUT_SEC > 0) {
        const fracLeft = Math.max(0, (maxDur - safeStart) / FADE_OUT_SEC);
        gainNode.gain.setValueAtTime(baseVol * fracLeft, now);
        gainNode.gain.linearRampToValueAtTime(0, now + remaining);
      } else {
        const timeUntilFade = fadeStartOffset - safeStart;
        gainNode.gain.setValueAtTime(baseVol, now + timeUntilFade);
        gainNode.gain.linearRampToValueAtTime(0, now + remaining);
      }

      source.connect(gainNode);
      sourceNodeRef.current = source;
      playbackStartCtxTimeRef.current = now;
      offsetSecRef.current = safeStart;

      source.onended = () => {
        if (sourceNodeRef.current === source) {
          sourceNodeRef.current = null;
          stopRaf();
          const elapsed = safeStart + (ctx.currentTime - now);
          if (elapsed >= maxDur - 0.25 && isPlayingRef.current) {
            finishPreview(maxDur);
          }
        }
      };

      try {
        source.start(now, safeStart, remaining);
      } catch {
        return;
      }

      const tick = () => {
        if (!sourceNodeRef.current || !isPlayingRef.current) return;
        const pos = Math.min(maxDur, safeStart + (ctx.currentTime - now));
        offsetSecRef.current = pos;
        setCurrentTime(pos);
        if (pos >= maxDur - 0.04) {
          finishPreview(maxDur);
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [finishPreview, stopRaf, stopSourceNode]
  );

  // Load & decode preview buffer in memory (capped at 30s) whenever the track changes
  useEffect(() => {
    if (!currentBeat) {
      stopSourceNode();
      activeBufferRef.current = null;
      activeTrackKeyRef.current = '';
      abortRef.current?.abort();
      return;
    }

    const trackKey = `${currentBeat.id}|${currentBeat.previewUrl}`;
    if (activeTrackKeyRef.current === trackKey) return;

    activeTrackKeyRef.current = trackKey;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    stopSourceNode();
    activeBufferRef.current = null;
    offsetSecRef.current = 0;
    previewReachedRef.current = false;
    setCurrentTime(0);
    setDuration(0);
    setPreviewEnded(false);
    setLoadError('');

    const cached = bufferCacheRef.current.get(trackKey);
    if (cached) {
      activeBufferRef.current = cached;
      setDuration(Math.min(cached.duration, PREVIEW_LIMIT_SEC));
      setIsLoadingMedia(false);
      if (isPlayingRef.current) {
        startBufferPlayback(cached, 0);
      }
      return;
    }

    const ctx = getOrCreateAudioContext(audioCtxRef);
    if (!ctx) {
      setLoadError('Audio playback unavailable');
      return;
    }

    setIsLoadingMedia(true);

    const loadBytes = async (): Promise<ArrayBuffer | null> => {
      const rawUrl = (currentBeat.previewUrl || '').trim();
      if (!rawUrl) return null;

      if (isFirestoreMediaUrl(rawUrl)) {
        const mediaId = extractFirestoreMediaId(rawUrl);
        if (!mediaId) return null;
        return resolveFirestoreMediaBytes(mediaId);
      }

      if (rawUrl.startsWith('/api/')) {
        return fetchProtectedServerPreview(rawUrl, controller.signal);
      }

      const fetchUrl = /^https?:\/\//i.test(rawUrl)
        ? normalizeWebAudioUrl(rawUrl)
        : rawUrl;
      if (!fetchUrl) return null;

      const res = await fetch(fetchUrl, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html') || ct.includes('application/json')) {
        return null;
      }
      const rawBuf = await res.arrayBuffer();
      return unmaskPreviewEnvelope(rawBuf);
    };

    loadBytes()
      .then(async (bytes) => {
        if (controller.signal.aborted || activeTrackKeyRef.current !== trackKey) return;
        if (!bytes || bytes.byteLength === 0) {
          setIsLoadingMedia(false);
          setLoadError('Preview unavailable');
          return;
        }
        try {
          const decodeCopy = bytes.slice(0);
          new Uint8Array(bytes).fill(0);
          const decoded = await ctx.decodeAudioData(decodeCopy);
          if (controller.signal.aborted || activeTrackKeyRef.current !== trackKey) return;

          // Keep a compact LRU-like cache of decoded buffers (max 12 beats in memory)
          if (bufferCacheRef.current.size >= 12) {
            const firstKey = bufferCacheRef.current.keys().next().value;
            if (firstKey) bufferCacheRef.current.delete(firstKey);
          }
          bufferCacheRef.current.set(trackKey, decoded);
          activeBufferRef.current = decoded;
          setDuration(Math.min(decoded.duration, PREVIEW_LIMIT_SEC));
          setIsLoadingMedia(false);
          if (isPlayingRef.current) {
            startBufferPlayback(decoded, offsetSecRef.current);
          }
        } catch {
          if (controller.signal.aborted || activeTrackKeyRef.current !== trackKey) return;
          setIsLoadingMedia(false);
          setLoadError('Preview unavailable');
        }
      })
      .catch(() => {
        if (controller.signal.aborted || activeTrackKeyRef.current !== trackKey) return;
        setIsLoadingMedia(false);
        setLoadError('Preview unavailable');
      });

    return () => {
      controller.abort();
    };
  }, [currentBeat, startBufferPlayback, stopSourceNode]);

  // Play / Pause synchronization
  useEffect(() => {
    if (!currentBeat) return;

    if (isPlaying) {
      const ctx = getOrCreateAudioContext(audioCtxRef);
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      if (lastTrackedBeatRef.current !== currentBeat.id) {
        lastTrackedBeatRef.current = currentBeat.id;
        onPlayCountIncrement?.(currentBeat.id);
      }

      const buf = activeBufferRef.current;
      if (!buf) return;

      const maxDur = getPreviewDuration(buf);
      let startAt = offsetSecRef.current;
      if (startAt >= maxDur - 0.35 || previewReachedRef.current) {
        startAt = 0;
        offsetSecRef.current = 0;
        setCurrentTime(0);
        setPreviewEnded(false);
        previewReachedRef.current = false;
      }

      if (!sourceNodeRef.current) {
        startBufferPlayback(buf, startAt);
      }
    } else {
      if (sourceNodeRef.current && audioCtxRef.current) {
        const elapsed = audioCtxRef.current.currentTime - playbackStartCtxTimeRef.current;
        const maxDur = getPreviewDuration(activeBufferRef.current);
        offsetSecRef.current = Math.max(0, Math.min(maxDur, offsetSecRef.current + elapsed));
        setCurrentTime(offsetSecRef.current);
      }
      stopSourceNode();
    }
  }, [currentBeat, isPlaying, getPreviewDuration, onPlayCountIncrement, startBufferPlayback, stopSourceNode]);

  // Cleanup AudioContext on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopSourceNode();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopSourceNode]);

  const handleSeekRatio = (ratio: number) => {
    if (!previewDuration) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const targetSec = clamped * previewDuration;
    offsetSecRef.current = targetSec;
    setCurrentTime(targetSec);
    if (targetSec < previewDuration - 0.5) {
      previewReachedRef.current = false;
      setPreviewEnded(false);
    }
    const buf = activeBufferRef.current;
    if (buf && isPlayingRef.current) {
      startBufferPlayback(buf, targetSec);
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
      onContextMenu={(e) => e.preventDefault()}
      className={
        hiddenUi
          ? 'hidden'
          : 'player-bar fixed bottom-0 inset-x-0 z-40 shadow-2xl select-none'
      }
    >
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
                loadError
                  ? 'text-red-400'
                  : previewEnded
                    ? 'text-amber-300 font-semibold'
                    : 'text-[#9A9AA4]'
              }`}
            >
              {isLoadingMedia
                ? 'Loading audio preview…'
                : loadError
                  ? loadError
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
            disabled={
              currentBeat.isExclusiveSold ||
              Boolean(currentBeat.isComingSoon) ||
              currentBeat.tags.some((t) => t.trim().toLowerCase() === 'coming soon')
            }
            onClick={() => onBuyCurrent(currentBeat)}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold disabled:bg-white/10 disabled:text-amber-300 text-white rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              previewEnded && !currentBeat.isExclusiveSold && !currentBeat.isComingSoon
                ? 'bg-emerald-600 hover:bg-emerald-500 ring-2 ring-emerald-400/50'
                : 'bg-[#E53935] hover:bg-[#D32F2F]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mono tabular-nums">
              {currentBeat.isExclusiveSold
                ? 'Sold'
                : currentBeat.isComingSoon || currentBeat.tags.some((t) => t.trim().toLowerCase() === 'coming soon')
                  ? 'Coming Soon'
                  : previewEnded
                    ? `Purchase · ${formatMoney(currentBeat.basePrice, currency)}`
                    : formatMoney(currentBeat.basePrice, currency)}
            </span>
            <span className="sm:hidden">
              {currentBeat.isExclusiveSold
                ? 'Sold'
                : currentBeat.isComingSoon || currentBeat.tags.some((t) => t.trim().toLowerCase() === 'coming soon')
                  ? 'Soon'
                  : previewEnded
                    ? 'Purchase'
                    : 'Buy'}
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
};
