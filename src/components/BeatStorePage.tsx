import React, { useMemo, useState } from 'react';
import { ArrowUpDown, LayoutGrid, List, Search, X } from 'lucide-react';
import { Beat, CurrencyCode, Genre } from '../types';
import { FEATURED_GENRES, GENRES } from '../data/initialCatalog';
import { BeatCard } from './BeatCard';

interface BeatStorePageProps {
  beats: Beat[];
  loading?: boolean;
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
  loading = false,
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
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const filteredBeats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = beats.filter((beat) => {
      if (!beat.isPublished || beat.isExclusiveSold) return false;
      if (selectedGenre !== 'All' && beat.genre !== selectedGenre) return false;
      if (bpmFilter === 'slow' && beat.bpm >= 105) return false;
      if (bpmFilter === 'mid' && (beat.bpm < 105 || beat.bpm > 135)) return false;
      if (bpmFilter === 'fast' && beat.bpm <= 135) return false;
      if (q) {
        const hay = `${beat.title} ${beat.genre} ${beat.musicalKey} ${beat.bpm} ${beat.mood || ''} ${beat.tags.join(' ')}`.toLowerCase();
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
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.09] pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-4xl sm:text-5xl text-[#F4F4F6] uppercase tracking-wide">
            BEATS
          </h1>
          <p className="text-sm text-[#9A9AA4]">
            Full tracklist of available instrumentals. Filter by genre, mood, or tempo.
          </p>
        </div>

        {/* Currency Switcher */}
        <div className="flex items-center gap-2 self-start md:self-auto">
          <span className="text-xs font-mono uppercase tracking-wider text-[#9A9AA4]">Currency</span>
          <div className="inline-flex p-1 bg-[#111114] border border-white/10 rounded-lg">
            {(['UGX', 'USD'] as CurrencyCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeCurrency(code)}
                className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors ${
                  currency === code
                    ? 'bg-[#E53935] text-white'
                    : 'text-[#9A9AA4] hover:text-white'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Store Toolbar matching reference HTML */}
      <div className="store-toolbar p-3 sm:p-4 space-y-3" role="search">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#9A9AA4] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search beats by title, key, BPM, or tag"
              aria-label="Search beats"
              className="w-full pl-10 pr-9 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] focus:outline-none rounded-lg text-[#F4F4F6] placeholder:text-[#71717A] min-h-[44px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#9A9AA4] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="inline-flex p-1 bg-[#0A0A0C] border border-white/10 rounded-lg shrink-0" role="group" aria-label="Layout">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              aria-label="Grid view"
              className={`p-2 rounded-md transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center ${
                viewMode === 'grid' ? 'bg-[#E53935] text-white' : 'text-[#9A9AA4] hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              aria-label="List view"
              className={`p-2 rounded-md transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center ${
                viewMode === 'list' ? 'bg-[#E53935] text-white' : 'text-[#9A9AA4] hover:text-white'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {(['All', ...FEATURED_GENRES] as const).map((genre) => {
              const active = selectedGenre === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  onClick={() => onSelectGenre(genre)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                    active
                      ? 'bg-[#E53935] border-[#E53935] text-white'
                      : 'bg-[#0A0A0C] border-white/10 text-[#9A9AA4] hover:text-white hover:border-white/25'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
            {selectedGenre !== 'All' && !FEATURED_GENRES.includes(selectedGenre) && (
              <button
                type="button"
                onClick={() => onSelectGenre(selectedGenre)}
                className="px-3.5 py-2 text-xs font-semibold rounded-md border bg-[#E53935] border-[#E53935] text-white whitespace-nowrap shrink-0 min-h-[38px]"
              >
                {selectedGenre}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <select
                value={selectedGenre}
                onChange={(e) => onSelectGenre(e.target.value as Genre | 'All')}
                aria-label="Filter by genre"
                className="w-full px-3.5 py-2 text-base sm:text-xs bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] focus:outline-none rounded-md text-[#F4F4F6] min-h-[40px]"
              >
                <option value="All">Genre: All Genres ({GENRES.length})</option>
                {GENRES.map((genre) => (
                  <option key={genre} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={bpmFilter}
                onChange={(e) => setBpmFilter(e.target.value as BpmFilter)}
                aria-label="Filter by BPM range"
                className="w-full px-3.5 py-2 text-base sm:text-xs bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] focus:outline-none rounded-md text-[#F4F4F6] min-h-[40px]"
              >
                <option value="all">BPM: All Tempos</option>
                <option value="slow">BPM: Under 105</option>
                <option value="mid">BPM: 105 – 135</option>
                <option value="fast">BPM: 136+</option>
              </select>
            </div>

            <div className="relative">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#9A9AA4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort beats"
                className="w-full pl-9 pr-3 py-2 text-base sm:text-xs bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] focus:outline-none rounded-md text-[#F4F4F6] min-h-[40px]"
              >
                <option value="featured">Sort: Featured</option>
                <option value="trending">Sort: Trending</option>
                <option value="newest">Sort: Newest</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="bpm-asc">BPM: Low to High</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-[#9A9AA4]">
        <span className="font-mono tabular-nums">
          {loading
            ? 'Loading catalog...'
            : `Showing ${filteredBeats.length} ${filteredBeats.length === 1 ? 'beat' : 'beats'}`}
        </span>
        {(selectedGenre !== 'All' || bpmFilter !== 'all' || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              onSelectGenre('All');
              setBpmFilter('all');
              setSearchQuery('');
            }}
            className="text-[#EF4444] hover:text-[#F87171] font-medium"
          >
            Reset all filters
          </button>
        )}
      </div>

      {/* Beats Grid or List */}
      {loading ? (
        <div
          aria-label="Loading beats"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
            <div
              key={idx}
              className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden animate-pulse"
            >
              <div className="aspect-square bg-[#18181D]" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 w-2/3 bg-[#1F1F26] rounded" />
                <div className="h-3 w-1/2 bg-[#1B1B22] rounded" />
                <div className="h-9 w-full bg-[#1B1B22] rounded-md mt-3" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredBeats.length === 0 ? (
        <div className="bg-[#111114] border border-white/[0.09] rounded-xl p-12 text-center space-y-3">
          {beats.filter((b) => b.isPublished && !b.isExclusiveSold).length === 0 ? (
            <>
              <p className="font-semibold text-lg text-[#F4F4F6]">No beats available yet</p>
              <p className="text-sm text-[#9A9AA4]">
                New productions are coming soon. Check back shortly for fresh instrumentals.
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-lg text-[#F4F4F6]">
                No instrumentals matched your filters
              </p>
              <p className="text-sm text-[#9A9AA4]">
                Try clearing your search query or switching to All genres.
              </p>
              <button
                type="button"
                onClick={() => {
                  onSelectGenre('All');
                  setBpmFilter('all');
                  setSearchQuery('');
                }}
                className="btn-primary-red px-5 py-2.5 text-sm font-semibold rounded-md"
              >
                Show All Beats
              </button>
            </>
          )}
        </div>
      ) : viewMode === 'list' ? (
        <div
          key={`list-${selectedGenre}-${bpmFilter}-${sortBy}`}
          className="tab-fade-3d space-y-3"
        >
          {filteredBeats.map((beat, idx) => (
            <div
              key={beat.id}
              className={`fade-up-3d stagger-${Math.min(4, (idx % 4) + 1)}`}
            >
              <BeatCard
                beat={beat}
                view="list"
                isCurrentTrack={currentBeat?.id === beat.id}
                isPlaying={isPlaying}
                currency={currency}
                onTogglePlay={onTogglePlay}
                onBuyBeat={onBuyBeat}
              />
            </div>
          ))}
        </div>
      ) : (
        <div
          key={`grid-${selectedGenre}-${bpmFilter}-${sortBy}`}
          className="tab-fade-3d grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {filteredBeats.map((beat, idx) => (
            <div
              key={beat.id}
              className={`fade-up-3d stagger-${Math.min(4, (idx % 4) + 1)}`}
            >
              <BeatCard
                beat={beat}
                view="grid"
                isCurrentTrack={currentBeat?.id === beat.id}
                isPlaying={isPlaying}
                currency={currency}
                onTogglePlay={onTogglePlay}
                onBuyBeat={onBuyBeat}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
