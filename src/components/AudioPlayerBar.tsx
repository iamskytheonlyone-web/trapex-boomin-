import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, ShoppingBag, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { Beat, CurrencyCode } from '../types';
import { formatMoney } from '../data/initialCatalog';
import { BeatArtwork } from './BeatArtwork';

interface AudioPlayerBarProps {
  currentBeat: Beat | null;
  isPlaying: boolean;
  currency: CurrencyCode;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onBuyCurrent: (beat: Beat) => void;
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
  onPlayCountIncrement,
  hiddenUi = false,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const lastTrackedBeatRef = useRef<string | null>(null);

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

    if (el.getAttribute('data-beat-id') !== currentBeat.id) {
      el.setAttribute('data-beat-id', currentBeat.id);
      el.src = currentBeat.previewUrl;
      el.load();
      setCurrentTime(0);
    }

    if (isPlaying) {
      el.play().catch(() => {
        // Ignore autoplay rejection until user gesture
      });
      if (lastTrackedBeatRef.current !== currentBeat.id) {
        lastTrackedBeatRef.current = currentBeat.id;
        onPlayCountIncrement?.(currentBeat.id);
      }
    } else {
      el.pause();
    }
  }, [currentBeat, isPlaying, onPlayCountIncrement]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  const handleSeekRatio = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    el.currentTime = clamped * duration;
    setCurrentTime(el.currentTime);
  };

  if (!currentBeat) {
    return null;
  }

  const progressRatio = duration > 0 ? currentTime / duration : 0;

  return (
    <aside
      aria-label="Audio Preview Player"
      className={
        hiddenUi
          ? 'hidden'
          : 'fixed bottom-0 inset-x-0 z-40 bg-[#0D0D14]/95 backdrop-blur-lg border-t border-white/10 shadow-2xl'
      }
    >
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || currentBeat.durationSec)}
        onEnded={onNext}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-0 sm:h-[74px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-1.5 sm:gap-6">
        {/* Track Info */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 sm:flex-none sm:w-56">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg overflow-hidden bg-[#181824] shrink-0 border border-white/10">
            <BeatArtwork beat={currentBeat} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-display font-bold text-[#F4F4F6] truncate">
              {currentBeat.title}
            </p>
            <p className="text-[10px] sm:text-[11px] text-[#A1A1AA] font-mono truncate">
              {currentBeat.genre} · {currentBeat.bpm} BPM · {currentBeat.musicalKey}
            </p>
          </div>
        </div>

        {/* Transport Controls (compact top row on mobile, centered on desktop) */}
        <div className="flex items-center gap-1.5 sm:gap-3 sm:order-2 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous beat"
            className="p-2 text-[#A1A1AA] hover:text-white transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white flex items-center justify-center transition-colors shadow-md shadow-[#7C3AED]/30"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next beat"
            className="p-2 text-[#A1A1AA] hover:text-white transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Waveform Scrubber (full-width second row on mobile, center-flex on desktop) */}
        <div className="order-4 sm:order-2 w-full sm:w-auto sm:flex-1 flex items-center gap-2 min-w-0 sm:max-w-xl">
          <span className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[#A1A1AA] w-8 sm:w-9 text-right shrink-0">
            {formatSeconds(currentTime)}
          </span>

          <div
            role="slider"
            tabIndex={0}
            aria-label="Seek audio position"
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
                      ? 'bg-gradient-to-t from-[#7C3AED] to-[#3B82F6]'
                      : 'bg-white/15 group-hover:bg-white/25'
                  }`}
                  style={{ height: `${Math.round(heightNorm * 100)}%` }}
                />
              );
            })}
          </div>

          <span className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[#A1A1AA] w-8 sm:w-9 shrink-0">
            {formatSeconds(duration || currentBeat.durationSec)}
          </span>
        </div>

        {/* Volume + Quick License Buy CTA */}
        <div className="flex items-center gap-3 sm:order-3 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="p-1.5 text-[#A1A1AA] hover:text-white transition-colors"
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
              className="w-20 accent-[#7C3AED] cursor-pointer"
            />
          </div>

          <button
            type="button"
            disabled={currentBeat.isExclusiveSold}
            onClick={() => onBuyCurrent(currentBeat)}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:bg-white/10 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{formatMoney(currentBeat.basePrice, currency)}</span>
            <span className="sm:hidden">Buy</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
