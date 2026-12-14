import React, { useState } from 'react';
import { ArrowRight, ExternalLink, Headphones, MapPin, Play, ShieldCheck, Sliders } from 'lucide-react';
import { AppPage, Beat, CurrencyCode, Genre, StudioInfo } from '../types';
import { GENRES, formatMoney } from '../data/initialCatalog';
import { buildSocialLinks } from '../lib/studioLinks';
import { BeatCard } from './BeatCard';
import { YouTubeStudioSection } from './YouTubeStudioSection';

interface HomePageProps {
  beats: Beat[];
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
  const socialLinks = buildSocialLinks(studioInfo);

  const publishedBeats = beats.filter((b) => b.isPublished);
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
      {/* Section 1: Studio Hero Split */}
      <section className="relative border-b border-white/[0.08] bg-[#09090D] bg-[linear-gradient(to_right,rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:48px_48px]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-16 grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Hero Editorial Copy */}
          <div className="lg:col-span-6 lg:order-1 min-w-0 flex flex-col justify-center space-y-5 sm:space-y-6">
            <p className="text-xs font-mono uppercase tracking-[0.22em] text-[#A1A1AA] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
              <span>NOW TAKING PLACEMENTS · TRAPEX BOOMIN</span>
            </p>
            <h1
              className="font-display font-extrabold tracking-tight text-[#F4F4F6] leading-[0.98] break-words uppercase"
              style={{ fontSize: 'clamp(2.35rem, 6vw, 4.5rem)' }}
            >
              TRAPEX
              <span className="block text-[#D4D4D8]">BOOMIN</span>
            </h1>
            <p className="text-sm sm:text-lg text-[#A1A1AA] max-w-xl leading-relaxed">
              Premium Beats. Built For Your Sound. Discover industry-quality instrumentals and create your next hit.
            </p>

            {/* Primary CTA Row */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('store')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 text-xs sm:text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors min-h-[44px]"
              >
                <span>Browse Beats</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => leadBeat && onTogglePlay(leadBeat)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 text-xs sm:text-sm font-semibold bg-[#14141E] hover:bg-[#1C1C2A] text-[#F4F4F6] border border-white/15 rounded-lg transition-colors min-h-[44px]"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>{currentBeat?.id === leadBeat?.id && isPlaying ? 'Pause' : 'Listen Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-xs sm:text-sm font-semibold bg-transparent hover:bg-white/5 text-[#D4D4D8] hover:text-white border border-white/15 rounded-lg transition-colors min-h-[44px]"
              >
                <span>Contact</span>
              </button>
            </div>

            {/* Clean Studio Metrics Strip */}
            <div className="grid grid-cols-3 gap-3 sm:gap-6 pt-5 border-t border-white/[0.08] max-w-lg">
              <div>
                <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#F4F4F6]">24-Bit</p>
                <p className="text-[11px] sm:text-xs text-[#A1A1AA]">WAV &amp; Stems Ready</p>
              </div>
              <div>
                <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#F4F4F6]">30s</p>
                <p className="text-[11px] sm:text-xs text-[#A1A1AA]">Instant Premiere</p>
              </div>
              <div>
                <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#F4F4F6]">UGX</p>
                <p className="text-[11px] sm:text-xs text-[#A1A1AA]">MoMo, Bank &amp; Cash</p>
              </div>
            </div>
          </div>

          {/* Right Hero Studio Portrait (top on phone, clean rounded square on right for desktop) */}
          <div className="lg:col-span-6 order-first lg:order-2 min-w-0 flex flex-col items-center lg:items-end space-y-3">
            <div className="relative w-full max-w-[440px] aspect-square rounded-2xl overflow-hidden border border-white/10 bg-[#111118] shadow-2xl">
              <img
                src="/assets/aistudio/images_578a0713.jpg"
                alt="TRAPEX BOOMIN studio producer with KRK Rokit studio monitors"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
              />
              {/* Subtle audio waveform accent along bottom edge */}
              <svg
                viewBox="0 0 400 48"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="absolute bottom-2 inset-x-4 w-[calc(100%-2rem)] h-8 pointer-events-none opacity-75"
              >
                <polyline
                  fill="none"
                  stroke="#E4E4E7"
                  strokeWidth="1.4"
                  points="0,24 14,24 20,10 26,38 32,16 38,30 44,24 62,24 68,6 74,42 80,14 86,34 92,24 114,24 120,12 126,36 132,18 138,28 144,24 166,24 172,8 178,40 184,12 190,34 196,24 220,24 226,10 232,38 238,16 244,30 250,24 274,24 280,6 286,42 292,14 298,34 304,24 328,24 334,12 340,36 346,18 352,28 358,24 400,24"
                />
              </svg>
            </div>

            {leadBeat && (
              <div className="w-full max-w-[440px] bg-[#111118] border border-white/10 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-mono text-[#8B5CF6] uppercase tracking-wider truncate">
                    Lead Release · {leadBeat.genre} · {leadBeat.bpm} BPM
                  </p>
                  <p className="font-display font-bold text-xs sm:text-sm text-[#F4F4F6] truncate">
                    {leadBeat.title}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTogglePlay(leadBeat)}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors whitespace-nowrap min-h-[34px]"
                  >
                    {currentBeat?.id === leadBeat.id && isPlaying ? 'Pause' : 'Preview'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onBuyBeat(leadBeat)}
                    className="px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors whitespace-nowrap font-mono tabular-nums min-h-[34px]"
                  >
                    {formatMoney(leadBeat.basePrice, currency)}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Featured / Trending / New Releases Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#F4F4F6]">
              Curated Studio Catalog
            </h2>
            <p className="text-sm text-[#A1A1AA]">
              Switch between featured hits, trending rotation, and fresh studio drops.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#111118] border border-white/[0.08] rounded-lg self-start sm:self-auto max-w-full overflow-x-auto">
            {[
              { id: 'featured', label: 'Featured Beats' },
              { id: 'trending', label: 'Trending' },
              { id: 'new', label: 'New Releases' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setShowcaseTab(tab.id as 'featured' | 'trending' | 'new')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  showcaseTab === tab.id
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {tabBeats.map((beat) => (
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

        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => onNavigate('store')}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#111118] hover:bg-[#191924] text-[#F4F4F6] border border-white/10 rounded-lg transition-colors"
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
        <div className="bg-[#111118] border border-white/[0.08] rounded-2xl p-6 sm:p-10 space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display font-bold text-2xl text-[#F4F4F6]">
                Popular Genres
              </h2>
              <p className="text-sm text-[#A1A1AA]">
                Jump straight into the sound tailored for your next record.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('licensing')}
              className="text-sm font-semibold text-[#8B5CF6] hover:text-[#A78BFA] inline-flex items-center gap-1.5 self-start md:self-auto"
            >
              <span>Compare Licensing Tiers</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {GENRES.map((genre) => {
              const count = publishedBeats.filter((b) => b.genre === genre).length;
              return (
                <button
                  key={genre}
                  type="button"
                  onClick={() => {
                    onSelectGenre(genre);
                    onNavigate('store');
                  }}
                  className="text-left p-4 rounded-xl bg-[#161621] hover:bg-[#1D1D2C] border border-white/[0.06] hover:border-[#7C3AED]/50 transition-colors group"
                >
                  <p className="font-display font-bold text-sm text-[#F4F4F6] group-hover:text-white truncate">
                    {genre}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#A1A1AA] mt-1">
                    {count} {count === 1 ? 'track' : 'tracks'}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid md:grid-cols-3 gap-6 pt-6 border-t border-white/[0.08]">
            <div className="space-y-2">
              <Headphones className="w-5 h-5 text-[#8B5CF6]" />
              <h3 className="font-display font-bold text-base text-[#F4F4F6]">
                Mastered for Vocal Headroom
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Every TRAPEX BOOMIN instrumental leaves clean dynamic space for lead vocals without clipping.
              </p>
            </div>
            <div className="space-y-2">
              <Sliders className="w-5 h-5 text-[#3B82F6]" />
              <h3 className="font-display font-bold text-base text-[#F4F4F6]">
                Full Trackout Stems Available
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Download separated drums, 808s, and synth stems to give your mix engineer total control.
              </p>
            </div>
            <div className="space-y-2">
              <ShieldCheck className="w-5 h-5 text-[#8B5CF6]" />
              <h3 className="font-display font-bold text-base text-[#F4F4F6]">
                Cashier-Verified Manual Checkout
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Pay via Mobile Money, bank transfer, or studio cash—verified by an approved cashier for instant download delivery.
              </p>
            </div>
          </div>
        </div>

        {/* Producer Branding Spotlight */}
        <div className="bg-[#111118] border border-white/[0.08] rounded-2xl p-4 sm:p-8 flex flex-col md:flex-row items-center gap-5 sm:gap-8 overflow-hidden">
          <div className="w-full md:w-56 h-52 sm:h-56 rounded-xl overflow-hidden border border-white/10 shrink-0 bg-[#09090D]">
            <img
              src="/src/assets/images/hero_studio_console_1796939194102.jpg"
              alt="TRAPEX BOOMIN analog mixing console and synthesizer production studio"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 min-w-0 w-full space-y-3 text-center md:text-left">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#8B5CF6]">
              Behind The Sound · TRAPEX BOOMIN
            </p>
            <h2 className="font-display font-bold text-xl sm:text-2xl text-[#F4F4F6]">
              Crafted in the studio for charts, clubs, and street anthems.
            </h2>
            <p className="text-sm text-[#A1A1AA] leading-relaxed max-w-2xl">
              Every beat in the catalog is produced, arranged, and mastered in-house by TRAPEX BOOMIN—combining punchy 808s, crisp melodic layers, and clean headroom ready for your next vocal session.
            </p>
            <div className="p-3.5 rounded-xl bg-[#09090D] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left min-w-0">
              <div className="flex items-start gap-2.5 min-w-0">
                <MapPin className="w-4 h-4 text-[#8B5CF6] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F4F4F6] break-words">
                    {studioInfo.studioName} — {studioInfo.streetAddress}
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] break-words">
                    {studioInfo.cityCountry}
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-1 flex flex-col sm:flex-row flex-wrap justify-center md:justify-start gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('about')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors min-h-[44px] text-center"
              >
                <span>Meet TRAPEX BOOMIN · Address &amp; Socials</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 text-xs font-semibold bg-[#181824] hover:bg-[#222234] text-[#D4D4D8] hover:text-white border border-white/10 rounded-lg transition-colors min-h-[44px]"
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors min-h-[36px] ${social.accentClass}`}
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
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover mx-auto border border-white/15 bg-[#09090D] shadow-2xl"
          />
          <p className="font-display font-extrabold text-xl sm:text-2xl tracking-tight text-[#F4F4F6]">
            TRAPEX BOOMIN — MAKE HITS. MAKE MOVES. MAKE HISTORY.
          </p>
        </div>
      </section>
    </div>
  );
};
