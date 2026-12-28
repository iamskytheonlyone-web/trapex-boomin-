import React, { useRef } from 'react';
import { Pause, Play, ShoppingBag } from 'lucide-react';
import { Beat, CurrencyCode } from '../types';
import { formatDuration, formatMoney } from '../data/initialCatalog';
import { BeatArtwork } from './BeatArtwork';

interface BeatCardProps {
  beat: Beat;
  isPlaying: boolean;
  isCurrentTrack: boolean;
  currency: CurrencyCode;
  view?: 'grid' | 'list';
  onTogglePlay: (beat: Beat) => void;
  onBuyBeat: (beat: Beat) => void;
}

export const BeatCard: React.FC<BeatCardProps> = ({
  beat,
  isPlaying,
  isCurrentTrack,
  currency,
  view = 'grid',
  onTogglePlay,
  onBuyBeat,
}) => {
  const cardRef = useRef<HTMLElement | null>(null);
  const active = isCurrentTrack && isPlaying;
  const isComingSoon =
    Boolean(beat.isComingSoon) ||
    beat.tags.some((t) => t.trim().toLowerCase() === 'coming soon');
  const buyDisabled = beat.isExclusiveSold || isComingSoon;
  const deliveredFormats = [
    'MP3',
    beat.hasWav ? 'WAV' : '',
    beat.hasStems ? 'Stems' : '',
  ].filter(Boolean);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotY = (px - 0.5) * 9;
    const rotX = (0.5 - py) * 9;
    cardRef.current.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translate3d(0, -4px, 12px)`;
    cardRef.current.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    cardRef.current.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
  };

  const handlePointerLeave = () => {
    if (!cardRef.current) return;
    cardRef.current.style.transform = '';
  };

  if (view === 'list') {
    return (
      <article className="group beat-card-3d bg-[#111114] border border-white/[0.09] hover:border-[#E53935]/50 rounded-xl p-3 sm:p-4 transition-all duration-300 hover:-translate-y-0.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden bg-[#17171C] shrink-0 border border-white/10">
            <BeatArtwork beat={beat} className="group-hover:scale-105 transition-transform duration-300" />
            <button
              type="button"
              onClick={() => onTogglePlay(beat)}
              aria-label={active ? `Pause ${beat.title}` : `Play 30s premiere of ${beat.title}`}
              className={`absolute inset-0 flex items-center justify-center transition-colors ${
                active ? 'bg-[#E53935]/80 text-white' : 'bg-black/45 hover:bg-[#E53935]/80 text-white'
              }`}
            >
              {active ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="font-semibold text-sm sm:text-base text-[#F4F4F6] truncate">
                {beat.title}
              </h3>
              {beat.isExclusiveSold ? (
                <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
                  Sold
                </span>
              ) : isComingSoon ? (
                <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 border border-amber-400/40 bg-amber-500/10 px-1.5 py-0.5 rounded">
                  Coming Soon
                </span>
              ) : null}
            </div>
            <p className="text-xs font-mono tabular-nums text-[#9A9AA4] truncate">
              <span className="text-[#EF4444]">{beat.genre}</span> · {beat.bpm} BPM · {beat.musicalKey} · {formatDuration(beat.durationSec)}
              {deliveredFormats.length > 0 ? ` · ${deliveredFormats.join('/')}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/[0.06]">
          <div className="text-left sm:text-right">
            <span className="block text-[10px] font-mono uppercase text-[#9A9AA4]">From</span>
            <span className="font-mono tabular-nums text-sm font-semibold text-[#F4F4F6]">
              {formatMoney(beat.basePrice, currency)}
            </span>
          </div>
          <button
            type="button"
            disabled={buyDisabled}
            onClick={() => onBuyBeat(beat)}
            className="btn-primary-red inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-60 disabled:bg-white/10 rounded-md whitespace-nowrap min-h-[40px]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{beat.isExclusiveSold ? 'Sold' : isComingSoon ? 'Coming Soon' : 'Buy Beat'}</span>
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="beat-card-3d-wrap h-full">
      <article
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="group beat-card-3d relative h-full bg-[#111114] border border-white/[0.09] hover:border-[#E53935]/55 rounded-xl overflow-hidden flex flex-col"
      >
        <div className="beat-card-sheen" aria-hidden="true" />
        {/* Square Cover Artwork */}
        <div className="relative aspect-square bg-[#17171C] overflow-hidden">
          <BeatArtwork beat={beat} className="group-hover:scale-[1.06] transition-transform duration-500 ease-out" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />

          {/* Play / Pause Button */}
          <button
            type="button"
            onClick={() => onTogglePlay(beat)}
            aria-label={active ? `Pause ${beat.title}` : `Play 30s premiere of ${beat.title}`}
            title={active ? `Pause ${beat.title}` : 'Listen to 30s beat premiere before purchasing'}
            className={`absolute bottom-3 left-3 w-11 h-11 rounded-full flex items-center justify-center transition-all duration-200 z-10 hover:scale-110 ${
              active
                ? 'bg-[#E53935] text-white shadow-lg shadow-[#E53935]/40'
                : 'bg-black/75 hover:bg-[#E53935] text-white border border-white/20'
            }`}
          >
            {active ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>

          {/* Subtle status when Sold or Coming Soon */}
          {beat.isExclusiveSold ? (
            <div className="absolute top-3 right-3 bg-black/85 border border-white/15 px-2.5 py-1 rounded text-[11px] font-mono uppercase tracking-wider text-amber-300 z-10">
              Sold
            </div>
          ) : isComingSoon ? (
            <div className="absolute top-3 right-3 bg-black/85 border border-amber-400/50 px-2.5 py-1 rounded text-[11px] font-mono uppercase tracking-wider text-amber-300 z-10">
              Coming Soon
            </div>
          ) : null}
        </div>

      {/* Card Body with Zero-Pill Unboxed Metadata */}
      <div className="p-4 flex flex-col flex-1 justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-[#9A9AA4] font-mono tabular-nums truncate">
            <span className="text-[#EF4444] font-medium">{beat.genre}</span>
            <span aria-hidden="true">·</span>
            <span>{beat.bpm} BPM</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{beat.musicalKey}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDuration(beat.durationSec)}</span>
          </div>
          <h3 className="font-semibold text-base text-[#F4F4F6] truncate">
            {beat.title}
          </h3>
          <p className="text-xs text-[#9A9AA4] truncate">
            {beat.producer}
            {beat.mood ? ` · ${beat.mood}` : ''}
          </p>
          {(beat.tags.length > 0 || deliveredFormats.length > 0) && (
            <p className="text-[11px] text-[#71717A] font-mono truncate pt-0.5">
              {beat.tags.slice(0, 3).join(' · ')}
              {beat.tags.length > 0 && deliveredFormats.length > 0 ? ' — ' : ''}
              <span className="text-[#9A9AA4]">{deliveredFormats.join('/')}</span>
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3">
          <div>
            <span className="block text-[11px] text-[#9A9AA4]">Starting at</span>
            <span className="font-mono tabular-nums text-sm font-semibold text-[#F4F4F6]">
              {formatMoney(beat.basePrice, currency)}
            </span>
          </div>

          <button
            type="button"
            disabled={buyDisabled}
            onClick={() => onBuyBeat(beat)}
            className="btn-primary-red inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-60 disabled:bg-white/10 rounded-md whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{beat.isExclusiveSold ? 'Sold' : isComingSoon ? 'Coming Soon' : 'Buy Beat'}</span>
          </button>
        </div>
      </div>
    </article>
    </div>
  );
};
