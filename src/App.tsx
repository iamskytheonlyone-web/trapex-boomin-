import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  AppPage,
  Beat,
  CashierApproval,
  CartItem,
  ContactMessage,
  CurrencyCode,
  CustomerProfile,
  DiscountCode,
  Genre,
  LicensePackage,
  Order,
  ProducerApproval,
  ProducerRoleType,
  SafePasswordAccount,
  SavedDpAccount,
  StudioInfo,
} from './types';
import {
  ADMIN_PRIMARY_EMAIL,
  DEFAULT_STUDIO_INFO,
  INITIAL_LICENSES,
  LEGACY_AI_BEAT_IDS,
} from './data/initialCatalog';
import { buildSocialLinks } from './lib/studioLinks';
import {
  normalizeWebAudioUrl,
  probeBackendAudioSupport,
  synthesizeBeatWavBlob,
} from './lib/clientAudio';
import {
  extractFirestoreMediaId,
  isFirestoreMediaUrl,
  resolveFirestoreMedia,
} from './lib/firestoreAudio';
import { ExternalLink, MapPin } from 'lucide-react';
import {
  auth,
  AuthErrorDetails,
  consumeGoogleRedirectResult,
  db,
  formatAuthError,
  handleFirestoreError,
  OperationType,
  signInWithGoogleAccount,
  signInWithGoogleRedirect,
} from './lib/firebase';
import { Header } from './components/Header';
import {
  GatewayAuthOptions,
  LoginGatewayPage,
  PENDING_SIGNUP_STORAGE_KEY,
  STUDIO_DP_OPTIONS,
} from './components/LoginGatewayPage';
import { HomePage } from './components/HomePage';
import { BeatStorePage } from './components/BeatStorePage';
import { LicensingPage } from './components/LicensingPage';
import { AboutPage } from './components/AboutPage';
import { ContactPage } from './components/ContactPage';
import { AccountPage } from './components/AccountPage';
import { CashierDashboardPage } from './components/CashierDashboardPage';
import { AdminDashboardPage } from './components/AdminDashboardPage';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { LicenseModal } from './components/LicenseModal';
import { CartDrawer } from './components/CartDrawer';

const SAVED_DP_STORAGE_KEY = 'trapex_saved_dp_accounts_v1';

function loadSavedDpAccounts(): SavedDpAccount[] {
  try {
    const raw = localStorage.getItem(SAVED_DP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function loadPendingSignupDraft(): GatewayAuthOptions | null {
  try {
    const raw = localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GatewayAuthOptions;
  } catch {
    return null;
  }
}

function clearPendingSignupDraft(): void {
  try {
    localStorage.removeItem(PENDING_SIGNUP_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('home');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [customAccount, setCustomAccount] = useState<SafePasswordAccount | null>(null);
  const [, setCustomSessionToken] = useState<string | null>(null);
  const [userAvatarUrl, setUserAvatarUrl] = useState<string>('');
  const [savedDpAccounts, setSavedDpAccounts] = useState<SavedDpAccount[]>(() =>
    loadSavedDpAccounts()
  );
  const [isDeveloperAdmin, setIsDeveloperAdmin] = useState(false);
  const [producerRole, setProducerRole] = useState<ProducerRoleType | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCashier, setIsCashier] = useState(false);

  const [beats, setBeats] = useState<Beat[]>(() => {
    try {
      const raw = localStorage.getItem('trapex_cached_beats_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Beat[];
      return Array.isArray(parsed)
        ? parsed.filter((b) => b && b.id && !LEGACY_AI_BEAT_IDS.has(b.id))
        : [];
    } catch {
      return [];
    }
  });
  const [beatsLoaded, setBeatsLoaded] = useState(false);
  const [licenses, setLicenses] = useState<LicensePackage[]>(() => {
    try {
      const raw = localStorage.getItem('trapex_cached_licenses_v1');
      if (!raw) return INITIAL_LICENSES;
      const parsed = JSON.parse(raw) as LicensePackage[];
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_LICENSES;
    } catch {
      return INITIAL_LICENSES;
    }
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [discounts, setDiscounts] = useState<DiscountCode[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [cashiers, setCashiers] = useState<CashierApproval[]>([]);
  const [producers, setProducers] = useState<ProducerApproval[]>([]);
  const [studioInfo, setStudioInfo] = useState<StudioInfo>(DEFAULT_STUDIO_INFO);
  const [adminInitialTab, setAdminInitialTab] = useState<'analytics' | 'studio'>('analytics');

  const [currency, setCurrency] = useState<CurrencyCode>('UGX');
  const [selectedGenre, setSelectedGenre] = useState<Genre | 'All'>('All');

  // Audio Player State
  const [currentBeat, setCurrentBeat] = useState<Beat | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Cart & Licensing Modal State
  const [licenseModalBeat, setLicenseModalBeat] = useState<Beat | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? '' : prev));
    }, 3500);
  }, []);

  const userAvatarUrlRef = useRef(userAvatarUrl);
  userAvatarUrlRef.current = userAvatarUrl;

  const isQuotaError = useCallback((err: unknown): boolean => {
    const msg = err instanceof Error ? err.message : String(err || '');
    const code = (err as { code?: string } | null)?.code || '';
    return (
      code === 'resource-exhausted' ||
      /quota/i.test(msg) ||
      /resource-exhausted/i.test(msg)
    );
  }, []);

  const quotaToastShownRef = useRef(false);
  const staffDataLoadedForRef = useRef<string>('');

  const upsertSavedDpAccount = useCallback((entry: SavedDpAccount) => {
    setSavedDpAccounts((prev) => {
      const lower = entry.email.toLowerCase();
      const filtered = prev.filter((item) => item.email.toLowerCase() !== lower);
      const next = [entry, ...filtered].slice(0, 6);
      try {
        localStorage.setItem(SAVED_DP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleRemoveSavedAccount = useCallback((email: string) => {
    setSavedDpAccounts((prev) => {
      const next = prev.filter((item) => item.email.toLowerCase() !== email.toLowerCase());
      try {
        localStorage.setItem(SAVED_DP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Probe backend audio stream availability once at startup so Play taps stay synchronous
  useEffect(() => {
    probeBackendAudioSupport();
  }, []);

  // Auth listener + basic profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u && u.emailVerified) {
        const lowerEmail = (u.email || '').toLowerCase().trim();
        const devAdmin = lowerEmail === ADMIN_PRIMARY_EMAIL;
        setIsDeveloperAdmin(devAdmin);

        let resolvedAvatar = u.photoURL || STUDIO_DP_OPTIONS[0].url;
        try {
          const profSnap = await getDoc(doc(db, 'users', u.uid));
          if (profSnap.exists()) {
            const pdata = profSnap.data() as CustomerProfile;
            if (pdata.avatarUrl) resolvedAvatar = pdata.avatarUrl;
          }
        } catch {
          // Use auth profile fallback
        }
        setUserAvatarUrl(resolvedAvatar);
        setActivePage((prev) => (prev === 'login' ? 'home' : prev));
      } else {
        setIsDeveloperAdmin(false);
        setProducerRole(null);
        setIsAdmin(false);
        setIsCashier(false);
        setUserAvatarUrl('');
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Live role listeners: automatically transform user profile when granted Cashier or Producer access
  useEffect(() => {
    if (!user || !user.emailVerified) return;

    const lowerEmail = (user.email || '').toLowerCase().trim();
    const devAdmin = lowerEmail === ADMIN_PRIMARY_EMAIL;

    let liveProducerRole: ProducerRoleType | null = null;
    let liveHasAdminDoc = false;
    let liveHasCashierDoc = false;

    const applyRoles = () => {
      setProducerRole(liveProducerRole);
      const nextAdmin = devAdmin || liveProducerRole !== null || liveHasAdminDoc;
      const nextCashier = devAdmin || liveHasAdminDoc || liveHasCashierDoc;
      setIsAdmin(nextAdmin);
      setIsCashier(nextCashier);

      if (lowerEmail) {
        const roleLabel = devAdmin
          ? 'Developer Admin'
          : liveProducerRole === 'main'
            ? 'Main Producer (Stats)'
            : liveProducerRole === 'backup'
              ? 'Backup Producer (Stats)'
              : nextAdmin
                ? 'Admin'
                : nextCashier
                  ? 'Cashier'
                  : 'Artist';

        setSavedDpAccounts((prev) => {
          const existing = prev.find((item) => item.email.toLowerCase() === lowerEmail);
          const entry: SavedDpAccount = {
            email: lowerEmail,
            displayName: existing?.displayName || user.displayName || lowerEmail,
            avatarUrl: existing?.avatarUrl || userAvatarUrlRef.current || user.photoURL || STUDIO_DP_OPTIONS[0].url,
            roleLabel,
          };
          const filtered = prev.filter((item) => item.email.toLowerCase() !== lowerEmail);
          const next = [entry, ...filtered].slice(0, 6);
          try {
            localStorage.setItem(SAVED_DP_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      }
    };

    applyRoles();

    const unsubs: (() => void)[] = [];
    let initializedProducer = false;
    let initializedCashier = false;

    if (lowerEmail && !devAdmin) {
      unsubs.push(
        onSnapshot(
          doc(db, 'producerEmails', lowerEmail),
          (snap) => {
            const nextRole: ProducerRoleType | null =
              snap.exists() && Boolean(snap.data()?.isActive)
                ? snap.data()?.roleType === 'backup'
                  ? 'backup'
                  : 'main'
                : null;
            if (initializedProducer && nextRole && nextRole !== liveProducerRole) {
              showToast(`Profile updated to ${nextRole === 'main' ? 'Main Producer' : 'Backup Producer'}!`);
            }
            initializedProducer = true;
            liveProducerRole = nextRole;
            applyRoles();
          },
          () => {
            initializedProducer = true;
            liveProducerRole = null;
            applyRoles();
          }
        )
      );

      unsubs.push(
        onSnapshot(
          doc(db, 'cashierEmails', lowerEmail),
          (snap) => {
            const nextCashier = snap.exists() && Boolean(snap.data()?.isActive);
            if (initializedCashier && nextCashier && !liveHasCashierDoc) {
              showToast('Your account gained Cashier access! Profile updated.');
            }
            initializedCashier = true;
            liveHasCashierDoc = nextCashier;
            applyRoles();
          },
          () => {
            initializedCashier = true;
            liveHasCashierDoc = false;
            applyRoles();
          }
        )
      );
    }

    unsubs.push(
      onSnapshot(
        doc(db, 'admins', user.uid),
        (snap) => {
          liveHasAdminDoc = snap.exists();
          applyRoles();
        },
        () => {
          liveHasAdminDoc = false;
          applyRoles();
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, showToast]);

  const syncUserProfileToFirestore = useCallback(
    async (signedInUser: User, options: GatewayAuthOptions): Promise<string> => {
      const cleanName = (options.displayName || '').trim().slice(0, 100);
      const cleanArtist = (options.artistName || '').trim().slice(0, 100);
      const cleanCountry = (options.country || '').trim().slice(0, 80);
      const cleanPhone = (options.phone || '').trim().slice(0, 40);
      let resolvedAvatar = (signedInUser.photoURL || STUDIO_DP_OPTIONS[0].url).slice(0, 500);

      try {
        const userRef = doc(db, 'users', signedInUser.uid);
        const existingSnap = await getDoc(userRef);
        if (existingSnap.exists()) {
          const existingData = existingSnap.data() as CustomerProfile;
          resolvedAvatar = (
            existingData.avatarUrl ||
            signedInUser.photoURL ||
            STUDIO_DP_OPTIONS[0].url
          ).slice(0, 500);

          if (options.mode === 'signup') {
            await setDoc(
              userRef,
              {
                uid: signedInUser.uid,
                email: (signedInUser.email || existingData.email || '').slice(0, 160),
                displayName: (
                  cleanName ||
                  existingData.displayName ||
                  signedInUser.displayName ||
                  ''
                ).slice(0, 100),
                artistName: (cleanArtist || existingData.artistName || '').slice(0, 100),
                country: (cleanCountry || existingData.country || '').slice(0, 80),
                phone: (cleanPhone || existingData.phone || '').slice(0, 40),
                avatarUrl: resolvedAvatar,
                createdAt: existingData.createdAt || serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          }
        } else {
          await setDoc(userRef, {
            uid: signedInUser.uid,
            email: (signedInUser.email || '').slice(0, 160),
            displayName: (
              cleanName ||
              signedInUser.displayName ||
              cleanArtist ||
              ''
            ).slice(0, 100),
            artistName: cleanArtist,
            country: cleanCountry,
            phone: cleanPhone,
            avatarUrl: resolvedAvatar,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.error('Profile sync warning:', err);
      }

      return resolvedAvatar;
    },
    []
  );

  // Consume Google redirect sign-in result if user returned from full-page redirect fallback
  useEffect(() => {
    let active = true;
    consumeGoogleRedirectResult()
      .then(async (redirectUser) => {
        if (!active || !redirectUser) return;
        const draft = loadPendingSignupDraft() || { mode: 'signin' as const };
        const resolvedAvatar = await syncUserProfileToFirestore(redirectUser, draft);
        clearPendingSignupDraft();
        if (!active) return;
        setUserAvatarUrl(resolvedAvatar);
        setActivePage('home');
        showToast(
          draft.mode === 'signup'
            ? 'Account created! Upload your profile picture anytime in Edit Profile.'
            : `Welcome back to TRAPEX BOOMIN, ${
                draft.artistName || redirectUser.displayName || 'Artist'
              }!`
        );
      })
      .catch((err) => {
        if (!active) return;
        const details = formatAuthError(err);
        showToast(details.message);
      });
    return () => {
      active = false;
    };
  }, [syncUserProfileToFirestore, showToast]);

  // Live catalog listener for beats (syncs immediately across tabs/devices without losing uploads)
  useEffect(() => {
    if (!authReady) return;
    const beatsQuery = isAdmin
      ? query(collection(db, 'beats'), limit(60))
      : query(collection(db, 'beats'), where('isPublished', '==', true), limit(60));

    const unsubBeats = onSnapshot(
      beatsQuery,
      (beatsSnap) => {
        const allDocs = beatsSnap.docs.map((d) => ({
          id: d.id,
          data: d.data() as Beat,
        }));
        const legacyDocs = allDocs.filter((item) => LEGACY_AI_BEAT_IDS.has(item.id));
        const realBeats = allDocs
          .filter((item) => !LEGACY_AI_BEAT_IDS.has(item.id))
          .map((item) => item.data);

        setBeats(realBeats);
        try {
          localStorage.setItem('trapex_cached_beats_v1', JSON.stringify(realBeats));
        } catch {
          // Ignore storage quota errors
        }
        setCurrentBeat((prev) => {
          if (prev && realBeats.some((b) => b.id === prev.id && !LEGACY_AI_BEAT_IDS.has(b.id))) {
            return realBeats.find((b) => b.id === prev.id) || null;
          }
          return realBeats.find((b) => b.isPublished && !b.isExclusiveSold) || null;
        });
        setBeatsLoaded(true);

        // Automatically wipe any remaining legacy AI beat documents from Firestore for developer admin
        if (isDeveloperAdmin && legacyDocs.length > 0) {
          Promise.allSettled(
            legacyDocs.map((item) => deleteDoc(doc(db, 'beats', item.id)))
          ).catch(() => {});
        }
      },
      (err) => {
        setBeatsLoaded(true);
        if (isQuotaError(err)) {
          if (!quotaToastShownRef.current) {
            quotaToastShownRef.current = true;
            showToast(
              'Daily free database read limit reached. Resets at midnight Pacific — showing cached catalog for now.'
            );
          }
        } else {
          console.error('Catalog beats load error:', err);
          showToast('Could not load beats from the database. Please check your connection and refresh.');
        }
      }
    );

    let active = true;
    async function loadLicenses() {
      try {
        const licQuery = isAdmin
          ? query(collection(db, 'licenses'), limit(20))
          : query(collection(db, 'licenses'), where('isActive', '==', true), limit(20));
        const licSnap = await getDocs(licQuery);
        if (active && !licSnap.empty) {
          const loadedLicenses = licSnap.docs.map((d) => d.data() as LicensePackage);
          setLicenses(loadedLicenses);
          try {
            localStorage.setItem('trapex_cached_licenses_v1', JSON.stringify(loadedLicenses));
          } catch {
            // Ignore storage quota errors
          }
        }
      } catch (err) {
        if (!isQuotaError(err)) {
          console.error('Catalog licenses load fallback:', err);
        }
      }
    }
    loadLicenses();

    return () => {
      active = false;
      unsubBeats();
    };
  }, [authReady, isAdmin, isDeveloperAdmin, showToast, isQuotaError]);

  // Live Studio Address & Social Media Platform Links listener
  useEffect(() => {
    if (!authReady) return;
    const unsub = onSnapshot(
      doc(db, 'siteSettings', 'studioProfile'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<StudioInfo>;
          setStudioInfo({
            ...DEFAULT_STUDIO_INFO,
            ...data,
            id: 'studioProfile',
          });
        }
      },
      () => {
        // Fallback smoothly to DEFAULT_STUDIO_INFO if not yet seeded
      }
    );
    return () => unsub();
  }, [authReady]);

  const prevBuyerStatusesRef = useRef<Record<string, string> | null>(null);
  const prevStaffStatusesRef = useRef<Record<string, string> | null>(null);

  // Live customer orders listener when signed in (notifies buyer when cashier sends payment number or unlocks beat)
  useEffect(() => {
    if (!authReady || !user) {
      setOrders([]);
      prevBuyerStatusesRef.current = null;
      return;
    }
    const q = query(
      collection(db, 'orders'),
      where('userId', '==', user.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Order)
          .sort((a, b) => (b.id || '').localeCompare(a.id || ''));

        const prevMap = prevBuyerStatusesRef.current;
        const nextMap: Record<string, string> = {};
        for (const ord of list) {
          nextMap[ord.id] = ord.status;
          if (prevMap && prevMap[ord.id] !== ord.status) {
            if (ord.status === 'awaiting_payment') {
              showToast(
                `Cashier approved your beat request! Send money to: ${ord.paymentNumber || 'see Account'}`
              );
            } else if (ord.status === 'paid') {
              showToast('Cashier confirmed your payment! Your beat downloads are now unlocked.');
            }
          }
        }
        prevBuyerStatusesRef.current = nextMap;
        setOrders(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );
    return () => unsub();
  }, [authReady, user, showToast]);

  // Live Cashier / Admin orders listener (notifies cashier when buyer requests a beat or sends money)
  useEffect(() => {
    if (!authReady || !user || (!isAdmin && !isCashier)) {
      setAllOrders([]);
      prevStaffStatusesRef.current = null;
      return;
    }
    const q = query(collection(db, 'orders'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Order)
          .sort((a, b) => (b.id || '').localeCompare(a.id || ''));

        const prevMap = prevStaffStatusesRef.current;
        const nextMap: Record<string, string> = {};
        for (const ord of list) {
          nextMap[ord.id] = ord.status;
          if (prevMap && prevMap[ord.id] !== ord.status) {
            if (ord.status === 'requested' || ord.status === 'pending') {
              showToast(
                `New beat request from ${ord.customerName}! Open Cashier Desk to send payment number.`
              );
            } else if (ord.status === 'payment_sent') {
              showToast(
                `${ord.customerName} sent money (Ref: ${ord.paymentReference})! Verify in Cashier Desk.`
              );
            }
          }
        }
        prevStaffStatusesRef.current = nextMap;
        setAllOrders(list);
      },
      (err) => {
        console.error('Staff orders listener error:', err);
      }
    );
    return () => unsub();
  }, [authReady, user, isAdmin, isCashier, showToast]);

  // Load Admin datasets once per session/role (not on every tab switch) to conserve Firestore read quota
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      staffDataLoadedForRef.current = '';
      return;
    }
    const roleKey = `${user.uid}:${isAdmin ? 1 : 0}:${isDeveloperAdmin ? 1 : 0}`;
    if (staffDataLoadedForRef.current === roleKey) return;
    staffDataLoadedForRef.current = roleKey;

    let active = true;
    async function loadStaffData() {
      if (isAdmin && user) {
        try {
          const custSnap = await getDocs(query(collection(db, 'users'), limit(100)));
          if (!active) return;
          setCustomers(custSnap.docs.map((d) => d.data() as CustomerProfile));
        } catch (err) {
          if (!isQuotaError(err)) {
            console.error('Customer stats load error:', err);
          }
        }
      }

      if (isDeveloperAdmin && user) {
        try {
          const [discSnap, msgSnap] = await Promise.all([
            getDocs(query(collection(db, 'discounts'), limit(50))),
            getDocs(query(collection(db, 'contactMessages'), limit(50))),
          ]);
          if (!active) return;
          setDiscounts(discSnap.docs.map((d) => d.data() as DiscountCode));
          setContactMessages(msgSnap.docs.map((d) => d.data() as ContactMessage));
        } catch (err) {
          if (!isQuotaError(err)) {
            console.error('Admin collections load error:', err);
          }
        }
      }

      if (isDeveloperAdmin && user) {
        try {
          const [cashierSnap, producerSnap] = await Promise.all([
            getDocs(query(collection(db, 'cashierEmails'), limit(50))),
            getDocs(query(collection(db, 'producerEmails'), limit(50))),
          ]);
          if (!active) return;
          const cashierList = cashierSnap.docs.map((d) => d.data() as CashierApproval);
          const producerList = producerSnap.docs.map((d) => d.data() as ProducerApproval);
          setCashiers(cashierList);
          setProducers(producerList);

          const idToken = await user.getIdToken();
          fetch('/api/admin/cashiers', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ action: 'sync', cashiers: cashierList }),
          }).catch(() => {});

          fetch('/api/admin/producers', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ action: 'sync', producers: producerList }),
          }).catch(() => {});
        } catch (err) {
          if (!isQuotaError(err)) {
            console.error('Developer access registries load error:', err);
          }
        }
      }
    }
    loadStaffData();
    return () => {
      active = false;
    };
  }, [authReady, user, isAdmin, isDeveloperAdmin, isQuotaError]);

  // Automatic one-time live-launch order reset (no button in UI; runs once when Developer Admin opens the app)
  const autoResetStartedRef = useRef(false);
  useEffect(() => {
    if (!authReady || !user || !isDeveloperAdmin || autoResetStartedRef.current) return;
    const activeUser = user;
    let active = true;
    autoResetStartedRef.current = true;

    async function runOneTimeOrderReset() {
      try {
        const flagRef = doc(db, 'systemFlags', 'liveOrderReset20261228');
        const flagSnap = await getDoc(flagRef);
        if (!active || (flagSnap.exists() && flagSnap.data()?.done === true)) {
          return;
        }

        // 1. Delete all existing orders & nested chat messages
        const orderSnap = await getDocs(collection(db, 'orders'));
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
        }

        // 2. Delete all downloadGrants so cleared history cannot leave old download access active
        const grantSnap = await getDocs(collection(db, 'downloadGrants')).catch(() => null);
        if (grantSnap && !grantSnap.empty) {
          await Promise.allSettled(
            grantSnap.docs.map((g) => deleteDoc(doc(db, 'downloadGrants', g.id)))
          );
        }

        // 3. Restore any previously sold beats back to the live market
        const beatsSnap = await getDocs(
          query(collection(db, 'beats'), where('isExclusiveSold', '==', true), limit(100))
        ).catch(() => null);
        const restoredIds = new Set<string>();
        if (beatsSnap && !beatsSnap.empty) {
          for (const beatDoc of beatsSnap.docs) {
            await updateDoc(doc(db, 'beats', beatDoc.id), {
              isExclusiveSold: false,
              exclusiveOrderId: '',
              updatedAt: serverTimestamp(),
            });
            restoredIds.add(beatDoc.id);
          }
        }

        // 4. Best-effort clear of Express local verified-orders.json
        try {
          const idToken = await activeUser.getIdToken();
          await fetch('/api/admin/orders/reset', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ confirm: 'RESET' }),
          });
        } catch {
          // Static hosting has no Express server
        }

        // 5. Mark complete permanently in Firestore so future live orders are never touched
        await setDoc(flagRef, {
          done: true,
          updatedAt: serverTimestamp(),
        });

        if (!active) return;
        setOrders([]);
        setAllOrders([]);
        prevBuyerStatusesRef.current = {};
        prevStaffStatusesRef.current = {};
        if (restoredIds.size > 0) {
          setBeats((prev) =>
            prev.map((b) =>
              restoredIds.has(b.id) ? { ...b, isExclusiveSold: false, exclusiveOrderId: '' } : b
            )
          );
        }
        if (orderSnap.size > 0 || (grantSnap && grantSnap.size > 0) || restoredIds.size > 0) {
          showToast(
            `History cleared (${orderSnap.size} orders removed). Store is fresh for live business!`
          );
        }
      } catch (err) {
        autoResetStartedRef.current = false;
        console.error('One-time live order reset error:', err);
      }
    }

    runOneTimeOrderReset();
    return () => {
      active = false;
    };
  }, [authReady, user, isDeveloperAdmin, showToast]);

  const handleSignIn = async (): Promise<User | null> => {
    try {
      return await signInWithGoogleAccount();
    } catch (err) {
      const details = formatAuthError(err);
      showToast(details.message);
      return null;
    }
  };

  const handleGatewayLogin = async (
    options: GatewayAuthOptions
  ): Promise<{ ok: boolean; error?: AuthErrorDetails }> => {
    try {
      const signedInUser = await signInWithGoogleAccount(options.loginHint);
      const resolvedAvatar = await syncUserProfileToFirestore(signedInUser, options);
      clearPendingSignupDraft();
      setUserAvatarUrl(resolvedAvatar);
      setActivePage('home');
      showToast(
        options.mode === 'signup'
          ? 'Account created! Upload your profile picture anytime in Edit Profile.'
          : `Welcome back to TRAPEX BOOMIN, ${
              options.artistName?.trim() || signedInUser.displayName || 'Artist'
            }!`
      );
      return { ok: true };
    } catch (err) {
      const details = formatAuthError(err);
      showToast(details.message);
      return { ok: false, error: details };
    }
  };

  const handleGatewayRedirectLogin = async (
    options: GatewayAuthOptions
  ): Promise<AuthErrorDetails | null> => {
    try {
      try {
        localStorage.setItem(PENDING_SIGNUP_STORAGE_KEY, JSON.stringify(options));
      } catch {
        // Ignore storage errors
      }
      await signInWithGoogleRedirect(options.loginHint);
      return null;
    } catch (err) {
      const details = formatAuthError(err);
      showToast(details.message);
      return details;
    }
  };

  const handlePasswordAuthSuccess = (
    sessionToken: string,
    account: SafePasswordAccount,
    isNewSignup: boolean
  ) => {
    setCustomSessionToken(sessionToken);
    setCustomAccount(account);
    clearPendingSignupDraft();
    setUserAvatarUrl(account.avatarUrl || STUDIO_DP_OPTIONS[0].url);
    setActivePage('home');
    showToast(
      isNewSignup
        ? `Gmail verified & account created! Welcome, ${account.artistName || account.displayName}.`
        : `Welcome back to TRAPEX BOOMIN, ${account.artistName || account.displayName}!`
    );
  };

  const handleSignOut = async () => {
    if (user) {
      await signOut(auth);
    }
    setCustomSessionToken(null);
    setCustomAccount(null);
    setUserAvatarUrl('');
    setActivePage('login');
    showToast('Signed out of TRAPEX BOOMIN.');
  };

  const handleTogglePlay = (beat: Beat) => {
    if (currentBeat?.id === beat.id) {
      setIsPlaying((p) => !p);
    } else {
      setCurrentBeat(beat);
      setIsPlaying(true);
    }
  };

  const handlePrevNext = (dir: -1 | 1) => {
    const published = beats.filter((b) => b.isPublished && !b.isExclusiveSold);
    if (published.length === 0) return;
    const idx = published.findIndex((b) => b.id === currentBeat?.id);
    const nextIdx = (idx + dir + published.length) % published.length;
    setCurrentBeat(published[nextIdx]);
    setIsPlaying(true);
  };

  const handleAddToCart = (beat: Beat, license: LicensePackage) => {
    const isComingSoon =
      Boolean(beat.isComingSoon) ||
      beat.tags.some((t) => t.trim().toLowerCase() === 'coming soon');
    if (isComingSoon) {
      showToast(`"${beat.title}" is marked Coming Soon and isn't available to purchase yet.`);
      return;
    }
    const price = license.tierKey === 'mp3' ? beat.basePrice : license.price;
    setCartItems((prev) => {
      const filtered = prev.filter((i) => i.beat.id !== beat.id);
      return [...filtered, { beat, license, price }];
    });
    showToast(`Added "${beat.title}" (${license.name}) to cart.`);
    setCartOpen(true);
  };

  const handleOrderSubmitted = (order: Order) => {
    setOrders((prev) => [order, ...prev]);
    if (isAdmin || isCashier) {
      setAllOrders((prev) => [order, ...prev]);
    }
  };

  const handleCashierOrderUpdated = (updated: Order) => {
    setAllOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  };

  const handleDownloadFile = async (
    order: Order,
    beatId: string,
    format: 'mp3' | 'wav' | 'stems'
  ) => {
    if (!user) {
      showToast('Please sign in to download purchased files.');
      return;
    }

    const triggerBlobDownload = (blob: Blob, filename: string, existingUrl?: string) => {
      const url = existingUrl || URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Delay revoking ephemeral blob URLs so mobile browsers (iOS Safari / Android Chrome) complete the save
      if (!existingUrl) {
        window.setTimeout(() => URL.revokeObjectURL(url), 15000);
      }
      showToast(`Downloading ${filename}`);
    };

    try {
      // Confirm order is actually approved ('paid') in Firestore if not already clear locally
      let isVerifiedPaidOrder = order.status === 'paid' && order.userId === user.uid;
      if (!isVerifiedPaidOrder) {
        const orderSnap = await getDoc(doc(db, 'orders', order.id)).catch(() => null);
        if (orderSnap?.exists()) {
          const data = orderSnap.data() as Partial<Order>;
          isVerifiedPaidOrder = data.status === 'paid' && data.userId === user.uid;
        }
      }
      if (!isVerifiedPaidOrder && !isDeveloperAdmin && !isCashier) {
        showToast('Payment approval is required before downloading this beat.');
        return;
      }

      let beatInfo = beats.find((b) => b.id === beatId);
      const itemInfo = order.items.find((i) => i.beatId === beatId);

      // If beat metadata isn't in local state (e.g. removed from market on another device), look it up directly
      if (!beatInfo) {
        const beatSnap = await getDoc(doc(db, 'beats', beatId)).catch(() => null);
        if (beatSnap?.exists()) {
          beatInfo = beatSnap.data() as Beat;
        }
      }

      const safeTitle = (itemInfo?.beatTitle || beatInfo?.title || beatId).replace(/[^a-zA-Z0-9_-]+/g, '_');
      const mp3RefName = itemInfo?.mp3FileName || beatInfo?.mp3FileName || '';
      const wavRefName = itemInfo?.wavFileName || beatInfo?.wavFileName || '';
      const extractFsIdFromName = (name: string) => {
        const m = /^fs_(med_[a-zA-Z0-9_]+)\./.exec(name);
        return m ? m[1] : '';
      };

      const preferredMasterId =
        format === 'wav'
          ? extractFsIdFromName(wavRefName) || extractFsIdFromName(mp3RefName)
          : extractFsIdFromName(mp3RefName) || extractFsIdFromName(wavRefName);
      const fsMediaId =
        preferredMasterId ||
        (!mp3RefName && !wavRefName && isFirestoreMediaUrl(beatInfo?.previewUrl)
          ? extractFirestoreMediaId(beatInfo?.previewUrl)
          : '');

      // 1. Download real uploaded Firestore Cloud Media directly (works on phones, Netlify, AI Studio, and after restarts)
      if (fsMediaId && (format === 'mp3' || format === 'wav')) {
        showToast(`Preparing ${format.toUpperCase()} download…`);
        const resolved = await resolveFirestoreMedia(fsMediaId);
        if (resolved?.blob) {
          const realExt = resolved.fileName.toLowerCase().endsWith('.wav') ? 'wav' : 'mp3';
          triggerBlobDownload(resolved.blob, `${safeTitle}_${format}.${realExt}`, resolved.blobUrl);
          return;
        }
      }

      const isStaticVerifiedToken = (order.verificationToken || '').startsWith('tbv_');

      // 2. Try Express server vault only when we have a server-issued verification token (skip tbv_ static tokens)
      if (!isStaticVerifiedToken) {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/downloads/file', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            orderId: order.id,
            beatId,
            format,
            verificationToken: order.verificationToken,
            beatMeta: {
              title: itemInfo?.beatTitle || beatInfo?.title,
              genre: itemInfo?.genre || beatInfo?.genre,
              bpm: itemInfo?.bpm || beatInfo?.bpm,
              musicalKey: itemInfo?.musicalKey || beatInfo?.musicalKey,
              mp3FileName: mp3RefName,
              wavFileName: wavRefName,
              stemFileName: itemInfo?.stemFileName || beatInfo?.stemFileName,
            },
          }),
        }).catch(() => null);

        if (res) {
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (res.ok && !contentType.includes('text/html')) {
            const blob = await res.blob();
            const disp = res.headers.get('Content-Disposition') || '';
            const nameMatch = /filename="([^"]+)"/.exec(disp);
            const fallbackName = `${safeTitle}_${format}.${format === 'stems' ? 'zip' : 'wav'}`;
            triggerBlobDownload(blob, nameMatch ? nameMatch[1] : fallbackName);
            return;
          }
          // If Express rejected with 403/404, re-check Firestore paid status before failing
          if (res.status >= 400 && !contentType.includes('text/html')) {
            const checkSnap = await getDoc(doc(db, 'orders', order.id)).catch(() => null);
            const confirmedPaid =
              checkSnap?.exists() &&
              (checkSnap.data() as Partial<Order>).status === 'paid' &&
              (checkSnap.data() as Partial<Order>).userId === user.uid;
            if (!confirmedPaid && !isVerifiedPaidOrder) {
              const err = await res.json().catch(() => ({ error: 'Download denied.' }));
              showToast(err.error || 'Download failed.');
              return;
            }
          }
        }
      }

      // 3. Direct hosted web audio link (Firebase Storage / Dropbox / Drive / HTTPS)
      const extWeb =
        beatInfo?.previewUrl && /^https?:\/\//i.test(beatInfo.previewUrl)
          ? normalizeWebAudioUrl(beatInfo.previewUrl)
          : '';
      if (extWeb && (format === 'mp3' || format === 'wav')) {
        const a = document.createElement('a');
        a.href = extWeb;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast(`Opening audio download for ${itemInfo?.beatTitle || beatInfo?.title || beatId}`);
        return;
      }

      // 4. Verified paid order fallback: generate playable studio WAV directly on device
      const wavBlob = synthesizeBeatWavBlob(
        {
          id: beatId,
          title: itemInfo?.beatTitle || beatInfo?.title,
          genre: itemInfo?.genre || beatInfo?.genre || 'Trap',
          bpm: itemInfo?.bpm || beatInfo?.bpm || 140,
          musicalKey: itemInfo?.musicalKey || beatInfo?.musicalKey || 'C# Minor',
          durationSec: 30,
        },
        30
      );
      triggerBlobDownload(wavBlob, `${safeTitle}_${format}.wav`);
    } catch {
      showToast('Unable to download file right now.');
    }
  };

  const navigateTo = (page: AppPage, resetAdminTab = true) => {
    if (resetAdminTab && page === 'admin') {
      setAdminInitialTab('analytics');
    }
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cashierAlertCount = allOrders.filter((o) =>
    ['requested', 'pending', 'payment_sent'].includes(o.status)
  ).length;
  const buyerAlertCount = orders.filter((o) => o.status === 'awaiting_payment').length;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[#0A0A0C] text-[#F4F4F6]">
      {activePage !== 'login' && (
        <Header
          activePage={activePage}
          onNavigate={navigateTo}
          cartCount={cartItems.length}
          onOpenCart={() => setCartOpen(true)}
          userEmail={user?.email || customAccount?.email || null}
          userAvatarUrl={userAvatarUrl || user?.photoURL || customAccount?.avatarUrl || undefined}
          isAdmin={isAdmin}
          isDeveloperAdmin={isDeveloperAdmin}
          isCashier={isCashier}
          cashierAlertCount={cashierAlertCount}
          buyerAlertCount={buyerAlertCount}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          className="toast-slide-3d fixed top-20 inset-x-4 sm:left-auto sm:right-4 z-50 bg-[#141418] border border-[#E53935]/60 text-[#F4F4F6] text-xs font-medium px-4 py-3 rounded-lg shadow-xl sm:max-w-sm break-words"
        >
          {toastMessage}
        </div>
      )}

      <main className="flex-1 w-full min-w-0">
        <div key={activePage} className="page-transition-3d">
        {activePage === 'login' && (
          <LoginGatewayPage
            savedAccounts={savedDpAccounts}
            onLogin={handleGatewayLogin}
            onRedirectLogin={handleGatewayRedirectLogin}
            onPasswordAuthSuccess={handlePasswordAuthSuccess}
            onRemoveSavedAccount={handleRemoveSavedAccount}
            onContinueAsGuest={() => navigateTo('home')}
          />
        )}

        {activePage === 'home' && (
          <HomePage
            beats={beats}
            loading={!beatsLoaded}
            currentBeat={currentBeat}
            isPlaying={isPlaying}
            currency={currency}
            studioInfo={studioInfo}
            onTogglePlay={handleTogglePlay}
            onBuyBeat={(b) => setLicenseModalBeat(b)}
            onNavigate={navigateTo}
            onSelectGenre={(g) => setSelectedGenre(g)}
          />
        )}

        {activePage === 'store' && (
          <BeatStorePage
            beats={beats}
            loading={!beatsLoaded}
            currentBeat={currentBeat}
            isPlaying={isPlaying}
            currency={currency}
            onChangeCurrency={setCurrency}
            selectedGenre={selectedGenre}
            onSelectGenre={setSelectedGenre}
            onTogglePlay={handleTogglePlay}
            onBuyBeat={(b) => setLicenseModalBeat(b)}
          />
        )}

        {activePage === 'licensing' && (
          <LicensingPage
            licenses={licenses}
            beats={beats}
            currency={currency}
            onAddBeatWithLicense={handleAddToCart}
            onGoToStore={() => navigateTo('store')}
          />
        )}

        {activePage === 'about' && (
          <AboutPage
            studioInfo={studioInfo}
            isAdmin={isDeveloperAdmin || (isAdmin && !producerRole)}
            onEditStudio={() => {
              setAdminInitialTab('studio');
              navigateTo('admin', false);
            }}
            onNavigate={navigateTo}
          />
        )}

        {activePage === 'contact' && <ContactPage user={user} studioInfo={studioInfo} />}

        {activePage === 'account' && (
          <AccountPage
            user={user}
            customAccount={customAccount}
            orders={orders}
            licenses={licenses}
            isAdmin={isAdmin}
            isDeveloperAdmin={isDeveloperAdmin}
            isCashier={isCashier}
            producerRole={producerRole}
            onNavigate={navigateTo}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onDownloadFile={handleDownloadFile}
            onAvatarUpdated={(url) => {
              setUserAvatarUrl(url);
              if (user?.email) {
                const lowerEmail = user.email.toLowerCase();
                const existingAcc = savedDpAccounts.find(
                  (a) => a.email.toLowerCase() === lowerEmail
                );
                upsertSavedDpAccount({
                  email: lowerEmail,
                  displayName: existingAcc?.displayName || user.displayName || lowerEmail,
                  avatarUrl: url,
                  roleLabel: existingAcc?.roleLabel,
                });
              }
            }}
          />
        )}

        {activePage === 'cashier' && user && isCashier && (
          <CashierDashboardPage
            user={user}
            orders={allOrders}
            onOrderUpdated={handleCashierOrderUpdated}
            onBeatExclusiveSold={(beatId, orderId) => {
              setBeats((prev) =>
                prev.map((b) =>
                  b.id === beatId ? { ...b, isExclusiveSold: true, exclusiveOrderId: orderId } : b
                )
              );
              setCartItems((prev) => prev.filter((item) => item.beat.id !== beatId));
              setLicenseModalBeat((prev) => (prev?.id === beatId ? null : prev));
            }}
          />
        )}

        {activePage === 'admin' && isAdmin && (
          <AdminDashboardPage
            user={user}
            isDeveloperAdmin={isDeveloperAdmin}
            producerRole={producerRole}
            beats={beats}
            licenses={licenses}
            orders={allOrders}
            customers={customers}
            discounts={discounts}
            contactMessages={contactMessages}
            cashiers={cashiers}
            producers={producers}
            studioInfo={studioInfo}
            initialTab={adminInitialTab}
            onStudioInfoSaved={(next) => setStudioInfo(next)}
            onCashiersChange={setCashiers}
            onProducersChange={setProducers}
            onBeatSaved={(saved) => {
              setBeats((prev) => {
                const exists = prev.some((b) => b.id === saved.id);
                return exists
                  ? prev.map((b) => (b.id === saved.id ? saved : b))
                  : [saved, ...prev];
              });
            }}
            onBeatDeleted={(beatId) => {
              setBeats((prev) => prev.filter((b) => b.id !== beatId));
            }}
            onOpenCashierDesk={() => navigateTo('cashier')}
          />
        )}
        </div>
      </main>

      {/* Studio Footer */}
      {activePage !== 'login' && (
        <footer className="border-t border-white/[0.09] bg-[#0A0A0C] pb-36 sm:pb-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2.5">
                  <span className="brand-mark" aria-hidden="true" />
                  <p className="brand-wordmark text-xl text-[#F4F4F6]">
                    TRAPEX<span className="brand-wordmark-thin ml-1">BOOMIN</span>
                  </p>
                </div>
                <p className="text-xs text-[#9A9AA4]">
                  Premium Beats. Built For Your Sound.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-[#9A9AA4]">
                <button type="button" onClick={() => navigateTo('store')} className="hover:text-white transition-colors">
                  Beat Store
                </button>
                <button type="button" onClick={() => navigateTo('licensing')} className="hover:text-white transition-colors">
                  Licensing
                </button>
                <button type="button" onClick={() => navigateTo('about')} className="hover:text-white transition-colors">
                  Meet TRAPEX
                </button>
                <button type="button" onClick={() => navigateTo('contact')} className="hover:text-white transition-colors">
                  Contact
                </button>
                <button type="button" onClick={() => navigateTo('account')} className="hover:text-white transition-colors">
                  Customer Vault
                </button>
              </div>

              <p className="text-xs text-[#71717A] font-mono">
                © {new Date().getFullYear()} TRAPEX BOOMIN
              </p>
            </div>

            <div className="pt-5 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
              <div className="flex items-start sm:items-center gap-2 text-xs text-[#9A9AA4] min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5 sm:mt-0" />
                <span className="break-words">
                  {studioInfo.studioName} · {studioInfo.streetAddress}, {studioInfo.cityCountry}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {buildSocialLinks(studioInfo).map((social) => (
                  <a
                    key={social.key}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#111114] hover:bg-[#19191F] text-[#D4D4D8] hover:text-white border border-white/10 rounded-md"
                  >
                    <span>{social.label}</span>
                    <ExternalLink className="w-2.5 h-2.5 opacity-75" />
                  </a>
                ))}
              </div>
            </div>

            <div className="pt-5 border-t border-white/[0.07] space-y-2 text-xs text-[#9A9AA4] leading-relaxed">
              <p className="text-[#D4D4D8] font-medium">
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
              <p>
                Built from the ground up with a focus on modern web standards, responsive performance, and clean aesthetics, this platform represents the intersection of software development, music production, and creative direction. Every layout, interaction, and line of code was custom-engineered to deliver a seamless digital experience across all devices.
              </p>
              <p>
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
              <p className="text-[11px] font-mono text-[#71717A] pt-1">
                © 2026 Nsubuga Eric (S K Y). All Rights Reserved.
              </p>
            </div>
          </div>
        </footer>
      )}

      {/* Persistent Audio Preview Player */}
      <AudioPlayerBar
        currentBeat={currentBeat}
        isPlaying={isPlaying}
        currency={currency}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onPrev={() => handlePrevNext(-1)}
        onNext={() => handlePrevNext(1)}
        onBuyCurrent={(b) => setLicenseModalBeat(b)}
        onPreviewLimitReached={(beat) => {
          setIsPlaying(false);
          if (beat.isExclusiveSold) {
            showToast(`30s premiere ended for "${beat.title}" (Exclusive Sold).`);
            return;
          }
          showToast(`30s premiere ended for "${beat.title}". Choose a license to purchase!`);
          if (activePage !== 'login') {
            setLicenseModalBeat(beat);
          }
        }}
        onPlayCountIncrement={(beatId) => {
          setBeats((prev) =>
            prev.map((b) => (b.id === beatId ? { ...b, plays: b.plays + 1 } : b))
          );
        }}
        hiddenUi={activePage === 'login'}
      />

      {/* License Picker Modal */}
      <LicenseModal
        beat={licenseModalBeat}
        licenses={licenses}
        currency={currency}
        onClose={() => setLicenseModalBeat(null)}
        onAddToCart={handleAddToCart}
      />

      {/* Cart & Manual Checkout Drawer */}
      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        orders={orders}
        currency={currency}
        onChangeCurrency={setCurrency}
        onRemoveItem={(beatId) =>
          setCartItems((prev) => prev.filter((i) => i.beat.id !== beatId))
        }
        onClearCart={() => setCartItems([])}
        user={user}
        onRequestSignIn={handleSignIn}
        onOrderSubmitted={handleOrderSubmitted}
        onGoToAccount={() => navigateTo('account')}
      />
    </div>
  );
}
