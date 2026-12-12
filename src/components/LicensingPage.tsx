import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, FileText, ShoppingBag } from 'lucide-react';
import { Beat, CurrencyCode, LicensePackage } from '../types';
import { formatMoney } from '../data/initialCatalog';

interface LicensingPageProps {
  licenses: LicensePackage[];
  beats: Beat[];
  currency: CurrencyCode;
  onAddBeatWithLicense: (beat: Beat, license: LicensePackage) => void;
  onGoToStore: () => void;
}

export const LicensingPage: React.FC<LicensingPageProps> = ({
  licenses,
  beats,
  currency,
  onAddBeatWithLicense,
  onGoToStore,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedBeatId, setSelectedBeatId] = useState<string>(beats[0]?.id || '');

  const activeLicenses = [...licenses]
    .filter((l) => l.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const availableBeats = beats.filter((b) => b.isPublished && !b.isExclusiveSold);
  const chosenBeat = availableBeats.find((b) => b.id === selectedBeatId) || availableBeats[0];

  return (
    <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 sm:space-y-10 pb-24 overflow-x-clip">
      {/* Header + Quick Beat Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-white/[0.08] pb-8">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#F4F4F6]">
            Beat Licensing &amp; Pricing
          </h1>
          <p className="text-sm sm:text-base text-[#A1A1AA]">
            Transparent non-exclusive leases and exclusive buyout rights. Select a beat below to add any license directly to your cart, or review full legal terms.
          </p>
        </div>

        <div className="bg-[#111118] border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <label htmlFor="license-beat-select" className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
            Target Beat:
          </label>
          <select
            id="license-beat-select"
            value={chosenBeat?.id || ''}
            onChange={(e) => setSelectedBeatId(e.target.value)}
            className="w-full sm:w-auto sm:min-w-[220px] px-3 py-2.5 text-base sm:text-sm bg-[#09090D] border border-white/15 rounded-lg text-[#F4F4F6] focus:border-[#7C3AED] focus:outline-none min-h-[44px]"
          >
            {availableBeats.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} ({b.genre} · {b.bpm} BPM)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* License Tier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {activeLicenses.map((lic) => {
          const isExclusive = lic.tierKey === 'exclusive';
          const isPopular = lic.tierKey === 'trackout';
          const isExpanded = expandedId === lic.id;

          return (
            <article
              key={lic.id}
              className={`rounded-xl p-6 flex flex-col justify-between gap-6 border transition-colors ${
                isPopular
                  ? 'bg-[#151522] border-[#7C3AED]/60'
                  : isExclusive
                    ? 'bg-[#131520] border-[#3B82F6]/50'
                    : 'bg-[#111118] border-white/[0.08]'
              }`}
            >
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono uppercase tracking-wider text-[#8B5CF6]">
                      {lic.formats.join(' + ')}
                    </span>
                    {isPopular && (
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
                        Most Popular
                      </span>
                    )}
                    {isExclusive && (
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#60A5FA]">
                        1-of-1 Buyout
                      </span>
                    )}
                  </div>
                  <h2 className="font-display font-bold text-xl text-[#F4F4F6]">{lic.name}</h2>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">{lic.tagline}</p>
                </div>

                <div className="pb-4 border-b border-white/[0.08]">
                  <span className="font-display font-extrabold text-3xl font-mono tabular-nums text-[#F4F4F6]">
                    {formatMoney(lic.price, currency)}
                  </span>
                  <span className="text-xs text-[#A1A1AA] ml-2">per beat</span>
                </div>

                <ul className="space-y-2.5">
                  {lic.features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-[#D4D4D8]">
                      <Check className="w-4 h-4 text-[#8B5CF6] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                {/* Expandable Licensing Agreement */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : lic.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isExpanded ? 'Hide License Agreement' : 'Read License Agreement'}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {isExpanded && (
                    <div className="mt-3 p-3.5 rounded-lg bg-[#09090D] border border-white/10 text-xs text-[#A1A1AA] leading-relaxed max-h-44 overflow-y-auto">
                      {lic.agreementText}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 space-y-2">
                {chosenBeat ? (
                  <button
                    type="button"
                    onClick={() => onAddBeatWithLicense(chosenBeat, lic)}
                    className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg transition-colors min-h-[44px] ${
                      isExclusive
                        ? 'bg-[#3B82F6] hover:bg-[#2563EB] text-white'
                        : 'bg-[#7C3AED] hover:bg-[#6D28D9] text-white'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Add &ldquo;{chosenBeat.title}&rdquo; to Cart</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onGoToStore}
                    className="w-full px-5 py-3 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors min-h-[44px]"
                  >
                    Browse Beat Store
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
