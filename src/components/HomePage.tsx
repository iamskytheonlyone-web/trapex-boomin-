import React, { useState } from 'react';
import { ArrowRight, ExternalLink, Headphones, MapPin, Play, ShieldCheck, Sliders } from 'lucide-react';
import { AppPage, Beat, CurrencyCode, Genre, StudioInfo } from '../types';
import { FEATURED_GENRES, GENRES, formatMoney } from '../data/initialCatalog';
import { buildSocialLinks } from '../lib/studioLinks';
import { BeatCard } from './BeatCard';
import { YouTubeStudioSection } from './YouTubeStudioSection';

interface HomePageProps {
  beats: Beat[];
  loading?: boolean;
  currentBeat: Beat | null;
  isPlaying: boolean;
  currency: CurrencyCode;
  studioInfo: StudioInfo;
  onTogglePlay: (beat: Beat) => void;
  onBuyBeat: (beat: Beat) => void;
  onNavigate: (page: AppPage) => void;
  onSelectGenre: (genre: Genre) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  beats,
  loading = false,
  currentBeat,
  isPlaying,
  currency,
  studioInfo,
  onTogglePlay,
  onBuyBeat,
  onNavigate,
  onSelectGenre,
}) => {
  const [showcaseTab, setShowcaseTab] = useState<'featured' | 'trending' | 'new'>('featured');
  const [showAllGenres, setShowAllGenres] = useState(false);
  const socialLinks = buildSocialLinks(studioInfo);

  const publishedBeats = beats.filter((b) => b.isPublished && !b.isExclusiveSold);
  const leadBeat = publishedBeats.find((b) => b.featured) || publishedBeats[0];

  const tabBeats = (() => {
    if (showcaseTab === 'trending') {
      const list = publishedBeats.filter((b) => b.trending);
      return (list.length > 0 ? list : publishedBeats).slice(0, 4);
    }
    if (showcaseTab === 'new') {
      const list = publishedBeats.filter((b) => b.isNewRelease);
      return (list.length > 0 ? list : publishedBeats).slice(0, 4);
    }
    const list = publishedBeats.filter((b) => b.featured);
    return (list.length > 0 ? list : publishedBeats).slice(0, 4);
  })();

  return (
    <div className="w-full overflow-x-clip space-y-14 sm:space-y-20 pb-16">
      {/* Section 1: Studio Hero Split matching reference CSS */}
      <section className="hero-surface">
        <div className="hero-grid" aria-hidden="true" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-20 grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Hero Editorial Copy */}
          <div className="lg:col-span-6 lg:order-1 min-w-0 flex flex-col justify-center space-y-5 sm:space-y-6 fade-up-3d stagger-1">
            <p className="text-xs font-mono uppercase tracking-[0.22em] text-[#A1A1AA] flex items-center gap-2.5">
              <span className="rec-dot" aria-hidden="true" />
              <span>Now taking placements</span>
            </p>
            <h1 className="hero-title text-[#F4F4F6] break-words">
              <span className="block">TRAPEX</span>
              <span className="block text-[#D4D4D8]">BOOMIN</span>
            </h1>
            <p className="text-base sm:text-xl text-[#9A9AA4] max-w-lg leading-relaxed font-normal">
              Premium Beats. Built For Your Sound.
            </p>

            {/* Primary CTA Row */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('store')}
                className="btn-primary-red flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-md min-h-[46px]"
              >
                <span>Browse Beats</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="btn-ghost-dark flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-md min-h-[46px]"
              >
                <span>Contact</span>
              </button>
              <button
                type="button"
                disabled={!leadBeat}
                onClick={() => leadBeat && onTogglePlay(leadBeat)}
                className="btn-ghost-dark w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-md min-h-[46px] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Play className="w-4 h-4 fill-current shrink-0 text-[#E53935]" />
                <span>{currentBeat?.id === leadBeat?.id && isPlaying ? 'Pause' : 'Listen Now'}</span>
              </button>
            </div>

            {/* Studio Spec Strip */}
            <div className="grid grid-cols-3 gap-3 sm:gap-6 pt-5 border-t border-white/[0.09] max-w-lg">
              <div>
                <p className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#F4F4F6]">24-Bit</p>
                <p className="text-[11px] sm:text-xs text-[#9A9AA4]">WAV &amp; Stems Ready</p>
              </div>
              <div>
                <p className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#F4F4F6]">30s</p>
                <p className="text-[11px] sm:text-xs text-[#9A9AA4]">Instant Premiere</p>
              </div>
              <div>
                <p className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#F4F4F6]">UGX</p>
                <p className="text-[11px] sm:text-xs text-[#9A9AA4]">MoMo, Bank &amp; Cash</p>
              </div>
            </div>
          </div>

          {/* Right Hero Studio Portrait with 3D Perspective Float, Frame Glow & Waveform */}
          <div className="lg:col-span-6 order-first lg:order-2 min-w-0 flex flex-col items-center lg:items-end fade-up-3d stagger-2">
            <div className="w-full max-w-[447px] hero-3d-stage">
              <div className="hero-frame hero-3d-frame aspect-square w-full">
                <img
                  src="/assets/aistudio/images_578a0713.jpg"
                  alt="TRAPEX BOOMIN in the studio"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                  loading="eager"
                />
                <div className="hero-frame-glow" aria-hidden="true" />
              </div>
              <div className="hero-wave px-2" aria-hidden="true">
                <svg viewBox="0 0 320 56" preserveAspectRatio="none" className="w-full h-11">
                  <path
                    d="M0 28 L10 28 L14 10 L18 46 L22 18 L26 38 L30 28 L38 28 L42 5 L46 51 L50 28 L58 28 L62 20 L66 36 L70 28 L78 28 L82 12 L86 44 L90 28 L98 28 L102 24 L106 32 L110 28 L118 28 L122 9 L126 47 L130 28 L138 28 L142 18 L146 38 L150 28 L158 28 L162 7 L166 49 L170 28 L178 28 L182 22 L186 34 L190 28 L198 28 L202 14 L206 42 L210 28 L218 28 L222 26 L226 30 L230 28 L238 28 L242 10 L246 46 L250 28 L258 28 L262 20 L266 36 L270 28 L278 28 L282 16 L286 40 L290 28 L298 28 L302 24 L306 32 L310 28 L320 28"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              </div>

              {leadBeat && (
                <div className="mt-2 w-full bg-[#111114] border border-white/[0.09] rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono text-[#EF4444] uppercase tracking-wider truncate">
                      Lead Release · {leadBeat.genre} · {leadBeat.bpm} BPM
                    </p>
                    <p className="font-semibold text-xs sm:text-sm text-[#F4F4F6] truncate">
                      {leadBeat.title}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTogglePlay(leadBeat)}
                      className="btn-primary-red px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap min-h-[34px]"
                    >
                      {currentBeat?.id === leadBeat.id && isPlaying ? 'Pause' : 'Preview'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onBuyBeat(leadBeat)}
                      className="btn-ghost-dark px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap font-mono tabular-nums min-h-[34px]"
                    >
                      {formatMoney(leadBeat.basePrice, currency)}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Featured / Trending / New Releases Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl sm:text-4xl text-[#F4F4F6] uppercase tracking-wide">
              BEATS
            </h2>
            <p className="text-sm text-[#9A9AA4]">
              Switch between featured hits, trending rotation, and fresh studio drops.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.09] rounded-lg self-start sm:self-auto max-w-full overflow-x-auto">
            {[
              { id: 'featured', label: 'Featured' },
              { id: 'trending', label: 'Trending' },
              { id: 'new', label: 'New Releases' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setShowcaseTab(tab.id as 'featured' | 'trending' | 'new')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  showcaseTab === tab.id
                    ? 'bg-[#E53935] text-white'
                    : 'text-[#9A9AA4] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div
            aria-label="Loading beats"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
          >
            {[0, 1, 2, 3].map((idx) => (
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
        ) : tabBeats.length === 0 ? (
          <div className="bg-[#111114] border border-white/[0.09] rounded-xl p-10 text-center space-y-2">
            <p className="font-semibold text-base text-[#F4F4F6]">New beats dropping soon</p>
            <p className="text-sm text-[#9A9AA4]">
              Check back shortly for fresh studio instrumentals.
            </p>
          </div>
        ) : (
          <div
            key={showcaseTab}
            className="tab-fade-3d grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
          >
            {tabBeats.map((beat, idx) => (
              <div
                key={beat.id}
                className={`fade-up-3d stagger-${Math.min(4, idx + 1)}`}
              >
                <BeatCard
                  beat={beat}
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

        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => onNavigate('store')}
            className="btn-ghost-dark inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-md"
          >
            <span>View Full Marketplace</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Official YouTube Studio Feed & Player */}
      <YouTubeStudioSection
        studioInfo={studioInfo}
        beats={publishedBeats}
        onPlayBeat={onTogglePlay}
        onBuyBeat={onBuyBeat}
        onNavigateAbout={() => onNavigate('about')}
      />

      {/* Section 3: Popular Genres & Producer Craftsmanship */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
        <div className="bg-[#111114] border border-white/[0.09] rounded-2xl p-6 sm:p-10 space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl text-[#F4F4F6] uppercase tracking-wide">
                Popular Genres
              </h2>
              <p className="text-sm text-[#9A9AA4]">
                Jump straight into the sound tailored for your next record.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('licensing')}
              className="text-sm font-semibold text-[#EF4444] hover:text-[#F87171] inline-flex items-center gap-1.5 self-start md:self-auto"
            >
              <span>Compare Licensing Tiers</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {(showAllGenres ? GENRES : FEATURED_GENRES).map((genre) => {
              const count = publishedBeats.filter((b) => b.genre === genre).length;
              return (
                <button
                  key={genre}
                  type="button"
                  onClick={() => {
                    onSelectGenre(genre);
                    onNavigate('store');
                  }}
                  className="text-left p-4 rounded-xl bg-[#16161B] hover:bg-[#1D1D24] border border-white/[0.07] hover:border-[#E53935]/50 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-[#E53935]/10 group"
                >
                  <p className="font-semibold text-sm text-[#F4F4F6] group-hover:text-white truncate">
                    {genre}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#9A9AA4] mt-1">
                    {count} {count === 1 ? 'track' : 'tracks'}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllGenres((prev) => !prev)}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#16161B] hover:bg-[#1D1D24] border border-white/10 hover:border-[#E53935]/50 text-[#F4F4F6] transition-colors"
            >
              {showAllGenres ? 'Show Featured Genres' : `View All ${GENRES.length} Genres`}
            </button>
          </div>

          <div className="grid md:grid-cols-3 gap-6 pt-6 border-t border-white/[0.08]">
            <div className="space-y-2">
              <Headphones className="w-5 h-5 text-[#EF4444]" />
              <h3 className="font-semibold text-base text-[#F4F4F6]">
                Mastered for Vocal Headroom
              </h3>
              <p className="text-sm text-[#9A9AA4] leading-relaxed">
                Every TRAPEX BOOMIN instrumental leaves clean dynamic space for lead vocals without clipping.
              </p>
            </div>
            <div className="space-y-2">
              <Sliders className="w-5 h-5 text-[#F4F4F6]" />
              <h3 className="font-semibold text-base text-[#F4F4F6]">
                Full Trackout Stems Available
              </h3>
              <p className="text-sm text-[#9A9AA4] leading-relaxed">
                Download separated drums, 808s, and synth stems to give your mix engineer total control.
              </p>
            </div>
            <div className="space-y-2">
              <ShieldCheck className="w-5 h-5 text-[#EF4444]" />
              <h3 className="font-semibold text-base text-[#F4F4F6]">
                Cashier-Verified Manual Checkout
              </h3>
              <p className="text-sm text-[#9A9AA4] leading-relaxed">
                Pay via Mobile Money, bank transfer, or studio cash—verified by an approved cashier for instant download delivery.
              </p>
            </div>
          </div>
        </div>

        {/* Producer Branding Spotlight */}
        <div className="bg-[#111114] border border-white/[0.09] rounded-2xl p-4 sm:p-8 flex flex-col md:flex-row items-center gap-5 sm:gap-8 overflow-hidden">
          <div className="w-full md:w-56 h-52 sm:h-56 rounded-xl overflow-hidden border border-white/10 shrink-0 bg-[#0A0A0C]">
            <img
              src="/src/assets/images/hero_studio_console_1796939194102.jpg"
              alt="TRAPEX BOOMIN analog mixing console and synthesizer production studio"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 min-w-0 w-full space-y-3 text-center md:text-left">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#EF4444]">
              Behind The Sound · TRAPEX BOOMIN
            </p>
            <h2 className="font-display text-2xl sm:text-3xl text-[#F4F4F6] uppercase tracking-wide">
              Crafted in the studio for charts, clubs, and street anthems.
            </h2>
            <p className="text-sm text-[#9A9AA4] leading-relaxed max-w-2xl">
              Every beat in the catalog is produced, arranged, and mastered in-house by TRAPEX BOOMIN—combining punchy 808s, crisp melodic layers, and clean headroom ready for your next vocal session.
            </p>
            <div className="p-3.5 rounded-xl bg-[#0A0A0C] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left min-w-0">
              <div className="flex items-start gap-2.5 min-w-0">
                <MapPin className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F4F4F6] break-words">
                    {studioInfo.studioName} — {studioInfo.streetAddress}
                  </p>
                  <p className="text-[11px] text-[#9A9AA4] break-words">
                    {studioInfo.cityCountry}
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-1 flex flex-col sm:flex-row flex-wrap justify-center md:justify-start gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('about')}
                className="btn-primary-red w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-md min-h-[44px] text-center"
              >
                <span>Meet TRAPEX BOOMIN · Address &amp; Socials</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="btn-ghost-dark w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-md min-h-[44px]"
              >
                <span>Request Custom Beat</span>
              </button>
            </div>

            {socialLinks.length > 0 && (
              <div className="pt-2 flex flex-wrap items-center justify-center md:justify-start gap-2">
                {socialLinks.map((social) => (
                  <a
                    key={social.key}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-md border transition-colors min-h-[36px] ${social.accentClass}`}
                  >
                    <span>{social.label}</span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Brand Statement Banner */}
        <div className="text-center py-6 space-y-4">
          <img
            src="/assets/aistudio/Gemini_Generated_Image_cd6zlccd6zlccd6z_ce51e2b6.jpeg"
            alt="TRAPEX BOOMIN official emblem"
            className="emblem-float-3d w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover mx-auto border border-white/15 bg-[#0A0A0C] shadow-2xl"
          />
          <p className="font-display text-2xl sm:text-3xl tracking-wide text-[#F4F4F6] uppercase">
            TRAPEX BOOMIN — Make Hits. Make Moves. Make History.
          </p>
        </div>
      </section>
    </div>
  );
};
