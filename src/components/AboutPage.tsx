import React from 'react';
import { ArrowRight, Globe2, Headphones, Sparkles } from 'lucide-react';
import { AppPage } from '../types';

interface AboutPageProps {
  onNavigate: (page: AppPage) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-16 pb-20">
      {/* Split Intro */}
      <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#8B5CF6]">
            About TRAPEX BOOMIN
          </p>
          <h1
            className="font-display font-extrabold text-[#F4F4F6] leading-[1.08]"
            style={{ fontSize: 'clamp(2rem, 3.8vw, 3.25rem)', textWrap: 'balance' }}
          >
            Engineered for artists ready to command the room.
          </h1>
          <p className="text-base text-[#A1A1AA] leading-relaxed">
            TRAPEX BOOMIN is a creative music production platform dedicated to delivering industry-quality instrumentals for upcoming and established artists. Built at the intersection of Kampala&apos;s vibrant sonic pulse and global urban sound design, every beat is mixed with club-ready low end, crisp transients, and generous vocal headroom.
          </p>
          <p className="text-base text-[#A1A1AA] leading-relaxed">
            Whether you are tracking your breakout single, assembling an album with full multitrack stems, or acquiring exclusive rights for a major campaign, our catalog and instant licensing engine keep your focus on writing and recording.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('store')}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors"
            >
              <span>Explore Beat Store</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#111118] hover:bg-[#191924] text-[#F4F4F6] border border-white/10 rounded-lg transition-colors"
            >
              <span>Book Custom Production</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-white/10 bg-[#111118] min-h-[340px] max-h-[500px]">
          <img
            src="/assets/aistudio/images_578a0713.jpg"
            alt="TRAPEX BOOMIN producer in studio with KRK Rokit monitors and audio interface"
            className="w-full h-full object-cover object-top"
          />
        </div>
      </div>

      {/* Studio Pillars */}
      <div className="grid md:grid-cols-3 gap-6 border-t border-white/[0.08] pt-12">
        <div className="bg-[#111118] border border-white/[0.08] rounded-xl p-6 space-y-3">
          <Headphones className="w-5 h-5 text-[#8B5CF6]" />
          <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
            Analog-Grade Sound Design
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Custom 808 synthesis, live acoustic percussion layering, and clean stereo imaging ensure your vocals sit effortlessly in the mix.
          </p>
        </div>

        <div className="bg-[#111118] border border-white/[0.08] rounded-xl p-6 space-y-3">
          <Globe2 className="w-5 h-5 text-[#3B82F6]" />
          <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
            Global &amp; Uganda Ready
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Pay manually via MTN MoMo, Airtel Money, bank transfer, or studio cash—verified promptly by developer-approved studio cashiers before download unlock.
          </p>
        </div>

        <div className="bg-[#111118] border border-white/[0.08] rounded-xl p-6 space-y-3">
          <Sparkles className="w-5 h-5 text-[#8B5CF6]" />
          <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
            Clear Rights &amp; Stems
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            From entry MP3 leases to full Trackout Stems and permanent Exclusive buyouts, every license agreement is transparent and instant.
          </p>
        </div>
      </div>

      {/* Brand Manifesto */}
      <div className="bg-[#111118] border border-white/[0.08] rounded-2xl p-8 sm:p-12 text-center space-y-4">
        <img
          src="/assets/aistudio/Gemini_Generated_Image_cd6zlccd6zlccd6z_ce51e2b6.jpeg"
          alt="TRAPEX BOOMIN official emblem"
          className="w-24 h-24 rounded-2xl object-cover mx-auto border border-white/15 bg-[#09090D] shadow-2xl"
        />
        <p className="font-display font-extrabold text-2xl sm:text-3xl text-[#F4F4F6] tracking-tight">
          TRAPEX BOOMIN — MAKE HITS. MAKE MOVES. MAKE HISTORY.
        </p>
      </div>
    </section>
  );
};
