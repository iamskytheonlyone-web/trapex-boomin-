import React, { useState } from 'react';
import { Menu, ShieldCheck, ShoppingCart, User, X } from 'lucide-react';
import { AppPage } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  cartCount: number;
  onOpenCart: () => void;
  userEmail: string | null;
  userAvatarUrl?: string;
  isAdmin: boolean;
  isDeveloperAdmin: boolean;
  isCashier: boolean;
  cashierAlertCount?: number;
  buyerAlertCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  onNavigate,
  cartCount,
  onOpenCart,
  userEmail,
  userAvatarUrl,
  isAdmin,
  isDeveloperAdmin,
  isCashier,
  cashierAlertCount = 0,
  buyerAlertCount = 0,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: AppPage; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'store', label: 'Beat Store' },
    { id: 'licensing', label: 'Licensing' },
    { id: 'about', label: 'Meet TRAPEX' },
    { id: 'contact', label: 'Contact' },
  ];

  const handleNav = (page: AppPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <header className="site-header sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Recording-dot + TRAPEX BOOMIN condensed lockup */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="inline-flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial group focus-visible:outline-2 focus-visible:outline-[#E53935] rounded text-left"
        >
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-wordmark text-lg sm:text-2xl text-[#F4F4F6] group-hover:text-white transition-colors whitespace-nowrap truncate">
            TRAPEX<span className="brand-wordmark-thin ml-1">BOOMIN</span>
          </span>
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? 'text-[#F4F4F6] border-[#E53935]'
                    : 'text-[#9A9AA4] border-transparent hover:text-[#F4F4F6]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Action controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <PWAInstallButton variant="header" />
          {isCashier && (
            <button
              type="button"
              onClick={() => handleNav('cashier')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                activePage === 'cashier'
                  ? 'bg-emerald-500/15 border-emerald-500/70 text-white'
                  : cashierAlertCount > 0
                    ? 'bg-amber-500/15 border-amber-400/60 text-white hover:bg-amber-500/25'
                    : 'bg-[#111114] border-white/10 text-[#9A9AA4] hover:text-white hover:border-white/25'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Cashier</span>
              {cashierAlertCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-mono font-bold bg-amber-400 text-black rounded-full animate-pulse">
                  {cashierAlertCount}
                </span>
              )}
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                activePage === 'admin'
                  ? 'bg-[#E53935]/15 border-[#E53935]/70 text-white'
                  : 'bg-[#111114] border-white/10 text-[#9A9AA4] hover:text-white hover:border-white/25'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#EF4444]" />
              <span>{isDeveloperAdmin ? 'Admin' : 'Stats'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNav(userEmail ? 'account' : 'login')}
            className={`hidden sm:inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              activePage === 'account'
                ? 'bg-[#E53935]/15 border-[#E53935]/70 text-white'
                : 'bg-[#111114] border-white/10 text-[#D4D4D8] hover:text-white hover:border-white/25'
            }`}
          >
            {userEmail && userAvatarUrl ? (
              <img
                src={userAvatarUrl}
                alt="Account Profile Picture"
                className="w-5 h-5 rounded-full object-cover object-top border border-[#E53935]"
              />
            ) : (
              <User className="w-3.5 h-3.5" />
            )}
            <span>{userEmail ? 'Account' : 'Log In'}</span>
            {buyerAlertCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#E53935] text-white rounded-full animate-pulse">
                {buyerAlertCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open cart (${cartCount} items)`}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-medium bg-[#111114] hover:bg-[#1A1A20] border border-white/15 hover:border-white/30 text-[#F4F4F6] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="hidden xs:inline sm:inline">Cart</span>
            <span
              className={`font-mono tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                cartCount > 0 ? 'bg-[#E53935] text-white' : 'bg-white/10 text-[#D4D4D8]'
              }`}
            >
              {cartCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden p-2 text-[#9A9AA4] hover:text-white bg-[#111114] border border-white/10 rounded-lg min-h-[42px] min-w-[42px] flex items-center justify-center relative"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            {!mobileOpen && (cashierAlertCount > 0 || buyerAlertCount > 0) && (
              <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#E53935] border-2 border-[#0A0A0C]" />
            )}
          </button>
        </div>
      </div>

      {/* Hairline studio ruler accent */}
      <div className="header-ruler" aria-hidden="true" />

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/[0.08] bg-[#0C0C10] px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full text-left px-3.5 py-3 rounded-lg text-sm font-medium transition-colors min-h-[44px] ${
                activePage === item.id
                  ? 'bg-[#E53935]/15 text-white border border-[#E53935]/35'
                  : 'text-[#9A9AA4] hover:bg-white/5 hover:text-white border border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-3 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleNav(userEmail ? 'account' : 'login')}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-3 rounded-lg text-sm font-medium bg-[#141418] text-white border border-white/10 min-h-[44px]"
            >
              {userEmail && userAvatarUrl && (
                <img
                  src={userAvatarUrl}
                  alt="Account Profile Picture"
                  className="w-5 h-5 rounded-full object-cover object-top border border-[#E53935]"
                />
              )}
              <span>{userEmail ? 'My Account' : 'Log In'}</span>
              {buyerAlertCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#E53935] text-white rounded-full">
                  {buyerAlertCount}
                </span>
              )}
            </button>
            {isCashier && (
              <button
                type="button"
                onClick={() => handleNav('cashier')}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-lg text-sm font-medium bg-emerald-500/15 text-white border border-emerald-500/40 min-h-[44px]"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Cashier Desk</span>
                {cashierAlertCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-amber-400 text-black rounded-full">
                    {cashierAlertCount}
                  </span>
                )}
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleNav('admin')}
                className="w-full sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-lg text-sm font-medium bg-[#E53935]/15 text-white border border-[#E53935]/40 min-h-[44px]"
              >
                <ShieldCheck className="w-4 h-4 text-[#EF4444]" />
                <span>{isDeveloperAdmin ? 'Admin Studio' : 'Producer Stats'}</span>
              </button>
            )}
            <PWAInstallButton variant="mobile" />
          </div>
        </div>
      )}
    </header>
  );
};
