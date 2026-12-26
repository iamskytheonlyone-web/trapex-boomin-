import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'mobile';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const isMobileVariant = variant === 'mobile';
  const baseClass = isMobileVariant
    ? 'w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-lg text-sm font-medium bg-[#17171C] hover:bg-[#22222A] text-[#F4F4F6] border border-white/15 min-h-[44px]'
    : 'hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/15 bg-[#111114] hover:bg-[#191924] text-[#F4F4F6] transition-colors whitespace-nowrap shrink-0 min-h-[38px]';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={baseClass}>
        <Download className={isMobileVariant ? 'w-4 h-4 text-[#EF4444]' : 'w-3.5 h-3.5 text-[#EF4444]'} />
        <span>{isMobileVariant ? 'Install App' : 'App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowGuide(true)} className={baseClass}>
          <Smartphone className={isMobileVariant ? 'w-4 h-4 text-[#EF4444]' : 'w-3.5 h-3.5 text-[#EF4444]'} />
          <span>{isMobileVariant ? 'Install on iPhone' : 'App'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm bg-[#111114] border border-white/15 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg text-[#F4F4F6]">Install TRAPEX BOOMIN</h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="p-1 text-[#A1A1AA] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#D4D4D8] leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
                3. Open TRAPEX BOOMIN anytime — all beats and prices stay synced live from the web.
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
