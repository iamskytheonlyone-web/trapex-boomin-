import React, { useState } from 'react';
import { Menu, ShoppingBag, ShieldCheck, User, X } from 'lucide-react';
import { AppPage } from '../types';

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
    <header className="sticky top-0 z-40 bg-[#09090D]/90 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: TRAPEX BOOMIN brand logo */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 sm:flex-initial group focus-visible:outline-2 focus-visible:outline-[#7C3AED] rounded text-left"
        >
          <img
            src="/assets/aistudio/Gemini_Generated_Image_cd6zlccd6zlccd6z_ce51e2b6.jpeg"
            alt="TRAPEX BOOMIN official emblem"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover border border-white/15 shrink-0 bg-[#09090D]"
          />
          <span className="font-display font-extrabold text-base sm:text-xl tracking-tight text-[#F4F4F6] group-hover:text-white transition-colors truncate">
            TRAPEX <span className="text-[#8B5CF6]">BOOMIN</span>
          </span>
        </button>

        {/* Zone 2: 5 concise single-line text nav links */}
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
                    ? 'text-[#F4F4F6] border-[#7C3AED]'
                    : 'text-[#A1A1AA] border-transparent hover:text-[#F4F4F6]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {(isCashier || isAdmin) && (
            <button
              type="button"
              onClick={() => handleNav('cashier')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'cashier'
                  ? 'bg-emerald-500/20 border-emerald-500 text-white'
                  : cashierAlertCount > 0
                    ? 'bg-amber-500/15 border-amber-400/60 text-white hover:bg-amber-500/25'
                    : 'bg-[#111118] border-white/10 text-[#A1A1AA] hover:text-white hover:border-white/25'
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
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'admin'
                  ? 'bg-[#3B82F6]/20 border-[#3B82F6] text-white'
                  : 'bg-[#111118] border-white/10 text-[#A1A1AA] hover:text-white hover:border-white/25'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#3B82F6]" />
              <span>{isDeveloperAdmin ? 'Admin' : 'Producer'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNav(userEmail ? 'account' : 'login')}
            className={`hidden sm:inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              activePage === 'account'
                ? 'bg-[#7C3AED]/20 border-[#7C3AED] text-white'
                : 'bg-[#111118] border-white/10 text-[#A1A1AA] hover:text-white hover:border-white/25'
            }`}
          >
            {userEmail && userAvatarUrl ? (
              <img
                src={userAvatarUrl}
                alt="Account Profile Picture"
                className="w-5 h-5 rounded-full object-cover object-top border border-[#8B5CF6]"
              />
            ) : (
              <User className="w-3.5 h-3.5" />
            )}
            <span>{userEmail ? 'Account' : 'Log In'}</span>
            {buyerAlertCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#7C3AED] text-white rounded-full animate-pulse">
                {buyerAlertCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Cart</span>
            <span className="font-mono tabular-nums text-xs bg-black/25 px-1.5 py-0.5 rounded">
              {cartCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden p-2.5 text-[#A1A1AA] hover:text-white bg-[#111118] border border-white/10 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center relative"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            {!mobileOpen && (cashierAlertCount > 0 || buyerAlertCount > 0) && (
              <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 border-2 border-[#09090D]" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/[0.08] bg-[#0D0D14] px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full text-left px-3.5 py-3 rounded-lg text-sm font-medium transition-colors min-h-[44px] ${
                activePage === item.id
                  ? 'bg-[#7C3AED]/20 text-white'
                  : 'text-[#A1A1AA] hover:bg-white/5 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-3 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleNav(userEmail ? 'account' : 'login')}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-3 rounded-lg text-sm font-medium bg-[#14141E] text-white border border-white/10 min-h-[44px]"
            >
              {userEmail && userAvatarUrl && (
                <img
                  src={userAvatarUrl}
                  alt="Account Profile Picture"
                  className="w-5 h-5 rounded-full object-cover object-top border border-[#8B5CF6]"
                />
              )}
              <span>{userEmail ? 'My Account' : 'Log In'}</span>
              {buyerAlertCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#7C3AED] text-white rounded-full">
                  {buyerAlertCount}
                </span>
              )}
            </button>
            {(isCashier || isAdmin) && (
              <button
                type="button"
                onClick={() => handleNav('cashier')}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-lg text-sm font-medium bg-emerald-500/20 text-white border border-emerald-500/40 min-h-[44px]"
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
                className="w-full sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-lg text-sm font-medium bg-[#3B82F6]/20 text-white border border-[#3B82F6]/40 min-h-[44px]"
              >
                <ShieldCheck className="w-4 h-4 text-[#3B82F6]" />
                <span>{isDeveloperAdmin ? 'Admin Studio' : 'Producer Studio'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
