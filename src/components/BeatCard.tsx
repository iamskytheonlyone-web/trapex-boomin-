import React from 'react';
import { Pause, Play, ShoppingBag } from 'lucide-react';
import { Beat, CurrencyCode } from '../types';
import { formatDuration, formatMoney } from '../data/initialCatalog';
import { BeatArtwork } from './BeatArtwork';

interface BeatCardProps {
  beat: Beat;
  isPlaying: boolean;
  isCurrentTrack: boolean;
  currency: CurrencyCode;
  onTogglePlay: (beat: Beat) => void;
  onBuyBeat: (beat: Beat) => void;
}

export const BeatCard: React.FC<BeatCardProps> = ({
  beat,
  isPlaying,
  isCurrentTrack,
  currency,
  onTogglePlay,
  onBuyBeat,
}) => {
  const active = isCurrentTrack && isPlaying;
  const deliveredFormats = [
    'MP3',
    beat.hasWav ? 'WAV' : '',
    beat.hasStems ? 'Stems' : '',
  ].filter(Boolean);

  return (
    <article className="group bg-[#111118] border border-white/[0.08] hover:border-[#7C3AED]/50 rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 flex flex-col">
      {/* Square Cover Artwork (65-75% visual focus) */}
      <div className="relative aspect-square bg-[#161622] overflow-hidden">
        <BeatArtwork beat={beat} className="group-hover:scale-[1.03] transition-transform duration-300" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />

        {/* Play / Pause Button */}
        <button
          type="button"
          onClick={() => onTogglePlay(beat)}
          aria-label={active ? `Pause ${beat.title}` : `Play 30s premiere of ${beat.title}`}
          title={active ? `Pause ${beat.title}` : 'Listen to 30s beat premiere before purchasing'}
          className={`absolute bottom-3 left-3 w-11 h-11 rounded-full flex items-center justify-center transition-all duration-150 ${
            active
              ? 'bg-[#7C3AED] text-white shadow-lg shadow-[#7C3AED]/40'
              : 'bg-black/70 hover:bg-[#7C3AED] text-white border border-white/20'
          }`}
        >
          {active ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>

        {/* Subtle text status when Exclusive Sold */}
        {beat.isExclusiveSold && (
          <div className="absolute top-3 right-3 bg-black/80 border border-white/15 px-2.5 py-1 rounded text-[11px] font-mono uppercase tracking-wider text-amber-300">
            Exclusive Sold
          </div>
        )}
      </div>

      {/* Card Body with Zero-Pill Unboxed Metadata */}
      <div className="p-4 flex flex-col flex-1 justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA] font-mono tabular-nums truncate">
            <span className="text-[#8B5CF6] font-medium">{beat.genre}</span>
            <span aria-hidden="true">·</span>
            <span>{beat.bpm} BPM</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{beat.musicalKey}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDuration(beat.durationSec)}</span>
          </div>
          <h3 className="font-display font-bold text-base text-[#F4F4F6] truncate">
            {beat.title}
          </h3>
          <p className="text-xs text-[#A1A1AA] truncate">
            {beat.producer}
            {beat.mood ? ` · ${beat.mood}` : ''}
          </p>
          {(beat.tags.length > 0 || deliveredFormats.length > 0) && (
            <p className="text-[11px] text-[#71717A] font-mono truncate pt-0.5">
              {beat.tags.slice(0, 3).join(' · ')}
              {beat.tags.length > 0 && deliveredFormats.length > 0 ? ' — ' : ''}
              <span className="text-[#A1A1AA]">{deliveredFormats.join('/')}</span>
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
          <div>
            <span className="block text-[11px] text-[#A1A1AA]">Starting at</span>
            <span className="font-mono tabular-nums text-sm font-semibold text-[#F4F4F6]">
              {formatMoney(beat.basePrice, currency)}
            </span>
          </div>

          <button
            type="button"
            disabled={beat.isExclusiveSold}
            onClick={() => onBuyBeat(beat)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:bg-white/10 disabled:text-white/40 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{beat.isExclusiveSold ? 'Sold' : 'Buy Beat'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
