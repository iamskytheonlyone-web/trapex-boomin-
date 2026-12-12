import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Search, X } from 'lucide-react';
import { Beat, CurrencyCode, Genre } from '../types';
import { GENRES } from '../data/initialCatalog';
import { BeatCard } from './BeatCard';

interface BeatStorePageProps {
  beats: Beat[];
  currentBeat: Beat | null;
  isPlaying: boolean;
  currency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  selectedGenre: Genre | 'All';
  onSelectGenre: (g: Genre | 'All') => void;
  onTogglePlay: (beat: Beat) => void;
  onBuyBeat: (beat: Beat) => void;
}

type SortOption = 'featured' | 'trending' | 'newest' | 'price-asc' | 'price-desc' | 'bpm-asc';
type BpmFilter = 'all' | 'slow' | 'mid' | 'fast';

export const BeatStorePage: React.FC<BeatStorePageProps> = ({
  beats,
  currentBeat,
  isPlaying,
  currency,
  onChangeCurrency,
  selectedGenre,
  onSelectGenre,
  onTogglePlay,
  onBuyBeat,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [bpmFilter, setBpmFilter] = useState<BpmFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  const filteredBeats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = beats.filter((beat) => {
      if (!beat.isPublished) return false;
      if (selectedGenre !== 'All' && beat.genre !== selectedGenre) return false;
      if (bpmFilter === 'slow' && beat.bpm >= 105) return false;
      if (bpmFilter === 'mid' && (beat.bpm < 105 || beat.bpm > 135)) return false;
      if (bpmFilter === 'fast' && beat.bpm <= 135) return false;
      if (q) {
        const hay = `${beat.title} ${beat.genre} ${beat.musicalKey} ${beat.bpm} ${beat.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'trending':
          return (b.trending ? 1 : 0) - (a.trending ? 1 : 0) || b.plays - a.plays;
        case 'newest':
          return (b.isNewRelease ? 1 : 0) - (a.isNewRelease ? 1 : 0);
        case 'price-asc':
          return a.basePrice - b.basePrice;
        case 'price-desc':
          return b.basePrice - a.basePrice;
        case 'bpm-asc':
          return a.bpm - b.bpm;
        case 'featured':
        default:
          return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.plays - a.plays;
      }
    });
  }, [beats, selectedGenre, bpmFilter, searchQuery, sortBy]);

  return (
    <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-7 sm:space-y-8 pb-24 overflow-x-clip">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#F4F4F6]">
            Beat Marketplace
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Preview untagged studio instrumentals, filter by genre or tempo, and license in seconds.
          </p>
        </div>

        {/* Currency Switcher */}
        <div className="flex items-center gap-2 self-start md:self-auto">
          <span className="text-xs text-[#A1A1AA]">Currency:</span>
          <div className="inline-flex p-1 bg-[#111118] border border-white/10 rounded-lg">
            {(['UGX', 'USD'] as CurrencyCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeCurrency(code)}
                className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors ${
                  currency === code
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Search, Tempo & Sort Controls */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by beat title, key (e.g. C# Minor), BPM, or mood..."
            aria-label="Search beats"
            className="w-full pl-10 pr-9 py-2.5 text-base sm:text-sm bg-[#111118] border border-white/10 focus:border-[#7C3AED] focus:outline-none rounded-lg text-[#F4F4F6] placeholder:text-[#71717A] min-h-[44px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#A1A1AA] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="md:col-span-3">
          <select
            value={bpmFilter}
            onChange={(e) => setBpmFilter(e.target.value as BpmFilter)}
            aria-label="Filter by BPM range"
            className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#111118] border border-white/10 focus:border-[#7C3AED] focus:outline-none rounded-lg text-[#F4F4F6] min-h-[44px]"
          >
            <option value="all">All Tempos (BPM)</option>
            <option value="slow">Slow (&lt; 105 BPM)</option>
            <option value="mid">Mid (105 – 135 BPM)</option>
            <option value="fast">Fast (136+ BPM)</option>
          </select>
        </div>

        <div className="md:col-span-3 relative">
          <ArrowUpDown className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort beats"
            className="w-full pl-10 pr-3.5 py-2.5 text-base sm:text-sm bg-[#111118] border border-white/10 focus:border-[#7C3AED] focus:outline-none rounded-lg text-[#F4F4F6] min-h-[44px]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="trending">Sort: Trending</option>
            <option value="newest">Sort: New Releases</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="bpm-asc">BPM: Low to High</option>
          </select>
        </div>
      </div>

      {/* Genre Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(['All', ...GENRES] as const).map((genre) => {
          const active = selectedGenre === genre;
          return (
            <button
              key={genre}
              type="button"
              onClick={() => onSelectGenre(genre)}
              className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                active
                  ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                  : 'bg-[#111118] border-white/10 text-[#A1A1AA] hover:text-white hover:border-white/25'
              }`}
            >
              {genre}
            </button>
          );
        })}
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
        <span className="font-mono tabular-nums">
          Showing {filteredBeats.length} {filteredBeats.length === 1 ? 'beat' : 'beats'}
        </span>
        {(selectedGenre !== 'All' || bpmFilter !== 'all' || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              onSelectGenre('All');
              setBpmFilter('all');
              setSearchQuery('');
            }}
            className="text-[#8B5CF6] hover:text-[#A78BFA] font-medium"
          >
            Reset all filters
          </button>
        )}
      </div>

      {/* Beats Grid */}
      {filteredBeats.length === 0 ? (
        <div className="bg-[#111118] border border-white/[0.08] rounded-xl p-12 text-center space-y-3">
          <p className="font-display font-bold text-lg text-[#F4F4F6]">
            No instrumentals matched your filters
          </p>
          <p className="text-sm text-[#A1A1AA]">
            Try clearing your search query or switching to All genres.
          </p>
          <button
            type="button"
            onClick={() => {
              onSelectGenre('All');
              setBpmFilter('all');
              setSearchQuery('');
            }}
            className="px-5 py-2.5 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors"
          >
            Show All Beats
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredBeats.map((beat) => (
            <BeatCard
              key={beat.id}
              beat={beat}
              isCurrentTrack={currentBeat?.id === beat.id}
              isPlaying={isPlaying}
              currency={currency}
              onTogglePlay={onTogglePlay}
              onBuyBeat={onBuyBeat}
            />
          ))}
        </div>
      )}
    </section>
  );
};
