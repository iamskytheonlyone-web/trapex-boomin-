import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  History,
  LogIn,
  LogOut,
  Search,
  Send,
  ShieldCheck,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  AppPage,
  CustomerProfile,
  LicensePackage,
  Order,
  ProducerRoleType,
  SafePasswordAccount,
} from '../types';
import { formatMoney } from '../data/initialCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { STUDIO_DP_OPTIONS } from './LoginGatewayPage';
import { OrderChatPanel } from './OrderChatPanel';

interface AccountPageProps {
  user: User | null;
  customAccount?: SafePasswordAccount | null;
  orders: Order[];
  licenses: LicensePackage[];
  isAdmin?: boolean;
  isDeveloperAdmin?: boolean;
  isCashier?: boolean;
  producerRole?: ProducerRoleType | null;
  onNavigate?: (page: AppPage) => void;
  onSignIn: () => Promise<User | null>;
  onSignOut: () => Promise<void>;
  onDownloadFile: (order: Order, beatId: string, format: 'mp3' | 'wav' | 'stems') => Promise<void>;
  onAvatarUpdated?: (avatarUrl: string) => void;
}

export const AccountPage: React.FC<AccountPageProps> = ({
  user,
  customAccount = null,
  orders,
  licenses,
  isAdmin = false,
  isDeveloperAdmin = false,
  isCashier = false,
  producerRole = null,
  onNavigate,
  onSignIn,
  onSignOut,
  onDownloadFile,
  onAvatarUpdated,
}) => {
  const [tab, setTab] = useState<'downloads' | 'orders' | 'licenses' | 'profile'>('downloads');
  const [profile, setProfile] = useState<CustomerProfile>({
    uid: user?.uid || '',
    email: user?.email || '',
    displayName: user?.displayName || '',
    artistName: '',
    country: '',
    phone: '',
    avatarUrl: user?.photoURL || STUDIO_DP_OPTIONS[0].url,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [txInputs, setTxInputs] = useState<Record<string, string>>({});
  const [sendingPaymentId, setSendingPaymentId] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [paymentActionError, setPaymentActionError] = useState('');
  const [uploadingDp, setUploadingDp] = useState(false);
  const [dpUploadError, setDpUploadError] = useState('');
  const [beatHistorySearch, setBeatHistorySearch] = useState('');

  const handleUploadProfileDp = async (file: File | undefined) => {
    if (!file || !user) return;
    setDpUploadError('');
    setProfileSaved(false);
    setUploadingDp(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/media/dp', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setDpUploadError(data.error || 'Failed to upload profile picture.');
        return;
      }

      const nextUrl = String(data.url).trim().slice(0, 500);
      setProfile((prev) => ({ ...prev, avatarUrl: nextUrl }));

      // Persist uploaded DP immediately to Firestore users/{uid}
      const ref = doc(db, 'users', user.uid);
      const snap = await getDoc(ref);
      const payload = {
        uid: user.uid,
        email: (user.email || profile.email || '').slice(0, 160),
        displayName: (profile.displayName || user.displayName || '').trim().slice(0, 100),
        artistName: (profile.artistName || '').trim().slice(0, 100),
        country: (profile.country || '').trim().slice(0, 80),
        phone: (profile.phone || '').trim().slice(0, 40),
        avatarUrl: nextUrl,
        updatedAt: serverTimestamp(),
      };
      if (snap.exists()) {
        await setDoc(ref, { ...payload, createdAt: snap.data().createdAt }, { merge: true });
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }

      onAvatarUpdated?.(nextUrl);
      setProfileSaved(true);
    } catch {
      setDpUploadError('Network error uploading profile picture.');
    } finally {
      setUploadingDp(false);
    }
  };

  const handleBuyerConfirmMoneySent = async (order: Order) => {
    setPaymentActionError('');
    const refText = (txInputs[order.id] ?? '').trim().slice(0, 200);
    setSendingPaymentId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'payment_sent',
        paymentReference: refText,
        payerPhone: order.payerPhone || '',
        paymentNote: order.paymentNote || '',
        updatedAt: serverTimestamp(),
      });
      setTxInputs((prev) => ({ ...prev, [order.id]: '' }));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setSendingPaymentId(null);
    }
  };

  const handleCopyPayNumber = async (orderId: string, num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedOrderId(orderId);
      setTimeout(() => setCopiedOrderId(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  useEffect(() => {
    if (!user) return;
    let active = true;
    getDoc(doc(db, 'users', user.uid))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as CustomerProfile;
          setProfile({
            ...data,
            avatarUrl: data.avatarUrl || user.photoURL || STUDIO_DP_OPTIONS[0].url,
          });
        } else {
          setProfile({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || '',
            artistName: '',
            country: '',
            phone: '',
            avatarUrl: user.photoURL || STUDIO_DP_OPTIONS[0].url,
          });
        }
      })
      .catch((err) => {
        console.error(err);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setProfileSaved(false);
    try {
      const ref = doc(db, 'users', user.uid);
      const snap = await getDoc(ref);
      const nextAvatar = (
        profile.avatarUrl ||
        user.photoURL ||
        STUDIO_DP_OPTIONS[0].url
      )
        .trim()
        .slice(0, 500);
      const payload = {
        uid: user.uid,
        email: (user.email || profile.email).slice(0, 160),
        displayName: profile.displayName.trim().slice(0, 100),
        artistName: profile.artistName.trim().slice(0, 100),
        country: profile.country.trim().slice(0, 80),
        phone: profile.phone.trim().slice(0, 40),
        avatarUrl: nextAvatar,
        updatedAt: serverTimestamp(),
      };
      if (snap.exists()) {
        await setDoc(ref, { ...payload, createdAt: snap.data().createdAt }, { merge: true });
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }
      onAvatarUpdated?.(nextAvatar);
      setProfileSaved(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    } finally {
      setSavingProfile(false);
    }
  };

  if (!user && customAccount) {
    return (
      <section className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6 overflow-x-clip">
        <div className="bg-[#111114] border border-white/[0.08] rounded-2xl p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
            <div className="flex items-center gap-4">
              <img
                src={customAccount.avatarUrl || STUDIO_DP_OPTIONS[0].url}
                alt="Artist Profile Picture"
                className="w-16 h-16 rounded-full object-cover object-top border-2 border-[#E53935] bg-[#0A0A0C]"
              />
              <div>
                <p className="text-xs font-mono text-emerald-400">Gmail Verified · Password Account</p>
                <h1 className="font-display font-extrabold text-2xl text-[#F4F4F6]">
                  {customAccount.artistName || customAccount.displayName}
                </h1>
                <p className="text-xs font-mono text-[#A1A1AA]">{customAccount.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-[#D4D4D8] border border-white/10 rounded-lg self-start"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-[#0A0A0C] border border-white/10">
              <p className="text-[#A1A1AA]">Country</p>
              <p className="font-semibold text-[#F4F4F6] mt-0.5">{customAccount.country || 'Worldwide'}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0A0A0C] border border-white/10">
              <p className="text-[#A1A1AA]">Password Security</p>
              <p className="font-semibold text-emerald-400 mt-0.5">{customAccount.passwordStatus}</p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#E53935]/10 border border-[#E53935]/30 space-y-3">
            <p className="text-xs text-[#E4E4E7]">
              Connect Google Sign-In below whenever you are ready to submit beat checkout requests, sync your profile picture across devices, and download studio masters from your vault.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Connect Google Account</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 overflow-x-clip">
        <div className="bg-[#111114] border border-white/[0.08] rounded-2xl p-8 sm:p-12 text-center space-y-5">
          <UserIcon className="w-10 h-10 text-[#EF4444] mx-auto" />
          <div className="space-y-2">
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#F4F4F6]">
              Artist &amp; Customer Vault
            </h1>
            <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
              Sign in with Google to access your purchased beats, download untagged WAV/STEM masters, view license certificates, and manage your profile.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg transition-colors min-h-[44px]"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In with Google</span>
          </button>
        </div>
      </section>
    );
  }

  const paidOrders = orders.filter((o) => o.status === 'paid');

  const formatPurchaseDate = (value: unknown): string => {
    if (!value) return '—';
    try {
      const maybeTs = value as { toDate?: () => Date; seconds?: number };
      const date =
        typeof maybeTs.toDate === 'function'
          ? maybeTs.toDate()
          : typeof maybeTs.seconds === 'number'
            ? new Date(maybeTs.seconds * 1000)
            : new Date(String(value));
      if (Number.isNaN(date.getTime())) return '—';
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const myBeatHistory = paidOrders.flatMap((order) =>
    order.items.map((item, idx) => ({
      key: `${order.id}-${item.beatId}-${idx}`,
      order,
      item,
      formats: item.formats && item.formats.length > 0 ? item.formats : ['MP3'],
      price: Number(item.price || order.total || 0),
      dateLabel: formatPurchaseDate(order.updatedAt || order.createdAt),
    }))
  );

  const filteredMyBeatHistory = myBeatHistory.filter(({ order, item }) => {
    const q = beatHistorySearch.trim().toLowerCase();
    if (!q) return true;
    const hay = `${item.beatTitle} ${item.licenseName} ${item.genre || ''} ${order.id} ${order.paymentReference || ''}`.toLowerCase();
    return hay.includes(q);
  });

  const roleTitle = isDeveloperAdmin
    ? 'Developer Admin Account'
    : producerRole === 'main'
      ? 'Main Producer Account'
      : producerRole === 'backup'
        ? 'Backup Producer Account'
        : isAdmin
          ? 'Producer Studio Account'
          : isCashier
            ? 'Approved Cashier Account'
            : 'Customer Account';

  const roleBadgeClass = isDeveloperAdmin
    ? 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[#93C5FD]'
    : producerRole || isAdmin
      ? 'bg-[#E53935]/15 border-[#E53935]/40 text-[#C4B5FD]'
      : isCashier
        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
        : 'bg-white/5 border-white/10 text-[#A1A1AA]';

  return (
    <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 pb-24 overflow-x-clip">
      {/* Account Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="flex items-center gap-4 min-w-0">
          <img
            src={profile.avatarUrl || user.photoURL || STUDIO_DP_OPTIONS[0].url}
            alt="Artist Profile Picture"
            className="w-16 h-16 rounded-full object-cover object-top border-2 border-[#E53935] bg-[#0A0A0C] shrink-0"
          />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono rounded-md border ${roleBadgeClass}`}>
                {(isCashier || isAdmin) && <ShieldCheck className="w-3 h-3" />}
                <span>{roleTitle}</span>
              </span>
            </div>
            <h1 className="font-display font-extrabold text-xl sm:text-3xl text-[#F4F4F6] truncate">
              {profile.artistName || user.displayName || user.email}
            </h1>
            <p className="text-xs text-[#A1A1AA] font-mono truncate">{user.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {(isCashier || isAdmin) && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('cashier')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors min-h-[42px]"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Cashier Desk</span>
            </button>
          )}
          {isAdmin && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#3B82F6] hover:bg-[#2563EB] text-white rounded-lg transition-colors min-h-[42px]"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isDeveloperAdmin ? 'Admin Studio' : 'Producer Studio'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('profile')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg transition-colors min-h-[42px]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Edit Profile / Pic</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#111114] hover:bg-[#191924] text-[#D4D4D8] border border-white/10 rounded-lg min-h-[42px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Live Active Beat Requests & Approved Payment Numbers */}
      {orders.some((o) => ['requested', 'pending', 'awaiting_payment', 'payment_sent'].includes(o.status)) && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-base text-[#F4F4F6]">
              Live Beat Requests &amp; Payments
            </h2>
            <span className="text-[11px] font-mono text-[#EF4444]">Updates automatically</span>
          </div>

          {paymentActionError && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
              {paymentActionError}
            </p>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            {orders
              .filter((o) => ['requested', 'pending', 'awaiting_payment', 'payment_sent'].includes(o.status))
              .map((ord) => (
                <div
                  key={ord.id}
                  className={`rounded-xl p-5 border space-y-3 ${
                    ord.status === 'awaiting_payment'
                      ? 'bg-emerald-500/10 border-emerald-500/40'
                      : ord.status === 'payment_sent'
                        ? 'bg-[#E53935]/10 border-[#E53935]/40'
                        : 'bg-[#111114] border-amber-500/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-mono text-[#A1A1AA]">
                        Order #{ord.id.slice(-8)} · {ord.paymentProvider.replace('_', ' ')}
                      </p>
                      <h3 className="font-semibold text-base text-[#F4F4F6]">
                        {ord.items.map((i) => `${i.beatTitle} (${i.licenseName})`).join(', ')}
                      </h3>
                    </div>
                    <span className="font-mono font-bold text-sm text-white shrink-0">
                      {formatMoney(ord.total, ord.currency)}
                    </span>
                  </div>

                  {(ord.status === 'requested' || ord.status === 'pending') && (
                    <div className="flex items-start gap-2 text-xs text-amber-200 bg-black/25 p-3 rounded-lg">
                      <Clock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
                      <span>
                        Request sent to Cashier. The payment number where you must send the money will appear here once approved.
                      </span>
                    </div>
                  )}

                  {ord.status === 'awaiting_payment' && (
                    <div className="space-y-3">
                      <div className="p-3 rounded-lg bg-[#0A0A0C] border border-white/15 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-emerald-400 uppercase">
                            Cashier Approved — Send Money To:
                          </p>
                          <p className="font-mono font-bold text-sm sm:text-base text-white break-all">
                            {ord.paymentNumber || '+256 700 000 000'}
                          </p>
                          {ord.paymentInstructions && (
                            <p className="text-[11px] text-[#A1A1AA] mt-0.5">{ord.paymentInstructions}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyPayNumber(ord.id, ord.paymentNumber || '')}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-white border border-white/10 rounded-lg inline-flex items-center gap-1 shrink-0"
                        >
                          {copiedOrderId === ord.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedOrderId === ord.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={txInputs[ord.id] ?? ''}
                          onChange={(e) => setTxInputs((prev) => ({ ...prev, [ord.id]: e.target.value }))}
                          placeholder="Transaction ID (Optional)"
                          className="flex-1 px-3 py-2.5 text-base sm:text-xs bg-[#0A0A0C] border border-white/15 focus:border-[#E53935] rounded-lg text-white font-mono outline-none"
                        />
                        <button
                          type="button"
                          disabled={sendingPaymentId === ord.id}
                          onClick={() => handleBuyerConfirmMoneySent(ord)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-50 text-white rounded-lg whitespace-nowrap min-h-[42px]"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sendingPaymentId === ord.id ? 'Sending...' : 'Money Sent'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {ord.status === 'payment_sent' && (
                    <div className="flex items-start gap-2 text-xs text-[#D4D4D8] bg-black/25 p-3 rounded-lg">
                      <Clock className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5 animate-pulse" />
                      <span>
                        {ord.paymentReference ? (
                          <>Payment Ref <strong className="font-mono text-white">{ord.paymentReference}</strong> sent to Cashier. </>
                        ) : (
                          'Notified Cashier that money was sent. '
                        )}
                        Your beat unlocks automatically once money receipt is confirmed.
                      </span>
                    </div>
                  )}

                  {/* Live Buyer <-> Cashier Chat */}
                  <OrderChatPanel
                    orderId={ord.id}
                    user={user}
                    viewerRole="buyer"
                    viewerName={profile.artistName || profile.displayName || user.displayName || 'Buyer'}
                    defaultOpen
                  />
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'downloads', label: `My Beat History (${myBeatHistory.length})` },
          { id: 'orders', label: `Order History (${orders.length})` },
          { id: 'licenses', label: 'My Licenses' },
          { id: 'profile', label: 'Edit Profile' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              tab === t.id
                ? 'bg-[#E53935] border-[#E53935] text-white'
                : 'bg-[#111114] border-white/10 text-[#A1A1AA] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'downloads' && (
        <div className="tab-fade-3d space-y-4">
          {myBeatHistory.length === 0 ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center space-y-2">
              <History className="w-7 h-7 text-[#EF4444] mx-auto" />
              <p className="font-display font-bold text-lg text-[#F4F4F6]">No purchased beats in your history yet</p>
              <p className="text-sm text-[#A1A1AA]">
                Once an approved studio cashier verifies your payment, every beat you purchased appears here with its receipt details and instant downloads.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs font-mono text-[#A1A1AA]">
                  Showing <span className="text-[#F4F4F6] font-semibold">{filteredMyBeatHistory.length}</span> of{' '}
                  {myBeatHistory.length} purchased {myBeatHistory.length === 1 ? 'beat' : 'beats'}
                </p>
                {myBeatHistory.length > 1 && (
                  <div className="relative sm:w-72">
                    <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={beatHistorySearch}
                      onChange={(e) => setBeatHistorySearch(e.target.value)}
                      placeholder="Search your purchased beats..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-[#111114] border border-white/10 rounded-lg text-[#F4F4F6] focus:border-[#E53935] focus:outline-none min-h-[40px]"
                    />
                  </div>
                )}
              </div>

              {filteredMyBeatHistory.length === 0 ? (
                <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-8 text-center text-sm text-[#A1A1AA]">
                  No purchased beats matched &ldquo;{beatHistorySearch}&rdquo;.
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {filteredMyBeatHistory.map(({ key, order, item, formats, price, dateLabel }) => (
                    <div
                      key={key}
                      className="bg-[#111114] border border-white/[0.08] hover:border-[#E53935]/40 transition-colors rounded-xl p-5 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {item.artworkUrl && (
                            <img
                              src={item.artworkUrl}
                              alt={item.beatTitle}
                              className="w-12 h-12 rounded-lg object-cover border border-white/10 shrink-0 bg-[#0A0A0C]"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-mono text-[#EF4444] truncate">
                              {item.licenseName} · Order #{order.id.slice(-8)}
                            </p>
                            <h3 className="font-display font-bold text-lg text-[#F4F4F6] truncate">
                              {item.beatTitle}
                            </h3>
                            {(item.genre || item.bpm || item.musicalKey) && (
                              <p className="text-[11px] font-mono text-[#A1A1AA] truncate">
                                {[item.genre, item.bpm ? `${item.bpm} BPM` : '', item.musicalKey]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Purchased
                          </span>
                          <p className="font-mono tabular-nums text-sm font-semibold text-[#F4F4F6]">
                            {formatMoney(price, order.currency)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#A1A1AA] pt-2 border-t border-white/[0.06]">
                        <span className="capitalize">
                          {order.paymentProvider.replace('_', ' ')}
                          {order.paymentReference ? ` · Ref: ${order.paymentReference}` : ''}
                        </span>
                        <span>{dateLabel}</span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {formats.map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => onDownloadFile(order, item.beatId, fmt.toLowerCase() as 'mp3' | 'wav' | 'stems')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg transition-colors min-h-[38px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download {fmt}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center text-sm text-[#A1A1AA]">
              No orders recorded on this account.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {orders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] text-[#EF4444] truncate">{ord.id}</p>
                      <p className="font-semibold text-base text-[#F4F4F6]">
                        {ord.items.map((i) => `${i.beatTitle} (${i.licenseName})`).join(', ')}
                      </p>
                      <p className="text-xs text-[#A1A1AA] capitalize mt-0.5">
                        {ord.paymentProvider.replace('_', ' ')}
                        {ord.paymentReference ? ` · Ref: ${ord.paymentReference}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="font-mono tabular-nums font-bold text-sm text-[#F4F4F6]">
                        {formatMoney(ord.total, ord.currency)}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          ord.status === 'paid'
                            ? 'text-emerald-400'
                            : ord.status === 'awaiting_payment'
                              ? 'text-emerald-300'
                              : ord.status === 'failed'
                                ? 'text-red-400'
                                : 'text-amber-300'
                        }`}
                      >
                        {ord.status === 'paid' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {ord.status === 'requested'
                            ? 'Requested'
                            : ord.status === 'awaiting_payment'
                              ? 'Pay Now'
                              : ord.status === 'payment_sent'
                                ? 'Money Sent'
                                : ord.status === 'paid'
                                  ? 'Beat Unlocked'
                                  : ord.status === 'failed'
                                    ? 'Declined'
                                    : 'Pending'}
                        </span>
                      </span>
                    </div>
                  </div>

                  {ord.status === 'paid' && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.06]">
                      {ord.items.flatMap((item) =>
                        (item.formats && item.formats.length > 0 ? item.formats : ['MP3']).map((fmt) => (
                          <button
                            key={`${ord.id}-${item.beatId}-${fmt}`}
                            type="button"
                            onClick={() =>
                              onDownloadFile(ord, item.beatId, fmt.toLowerCase() as 'mp3' | 'wav' | 'stems')
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              Download {fmt} ({item.beatTitle})
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  <OrderChatPanel
                    orderId={ord.id}
                    user={user}
                    viewerRole="buyer"
                    viewerName={profile.artistName || profile.displayName || user.displayName || 'Buyer'}
                    defaultOpen={false}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'licenses' && (
        <div className="space-y-4">
          {paidOrders.length === 0 ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center text-sm text-[#A1A1AA]">
              Purchase any beat license to generate your verifiable licensing agreement certificates here.
            </div>
          ) : (
            paidOrders.flatMap((order) =>
              order.items.map((item) => {
                const lic = licenses.find((l) => l.id === item.licenseId || l.tierKey === item.tierKey);
                return (
                  <div
                    key={`lic-${order.id}-${item.beatId}`}
                    className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#EF4444]" />
                        <h3 className="font-semibold text-base text-[#F4F4F6]">
                          {item.beatTitle} — {item.licenseName}
                        </h3>
                      </div>
                      <span className="font-mono text-xs text-[#A1A1AA]">
                        Licensee: {order.customerName} · Ref: {order.paymentReference}
                      </span>
                    </div>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed bg-[#0A0A0C] p-4 rounded-lg border border-white/10">
                      {lic?.agreementText || 'Standard TRAPEX BOOMIN commercial licensing agreement.'}
                    </p>
                  </div>
                );
              })
            )
          )}
        </div>
      )}

      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="max-w-xl bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display font-bold text-lg text-[#F4F4F6]">Edit Profile &amp; Profile Picture</h2>

          {profileSaved && (
            <p className="text-xs text-emerald-400">Profile &amp; Profile Picture saved successfully.</p>
          )}

          {/* Profile Picture Upload in Edit Profile */}
          <div className="p-4 rounded-xl bg-[#0A0A0C] border border-white/10 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <img
                src={profile.avatarUrl || user.photoURL || STUDIO_DP_OPTIONS[0].url}
                alt="Your Profile Picture"
                className="w-20 h-20 rounded-full object-cover object-top border-2 border-[#E53935] shrink-0 bg-[#111114]"
              />
              <div className="space-y-2 flex-1">
                <div>
                  <p className="text-sm font-semibold text-[#F4F4F6]">Profile Picture</p>
                  <p className="text-xs text-[#A1A1AA]">
                    Upload your photo (JPG, PNG, or WEBP up to 5 MB). Saved automatically to your account.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="profile-dp-upload"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingDp ? 'Uploading...' : 'Upload Profile Picture'}</span>
                    <input
                      id="profile-dp-upload"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadProfileDp(e.target.files?.[0])}
                    />
                  </label>

                  {user.photoURL && profile.avatarUrl !== user.photoURL && (
                    <button
                      type="button"
                      onClick={() => setProfile({ ...profile, avatarUrl: user.photoURL || '' })}
                      className="px-3 py-2 text-xs font-medium bg-[#17171C] hover:bg-[#24242C] text-[#D4D4D8] border border-white/10 rounded-lg"
                    >
                      Use Google Photo
                    </button>
                  )}
                </div>
              </div>
            </div>
            {dpUploadError && <p className="text-xs text-red-400">{dpUploadError}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prof-name" className="text-xs text-[#A1A1AA]">Full Name</label>
            <input
              id="prof-name"
              type="text"
              value={profile.displayName}
              onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prof-artist" className="text-xs text-[#A1A1AA]">Artist / Stage Name</label>
            <input
              id="prof-artist"
              type="text"
              value={profile.artistName}
              onChange={(e) => setProfile({ ...profile, artistName: e.target.value })}
              placeholder="e.g. Lil Nova"
              className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="prof-country" className="text-xs text-[#A1A1AA]">Country</label>
              <input
                id="prof-country"
                type="text"
                value={profile.country}
                onChange={(e) => setProfile({ ...profile, country: e.target.value })}
                placeholder="e.g. USA, UK, Uganda, Nigeria"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prof-phone" className="text-xs text-[#A1A1AA]">Phone Number</label>
              <input
                id="prof-phone"
                type="tel"
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                placeholder="+1, +44, +256..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg transition-colors min-h-[44px]"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}
    </section>
  );
};
