import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  Check,
  Database,
  DollarSign,
  Edit3,
  History,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Music,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  Youtube,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  Beat,
  CashierApproval,
  ContactMessage,
  CustomerProfile,
  DiscountCode,
  LicensePackage,
  Order,
  ProducerApproval,
  ProducerRoleType,
  SafePasswordAccount,
  StudioInfo,
  YouTubeFeedResponse,
  YouTubeVideoItem,
} from '../types';
import {
  formatDuration,
  formatMoney,
  INITIAL_LICENSES,
  ugxToUsd,
  usdToUgx,
} from '../data/initialCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  deletePinnedYoutubeVideoHybrid,
  fetchYoutubeFeedHybrid,
  pinYoutubeVideoHybrid,
} from '../lib/youtubeApi';
import { BeatUploadStudio } from './BeatUploadStudio';
import { BeatArtwork } from './BeatArtwork';
import { AdminBusinessCalculator } from './AdminBusinessCalculator';

interface AdminDashboardPageProps {
  user: User | null;
  isDeveloperAdmin: boolean;
  producerRole: ProducerRoleType | null;
  beats: Beat[];
  licenses: LicensePackage[];
  orders: Order[];
  customers: CustomerProfile[];
  discounts: DiscountCode[];
  contactMessages: ContactMessage[];
  cashiers: CashierApproval[];
  producers: ProducerApproval[];
  studioInfo: StudioInfo;
  initialTab?: 'analytics' | 'studio';
  onStudioInfoSaved: (next: StudioInfo) => void;
  onCashiersChange: (next: CashierApproval[]) => void;
  onProducersChange: (next: ProducerApproval[]) => void;
  onBeatSaved: (beat: Beat) => void;
  onBeatDeleted: (beatId: string) => void;
  onOrdersReset?: (restoredBeatIds: string[]) => void;
  onOpenCashierDesk: () => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  user,
  isDeveloperAdmin,
  producerRole,
  beats,
  licenses,
  orders,
  customers,
  discounts,
  contactMessages,
  cashiers,
  producers,
  studioInfo,
  initialTab = 'analytics',
  onStudioInfoSaved,
  onCashiersChange,
  onProducersChange,
  onBeatSaved,
  onBeatDeleted,
  onOrdersReset,
  onOpenCashierDesk,
}) => {
  const isStatsOnlyProducer = !isDeveloperAdmin && producerRole !== null;
  const [tab, setTab] = useState<
    | 'analytics'
    | 'calculator'
    | 'beats'
    | 'licenses'
    | 'orders'
    | 'history'
    | 'access'
    | 'accounts'
    | 'discounts'
    | 'studio'
  >(isStatsOnlyProducer ? 'analytics' : initialTab);
  const [historySearch, setHistorySearch] = useState('');
  const [showResetPanel, setShowResetPanel] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [restoreSoldBeats, setRestoreSoldBeats] = useState(true);
  const [resettingOrders, setResettingOrders] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [cashierEmail, setCashierEmail] = useState('');
  const [cashierName, setCashierName] = useState('');
  const [producerEmail, setProducerEmail] = useState('');
  const [producerName, setProducerName] = useState('');
  const [newProducerRole, setNewProducerRole] = useState<ProducerRoleType>('main');

  // Studio Address & Social Media Editor state
  const [studioDraft, setStudioDraft] = useState<StudioInfo>(studioInfo);
  const [savingStudio, setSavingStudio] = useState(false);

  // YouTube Studio Video Manager state (no API key fields; uses server-side /api/youtube/*)
  const [ytFeedMeta, setYtFeedMeta] = useState<YouTubeFeedResponse | null>(null);
  const [ytPinnedVideos, setYtPinnedVideos] = useState<YouTubeVideoItem[]>([]);
  const [ytVideoUrl, setYtVideoUrl] = useState('');
  const [ytLinkedBeatId, setYtLinkedBeatId] = useState('');
  const [ytBusy, setYtBusy] = useState(false);

  const loadYoutubeManager = useCallback(
    async (forceRefresh = false) => {
      try {
        const data = await fetchYoutubeFeedHybrid(studioInfo.youtubeUrl || '', forceRefresh);
        setYtFeedMeta(data);
        setYtPinnedVideos(Array.isArray(data.pinnedVideos) ? data.pinnedVideos : []);
      } catch {
        // Ignore transient network errors
      }
    },
    [studioInfo.youtubeUrl]
  );

  useEffect(() => {
    setStudioDraft(studioInfo);
  }, [studioInfo]);

  useEffect(() => {
    if (isStatsOnlyProducer) {
      setTab('analytics');
      return;
    }
    if (tab === 'studio') {
      loadYoutubeManager();
    }
  }, [tab, isStatsOnlyProducer, loadYoutubeManager]);

  useEffect(() => {
    if (isStatsOnlyProducer) {
      setTab('analytics');
    } else if (initialTab === 'studio') {
      setTab('studio');
    }
  }, [initialTab, isStatsOnlyProducer]);

  // Developer Admin Accounts & Verification state
  const [passwordAccounts, setPasswordAccounts] = useState<SafePasswordAccount[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountActionBusy, setAccountActionBusy] = useState<string | null>(null);

  // Beat Create / Edit State
  const [editingBeat, setEditingBeat] = useState<Beat | null>(null);

  // Promo Code State
  const [promoCode, setPromoCode] = useState('');
  const [promoPercent, setPromoPercent] = useState(20);
  const [promoDesc, setPromoDesc] = useState('Studio Launch Discount');

  // License Edit State
  const [editingLic, setEditingLic] = useState<LicensePackage | null>(null);
  const [editingLicUgx, setEditingLicUgx] = useState<string>('100000');
  const parseLicUgx = (raw: string): number => {
    const cleaned = String(raw || '').replace(/,/g, '').trim();
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  };

  const handleSaveStudioInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStudio(true);
    setStatusMsg('');
    const payload: StudioInfo = {
      id: 'studioProfile',
      studioName: (studioDraft.studioName || 'TRAPEX BOOMIN Studios').trim().slice(0, 120),
      streetAddress: (studioDraft.streetAddress || 'Mankindye').trim().slice(0, 240),
      cityCountry: (studioDraft.cityCountry || 'Kampala, Uganda').trim().slice(0, 160),
      landmarkNote: (studioDraft.landmarkNote || '').trim().slice(0, 300),
      studioHours: '',
      bookingEmail: (studioDraft.bookingEmail || '').trim().slice(0, 160),
      whatsappNumber: (studioDraft.whatsappNumber || '').trim().slice(0, 40),
      instagramUrl: (studioDraft.instagramUrl || '').trim().slice(0, 300),
      youtubeUrl: (studioDraft.youtubeUrl || '').trim().slice(0, 300),
      tiktokUrl: (studioDraft.tiktokUrl || '').trim().slice(0, 300),
      xUrl: (studioDraft.xUrl || '').trim().slice(0, 300),
      soundcloudUrl: (studioDraft.soundcloudUrl || '').trim().slice(0, 300),
      spotifyUrl: (studioDraft.spotifyUrl || '').trim().slice(0, 300),
      facebookUrl: (studioDraft.facebookUrl || '').trim().slice(0, 300),
    };
    try {
      await setDoc(doc(db, 'siteSettings', 'studioProfile'), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      onStudioInfoSaved(payload);
      setStatusMsg('Updated Studio Address & Social Media links across Meet TRAPEX BOOMIN and Contact pages.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'siteSettings/studioProfile');
    } finally {
      setSavingStudio(false);
    }
  };

  const handleAddPinnedYoutubeVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !ytVideoUrl.trim()) return;
    setYtBusy(true);
    setStatusMsg('');
    try {
      const added = await pinYoutubeVideoHybrid(
        user,
        ytVideoUrl.trim(),
        ytLinkedBeatId || undefined
      );
      setYtVideoUrl('');
      setYtLinkedBeatId('');
      setStatusMsg(`Added YouTube video "${added.title}" to the site player.`);
      await loadYoutubeManager(true);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not add YouTube video.');
    } finally {
      setYtBusy(false);
    }
  };

  const handleRemovePinnedYoutubeVideo = async (videoId: string) => {
    if (!user) return;
    setYtBusy(true);
    setStatusMsg('');
    try {
      await deletePinnedYoutubeVideoHybrid(user, videoId);
      setStatusMsg('Removed YouTube video from featured site playlist.');
      await loadYoutubeManager(true);
    } catch {
      setStatusMsg('Unable to remove YouTube video right now.');
    } finally {
      setYtBusy(false);
    }
  };

  const loadDeveloperAccounts = useCallback(async () => {
    if (!user || !isDeveloperAdmin) return;
    setLoadingAccounts(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/accounts', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPasswordAccounts(Array.isArray(data.accounts) ? data.accounts : []);
        setSmtpConfigured(Boolean(data.smtpConfigured));
      }
    } catch {
      // Ignore network load errors
    } finally {
      setLoadingAccounts(false);
    }
  }, [user, isDeveloperAdmin]);

  useEffect(() => {
    if (tab === 'accounts' && isDeveloperAdmin) {
      loadDeveloperAccounts();
    }
  }, [tab, isDeveloperAdmin, loadDeveloperAccounts]);

  const handleDeveloperAccountAction = async (email: string, action: 'send_code' | 'require_reset') => {
    if (!user || !isDeveloperAdmin) return;
    setAccountActionBusy(`${email}:${action}`);
    setStatusMsg('');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/accounts/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ email, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Action failed.');
        return;
      }
      if (data.account) {
        setPasswordAccounts((prev) =>
          prev.map((a) => (a.email === email ? (data.account as SafePasswordAccount) : a))
        );
      }
      setStatusMsg(data.message || 'Account updated.');
    } catch {
      setStatusMsg('Network error updating account.');
    } finally {
      setAccountActionBusy(null);
    }
  };

  const paidOrders = orders.filter((o) => o.status === 'paid');
  const pendingOrders = orders.filter((o) => o.status !== 'paid' && o.status !== 'failed');
  const totalRevenueUsd = paidOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const pendingRevenueUsd = pendingOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const avgOrderUsd = paidOrders.length > 0 ? totalRevenueUsd / paidOrders.length : 0;
  const paidConversionPct = orders.length > 0 ? (paidOrders.length / orders.length) * 100 : 0;
  const totalPlays = beats.reduce((sum, b) => sum + Number(b.plays || 0), 0);
  const publishedBeatsCount = beats.filter((b) => b.isPublished && !b.isExclusiveSold).length;
  const soldBeatsCount = beats.filter((b) => b.isExclusiveSold).length;
  const draftBeatsCount = beats.filter((b) => !b.isPublished && !b.isExclusiveSold).length;
  const wavReadyCount = beats.filter((b) => b.hasWav).length;
  const stemsReadyCount = beats.filter((b) => b.hasStems).length;
  const avgBpm =
    beats.length > 0 ? Math.round(beats.reduce((sum, b) => sum + Number(b.bpm || 0), 0) / beats.length) : 0;
  const maxBeatPlays = Math.max(1, ...beats.map((b) => Number(b.plays || 0)));

  const genreStatsMap = new Map<string, { genre: string; count: number; plays: number }>();
  for (const b of beats) {
    const prev = genreStatsMap.get(b.genre) || { genre: b.genre, count: 0, plays: 0 };
    prev.count += 1;
    prev.plays += Number(b.plays || 0);
    genreStatsMap.set(b.genre, prev);
  }
  const genreStats = [...genreStatsMap.values()].sort((a, b) => b.plays - a.plays || b.count - a.count);

  const licenseMixMap = new Map<string, { name: string; count: number }>();
  for (const order of paidOrders) {
    for (const item of order.items) {
      const key = item.licenseName || 'Standard';
      const prev = licenseMixMap.get(key) || { name: key, count: 0 };
      prev.count += 1;
      licenseMixMap.set(key, prev);
    }
  }
  const licenseMixStats = [...licenseMixMap.values()].sort((a, b) => b.count - a.count);

  const orderStatusCounts = {
    paid: paidOrders.length,
    paymentSent: orders.filter((o) => o.status === 'payment_sent').length,
    awaiting: orders.filter((o) => o.status === 'awaiting_payment').length,
    requested: orders.filter((o) => o.status === 'requested' || o.status === 'pending').length,
    failed: orders.filter((o) => o.status === 'failed').length,
  };

  const formatOrderDate = (value: unknown): string => {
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

  const beatHistoryEntries = paidOrders.flatMap((order) =>
    order.items.map((item, idx) => {
      const catalogBeat = beats.find((b) => b.id === item.beatId);
      return {
        key: `${order.id}-${item.beatId}-${idx}`,
        orderId: order.id,
        beatId: item.beatId,
        beatTitle: item.beatTitle || catalogBeat?.title || item.beatId,
        genre: item.genre || catalogBeat?.genre || '',
        bpm: item.bpm || catalogBeat?.bpm || 0,
        musicalKey: item.musicalKey || catalogBeat?.musicalKey || '',
        licenseName: item.licenseName,
        formats: item.formats && item.formats.length > 0 ? item.formats : ['MP3'],
        price: Number(item.price || order.total || 0),
        currency: order.currency,
        customerName: order.customerName || 'Customer',
        customerEmail: order.customerEmail || '',
        payerPhone: order.payerPhone || '',
        paymentProvider: order.paymentProvider,
        paymentReference: order.paymentReference || '',
        approvedBy: order.approvedBy || '',
        dateLabel: formatOrderDate(order.updatedAt || order.createdAt),
      };
    })
  );

  const uniqueBuyerCount = new Set(
    paidOrders.map((o) => (o.customerEmail || o.userId || o.customerName).toLowerCase())
  ).size;

  const filteredBeatHistory = beatHistoryEntries.filter((entry) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    const hay = `${entry.beatTitle} ${entry.customerName} ${entry.customerEmail} ${entry.payerPhone} ${entry.licenseName} ${entry.paymentReference} ${entry.orderId} ${entry.approvedBy}`.toLowerCase();
    return hay.includes(q);
  });
  const popularBeats = [...beats].sort((a, b) => b.plays - a.plays).slice(0, 5);

  const handleSeedFirestore = async () => {
    setSeeding(true);
    setStatusMsg('');
    try {
      for (const lic of INITIAL_LICENSES) {
        await setDoc(doc(db, 'licenses', lic.id), {
          ...lic,
          updatedAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db, 'discounts', 'BOOMIN20'), {
        id: 'BOOMIN20',
        code: 'BOOMIN20',
        percentOff: 20,
        description: '20% off any beat lease',
        isActive: true,
        createdAt: serverTimestamp(),
      });
      setStatusMsg('5 license packages and BOOMIN20 promo synced to Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'licenses');
    } finally {
      setSeeding(false);
    }
  };

  const handleResetOrderHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isDeveloperAdmin || resetConfirmText.trim().toUpperCase() !== 'RESET') return;
    setResettingOrders(true);
    setStatusMsg('');
    try {
      // 1. Delete all order documents and their nested chat messages in Firestore
      const orderSnap = await getDocs(collection(db, 'orders'));
      let deletedOrders = 0;
      for (const orderDoc of orderSnap.docs) {
        const msgSnap = await getDocs(collection(db, 'orders', orderDoc.id, 'messages')).catch(
          () => null
        );
        if (msgSnap && !msgSnap.empty) {
          await Promise.allSettled(
            msgSnap.docs.map((m) => deleteDoc(doc(db, 'orders', orderDoc.id, 'messages', m.id)))
          );
        }
        await deleteDoc(doc(db, 'orders', orderDoc.id));
        deletedOrders += 1;
      }

      // 2. Optionally put sold test beats back on the live market
      const restoredBeatIds: string[] = [];
      if (restoreSoldBeats) {
        const soldBeats = beats.filter((b) => b.isExclusiveSold);
        for (const beat of soldBeats) {
          await updateDoc(doc(db, 'beats', beat.id), {
            isExclusiveSold: false,
            exclusiveOrderId: '',
            updatedAt: serverTimestamp(),
          });
          restoredBeatIds.push(beat.id);
        }
      }

      // 3. Best-effort clear of Express local verified-orders.json (ignored cleanly on static hosting)
      try {
        const idToken = await user.getIdToken();
        await fetch('/api/admin/orders/reset', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ confirm: 'RESET' }),
        });
      } catch {
        // Static hosting has no Express server; Firestore reset already succeeded
      }

      onOrdersReset?.(restoredBeatIds);
      setShowResetPanel(false);
      setResetConfirmText('');
      setStatusMsg(
        `Reset complete: cleared ${deletedOrders} order${deletedOrders === 1 ? '' : 's'}${
          restoredBeatIds.length > 0
            ? ` and returned ${restoredBeatIds.length} beat${restoredBeatIds.length === 1 ? '' : 's'} to the live market`
            : ''
        }. Ready for live business!`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'orders');
    } finally {
      setResettingOrders(false);
    }
  };

  const loadBeatForEdit = (b: Beat) => {
    setEditingBeat(b);
    setTab('beats');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleExclusive = async (beat: Beat) => {
    try {
      const nextExclusive = !beat.isExclusiveSold;
      await updateDoc(doc(db, 'beats', beat.id), {
        isExclusiveSold: nextExclusive,
        updatedAt: serverTimestamp(),
      });
      onBeatSaved({ ...beat, isExclusiveSold: nextExclusive });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `beats/${beat.id}`);
    }
  };

  const handleDeleteBeat = async (beatId: string) => {
    try {
      await deleteDoc(doc(db, 'beats', beatId));
      onBeatDeleted(beatId);
      setStatusMsg('Beat removed from Firestore catalog.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `beats/${beatId}`);
    }
  };

  const handleSaveLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLic) return;
    try {
      const normalizedPrice = Math.max(0, Math.min(50000, ugxToUsd(parseLicUgx(editingLicUgx))));
      await setDoc(doc(db, 'licenses', editingLic.id), {
        ...editingLic,
        price: normalizedPrice,
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`Saved "${editingLic.name}" pricing and terms.`);
      setEditingLic(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `licenses/${editingLic.id}`);
    }
  };

  const handleCreateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = promoCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (code.length < 2) return;
    try {
      await setDoc(doc(db, 'discounts', code), {
        id: code,
        code,
        percentOff: Number(promoPercent),
        description: promoDesc.trim(),
        isActive: true,
        createdAt: serverTimestamp(),
      });
      setPromoCode('');
      setStatusMsg(`Created promo code ${code} (${promoPercent}% off).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `discounts/${code}`);
    }
  };

  const handleToggleDiscount = async (d: DiscountCode) => {
    try {
      await updateDoc(doc(db, 'discounts', d.id), { isActive: !d.isActive });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `discounts/${d.id}`);
    }
  };

  const syncCashiersToServer = async (list: CashierApproval[]) => {
    if (!user) return;
    const idToken = await user.getIdToken();
    await fetch('/api/admin/cashiers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ action: 'sync', cashiers: list }),
    });
  };

  const handleApproveCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const email = cashierEmail.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatusMsg('Enter a valid Google email address for the cashier.');
      return;
    }
    const newCashier: CashierApproval = {
      email,
      displayName: cashierName.trim() || email.split('@')[0],
      isActive: true,
      approvedBy: user.email || '',
    };
    try {
      await setDoc(doc(db, 'cashierEmails', email), {
        ...newCashier,
        createdAt: serverTimestamp(),
      });
      const next = [...cashiers.filter((c) => c.email !== email), newCashier];
      onCashiersChange(next);
      await syncCashiersToServer(next);
      setCashierEmail('');
      setCashierName('');
      setStatusMsg(`Approved cashier account for ${email}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cashierEmails/${email}`);
    }
  };

  const handleToggleCashierActive = async (c: CashierApproval) => {
    if (!user) return;
    try {
      const nextActive = !c.isActive;
      await updateDoc(doc(db, 'cashierEmails', c.email), {
        isActive: nextActive,
        approvedBy: user.email || c.approvedBy,
      });
      const next = cashiers.map((item) =>
        item.email === c.email ? { ...item, isActive: nextActive } : item
      );
      onCashiersChange(next);
      await syncCashiersToServer(next);
      setStatusMsg(`${c.email} is now ${nextActive ? 'active' : 'suspended'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cashierEmails/${c.email}`);
    }
  };

  const handleRemoveCashier = async (email: string) => {
    try {
      await deleteDoc(doc(db, 'cashierEmails', email));
      const next = cashiers.filter((c) => c.email !== email);
      onCashiersChange(next);
      await syncCashiersToServer(next);
      setStatusMsg(`Revoked cashier access for ${email}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cashierEmails/${email}`);
    }
  };

  const syncProducersToServer = async (list: ProducerApproval[]) => {
    if (!user) return;
    const idToken = await user.getIdToken();
    await fetch('/api/admin/producers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ action: 'sync', producers: list }),
    });
  };

  const handleGrantProducer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isDeveloperAdmin) return;
    const email = producerEmail.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatusMsg('Enter a valid Google email address for the producer.');
      return;
    }
    const newProducer: ProducerApproval = {
      email,
      displayName: producerName.trim() || email.split('@')[0],
      roleType: newProducerRole,
      isActive: true,
      approvedBy: user.email || '',
    };
    try {
      await setDoc(doc(db, 'producerEmails', email), {
        ...newProducer,
        createdAt: serverTimestamp(),
      });
      const next = [...producers.filter((p) => p.email !== email), newProducer];
      onProducersChange(next);
      await syncProducersToServer(next);
      setProducerEmail('');
      setProducerName('');
      setStatusMsg(
        `Granted ${newProducerRole === 'main' ? 'Main Producer' : 'Backup Producer'} access to ${email}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `producerEmails/${email}`);
    }
  };

  const handleToggleProducerActive = async (p: ProducerApproval) => {
    if (!user || !isDeveloperAdmin) return;
    try {
      const nextActive = !p.isActive;
      await updateDoc(doc(db, 'producerEmails', p.email), {
        isActive: nextActive,
        approvedBy: user.email || p.approvedBy,
      });
      const next = producers.map((item) =>
        item.email === p.email ? { ...item, isActive: nextActive } : item
      );
      onProducersChange(next);
      await syncProducersToServer(next);
      setStatusMsg(`${p.email} producer access is now ${nextActive ? 'active' : 'suspended'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `producerEmails/${p.email}`);
    }
  };

  const handleToggleProducerRole = async (p: ProducerApproval) => {
    if (!user || !isDeveloperAdmin) return;
    try {
      const nextRole: ProducerRoleType = p.roleType === 'main' ? 'backup' : 'main';
      await updateDoc(doc(db, 'producerEmails', p.email), {
        roleType: nextRole,
        approvedBy: user.email || p.approvedBy,
      });
      const next = producers.map((item) =>
        item.email === p.email ? { ...item, roleType: nextRole } : item
      );
      onProducersChange(next);
      await syncProducersToServer(next);
      setStatusMsg(
        `${p.email} switched to ${nextRole === 'main' ? 'Main Producer' : 'Backup Producer'}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `producerEmails/${p.email}`);
    }
  };

  const handleRemoveProducer = async (email: string) => {
    if (!isDeveloperAdmin) return;
    try {
      await deleteDoc(doc(db, 'producerEmails', email));
      const next = producers.filter((p) => p.email !== email);
      onProducersChange(next);
      await syncProducersToServer(next);
      setStatusMsg(`Revoked producer access for ${email}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `producerEmails/${email}`);
    }
  };

  const operatorRoleLabel = isDeveloperAdmin
    ? 'Developer Admin'
    : producerRole === 'backup'
    ? 'Backup Producer'
    : 'Main Producer';

  return (
    <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 pb-24 overflow-x-clip">
      {/* Admin Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#3B82F6]">
            {isStatsOnlyProducer ? `${operatorRoleLabel} · Read-Only Statistics` : `${operatorRoleLabel} Studio`}
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#F4F4F6]">
            {isStatsOnlyProducer ? 'Studio Statistics' : 'TRAPEX BOOMIN Control Center'}
          </h1>
        </div>

        {!isStatsOnlyProducer && (
          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            {isDeveloperAdmin && (
              <button
                type="button"
                onClick={() => setTab('calculator')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border rounded-lg transition-colors ${
                  tab === 'calculator'
                    ? 'bg-[#E53935] border-[#E53935] text-white'
                    : 'bg-[#111114] hover:bg-[#191924] text-[#F4F4F6] border-[#E53935]/40'
                }`}
              >
                <Calculator className="w-4 h-4" />
                <span>Business Calculator</span>
              </button>
            )}
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedFirestore}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#111114] hover:bg-[#191924] text-[#F4F4F6] border border-white/15 rounded-lg"
            >
              <Database className="w-4 h-4 text-[#EF4444]" />
              <span>{seeding ? 'Syncing...' : 'Sync Licenses & Promo'}</span>
            </button>
          </div>
        )}
      </div>

      {statusMsg && !isStatsOnlyProducer && (
        <div className="p-3.5 rounded-xl bg-[#E53935]/15 border border-[#E53935]/40 text-xs text-[#E4E4E7] flex items-center gap-2">
          <Check className="w-4 h-4 text-[#EF4444] shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Admin Navigation Tabs (Hidden for Stats-Only Producers) */}
      {!isStatsOnlyProducer && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'analytics', label: 'Analytics & Revenue', icon: BarChart3 },
            ...(isDeveloperAdmin
              ? [{ id: 'calculator', label: 'Business Calculator', icon: Calculator }]
              : []),
            { id: 'beats', label: 'Beats & Audio Uploads', icon: Music },
            { id: 'licenses', label: 'Licenses & Pricing', icon: DollarSign },
            { id: 'orders', label: 'Orders & Customers', icon: Users },
            { id: 'history', label: `Beat History (${beatHistoryEntries.length})`, icon: History },
            ...(isDeveloperAdmin
              ? [
                  {
                    id: 'access',
                    label: `Producers & Cashiers (${producers.filter((p) => p.isActive).length + cashiers.filter((c) => c.isActive).length})`,
                    icon: ShieldCheck,
                  },
                  {
                    id: 'accounts',
                    label: 'Accounts & Passwords',
                    icon: KeyRound,
                  },
                ]
              : []),
            { id: 'discounts', label: 'Promo Discounts', icon: Tag },
            { id: 'studio', label: 'Address & Socials', icon: MapPin },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                  tab === t.id
                    ? 'bg-[#E53935] border-[#E53935] text-white'
                    : 'bg-[#111114] border-white/10 text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 1. ANALYTICS & STATISTICS TAB (Producer Read-Only View + Admin Full View) */}
      {(tab === 'analytics' || isStatsOnlyProducer) && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Verified Revenue</p>
              <p className="font-bold text-2xl font-mono tabular-nums text-[#F4F4F6]">
                {formatMoney(totalRevenueUsd, 'UGX')}
              </p>
              <p className="text-[11px] font-mono text-[#EF4444]">
                ≈ {formatMoney(totalRevenueUsd, 'USD')}
              </p>
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Total Verified Sales</p>
              <p className="font-bold text-2xl font-mono tabular-nums text-[#F4F4F6]">
                {paidOrders.length}
              </p>
              <p className="text-[11px] font-mono text-emerald-400">
                {paidConversionPct.toFixed(1)}% paid conversion
              </p>
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Live Catalog Beats</p>
              <p className="font-bold text-2xl font-mono tabular-nums text-[#F4F4F6]">
                {publishedBeatsCount}
              </p>
              <p className="text-[11px] font-mono text-[#A1A1AA]">
                {soldBeatsCount} sold off market · {draftBeatsCount} draft
              </p>
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Total Catalog Plays</p>
              <p className="font-bold text-2xl font-mono tabular-nums text-[#F4F4F6]">
                {totalPlays.toLocaleString()}
              </p>
              <p className="text-[11px] font-mono text-[#A1A1AA]">
                Avg {beats.length > 0 ? Math.round(totalPlays / beats.length).toLocaleString() : 0} plays / beat
              </p>
            </div>
          </div>

          {/* Secondary Metric Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Registered Customers</p>
              <p className="font-bold text-xl font-mono tabular-nums text-[#F4F4F6]">
                {customers.length}
              </p>
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Average Order Value</p>
              <p className="font-bold text-xl font-mono tabular-nums text-[#F4F4F6]">
                {formatMoney(avgOrderUsd, 'UGX')}
              </p>
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Pending Pipeline</p>
              <p className="font-bold text-xl font-mono tabular-nums text-amber-300">
                {pendingOrders.length} orders
              </p>
              {!isStatsOnlyProducer && (
                <p className="text-[11px] font-mono text-[#A1A1AA]">
                  {formatMoney(pendingRevenueUsd, 'UGX')} pending
                </p>
              )}
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 space-y-1">
              <p className="text-xs text-[#A1A1AA]">Unique Buyers</p>
              <p className="font-bold text-xl font-mono tabular-nums text-emerald-400">
                {uniqueBuyerCount}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Popular Beats Leaderboard */}
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-4">
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">Popular Beats</h2>
              <div className="space-y-3.5">
                {popularBeats.map((b, idx) => {
                  const pct = Math.max(4, Math.round((Number(b.plays || 0) / maxBeatPlays) * 100));
                  return (
                    <div key={b.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-xs text-[#EF4444] w-5 shrink-0">
                            0{idx + 1}
                          </span>
                          <div className="w-9 h-9 rounded-md overflow-hidden bg-[#17171C] border border-white/10 shrink-0">
                            <BeatArtwork beat={b} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F4F4F6] truncate">{b.title}</p>
                            <p className="text-xs text-[#A1A1AA]">
                              {b.genre} · {b.bpm} BPM
                              {b.isExclusiveSold ? ' · Sold' : ''}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs text-[#D4D4D8] shrink-0">
                          {b.plays.toLocaleString()} plays
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-[#0A0A0C] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#E53935] rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Genre Performance */}
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-4">
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">Genre Performance</h2>
              {genreStats.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">No beat genres in catalog yet.</p>
              ) : (
                <div className="space-y-3.5">
                  {genreStats.map((g) => {
                    const share = totalPlays > 0 ? Math.round((g.plays / totalPlays) * 100) : 0;
                    return (
                      <div key={g.genre} className="space-y-1.5">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-semibold text-[#F4F4F6]">
                            {g.genre}{' '}
                            <span className="text-xs font-mono text-[#A1A1AA]">
                              ({g.count} beat{g.count === 1 ? '' : 's'})
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-xs text-[#D4D4D8]">
                            {g.plays.toLocaleString()} plays · {share}%
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#0A0A0C] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#3B82F6] rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(g.plays > 0 ? 4 : 0, share)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Catalog Readiness & Order Status Summary (Aggregate, zero customer PII) */}
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-5">
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                Catalog &amp; Order Summary
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#0A0A0C] border border-white/[0.06] rounded-lg p-3">
                  <p className="text-[#A1A1AA]">Average BPM</p>
                  <p className="font-mono font-bold text-base text-[#F4F4F6] mt-0.5">{avgBpm}</p>
                </div>
                <div className="bg-[#0A0A0C] border border-white/[0.06] rounded-lg p-3">
                  <p className="text-[#A1A1AA]">WAV / Stems Ready</p>
                  <p className="font-mono font-bold text-base text-[#F4F4F6] mt-0.5">
                    {wavReadyCount} / {stemsReadyCount}
                  </p>
                </div>
                <div className="bg-[#0A0A0C] border border-white/[0.06] rounded-lg p-3">
                  <p className="text-[#A1A1AA]">Approved Orders</p>
                  <p className="font-mono font-bold text-base text-emerald-400 mt-0.5">
                    {orderStatusCounts.paid}
                  </p>
                </div>
                <div className="bg-[#0A0A0C] border border-white/[0.06] rounded-lg p-3">
                  <p className="text-[#A1A1AA]">Awaiting Review</p>
                  <p className="font-mono font-bold text-base text-amber-300 mt-0.5">
                    {orderStatusCounts.paymentSent + orderStatusCounts.awaiting + orderStatusCounts.requested}
                  </p>
                </div>
              </div>

              {licenseMixStats.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <p className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                    Licenses Sold Breakdown
                  </p>
                  <div className="space-y-1.5">
                    {licenseMixStats.map((lic) => (
                      <div
                        key={lic.name}
                        className="flex items-center justify-between text-xs py-1"
                      >
                        <span className="text-[#D4D4D8]">{lic.name}</span>
                        <span className="font-mono font-bold text-[#F4F4F6]">
                          {lic.count} sold
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Admin-Only Recent Orders (Hidden from Producers so they see ONLY statistics) */}
            {!isStatsOnlyProducer ? (
              <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-lg text-[#F4F4F6]">Recent Orders</h2>
                  {isDeveloperAdmin && (
                    <button
                      type="button"
                      onClick={() => setTab('calculator')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-[#EF4444] border border-[#E53935]/30 rounded-lg"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Calculate</span>
                    </button>
                  )}
                </div>
                {orders.length === 0 ? (
                  <p className="text-sm text-[#A1A1AA]">No customer orders yet.</p>
                ) : (
                  <div className="space-y-3">
                    {orders.slice(0, 5).map((o) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between py-2 border-b border-white/[0.06] last:border-none text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#F4F4F6] truncate">{o.customerName}</p>
                          <p className="text-xs text-[#A1A1AA] font-mono">
                            {o.paymentProvider} · {o.status}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-[#F4F4F6]">
                          {formatMoney(o.total, o.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-4 flex flex-col justify-between">
                <div className="space-y-2">
                  <p className="text-xs font-mono uppercase tracking-[0.18em] text-[#3B82F6]">
                    Producer Access Level
                  </p>
                  <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                    Statistics-Only Mode
                  </h2>
                  <p className="text-sm text-[#A1A1AA]">
                    Your account has read-only access to studio catalog and sales statistics. Management controls, beat uploads, pricing, customer orders, and business calculators are managed by the Admin.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs font-mono pt-3 border-t border-white/[0.06]">
                  <div>
                    <p className="text-[#A1A1AA]">Failed / Canceled</p>
                    <p className="text-[#F4F4F6] font-bold text-base mt-0.5">
                      {orderStatusCounts.failed}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#A1A1AA]">Total Orders</p>
                    <p className="text-[#F4F4F6] font-bold text-base mt-0.5">
                      {orders.length}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADMIN-ONLY BUSINESS CALCULATOR TAB */}
      {tab === 'calculator' && isDeveloperAdmin && (
        <AdminBusinessCalculator
          beats={beats}
          licenses={licenses}
          orders={orders}
          discounts={discounts}
        />
      )}

      {/* 2. BEATS & UPLOAD TAB */}
      {tab === 'beats' && !isStatsOnlyProducer && (
        <div className="space-y-10">
          <BeatUploadStudio
            user={user}
            beats={beats}
            editingBeat={editingBeat}
            onCancelEdit={() => setEditingBeat(null)}
            onSaved={(savedBeat, msg) => {
              onBeatSaved(savedBeat);
              setStatusMsg(msg);
            }}
          />

          {/* Existing Beats Catalog Table (Desktop) + Cards (Mobile) */}
          <div className="bg-[#111114] border border-white/[0.08] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="font-semibold text-base text-[#F4F4F6]">
                Published &amp; Draft Beats ({beats.length})
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                Tap Edit on any beat to modify details, cover art, or uploaded masters.
              </p>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-white/[0.06]">
              {beats.map((b) => (
                <div key={b.id} className="p-4 space-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#17171C] border border-white/10 shrink-0">
                      <BeatArtwork beat={b} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-[#F4F4F6] truncate">{b.title}</p>
                      <p className="text-xs text-[#A1A1AA] truncate">
                        {b.producer} · {b.genre} · {b.bpm} BPM
                      </p>
                      <p className="font-mono text-xs text-[#F4F4F6] mt-0.5">
                        {formatMoney(b.basePrice, 'UGX')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleExclusive(b)}
                      className={`text-xs font-mono px-3 py-2 rounded-lg border whitespace-nowrap min-h-[40px] ${
                        b.isExclusiveSold
                          ? 'border-amber-500/40 text-amber-300 bg-amber-500/10'
                          : b.isPublished
                          ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10'
                          : 'border-white/10 text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {b.isExclusiveSold ? 'Sold · Off Market' : b.isPublished ? 'Live' : 'Draft'}
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => loadBeatForEdit(b)}
                        aria-label={`Edit ${b.title}`}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-[#17171C] text-[#F4F4F6] border border-white/10 rounded-lg min-h-[40px]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBeat(b.id)}
                        aria-label={`Delete ${b.title}`}
                        className="p-2.5 text-[#A1A1AA] hover:text-red-400 bg-[#17171C] border border-white/10 rounded-lg min-h-[40px]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/[0.08] text-xs font-mono uppercase text-[#A1A1AA]">
                  <tr>
                    <th className="px-4 py-3.5">Beat &amp; Producer</th>
                    <th className="px-4 py-3.5">Specs</th>
                    <th className="px-4 py-3.5">Deliverables</th>
                    <th className="px-4 py-3.5">Base</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {beats.map((b) => (
                    <tr key={b.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#17171C] border border-white/10 shrink-0">
                            <BeatArtwork beat={b} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#F4F4F6] truncate">{b.title}</p>
                            <p className="text-xs text-[#A1A1AA] truncate">
                              {b.producer} · {b.genre}
                              {b.mood ? ` · ${b.mood}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#D4D4D8] whitespace-nowrap">
                        {b.bpm} BPM · {b.musicalKey} · {formatDuration(b.durationSec)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#EF4444] whitespace-nowrap">
                        {[
                          b.mp3FileName ? 'MP3' : 'Synth',
                          b.hasWav ? 'WAV' : '',
                          b.hasStems ? 'Stems' : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#F4F4F6] whitespace-nowrap">
                        {formatMoney(b.basePrice, 'UGX')}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggleExclusive(b)}
                          className={`text-xs font-mono px-2.5 py-1 rounded border whitespace-nowrap ${
                            b.isExclusiveSold
                              ? 'border-amber-500/40 text-amber-300 bg-amber-500/10'
                              : b.isPublished
                              ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10'
                              : 'border-white/10 text-[#A1A1AA] hover:text-white'
                          }`}
                        >
                          {b.isExclusiveSold ? 'Sold · Off Market' : b.isPublished ? 'Live' : 'Draft'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => loadBeatForEdit(b)}
                            aria-label={`Edit ${b.title}`}
                            className="p-1.5 text-[#A1A1AA] hover:text-white"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBeat(b.id)}
                            aria-label={`Delete ${b.title}`}
                            className="p-1.5 text-[#A1A1AA] hover:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. LICENSES TAB */}
      {tab === 'licenses' && !isStatsOnlyProducer && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 min-w-0 space-y-3">
            {licenses.map((lic) => (
              <div
                key={lic.id}
                className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <h3 className="font-semibold text-base text-[#F4F4F6]">{lic.name}</h3>
                  <p className="text-xs text-[#A1A1AA] break-words">{lic.tagline}</p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <span className="font-mono tabular-nums font-bold text-base text-[#F4F4F6]">
                    {formatMoney(lic.price, 'UGX')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLic({ ...lic });
                      setEditingLicUgx(String(usdToUgx(lic.price)));
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-white border border-white/10 rounded-lg min-h-[40px]"
                  >
                    Edit Tier
                  </button>
                </div>
              </div>
            ))}
          </div>

          {editingLic && (
            <form
              onSubmit={handleSaveLicense}
              className="lg:col-span-5 min-w-0 bg-[#111114] border border-[#E53935]/40 rounded-xl p-4 sm:p-6 space-y-4"
            >
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                Edit {editingLic.name}
              </h2>
              <div className="space-y-1.5">
                <label className="text-xs text-[#A1A1AA]">Price (UGX)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="Enter any price (e.g. 150000)"
                  value={editingLicUgx}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (/^[0-9,.\s]*$/.test(next)) {
                      setEditingLicUgx(next);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
                <p className="text-[11px] font-mono text-[#EF4444]">
                  ≈ {formatMoney(ugxToUsd(parseLicUgx(editingLicUgx)), 'USD')}
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#A1A1AA]">Tagline</label>
                <input
                  type="text"
                  required
                  value={editingLic.tagline}
                  onChange={(e) => setEditingLic({ ...editingLic, tagline: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#A1A1AA]">Features (one per line)</label>
                <textarea
                  rows={4}
                  value={editingLic.features.join('\n')}
                  onChange={(e) =>
                    setEditingLic({
                      ...editingLic,
                      features: e.target.value.split('\n').filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#A1A1AA]">License Agreement Text</label>
                <textarea
                  rows={5}
                  required
                  value={editingLic.agreementText}
                  onChange={(e) => setEditingLic({ ...editingLic, agreementText: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 px-4 py-2.5 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg"
                >
                  Save License
                </button>
                <button
                  type="button"
                  onClick={() => setEditingLic(null)}
                  className="px-4 py-2.5 text-sm bg-white/5 text-[#A1A1AA] rounded-lg"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 4. ORDERS & CUSTOMERS TAB */}
      {tab === 'orders' && !isStatsOnlyProducer && (
        <div className="space-y-8">
          <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-semibold text-base text-[#F4F4F6]">All Orders ({orders.length})</h2>
              {isDeveloperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setTab('history');
                    setShowResetPanel(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#E53935]/15 hover:bg-[#E53935]/25 text-[#EF4444] border border-[#E53935]/40 rounded-lg self-start sm:self-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Reset Order History</span>
                </button>
              )}
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-white/[0.06]">
              {orders.map((o) => (
                <div key={o.id} className="p-4 space-y-1.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#EF4444]">{o.id}</span>
                    <span className="font-mono tabular-nums font-semibold text-[#F4F4F6]">
                      {formatMoney(o.total, o.currency)}
                    </span>
                  </div>
                  <p className="font-semibold text-[#F4F4F6] truncate">
                    {o.items.map((i) => `${i.beatTitle} (${i.licenseName})`).join(', ')}
                  </p>
                  <p className="font-medium text-[#D4D4D8] truncate">{o.customerName}</p>
                  <p className="text-xs text-[#A1A1AA] truncate">{o.customerEmail}</p>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="capitalize text-[#A1A1AA]">{o.paymentProvider.replace('_', ' ')}</span>
                    <span className="capitalize font-mono text-[#D4D4D8]">{o.status}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/[0.08] text-xs font-mono uppercase text-[#A1A1AA]">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Beat(s)</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono text-xs">{o.id}</td>
                      <td className="px-4 py-3 text-xs text-[#F4F4F6]">
                        {o.items.map((i) => `${i.beatTitle} (${i.licenseName})`).join(', ')}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#F4F4F6]">{o.customerName}</p>
                        <p className="text-xs text-[#A1A1AA]">{o.customerEmail}</p>
                      </td>
                      <td className="px-4 py-3 capitalize text-[#A1A1AA]">{o.paymentProvider.replace('_', ' ')}</td>
                      <td className="px-4 py-3 capitalize text-xs font-mono text-[#D4D4D8]">{o.status}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatMoney(o.total, o.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-3">
              <h3 className="font-semibold text-base text-[#F4F4F6]">
                Registered Customers ({customers.length})
              </h3>
              {customers.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">No customer profiles saved yet.</p>
              ) : (
                customers.map((c) => (
                  <div key={c.uid} className="py-2 border-b border-white/[0.06] last:border-none text-xs">
                    <p className="font-semibold text-[#F4F4F6]">
                      {c.artistName || c.displayName || c.email}
                    </p>
                    <p className="text-[#A1A1AA]">
                      {c.email} · {c.country || 'Global'}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-3">
              <h3 className="font-semibold text-base text-[#F4F4F6]">
                Contact Inquiries ({contactMessages.length})
              </h3>
              {contactMessages.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">No support inquiries yet.</p>
              ) : (
                contactMessages.map((m) => (
                  <div key={m.id} className="py-2 border-b border-white/[0.06] last:border-none text-xs space-y-1">
                    <p className="font-semibold text-[#F4F4F6]">
                      {m.subject} — <span className="text-[#EF4444]">{m.name}</span>
                    </p>
                    <p className="text-[#A1A1AA]">{m.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4A. BEAT PURCHASE HISTORY TAB */}
      {tab === 'history' && !isStatsOnlyProducer && (
        <div className="tab-fade-3d space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5">
              <p className="text-xs text-[#A1A1AA]">Beats Purchased</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#F4F4F6] mt-1">
                {beatHistoryEntries.length}
              </p>
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5">
              <p className="text-xs text-[#A1A1AA]">Unique Buyers</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#F4F4F6] mt-1">
                {uniqueBuyerCount}
              </p>
            </div>
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5">
              <p className="text-xs text-[#A1A1AA]">Approved Orders</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1">
                {paidOrders.length}
              </p>
            </div>
          </div>

          {isDeveloperAdmin && (
            <div className="bg-[#111114] border border-[#E53935]/35 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#EF4444] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Live Launch Reset</span>
                  </p>
                  <p className="text-sm font-semibold text-[#F4F4F6]">
                    Clear all test orders &amp; start fresh for live business
                  </p>
                  <p className="text-xs text-[#A1A1AA]">
                    Currently {orders.length} total order{orders.length === 1 ? '' : 's'} ({paidOrders.length} approved, {pendingOrders.length} pending) and {beats.filter((b) => b.isExclusiveSold).length} sold beat{beats.filter((b) => b.isExclusiveSold).length === 1 ? '' : 's'}.
                  </p>
                </div>

                {!showResetPanel && (
                  <button
                    type="button"
                    disabled={orders.length === 0 && beats.filter((b) => b.isExclusiveSold).length === 0}
                    onClick={() => setShowResetPanel(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg shrink-0 min-h-[40px]"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Reset Order History</span>
                  </button>
                )}
              </div>

              {showResetPanel && (
                <form
                  onSubmit={handleResetOrderHistory}
                  className="pt-4 border-t border-white/[0.08] space-y-4"
                >
                  <label className="flex items-start gap-2.5 text-xs text-[#D4D4D8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={restoreSoldBeats}
                      onChange={(e) => setRestoreSoldBeats(e.target.checked)}
                      className="mt-0.5 accent-[#E53935]"
                    />
                    <span>
                      Also put sold test beats back on the live market ({beats.filter((b) => b.isExclusiveSold).length} currently marked Sold · Off Market).
                    </span>
                  </label>

                  <div className="space-y-1.5 max-w-sm">
                    <label htmlFor="confirm-reset-orders" className="text-xs text-[#A1A1AA]">
                      Type <span className="font-mono font-bold text-[#EF4444]">RESET</span> to confirm permanent deletion of all order history &amp; order chats:
                    </label>
                    <input
                      id="confirm-reset-orders"
                      type="text"
                      value={resetConfirmText}
                      onChange={(e) => setResetConfirmText(e.target.value)}
                      placeholder="Type RESET"
                      className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-[#E53935]/50 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={resettingOrders || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg min-h-[40px]"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{resettingOrders ? 'Resetting Order History...' : 'Confirm Permanent Reset'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={resettingOrders}
                      onClick={() => {
                        setShowResetPanel(false);
                        setResetConfirmText('');
                      }}
                      className="px-4 py-2.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-[#D4D4D8] border border-white/10 rounded-lg min-h-[40px]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-base text-[#F4F4F6]">
                  Beat Purchase History ({filteredBeatHistory.length})
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Every approved beat bought by customers, including buyer details, license tier, and payment reference.
                </p>
              </div>
              <div className="relative sm:w-72">
                <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search beat, buyer, email, ref..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] focus:border-[#E53935] focus:outline-none min-h-[40px]"
                />
              </div>
            </div>

            {filteredBeatHistory.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <History className="w-7 h-7 text-[#EF4444] mx-auto" />
                <p className="font-semibold text-sm text-[#F4F4F6]">
                  {beatHistoryEntries.length === 0
                    ? 'No beats purchased yet'
                    : 'No purchased beats match your search'}
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  As soon as a cashier approves a customer payment, the purchased beat and buyer record appear here.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile History Cards */}
                <div className="md:hidden divide-y divide-white/[0.06]">
                  {filteredBeatHistory.map((entry) => (
                    <div key={entry.key} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-[#F4F4F6] truncate">
                            {entry.beatTitle}
                          </p>
                          <p className="text-[#EF4444] font-mono">
                            {entry.licenseName} · {entry.formats.join('/')}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-emerald-400 shrink-0">
                          {formatMoney(entry.price, entry.currency)}
                        </span>
                      </div>
                      <div className="space-y-0.5 text-[#D4D4D8]">
                        <p className="font-medium">Buyer: {entry.customerName}</p>
                        <p className="text-[#A1A1AA] truncate">{entry.customerEmail}</p>
                        {entry.payerPhone && (
                          <p className="font-mono text-[#A1A1AA]">Phone: {entry.payerPhone}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] font-mono text-[11px] text-[#A1A1AA]">
                        <span className="capitalize">
                          {entry.paymentProvider.replace('_', ' ')}
                          {entry.paymentReference ? ` · ${entry.paymentReference}` : ''}
                        </span>
                        <span>{entry.dateLabel}</span>
                      </div>
                      {entry.approvedBy && (
                        <p className="text-[11px] font-mono text-emerald-400">
                          Approved by {entry.approvedBy}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop History Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/[0.08] text-xs font-mono uppercase text-[#A1A1AA]">
                      <tr>
                        <th className="px-4 py-3">Beat</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">License &amp; Files</th>
                        <th className="px-4 py-3">Payment / Ref</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3 text-right">Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredBeatHistory.map((entry) => (
                        <tr key={entry.key} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#F4F4F6]">{entry.beatTitle}</p>
                            <p className="text-[11px] font-mono text-[#A1A1AA]">
                              {[entry.genre, entry.bpm ? `${entry.bpm} BPM` : '', entry.musicalKey]
                                .filter(Boolean)
                                .join(' · ') || entry.beatId}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-[#F4F4F6] font-medium">{entry.customerName}</p>
                            <p className="text-xs text-[#A1A1AA]">{entry.customerEmail}</p>
                            {entry.payerPhone && (
                              <p className="text-[11px] font-mono text-[#A1A1AA]">{entry.payerPhone}</p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-[#F4F4F6] text-xs font-medium">{entry.licenseName}</p>
                            <p className="text-[11px] font-mono text-[#EF4444]">
                              {entry.formats.join(' / ')}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="capitalize text-[#D4D4D8]">
                              {entry.paymentProvider.replace('_', ' ')}
                            </p>
                            <p className="text-[11px] font-mono text-[#A1A1AA]">
                              {entry.paymentReference || entry.orderId}
                            </p>
                            {entry.approvedBy && (
                              <p className="text-[10px] font-mono text-emerald-400">
                                Approved: {entry.approvedBy}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs font-mono text-[#A1A1AA] whitespace-nowrap">
                            {entry.dateLabel}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-400 whitespace-nowrap">
                            {formatMoney(entry.price, entry.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 4B. DEVELOPER ADMIN ACCOUNTS & PASSWORDS TAB */}
      {tab === 'accounts' && isDeveloperAdmin && (
        <div className="space-y-6">
          <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#EF4444]" />
                <h2 className="font-semibold text-base text-[#F4F4F6]">
                  Sky Admin — Accounts, Passwords &amp; Gmail Verification
                </h2>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                User passwords are protected with salted scrypt encryption on the server (never exposed in plaintext). Send Gmail verification codes or require password resets below.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span
                className={`px-3 py-1.5 text-xs font-mono rounded-lg border ${
                  smtpConfigured
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                }`}
              >
                {smtpConfigured ? 'Gmail Mailer Active' : 'SMTP Secrets Needed'}
              </span>
              <button
                type="button"
                onClick={loadDeveloperAccounts}
                disabled={loadingAccounts}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-white border border-white/10 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h3 className="font-semibold text-sm text-[#F4F4F6]">
                Password Accounts ({passwordAccounts.length})
              </h3>
              <span className="text-[11px] font-mono text-[#A1A1AA]">
                Protected Credentials · Admin: iamskytheonlyone@gmail.com
              </span>
            </div>

            {passwordAccounts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#A1A1AA]">
                No Email + Password accounts registered yet. Users can sign up using &quot;Password + Gmail Code&quot; on the login screen.
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-white/[0.06]">
                  {passwordAccounts.map((acc) => (
                    <div key={acc.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-[#F4F4F6] truncate">{acc.displayName}</p>
                          <p className="font-mono text-xs text-[#D4D4D8] truncate">{acc.email}</p>
                          <p className="text-xs text-[#A1A1AA]">
                            {acc.artistName || 'Artist'} · {acc.country || 'Worldwide'}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            acc.emailVerified ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {acc.emailVerified ? 'Verified' : 'Pending'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded-lg border ${
                            acc.resetRequired
                              ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                              : 'bg-[#E53935]/15 border-[#E53935]/40 text-[#DDD6FE]'
                          }`}
                        >
                          <Lock className="w-3 h-3" />
                          <span>{acc.passwordStatus}</span>
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          disabled={accountActionBusy === `${acc.email}:send_code`}
                          onClick={() => handleDeveloperAccountAction(acc.email, 'send_code')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-white border border-white/15 rounded-lg min-h-[44px]"
                        >
                          <Mail className="w-3.5 h-3.5 text-[#EF4444]" />
                          <span>Send Gmail Code</span>
                        </button>
                        <button
                          type="button"
                          disabled={accountActionBusy === `${acc.email}:require_reset`}
                          onClick={() => handleDeveloperAccountAction(acc.email, 'require_reset')}
                          className="px-3 py-2.5 text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 rounded-lg min-h-[44px]"
                        >
                          Require Reset
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/[0.08] text-xs font-mono uppercase text-[#A1A1AA]">
                      <tr>
                        <th className="px-4 py-3">User / Artist</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Password Status</th>
                        <th className="px-4 py-3">Gmail Verification</th>
                        <th className="px-4 py-3 text-right">Admin Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {passwordAccounts.map((acc) => (
                        <tr key={acc.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#F4F4F6]">{acc.displayName}</p>
                            <p className="text-xs text-[#A1A1AA]">
                              {acc.artistName || 'Artist'} · {acc.country || 'Worldwide'}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#D4D4D8]">{acc.email}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded-lg border ${
                                acc.resetRequired
                                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                                  : 'bg-[#E53935]/15 border-[#E53935]/40 text-[#DDD6FE]'
                              }`}
                            >
                              <Lock className="w-3 h-3" />
                              <span>{acc.passwordStatus}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-semibold ${
                                acc.emailVerified ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {acc.emailVerified ? 'Code Verified' : 'Pending'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={accountActionBusy === `${acc.email}:send_code`}
                                onClick={() => handleDeveloperAccountAction(acc.email, 'send_code')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-white border border-white/15 rounded-lg"
                              >
                                <Mail className="w-3 h-3 text-[#EF4444]" />
                                <span>Send Gmail Code</span>
                              </button>
                              <button
                                type="button"
                                disabled={accountActionBusy === `${acc.email}:require_reset`}
                                onClick={() => handleDeveloperAccountAction(acc.email, 'require_reset')}
                                className="px-2.5 py-1.5 text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 rounded-lg"
                              >
                                Require Reset
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-white/[0.08]">
              <h3 className="font-semibold text-sm text-[#F4F4F6]">
                Google-Authenticated Customer Profiles ({customers.length})
              </h3>
            </div>
            {customers.length === 0 ? (
              <div className="p-6 text-xs text-[#A1A1AA]">No Google customer profiles stored yet.</div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-white/[0.06]">
                  {customers.map((c) => (
                    <div key={c.uid} className="p-4 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-sm text-[#F4F4F6] truncate">{c.displayName || 'Artist'}</p>
                        <span className="text-[11px] text-emerald-400 font-medium shrink-0">Google Verified</span>
                      </div>
                      {c.artistName && <p className="text-xs text-[#EF4444] truncate">{c.artistName}</p>}
                      <p className="font-mono text-xs text-[#D4D4D8] truncate">{c.email}</p>
                      <p className="text-xs text-[#A1A1AA]">
                        {c.country || 'Worldwide'} {c.phone ? `· ${c.phone}` : ''}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/[0.08] text-xs font-mono uppercase text-[#A1A1AA]">
                      <tr>
                        <th className="px-4 py-3">Name / Stage Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Country &amp; Phone</th>
                        <th className="px-4 py-3">Auth Method</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {customers.map((c) => (
                        <tr key={c.uid}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#F4F4F6]">{c.displayName || 'Artist'}</p>
                            {c.artistName && <p className="text-xs text-[#EF4444]">{c.artistName}</p>}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#D4D4D8]">{c.email}</td>
                          <td className="px-4 py-3 text-xs text-[#A1A1AA]">
                            {c.country || 'Worldwide'} {c.phone ? `· ${c.phone}` : ''}
                          </td>
                          <td className="px-4 py-3 text-xs text-emerald-400 font-medium">
                            Google Verified
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 5. DISCOUNTS TAB */}
      {tab === 'discounts' && !isStatsOnlyProducer && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateDiscount}
            className="lg:col-span-5 min-w-0 bg-[#111114] border border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
              Create Promotional Discount
            </h2>
            <div className="space-y-1.5">
              <label className="text-xs text-[#A1A1AA]">Promo Code (Uppercase)</label>
              <input
                type="text"
                required
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="BOOMIN25"
                className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#A1A1AA]">Discount Percentage (%)</label>
              <input
                type="number"
                min={1}
                max={90}
                required
                value={promoPercent}
                onChange={(e) => setPromoPercent(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#A1A1AA]">Description</label>
              <input
                type="text"
                value={promoDesc}
                onChange={(e) => setPromoDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
              />
            </div>
            <button
              type="submit"
              className="w-full px-5 py-3 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg min-h-[44px]"
            >
              Add Promo Code
            </button>
          </form>

          <div className="lg:col-span-7 min-w-0 space-y-3">
            {discounts.map((d) => (
              <div
                key={d.id}
                className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 flex items-center justify-between"
              >
                <div>
                  <p className="font-mono font-bold text-base text-[#F4F4F6]">
                    {d.code} · {d.percentOff}% OFF
                  </p>
                  <p className="text-xs text-[#A1A1AA]">{d.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleDiscount(d)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                    d.isActive
                      ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                      : 'border-white/10 text-[#A1A1AA]'
                  }`}
                >
                  {d.isActive ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. DEVELOPER ACCESS CONTROL TAB (PRODUCERS MAIN/BACKUP & CASHIERS) */}
      {tab === 'access' && isDeveloperAdmin && (
        <div className="space-y-10">
          {/* Producer Accounts (Main & Backup) */}
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleGrantProducer}
              className="lg:col-span-5 min-w-0 bg-[#111114] border border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-4"
            >
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#3B82F6]">
                  Producer Access Control
                </p>
                <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                  Grant Producer Account (Main / Backup)
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Grant studio upload, beat management, licensing, and catalog control to your Main and Backup producer Google accounts.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="producer-email" className="text-xs text-[#A1A1AA]">
                  Producer Google Email
                </label>
                <input
                  id="producer-email"
                  type="email"
                  required
                  value={producerEmail}
                  onChange={(e) => setProducerEmail(e.target.value)}
                  placeholder="producer@gmail.com"
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="producer-name" className="text-xs text-[#A1A1AA]">
                    Producer Name
                  </label>
                  <input
                    id="producer-name"
                    type="text"
                    required
                    value={producerName}
                    onChange={(e) => setProducerName(e.target.value)}
                    placeholder="e.g. TRAPEX Main"
                    className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="producer-role" className="text-xs text-[#A1A1AA]">
                    Account Tier
                  </label>
                  <select
                    id="producer-role"
                    value={newProducerRole}
                    onChange={(e) => setNewProducerRole(e.target.value as ProducerRoleType)}
                    className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                  >
                    <option value="main">Main Producer</option>
                    <option value="backup">Backup Producer</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full px-5 py-3 text-sm font-semibold bg-[#3B82F6] hover:bg-[#2563EB] text-white rounded-lg min-h-[44px]"
              >
                Grant Producer Access
              </button>
            </form>

            <div className="lg:col-span-7 min-w-0 space-y-3">
              {producers.length === 0 ? (
                <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-8 text-center text-sm text-[#A1A1AA]">
                  No separate Main or Backup producer accounts granted yet. Add their Google emails on the left to unlock Producer Studio access.
                </div>
              ) : (
                producers.map((p) => (
                  <div
                    key={p.email}
                    className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-base text-[#F4F4F6] truncate">
                        {p.displayName} ·{' '}
                        <span className={p.roleType === 'main' ? 'text-[#3B82F6]' : 'text-[#EF4444]'}>
                          {p.roleType === 'main' ? 'Main Producer' : 'Backup Producer'}
                        </span>
                      </p>
                      <p className="font-mono text-xs text-[#A1A1AA] truncate">
                        {p.email} · Granted by {p.approvedBy}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleProducerRole(p)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 bg-[#17171C] text-[#D4D4D8] hover:text-white"
                      >
                        Switch to {p.roleType === 'main' ? 'Backup' : 'Main'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleProducerActive(p)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                          p.isActive
                            ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                            : 'border-amber-500/40 text-amber-300 bg-amber-500/10'
                        }`}
                      >
                        {p.isActive ? 'Active' : 'Suspended'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveProducer(p.email)}
                        aria-label={`Revoke producer ${p.email}`}
                        className="p-2 text-[#A1A1AA] hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Cashier Accounts */}
          <div className="grid lg:grid-cols-12 gap-6 items-start border-t border-white/[0.08] pt-8">
            <form
              onSubmit={handleApproveCashier}
              className="lg:col-span-5 min-w-0 bg-[#111114] border border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-4"
            >
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
                  Payment Verification Desk
                </p>
                <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                  Approve Cashier Account
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Approved cashiers can verify manual Mobile Money, bank transfer, and studio cash payments and unlock customer downloads.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cashier-email" className="text-xs text-[#A1A1AA]">
                  Cashier Google Email
                </label>
                <input
                  id="cashier-email"
                  type="email"
                  required
                  value={cashierEmail}
                  onChange={(e) => setCashierEmail(e.target.value)}
                  placeholder="cashier@gmail.com"
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cashier-name" className="text-xs text-[#A1A1AA]">
                  Cashier Display Name
                </label>
                <input
                  id="cashier-name"
                  type="text"
                  required
                  value={cashierName}
                  onChange={(e) => setCashierName(e.target.value)}
                  placeholder="e.g. Kampala Studio Desk"
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                />
              </div>

              <button
                type="submit"
                className="w-full px-5 py-3 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg min-h-[44px]"
              >
                Approve Cashier Access
              </button>

              <button
                type="button"
                onClick={onOpenCashierDesk}
                className="w-full px-5 py-2.5 text-xs font-semibold bg-[#17171C] hover:bg-[#22222A] text-[#D4D4D8] border border-white/10 rounded-lg"
              >
                Open Cashier Verification Desk
              </button>
            </form>

            <div className="lg:col-span-7 min-w-0 space-y-3">
              {cashiers.length === 0 ? (
                <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-8 text-center text-sm text-[#A1A1AA]">
                  No separate cashier accounts added yet. Developer Admin and active Producers can also verify orders directly in the Cashier Desk.
                </div>
              ) : (
                cashiers.map((c) => (
                  <div
                    key={c.email}
                    className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-base text-[#F4F4F6] truncate">
                        {c.displayName}
                      </p>
                      <p className="font-mono text-xs text-[#A1A1AA] truncate">
                        {c.email} · Approved by {c.approvedBy}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleCashierActive(c)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                          c.isActive
                            ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                            : 'border-amber-500/40 text-amber-300 bg-amber-500/10'
                        }`}
                      >
                        {c.isActive ? 'Approved' : 'Suspended'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCashier(c.email)}
                        aria-label={`Remove cashier ${c.email}`}
                        className="p-2 text-[#A1A1AA] hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. STUDIO ADDRESS & SOCIAL MEDIA LINKS TAB */}
      {tab === 'studio' && !isStatsOnlyProducer && (
        <form
          onSubmit={handleSaveStudioInfo}
          className="bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-8 space-y-8"
        >
          <div className="space-y-1 border-b border-white/[0.08] pb-5">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#EF4444]">
              Meet TRAPEX BOOMIN Directory
            </p>
            <h2 className="font-display font-bold text-xl text-[#F4F4F6]">
              Studio Address &amp; Social Media Platform Links
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              Whatever you save here updates the &ldquo;Meet TRAPEX BOOMIN&rdquo; showcase, Contact page, and footer immediately. Leave any unused social link blank to hide it.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Physical Address & Hours */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-[#F4F4F6] uppercase tracking-wider">
                Physical Studio Address &amp; Contact
              </h3>

              <div className="space-y-1.5">
                <label htmlFor="studio-name-input" className="text-xs text-[#A1A1AA]">
                  Studio / Brand Title
                </label>
                <input
                  id="studio-name-input"
                  type="text"
                  required
                  maxLength={120}
                  value={studioDraft.studioName}
                  onChange={(e) => setStudioDraft({ ...studioDraft, studioName: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="studio-street-input" className="text-xs text-[#A1A1AA]">
                  Street / Building Address
                </label>
                <input
                  id="studio-street-input"
                  type="text"
                  required
                  maxLength={240}
                  value={studioDraft.streetAddress}
                  onChange={(e) => setStudioDraft({ ...studioDraft, streetAddress: e.target.value })}
                  placeholder="e.g. Mankindye, Kampala"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="studio-city-input" className="text-xs text-[#A1A1AA]">
                  City &amp; Country
                </label>
                <input
                  id="studio-city-input"
                  type="text"
                  required
                  maxLength={160}
                  value={studioDraft.cityCountry}
                  onChange={(e) => setStudioDraft({ ...studioDraft, cityCountry: e.target.value })}
                  placeholder="Kampala, Uganda"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="studio-landmark-input" className="text-xs text-[#A1A1AA]">
                  Landmark / Directions Note
                </label>
                <textarea
                  id="studio-landmark-input"
                  rows={2}
                  maxLength={300}
                  value={studioDraft.landmarkNote}
                  onChange={(e) => setStudioDraft({ ...studioDraft, landmarkNote: e.target.value })}
                  placeholder="Nearby landmark or studio visit note..."
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="studio-email-input" className="text-xs text-[#A1A1AA]">
                    Booking Email
                  </label>
                  <input
                    id="studio-email-input"
                    type="email"
                    maxLength={160}
                    value={studioDraft.bookingEmail}
                    onChange={(e) => setStudioDraft({ ...studioDraft, bookingEmail: e.target.value })}
                    placeholder="booking@trapexboomin.com"
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] min-h-[44px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="studio-whatsapp-input" className="text-xs text-[#A1A1AA]">
                    WhatsApp / Studio Phone
                  </label>
                  <input
                    id="studio-whatsapp-input"
                    type="text"
                    maxLength={40}
                    value={studioDraft.whatsappNumber}
                    onChange={(e) => setStudioDraft({ ...studioDraft, whatsappNumber: e.target.value })}
                    placeholder="+256 700 000 000"
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] font-mono min-h-[44px]"
                  />
                </div>
              </div>
            </div>

            {/* Social Media Platform Links */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-[#F4F4F6] uppercase tracking-wider">
                Social Media Platform Links
              </h3>

              {[
                { id: 'instagramUrl', label: 'Instagram URL', placeholder: 'https://instagram.com/trapexboomin' },
                { id: 'youtubeUrl', label: 'YouTube URL', placeholder: 'https://youtube.com/@trapexboomin' },
                { id: 'tiktokUrl', label: 'TikTok URL', placeholder: 'https://tiktok.com/@trapexboomin' },
                { id: 'xUrl', label: 'X / Twitter URL', placeholder: 'https://x.com/trapexboomin' },
                { id: 'soundcloudUrl', label: 'SoundCloud URL', placeholder: 'https://soundcloud.com/trapexboomin' },
                { id: 'spotifyUrl', label: 'Spotify Artist URL', placeholder: 'https://open.spotify.com/artist/...' },
                { id: 'facebookUrl', label: 'Facebook Page URL', placeholder: 'https://facebook.com/trapexboomin' },
              ].map((field) => (
                <div key={field.id} className="space-y-1.5">
                  <label htmlFor={`studio-${field.id}`} className="text-xs text-[#A1A1AA]">
                    {field.label}
                  </label>
                  <input
                    id={`studio-${field.id}`}
                    type="text"
                    maxLength={300}
                    value={(studioDraft[field.id as keyof StudioInfo] as string) || ''}
                    onChange={(e) =>
                      setStudioDraft({
                        ...studioDraft,
                        [field.id]: e.target.value,
                      })
                    }
                    placeholder={field.placeholder}
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] min-h-[44px]"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-white/[0.08]">
            <p className="text-xs text-[#A1A1AA]">
              Saved directly to the live catalog database for all artists worldwide.
            </p>
            <button
              type="submit"
              disabled={savingStudio}
              className="px-6 py-3 text-sm font-semibold bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-60 text-white rounded-lg min-h-[44px]"
            >
              {savingStudio ? 'Saving Address & Socials...' : 'Save Studio Address & Social Links'}
            </button>
          </div>
        </form>
      )}

      {tab === 'studio' && !isStatsOnlyProducer && (
        <div className="bg-[#111114] border border-white/[0.08] rounded-2xl p-4 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div className="space-y-1">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-red-400 flex items-center gap-1.5">
                <Youtube className="w-4 h-4" />
                <span>YouTube Studio API &amp; Featured Videos</span>
              </p>
              <h3 className="font-display font-bold text-lg text-[#F4F4F6]">
                Sync YouTube Channel &amp; Pin Type-Beat Videos
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                {ytFeedMeta?.apiKeyConfigured
                  ? 'Connected via YouTube Data API v3 & Firestore Sync. '
                  : 'Connected via live YouTube channel feed & Firestore Sync. '}
                Paste any YouTube watch or Shorts link below to feature it directly inside the Home &amp; Meet TRAPEX video player.
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadYoutubeManager(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#17171C] hover:bg-[#22222A] text-[#D4D4D8] border border-white/10 rounded-lg min-h-[40px] self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Feed</span>
            </button>
          </div>

          <form onSubmit={handleAddPinnedYoutubeVideo} className="grid sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-6 space-y-1.5 min-w-0">
              <label htmlFor="yt-video-url-input" className="text-xs text-[#A1A1AA]">
                YouTube Video or Shorts URL
              </label>
              <input
                id="yt-video-url-input"
                type="text"
                required
                value={ytVideoUrl}
                onChange={(e) => setYtVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] min-h-[44px]"
              />
            </div>

            <div className="sm:col-span-4 space-y-1.5 min-w-0">
              <label htmlFor="yt-linked-beat-select" className="text-xs text-[#A1A1AA]">
                Link to Catalog Beat (Optional)
              </label>
              <select
                id="yt-linked-beat-select"
                value={ytLinkedBeatId}
                onChange={(e) => setYtLinkedBeatId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] min-h-[44px]"
              >
                <option value="">No beat linked</option>
                {beats.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.genre} · {b.bpm} BPM)
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={ytBusy}
                className="w-full px-4 py-2.5 text-xs font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white rounded-lg min-h-[44px]"
              >
                {ytBusy ? 'Adding...' : 'Add Video'}
              </button>
            </div>
          </form>

          {ytPinnedVideos.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <p className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                Pinned Videos Inside Site ({ytPinnedVideos.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ytPinnedVideos.map((vid) => (
                  <div
                    key={vid.videoId}
                    className="p-3 rounded-xl bg-[#0A0A0C] border border-white/10 flex items-center justify-between gap-3 min-w-0"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={vid.thumbnailUrl}
                        alt={vid.title}
                        referrerPolicy="no-referrer"
                        className="w-16 h-10 rounded object-cover shrink-0 border border-white/10"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F4F4F6] truncate">{vid.title}</p>
                        <p className="text-[11px] font-mono text-[#A1A1AA] truncate">
                          {vid.authorName}
                          {vid.beatId ? ` · Linked Beat` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={ytBusy}
                      onClick={() => handleRemovePinnedYoutubeVideo(vid.videoId)}
                      aria-label={`Remove ${vid.title}`}
                      className="p-2 text-[#A1A1AA] hover:text-red-400 shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
