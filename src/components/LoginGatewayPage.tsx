import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LogIn,
  Mail,
  RefreshCw,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { AuthErrorDetails, FIREBASE_PROJECT_ID, isEmbeddedIframe } from '../lib/firebase';
import { SafePasswordAccount, SavedDpAccount } from '../types';

export const PENDING_SIGNUP_STORAGE_KEY = 'trapex_pending_signup_v1';

export interface GatewayAuthOptions {
  mode: 'signin' | 'signup';
  loginHint?: string;
  displayName?: string;
  artistName?: string;
  country?: string;
  phone?: string;
}

export const STUDIO_DP_OPTIONS = [
  {
    id: 'dp-producer',
    label: 'Studio Producer',
    url: '/assets/aistudio/images_578a0713.jpg',
  },
  {
    id: 'dp-emblem',
    label: 'TRAPEX Emblem',
    url: '/assets/aistudio/Gemini_Generated_Image_cd6zlccd6zlccd6z_ce51e2b6.jpeg',
  },
  {
    id: 'dp-drill',
    label: 'Midnight Studio',
    url: '/src/assets/images/beat_cover_midnight_drill_1796939194991.jpg',
  },
  {
    id: 'dp-obsidian',
    label: 'Obsidian Crown',
    url: '/src/assets/images/beat_cover_obsidian_trap_1796939193179.jpg',
  },
  {
    id: 'dp-kampala',
    label: 'Kampala Gold',
    url: '/src/assets/images/beat_cover_kampala_gold_1796939193752.jpg',
  },
  {
    id: 'dp-velvet',
    label: 'Velvet Wave',
    url: '/src/assets/images/beat_cover_velvet_rnb_1796939193933.jpg',
  },
];

interface LoginGatewayPageProps {
  savedAccounts: SavedDpAccount[];
  onLogin: (options: GatewayAuthOptions) => Promise<{ ok: boolean; error?: AuthErrorDetails }>;
  onRedirectLogin: (options: GatewayAuthOptions) => Promise<AuthErrorDetails | null>;
  onPasswordAuthSuccess: (sessionToken: string, account: SafePasswordAccount, isNewSignup: boolean) => void;
  onRemoveSavedAccount: (email: string) => void;
  onContinueAsGuest: () => void;
}

function readInitialDraft(): Partial<GatewayAuthOptions> {
  try {
    const raw = localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<GatewayAuthOptions>;
  } catch {
    return {};
  }
}

export const LoginGatewayPage: React.FC<LoginGatewayPageProps> = ({
  savedAccounts,
  onLogin,
  onRedirectLogin,
  onPasswordAuthSuccess,
  onRemoveSavedAccount,
  onContinueAsGuest,
}) => {
  const [initialDraft] = useState<Partial<GatewayAuthOptions>>(() => readInitialDraft());
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>(
    initialDraft.mode === 'signup' ? 'signup' : 'signin'
  );
  const [authMethod, setAuthMethod] = useState<'google' | 'password'>('google');
  const [displayName, setDisplayName] = useState(initialDraft.displayName || '');
  const [artistName, setArtistName] = useState(initialDraft.artistName || '');
  const [country, setCountry] = useState(initialDraft.country || '');
  const [phone, setPhone] = useState(initialDraft.phone || '');
  const [emailHint, setEmailHint] = useState(initialDraft.loginHint || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorDetails | null>(null);
  const inIframe = isEmbeddedIframe();

  const buildPayload = (modeOverride?: 'signin' | 'signup', hintOverride?: string): GatewayAuthOptions => ({
    mode: modeOverride || authMode,
    loginHint: (hintOverride ?? emailHint).trim() || undefined,
    displayName: displayName.trim(),
    artistName: artistName.trim(),
    country: country.trim(),
    phone: phone.trim(),
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        PENDING_SIGNUP_STORAGE_KEY,
        JSON.stringify({
          mode: authMode,
          loginHint: emailHint.trim() || undefined,
          displayName: displayName.trim(),
          artistName: artistName.trim(),
          country: country.trim(),
          phone: phone.trim(),
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [authMode, displayName, artistName, country, phone, emailHint]);

  const handleRequestGmailCode = async (purpose: 'signup' | 'reset') => {
    setAuthError(null);
    setAuthNotice('');
    const cleanEmail = emailHint.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError({
        code: 'validation',
        isPopupBlocked: false,
        message: 'Enter a valid email address first to receive your 6-digit verification code.',
      });
      return;
    }

    setSendingCode(true);
    try {
      const res = await fetch('/api/auth/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, purpose }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError({
          code: 'smtp_error',
          isPopupBlocked: false,
          message: data.error || 'Could not send Gmail verification code.',
        });
        return;
      }
      setCodeSent(true);
      setAuthNotice(data.message || `6-digit verification code sent to ${cleanEmail}. Check your Gmail inbox.`);
    } catch {
      setAuthError({
        code: 'network',
        isPopupBlocked: false,
        message: 'Network error requesting verification code.',
      });
    } finally {
      setSendingCode(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice('');

    if (authMethod === 'google') {
      setSubmitting(true);
      try {
        const result = await onLogin(buildPayload());
        if (!result.ok && result.error) {
          setAuthError(result.error);
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Email & Password / Gmail Verification Code flow
    const cleanEmail = emailHint.trim();
    setSubmitting(true);
    try {
      if (authMode === 'signup') {
        const res = await fetch('/api/auth/register-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            password,
            code: verificationCode.trim(),
            displayName: displayName.trim(),
            artistName: artistName.trim(),
            country: country.trim(),
            phone: phone.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sessionToken || !data.account) {
          setAuthError({
            code: 'register_failed',
            isPopupBlocked: false,
            message: data.error || 'Failed to verify code and create account.',
          });
          return;
        }
        onPasswordAuthSuccess(data.sessionToken, data.account as SafePasswordAccount, true);
      } else if (resetMode) {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            code: verificationCode.trim(),
            newPassword: password,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAuthError({
            code: 'reset_failed',
            isPopupBlocked: false,
            message: data.error || 'Unable to reset password.',
          });
          return;
        }
        setResetMode(false);
        setCodeSent(false);
        setVerificationCode('');
        setPassword('');
        setAuthNotice(data.message || 'Password updated! Sign in with your new password.');
      } else {
        const res = await fetch('/api/auth/login-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sessionToken || !data.account) {
          setAuthError({
            code: 'login_failed',
            isPopupBlocked: false,
            message: data.error || 'Invalid email or password.',
          });
          return;
        }
        onPasswordAuthSuccess(data.sessionToken, data.account as SafePasswordAccount, false);
      }
    } catch {
      setAuthError({
        code: 'network',
        isPopupBlocked: false,
        message: 'Network error connecting to authentication server.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavedDpClick = async (acc: SavedDpAccount) => {
    setEmailHint(acc.email);
    setAuthError(null);
    setSubmitting(true);
    try {
      const result = await onLogin({
        mode: 'signin',
        loginHint: acc.email,
      });
      if (!result.ok && result.error) {
        setAuthError(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleTryRedirectFallback = async () => {
    setAuthError(null);
    setSubmitting(true);
    try {
      const err = await onRedirectLogin(buildPayload());
      if (err) {
        setAuthError(err);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#09090D] text-[#F4F4F6] flex flex-col">
      {/* Compact Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#09090D]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/Gemini_Generated_Image_cd6zlccd6zlccd6z_ce51e2b6.jpeg"
              alt="TRAPEX BOOMIN emblem"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover border border-white/15 bg-[#09090D] shrink-0"
            />
            <span className="font-display font-extrabold text-base sm:text-xl tracking-tight text-[#F4F4F6] truncate">
              TRAPEX <span className="text-[#8B5CF6]">BOOMIN</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onContinueAsGuest}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold bg-[#14141E] hover:bg-[#1E1E2D] text-[#D4D4D8] hover:text-white border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <span>Explore Store</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Sign In / Sign Up Gateway */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-8 lg:py-12 grid lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-12 items-center">
        {/* Left Column: Worldwide Brand Intro + Studio Visual */}
        <div className="lg:col-span-6 min-w-0 space-y-4 sm:space-y-5 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#111118] border border-white/10">
            <Globe className="w-4 h-4 text-[#8B5CF6]" />
            <span className="text-xs font-mono text-[#D4D4D8]">Worldwide Beat Marketplace</span>
          </div>

          <div className="space-y-2.5 sm:space-y-3">
            <h1 className="font-display font-extrabold text-2xl sm:text-5xl tracking-tight leading-[1.08] text-[#F4F4F6]">
              YOUR NEXT HIT <span className="text-[#8B5CF6]">STARTS HERE.</span>
            </h1>
            <p className="text-sm sm:text-base text-[#A1A1AA] max-w-lg mx-auto lg:mx-0 leading-relaxed">
              Sign in or create an artist account from anywhere in the world to request beats, complete verified checkout, and download untagged studio masters.
            </p>
          </div>

          <div className="relative w-full max-w-lg mx-auto lg:mx-0 h-56 sm:h-72 rounded-2xl overflow-hidden border border-white/10 bg-[#111118] shadow-2xl">
            <img
              src="/assets/aistudio/images_578a0713.jpg"
              alt="TRAPEX BOOMIN producer in studio with KRK Rokit monitors"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090D] via-[#09090D]/20 to-transparent" />
            <div className="absolute bottom-3 inset-x-3 sm:bottom-4 sm:inset-x-4 flex items-center justify-between gap-2 text-left">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#8B5CF6] truncate">
                  TRAPEX BOOMIN Studios
                </p>
                <p className="text-xs sm:text-sm font-display font-bold text-[#F4F4F6] truncate">
                  Mankindye, Kampala · Studio Production Vault
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Sign In / Sign Up Card */}
        <div className="lg:col-span-6 min-w-0 w-full max-w-md mx-auto">
          <div className="bg-[#111118] border border-white/[0.1] rounded-2xl p-4 sm:p-8 shadow-2xl space-y-5 sm:space-y-6">
            {/* Brand Emblem & Title */}
            <div className="text-center space-y-2">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_cd6zlccd6zlccd6z_ce51e2b6.jpeg"
                alt="TRAPEX BOOMIN logo"
                className="w-16 h-16 rounded-full mx-auto object-cover border-2 border-[#7C3AED] shadow-lg shadow-[#7C3AED]/25 bg-[#09090D]"
              />
              <h2 className="font-display font-extrabold text-2xl text-[#F4F4F6]">
                {authMode === 'signin' ? 'Sign in to TRAPEX BOOMIN' : 'Create your Artist Account'}
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                {authMode === 'signin'
                  ? 'Tap a saved account profile picture or continue with your Google account.'
                  : 'Register your artist details from anywhere worldwide. Upload your profile picture anytime in Edit Profile.'}
              </p>
            </div>

            {/* Sign In / Sign Up Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#09090D] border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError(null);
                  setAuthNotice('');
                  setResetMode(false);
                }}
                className={`py-2.5 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                  authMode === 'signin'
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError(null);
                  setAuthNotice('');
                  setResetMode(false);
                }}
                className={`py-2.5 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                  authMode === 'signup'
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Sign Up</span>
              </button>
            </div>

            {/* Method Toggle: Google vs Email & Password + Gmail Code */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setAuthMethod('google');
                  setAuthError(null);
                  setAuthNotice('');
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                  authMethod === 'google'
                    ? 'bg-[#171726] border-[#7C3AED] text-white'
                    : 'bg-[#09090D] border-white/10 text-[#A1A1AA] hover:text-white'
                }`}
              >
                Google Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMethod('password');
                  setAuthError(null);
                  setAuthNotice('');
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center justify-center gap-1.5 ${
                  authMethod === 'password'
                    ? 'bg-[#171726] border-[#7C3AED] text-white'
                    : 'bg-[#09090D] border-white/10 text-[#A1A1AA] hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Password + Gmail Code</span>
              </button>
            </div>

            {authNotice && (
              <div
                role="status"
                className="bg-emerald-500/10 border border-emerald-500/35 rounded-xl p-3 flex items-start gap-2 text-xs text-emerald-200"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3.5 space-y-3 text-left"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-amber-200">
                      {authError.isPopupBlocked
                        ? 'Google Sign-In Popup Blocked'
                        : 'Google Sign-In Issue'}
                    </p>
                    <p className="text-amber-100/85 leading-relaxed">{authError.message}</p>
                  </div>
                </div>

                {authError.code === 'auth/unauthorized-domain' && FIREBASE_PROJECT_ID && (
                  <div className="pt-1">
                    <a
                      href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Firebase Authorized Domains Settings</span>
                    </a>
                  </div>
                )}

                {authError.isPopupBlocked && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    {inIframe ? (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in New Tab to {authMode === 'signup' ? 'Sign Up' : 'Sign In'}</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={handleTryRedirectFallback}
                        disabled={submitting}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Use Full-Page Google Sign-In</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SIGN IN MODE */}
            {authMode === 'signin' && (
              <div className="space-y-5">
                {authMethod === 'google' && savedAccounts.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                      Saved Accounts (Tap Profile Picture to Sign In)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {savedAccounts.map((acc) => (
                        <div
                          key={acc.email}
                          className="relative group bg-[#161622] hover:bg-[#1E1E2F] border border-white/10 hover:border-[#7C3AED] rounded-xl p-2.5 flex items-center gap-2.5 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => handleSavedDpClick(acc)}
                            disabled={submitting}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          >
                            <img
                              src={acc.avatarUrl || STUDIO_DP_OPTIONS[0].url}
                              alt={`${acc.displayName} profile picture`}
                              className="w-10 h-10 rounded-full object-cover object-top border border-[#8B5CF6] shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#F4F4F6] truncate">
                                {acc.displayName}
                              </p>
                              <p className="text-[10px] font-mono text-[#A1A1AA] truncate">
                                {acc.roleLabel || acc.email}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveSavedAccount(acc.email)}
                            aria-label={`Remove saved account ${acc.email}`}
                            className="p-1 text-[#71717A] hover:text-red-400 opacity-75 hover:opacity-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {authMethod === 'google' ? (
                  <form onSubmit={handleFormSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="signin-email-hint" className="text-xs text-[#A1A1AA]">
                        Google Email (Optional Quick Hint)
                      </label>
                      <input
                        id="signin-email-hint"
                        type="email"
                        value={emailHint}
                        onChange={(e) => setEmailHint(e.target.value)}
                        placeholder="you@gmail.com"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-bold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-xl transition-colors min-h-[48px] shadow-lg shadow-[#7C3AED]/25"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>{submitting ? 'Signing in...' : 'Sign In with Google'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleFormSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="signin-pass-email" className="text-xs text-[#A1A1AA]">
                        Email / Gmail Address *
                      </label>
                      <input
                        id="signin-pass-email"
                        type="email"
                        required
                        value={emailHint}
                        onChange={(e) => setEmailHint(e.target.value)}
                        placeholder="you@gmail.com"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                      />
                    </div>

                    {resetMode && (
                      <div className="space-y-2 p-3 rounded-xl bg-[#09090D] border border-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#D4D4D8]">Gmail Verification Code</span>
                          <button
                            type="button"
                            disabled={sendingCode}
                            onClick={() => handleRequestGmailCode('reset')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-lg"
                          >
                            <Mail className="w-3 h-3" />
                            <span>{sendingCode ? 'Sending...' : codeSent ? 'Resend Code' : 'Send 6-Digit Code'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={verificationCode}
                          onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Enter 6-digit code from Gmail"
                          className="w-full px-3 py-2 text-sm font-mono tracking-widest bg-[#111118] border border-white/10 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label htmlFor="signin-password" className="text-xs text-[#A1A1AA]">
                        {resetMode ? 'New Password (min 8 characters) *' : 'Password *'}
                      </label>
                      <div className="relative">
                        <input
                          id="signin-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode((prev) => !prev);
                          setAuthError(null);
                          setAuthNotice('');
                        }}
                        className="text-xs text-[#8B5CF6] hover:text-white font-medium"
                      >
                        {resetMode ? 'Back to Password Sign In' : 'Forgot password? Send Gmail code'}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-bold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-xl transition-colors min-h-[48px] shadow-lg shadow-[#7C3AED]/25"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>
                        {submitting
                          ? 'Please wait...'
                          : resetMode
                            ? 'Verify Code & Reset Password'
                            : 'Sign In with Password'}
                      </span>
                    </button>
                  </form>
                )}

                <p className="text-center text-xs text-[#A1A1AA]">
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setAuthMode('signup')}
                    className="text-[#8B5CF6] hover:text-white font-semibold"
                  >
                    Sign up
                  </button>
                </p>
              </div>
            )}

            {/* SIGN UP MODE */}
            {authMode === 'signup' && (
              <div className="space-y-4">
                <form onSubmit={handleFormSubmit} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="signup-name" className="text-xs text-[#A1A1AA]">
                        Full Name *
                      </label>
                      <input
                        id="signup-name"
                        type="text"
                        required
                        maxLength={100}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="signup-artist" className="text-xs text-[#A1A1AA]">
                        Artist / Stage Name
                      </label>
                      <input
                        id="signup-artist"
                        type="text"
                        maxLength={100}
                        value={artistName}
                        onChange={(e) => setArtistName(e.target.value)}
                        placeholder="e.g. Lil Nova"
                        className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="signup-country" className="text-xs text-[#A1A1AA]">
                        Country
                      </label>
                      <input
                        id="signup-country"
                        type="text"
                        maxLength={80}
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        placeholder="e.g. USA, UK, Uganda"
                        className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="signup-phone" className="text-xs text-[#A1A1AA]">
                        Phone Number
                      </label>
                      <input
                        id="signup-phone"
                        type="tel"
                        maxLength={40}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1, +44, +256..."
                        className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                      />
                    </div>
                  </div>

                  {authMethod === 'google' ? (
                    <>
                      <div className="space-y-1">
                        <label htmlFor="signup-email" className="text-xs text-[#A1A1AA]">
                          Google Email (Optional Quick Hint)
                        </label>
                        <input
                          id="signup-email"
                          type="email"
                          value={emailHint}
                          onChange={(e) => setEmailHint(e.target.value)}
                          placeholder="you@gmail.com"
                          className="w-full px-3 py-2 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-bold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-xl transition-colors min-h-[48px] shadow-lg shadow-[#7C3AED]/25"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>{submitting ? 'Creating Account...' : 'Sign Up with Google'}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <label htmlFor="signup-pass-email" className="text-xs text-[#A1A1AA]">
                          Gmail / Email Address *
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            id="signup-pass-email"
                            type="email"
                            required
                            value={emailHint}
                            onChange={(e) => setEmailHint(e.target.value)}
                            placeholder="you@gmail.com"
                            className="flex-1 px-3 py-2.5 text-base sm:text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                          />
                          <button
                            type="button"
                            disabled={sendingCode}
                            onClick={() => handleRequestGmailCode('signup')}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-[#1B1B2B] hover:bg-[#27273D] border border-[#7C3AED]/50 text-white rounded-xl whitespace-nowrap min-h-[42px]"
                          >
                            <Mail className="w-3.5 h-3.5 text-[#8B5CF6]" />
                            <span>{sendingCode ? 'Sending...' : codeSent ? 'Resend' : 'Send Code'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="signup-password" className="text-xs text-[#A1A1AA]">
                            Password (min 8 chars) *
                          </label>
                          <div className="relative">
                            <input
                              id="signup-password"
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Create password"
                              className="w-full px-3 py-2 pr-9 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white"
                            >
                              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label htmlFor="signup-code" className="text-xs text-[#A1A1AA]">
                            Gmail 6-Digit Code *
                          </label>
                          <input
                            id="signup-code"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            value={verificationCode}
                            onChange={(e) =>
                              setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder="000000"
                            className="w-full px-3 py-2 text-sm font-mono tracking-widest bg-[#09090D] border border-white/10 focus:border-[#7C3AED] rounded-xl text-[#F4F4F6] outline-none"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-bold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-xl transition-colors min-h-[48px] shadow-lg shadow-[#7C3AED]/25"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>{submitting ? 'Verifying & Creating...' : 'Verify Gmail Code & Sign Up'}</span>
                      </button>
                    </>
                  )}
                </form>

                <p className="text-center text-xs text-[#A1A1AA]">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setAuthMode('signin')}
                    className="text-[#8B5CF6] hover:text-white font-semibold"
                  >
                    Sign in
                  </button>
                </p>
              </div>
            )}

            {/* Footer Guest Mode & Studio Value */}
            <div className="pt-4 border-t border-white/[0.08] text-center space-y-3">
              <button
                type="button"
                onClick={onContinueAsGuest}
                className="w-full py-2.5 text-xs font-semibold text-[#D4D4D8] hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-xl transition-colors"
              >
                Continue as Guest (Preview Marketplace)
              </button>
              <p className="text-[11px] text-[#71717A] flex items-center justify-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[#8B5CF6]" />
                <span>Verified Google auth for Customers, Cashiers &amp; Producers</span>
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
