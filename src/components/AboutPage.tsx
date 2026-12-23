import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  Globe2,
  Headphones,
  Mail,
  MapPin,
  Phone,
  Share2,
  Sparkles,
} from 'lucide-react';
import { AppPage, StudioInfo } from '../types';
import { buildMapsHref, buildSocialLinks } from '../lib/studioLinks';
import { YouTubeStudioSection } from './YouTubeStudioSection';

interface AboutPageProps {
  studioInfo: StudioInfo;
  isAdmin?: boolean;
  onEditStudio?: () => void;
  onNavigate: (page: AppPage) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({
  studioInfo,
  isAdmin = false,
  onEditStudio,
  onNavigate,
}) => {
  const [copiedAddress, setCopiedAddress] = useState(false);

  const socialLinks = buildSocialLinks(studioInfo);
  const mapsHref = buildMapsHref(studioInfo);
  const fullAddressText = [
    studioInfo.studioName,
    studioInfo.streetAddress,
    studioInfo.cityCountry,
  ]
    .filter(Boolean)
    .join(', ');

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(fullAddressText);
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12 sm:space-y-16 pb-24 overflow-x-clip">
      {/* Split Intro */}
      <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-6 min-w-0 flex flex-col justify-center space-y-6">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#EF4444]">
            Meet TRAPEX BOOMIN
          </p>
          <h1
            className="font-display uppercase tracking-wide text-[#F4F4F6] leading-[0.98]"
            style={{ fontSize: 'clamp(2.2rem, 4.4vw, 3.75rem)', textWrap: 'balance' }}
          >
            Engineered for artists ready to command the room.
          </h1>
          <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
            TRAPEX BOOMIN is a creative music production platform dedicated to delivering industry-quality instrumentals for upcoming and established artists. Built at the intersection of Kampala&apos;s vibrant sonic pulse and global urban sound design, every beat is mixed with club-ready low end, crisp transients, and generous vocal headroom.
          </p>
          <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
            Whether you are tracking your breakout single in-studio, assembling an album with full multitrack stems, or acquiring exclusive rights worldwide, connect with us in person or on our official social media channels below.
          </p>

          <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('store')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg transition-colors min-h-[44px]"
            >
              <span>Explore Beat Store</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#111114] hover:bg-[#191924] text-[#F4F4F6] border border-white/10 rounded-lg transition-colors min-h-[44px]"
            >
              <span>Book Custom Production</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0 rounded-2xl overflow-hidden border border-white/10 bg-[#111114] min-h-[260px] sm:min-h-[340px] max-h-[500px]">
          <img
            src="/assets/aistudio/images_578a0713.jpg"
            alt="TRAPEX BOOMIN producer in studio with KRK Rokit monitors and audio interface"
            className="w-full h-full object-cover object-top"
          />
        </div>
      </div>

      {/* Studio Address & Official Social Media Platforms */}
      <div
        id="meet-trapex-directory"
        className="grid lg:grid-cols-12 gap-6 items-stretch border-t border-white/[0.08] pt-10 sm:pt-12"
      >
        {/* Physical Studio Address Card */}
        <div className="lg:col-span-5 min-w-0 bg-[#111114] border border-[#E53935]/35 rounded-2xl p-4 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#EF4444]">
                  Studio Location &amp; Visit Info
                </p>
                <h2 className="font-display font-bold text-xl sm:text-2xl text-[#F4F4F6]">
                  {studioInfo.studioName}
                </h2>
              </div>
              {isAdmin && onEditStudio && (
                <button
                  type="button"
                  onClick={onEditStudio}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-[#F4F4F6] border border-white/15 rounded-lg shrink-0 min-h-[40px]"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#EF4444]" />
                  <span>Edit</span>
                </button>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[#0A0A0C] border border-white/10 space-y-2.5">
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="text-sm sm:text-base font-semibold text-[#F4F4F6] leading-snug">
                    {studioInfo.streetAddress}
                  </p>
                  <p className="text-xs sm:text-sm text-[#D4D4D8]">{studioInfo.cityCountry}</p>
                  {studioInfo.landmarkNote && (
                    <p className="text-xs text-[#A1A1AA] leading-relaxed pt-1">
                      {studioInfo.landmarkNote}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 text-xs sm:text-sm">
              {studioInfo.whatsappNumber && (
                <div className="flex items-center gap-2.5 text-[#D4D4D8]">
                  <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-mono">{studioInfo.whatsappNumber}</span>
                </div>
              )}
              {studioInfo.bookingEmail && (
                <div className="flex items-center gap-2.5 text-[#D4D4D8] min-w-0">
                  <Mail className="w-4 h-4 text-[#3B82F6] shrink-0" />
                  <a
                    href={`mailto:${studioInfo.bookingEmail}`}
                    className="hover:text-white underline decoration-white/20 truncate"
                  >
                    {studioInfo.bookingEmail}
                  </a>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleCopyAddress}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold bg-[#17171C] hover:bg-[#22222A] text-[#F4F4F6] border border-white/15 rounded-lg min-h-[44px]"
            >
              {copiedAddress ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Address Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#EF4444]" />
                  <span>Copy Studio Address</span>
                </>
              )}
            </button>
            <a
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg min-h-[44px]"
            >
              <MapPin className="w-4 h-4" />
              <span>Open in Google Maps</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Social Media Platforms Directory */}
        <div className="lg:col-span-7 min-w-0 bg-[#111114] border border-white/[0.08] rounded-2xl p-4 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#3B82F6] flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Follow &amp; Connect</span>
                </p>
                <h2 className="font-display font-bold text-xl sm:text-2xl text-[#F4F4F6]">
                  Official Social Media Platforms
                </h2>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-[#A1A1AA]">
              Stream beat previews, behind-the-scenes studio cook-ups, live drops, and direct artist sessions across all official TRAPEX BOOMIN channels.
            </p>
          </div>

          {socialLinks.length === 0 ? (
            <div className="p-6 rounded-xl bg-[#0A0A0C] border border-white/10 text-xs text-[#A1A1AA]">
              No social media links configured yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {socialLinks.map((social) => (
                <a
                  key={social.key}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 min-h-[56px] ${social.accentClass}`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F4F4F6]">{social.label}</p>
                    <p className="text-xs font-mono opacity-90 truncate">{social.handle}</p>
                  </div>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live YouTube Studio Channel Feed & Player */}
      <YouTubeStudioSection studioInfo={studioInfo} embedded />

      {/* Studio Pillars */}
      <div className="grid md:grid-cols-3 gap-6 border-t border-white/[0.08] pt-10 sm:pt-12">
        <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-3">
          <Headphones className="w-5 h-5 text-[#EF4444]" />
          <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
            Analog-Grade Sound Design
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Custom 808 synthesis, live acoustic percussion layering, and clean stereo imaging ensure your vocals sit effortlessly in the mix.
          </p>
        </div>

        <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-3">
          <Globe2 className="w-5 h-5 text-[#3B82F6]" />
          <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
            Global &amp; Uganda Ready
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Pay manually via MTN MoMo, Airtel Money, bank transfer, or studio cash—verified promptly by developer-approved studio cashiers before download unlock.
          </p>
        </div>

        <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-3">
          <Sparkles className="w-5 h-5 text-[#EF4444]" />
          <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
            Clear Rights &amp; Stems
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            From entry MP3 leases to full Trackout Stems and permanent Exclusive buyouts, every license agreement is transparent and instant.
          </p>
        </div>
      </div>

      {/* Brand Manifesto */}
      <div className="bg-[#111114] border border-white/[0.08] rounded-2xl p-6 sm:p-12 text-center space-y-4">
        <img
          src="/assets/aistudio/Gemini_Generated_Image_cd6zlccd6zlccd6z_ce51e2b6.jpeg"
          alt="TRAPEX BOOMIN official emblem"
          className="w-24 h-24 rounded-2xl object-cover mx-auto border border-white/15 bg-[#0A0A0C] shadow-2xl"
        />
        <p className="font-display font-extrabold text-xl sm:text-3xl text-[#F4F4F6] tracking-tight">
          TRAPEX BOOMIN — MAKE HITS. MAKE MOVES. MAKE HISTORY.
        </p>
      </div>

      {/* Developer Credits */}
      <div
        id="developer-credits"
        className="bg-[#111114] border border-white/[0.08] rounded-2xl p-4 sm:p-8 space-y-5 min-w-0 overflow-hidden"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4 min-w-0">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#EF4444] flex items-center gap-1.5">
              <Code2 className="w-3.5 h-3.5" />
              <span>Developer Credits</span>
            </p>
            <h2 className="font-display font-bold text-lg sm:text-xl text-[#F4F4F6]">
              Nsubuga Eric · S K Y (@iam_sky104)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="https://instagram.com/iam_sky104"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-pink-500/35 hover:border-pink-400/70 bg-pink-500/10 text-pink-200 hover:text-white transition-colors min-h-[44px]"
            >
              <span>Instagram @iam_sky104</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://www.tiktok.com/@iam_sky104"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-cyan-500/35 hover:border-cyan-400/70 bg-cyan-500/10 text-cyan-200 hover:text-white transition-colors min-h-[44px]"
            >
              <span>TikTok @iam_sky104</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="space-y-3 text-sm text-[#D4D4D8] leading-relaxed">
          <p className="font-medium text-[#F4F4F6]">
            Website Architecture, Visual Design, and Full-Stack Development by Nsubuga Eric, professionally known as S K Y (
            <a
              href="https://instagram.com/iam_sky104"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#EF4444] hover:text-[#F87171] underline decoration-[#EF4444]/40"
            >
              @iam_sky104
            </a>
            ).
          </p>
          <p className="text-[#A1A1AA]">
            Built from the ground up with a focus on modern web standards, responsive performance, and clean aesthetics, this platform represents the intersection of software development, music production, and creative direction. Every layout, interaction, and line of code was custom-engineered to deliver a seamless digital experience across all devices.
          </p>
          <p className="text-[#A1A1AA]">
            For web development inquiries, creative direction, or project collaborations, connect directly via Instagram at{' '}
            <a
              href="https://instagram.com/iam_sky104"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#F4F4F6] hover:text-[#EF4444] font-semibold underline decoration-white/25"
            >
              @iam_sky104
            </a>{' '}
            or TikTok at{' '}
            <a
              href="https://www.tiktok.com/@iam_sky104"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#F4F4F6] hover:text-cyan-300 font-semibold underline decoration-white/25"
            >
              @iam_sky104
            </a>
            .
          </p>
        </div>

        <p className="text-xs font-mono text-[#71717A] pt-2 border-t border-white/[0.06]">
          © 2026 Nsubuga Eric (S K Y). All Rights Reserved.
        </p>
      </div>
    </section>
  );
};
