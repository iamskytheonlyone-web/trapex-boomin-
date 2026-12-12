import React, { useState } from 'react';
import { Check, FileText, ShoppingBag, X } from 'lucide-react';
import { Beat, CurrencyCode, LicensePackage } from '../types';
import { formatDuration, formatMoney } from '../data/initialCatalog';
import { BeatArtwork } from './BeatArtwork';

interface LicenseModalProps {
  beat: Beat | null;
  licenses: LicensePackage[];
  currency: CurrencyCode;
  onClose: () => void;
  onAddToCart: (beat: Beat, license: LicensePackage) => void;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  beat,
  licenses,
  currency,
  onClose,
  onAddToCart,
}) => {
  const activeLicenses = [...licenses]
    .filter((l) => l.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const [selectedId, setSelectedId] = useState<string>(activeLicenses[0]?.id || '');
  const [showAgreement, setShowAgreement] = useState(false);

  if (!beat) return null;

  const selectedLicense =
    activeLicenses.find((l) => l.id === selectedId) || activeLicenses[0];

  const effectivePrice =
    selectedLicense?.tierKey === 'mp3' ? beat.basePrice : selectedLicense?.price || beat.basePrice;

  const availableFormats = [
    '320kbps MP3',
    beat.hasWav ? '24-Bit WAV' : '',
    beat.hasStems ? 'Trackout Stems' : '',
  ].filter(Boolean);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Select license for ${beat.title}`}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-[#111118] border border-white/15 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Top Beat Banner */}
        <div className="p-5 sm:p-6 border-b border-white/[0.08] space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#181824] shrink-0 border border-white/10">
                <BeatArtwork beat={beat} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-mono text-[#8B5CF6]">
                  {beat.genre} · {beat.bpm} BPM · {beat.musicalKey} · {formatDuration(beat.durationSec)}
                </p>
                <h2 className="font-display font-bold text-xl text-[#F4F4F6] truncate">
                  {beat.title}
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Prod. by {beat.producer}
                  {beat.mood ? ` · ${beat.mood}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close license modal"
              className="p-2 text-[#A1A1AA] hover:text-white bg-white/5 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {(beat.description || beat.tags.length > 0 || availableFormats.length > 0) && (
            <div className="p-3.5 rounded-xl bg-[#0D0D14] border border-white/[0.06] space-y-2 text-xs">
              {beat.description && (
                <p className="text-[#D4D4D8] leading-relaxed">{beat.description}</p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A1A1AA]">
                <span>
                  {beat.tags.length > 0 ? `Vibe & Tags: ${beat.tags.join(' · ')}` : 'Studio Instrumental'}
                </span>
                <span className="text-[#8B5CF6]">
                  Masters Ready: {availableFormats.join(' + ')}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* License Options */}
        <div className="p-5 sm:p-6 space-y-3">
          <p className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
            Choose License Package
          </p>

          <div className="space-y-2.5">
            {activeLicenses.map((lic) => {
              const isSelected = selectedLicense?.id === lic.id;
              const price = lic.tierKey === 'mp3' ? beat.basePrice : lic.price;
              return (
                <button
                  key={lic.id}
                  type="button"
                  onClick={() => setSelectedId(lic.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 ${
                    isSelected
                      ? 'bg-[#7C3AED]/15 border-[#7C3AED] text-white'
                      : 'bg-[#161621] border-white/[0.08] hover:border-white/25 text-[#D4D4D8]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-base text-[#F4F4F6]">
                        {lic.name}
                      </span>
                      <span className="text-[11px] font-mono text-[#A1A1AA]">
                        ({lic.formats.join(' + ')})
                      </span>
                    </div>
                    <p className="text-xs text-[#A1A1AA]">{lic.tagline}</p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <span className="font-mono tabular-nums font-bold text-base text-[#F4F4F6]">
                      {formatMoney(price, currency)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedLicense && (
            <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-3">
              <div className="grid sm:grid-cols-2 gap-2">
                {selectedLicense.features.map((feat, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs text-[#D4D4D8]">
                    <Check className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowAgreement((s) => !s)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B5CF6] hover:text-[#A78BFA]"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{showAgreement ? 'Hide Legal Terms' : 'View Legal Agreement Terms'}</span>
              </button>

              {showAgreement && (
                <div className="p-3 rounded-lg bg-[#09090D] border border-white/10 text-xs text-[#A1A1AA] leading-relaxed max-h-36 overflow-y-auto">
                  {selectedLicense.agreementText}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-6 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-[#0D0D14]">
          <div>
            <span className="block text-xs text-[#A1A1AA]">Selected Total</span>
            <span className="font-mono tabular-nums text-xl font-bold text-[#F4F4F6]">
              {formatMoney(effectivePrice, currency)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (selectedLicense) {
                onAddToCart(beat, { ...selectedLicense, price: effectivePrice });
                onClose();
              }
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors min-h-[44px]"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Add to Cart</span>
          </button>
        </div>
      </div>
    </div>
  );
};
