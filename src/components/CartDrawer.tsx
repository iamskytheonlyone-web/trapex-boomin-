import React, { useEffect, useState } from 'react';
import {
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Send,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { CartItem, CurrencyCode, DiscountCode, ManualPaymentMethod, Order } from '../types';
import { formatMoney } from '../data/initialCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { BeatArtwork } from './BeatArtwork';
import { OrderChatPanel } from './OrderChatPanel';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  orders: Order[];
  currency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  onRemoveItem: (beatId: string) => void;
  onClearCart: () => void;
  user: User | null;
  onRequestSignIn: () => Promise<User | null>;
  onOrderSubmitted: (order: Order) => void;
  onGoToAccount: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  onClose,
  items,
  orders,
  currency,
  onChangeCurrency,
  onRemoveItem,
  onClearCart,
  user,
  onRequestSignIn,
  onOrderSubmitted,
  onGoToAccount,
}) => {
  const [promoInput, setPromoInput] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<DiscountCode | null>(null);
  const [promoError, setPromoError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ManualPaymentMethod>('mobile_money');
  const [customerName, setCustomerName] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [sentRefInput, setSentRefInput] = useState('');
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (user?.displayName && !customerName) {
      setCustomerName(user.displayName);
    }
  }, [user, customerName]);

  if (!open) return null;

  // Live-sync submitted order with Firestore onSnapshot updates
  const liveOrder = submittedOrder
    ? orders.find((o) => o.id === submittedOrder.id) || submittedOrder
    : null;

  const subtotalUsd = items.reduce((sum, i) => sum + i.price, 0);
  const discountUsd = appliedDiscount
    ? Number(((subtotalUsd * appliedDiscount.percentOff) / 100).toFixed(2))
    : 0;
  const totalUsd = Math.max(0, Number((subtotalUsd - discountUsd).toFixed(2)));

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    setPromoError('');
    if (!code) return;
    if (!/^[A-Z0-9_\-]{2,32}$/.test(code)) {
      setPromoError('Enter a valid promo code.');
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'discounts', code));
      if (!snap.exists()) {
        setPromoError('Promo code not found.');
        return;
      }
      const data = snap.data() as DiscountCode;
      if (!data.isActive) {
        setPromoError('This promo code has expired.');
        return;
      }
      setAppliedDiscount(data);
    } catch {
      setPromoError('Unable to validate promo code right now.');
    }
  };

  const handleRequestBeatOrder = async () => {
    setCheckoutError('');
    if (items.length === 0) return;

    if (paymentMethod === 'mobile_money' && payerPhone.trim().length < 7) {
      setCheckoutError('Please enter your phone number so the cashier can approve your request.');
      return;
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await onRequestSignIn();
      if (!activeUser) {
        setCheckoutError('Please sign in with Google to request this beat and receive updates.');
        return;
      }
    }

    setBusy(true);
    try {
      const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const orderItems = items.map((i) => ({
        beatId: i.beat.id,
        beatTitle: i.beat.title,
        licenseId: i.license.id,
        licenseName: i.license.name,
        tierKey: i.license.tierKey,
        formats: i.license.formats,
        price: i.price,
        artworkUrl: i.beat.artworkUrl,
        bpm: i.beat.bpm,
        musicalKey: i.beat.musicalKey,
        genre: i.beat.genre,
        mp3FileName: i.beat.mp3FileName,
        wavFileName: i.beat.wavFileName,
        stemFileName: i.beat.stemFileName,
      }));

      const requestedOrder: Order = {
        id: orderId,
        userId: activeUser.uid,
        customerEmail: activeUser.email || '',
        customerName: customerName.trim() || activeUser.displayName || 'Artist',
        payerPhone: payerPhone.trim(),
        paymentNote: paymentNote.trim(),
        items: orderItems,
        subtotal: subtotalUsd,
        discountCode: appliedDiscount?.code || '',
        discountAmount: discountUsd,
        total: totalUsd,
        currency,
        paymentProvider: paymentMethod,
        status: 'requested',
        paymentNumber: '',
        paymentInstructions: '',
        paymentReference: '',
        verificationToken: '',
        approvedBy: '',
      };

      try {
        await setDoc(doc(db, 'orders', orderId), {
          ...requestedOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
      }

      setSubmittedOrder(requestedOrder);
      onOrderSubmitted(requestedOrder);
      onClearCart();
      setPaymentNote('');
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to send beat request.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmMoneySent = async (order: Order) => {
    setCheckoutError('');
    const refText = sentRefInput.trim().slice(0, 200);

    setBusy(true);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'payment_sent',
        paymentReference: refText,
        payerPhone: (payerPhone.trim() || order.payerPhone || '').slice(0, 40),
        paymentNote: order.paymentNote || '',
        updatedAt: serverTimestamp(),
      });
      setSubmittedOrder({
        ...order,
        status: 'payment_sent',
        paymentReference: refText,
      });
      setSentRefInput('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedNumber(true);
      setTimeout(() => setCopiedNumber(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Beat Request and Payment Drawer"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end"
    >
      <div className="bg-[#0D0D14] border-l border-white/10 w-full max-w-lg h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="p-5 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-xl text-[#F4F4F6]">
              {liveOrder
                ? liveOrder.status === 'paid'
                  ? 'Beat Unlocked!'
                  : liveOrder.status === 'awaiting_payment'
                    ? 'Send Money Now'
                    : 'Beat Request Status'
                : `Studio Cart (${items.length})`}
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              {liveOrder
                ? `Order #${liveOrder.id.slice(-8)} · Live status updates automatically`
                : 'Request beat -> Cashier approves & sends payment number -> Receive beat.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubmittedOrder(null);
              setCheckoutError('');
              onClose();
            }}
            aria-label="Close cart"
            className="p-2 text-[#A1A1AA] hover:text-white bg-white/5 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {liveOrder ? (
            <div className="space-y-5">
              {/* Step 1: Requested (Waiting for Cashier approval + payment number) */}
              {(liveOrder.status === 'requested' || liveOrder.status === 'pending') && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
                  <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold text-[#F4F4F6]">
                      Notification Sent to Cashier
                    </p>
                    <p className="text-xs text-[#D4D4D8] leading-relaxed">
                      Your beat request <span className="font-mono text-white">{liveOrder.id}</span> has been sent to the studio cashier. Once the cashier approves, the exact payment number where you must send the money will appear right here and in your Account.
                    </p>
                  </div>
                </div>
              )}

              {/* Step 2: Cashier Approved — Payment Number Appears! */}
              {liveOrder.status === 'awaiting_payment' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono uppercase tracking-wider text-emerald-300 font-bold">
                        Cashier Approved — Send Money To:
                      </span>
                      <span className="text-[11px] font-mono text-[#A1A1AA]">
                        By {liveOrder.approvedBy}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-lg bg-[#09090D] border border-white/15 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] text-[#A1A1AA]">Payment Number / Account</p>
                        <p className="font-mono font-bold text-base sm:text-lg text-white break-all">
                          {liveOrder.paymentNumber || '+256 700 000 000'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyNumber(liveOrder.paymentNumber || '')}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#181824] hover:bg-[#242436] text-white border border-white/10 rounded-lg inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copiedNumber ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    {liveOrder.paymentInstructions && (
                      <p className="text-xs text-[#D4D4D8] leading-relaxed">
                        {liveOrder.paymentInstructions}
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                      <span className="text-[#A1A1AA]">Exact Amount to Send</span>
                      <span className="font-mono font-extrabold text-base text-white">
                        {formatMoney(liveOrder.total, liveOrder.currency)}
                      </span>
                    </div>
                  </div>

                  {/* Buyer optionally enters transaction ID after sending money */}
                  <div className="p-4 rounded-xl bg-[#111118] border border-white/10 space-y-3">
                    <label htmlFor="drawer-tx-ref" className="block text-xs font-semibold text-[#F4F4F6]">
                      Already sent the money? Notify the cashier (Transaction ID is optional):
                    </label>
                    <input
                      id="drawer-tx-ref"
                      type="text"
                      value={sentRefInput}
                      onChange={(e) => setSentRefInput(e.target.value)}
                      placeholder="Transaction ID (Optional — or leave blank)"
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#09090D] border border-white/15 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] font-mono outline-none"
                    />
                    {checkoutError && (
                      <p className="text-xs text-amber-300">{checkoutError}</p>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleConfirmMoneySent(liveOrder)}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-lg transition-colors min-h-[44px]"
                    >
                      <Send className="w-4 h-4" />
                      <span>{busy ? 'Sending Confirmation...' : 'I Have Sent the Money — Notify Cashier'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Step 3: Buyer sent money, waiting for cashier receipt check */}
              {liveOrder.status === 'payment_sent' && (
                <div className="p-4 rounded-xl bg-[#7C3AED]/15 border border-[#7C3AED]/40 flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#A78BFA] shrink-0 mt-0.5 animate-pulse" />
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold text-[#F4F4F6]">
                      Payment Sent — Cashier Confirming Receipt
                    </p>
                    <p className="text-xs text-[#D4D4D8] leading-relaxed">
                      {liveOrder.paymentReference
                        ? <>We notified the cashier with your reference <span className="font-mono text-white">{liveOrder.paymentReference}</span>. </>
                        : 'We notified the cashier that you sent the money. '}
                      As soon as the cashier confirms receipt, your beat downloads unlock automatically!
                    </p>
                  </div>
                </div>
              )}

              {/* Step 4: Cashier received money -> Buyer receives beat! */}
              {liveOrder.status === 'paid' && (
                <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold text-[#F4F4F6]">
                      Money Received! Your Beat is Ready
                    </p>
                    <p className="text-xs text-[#D4D4D8] leading-relaxed">
                      Cashier <span className="font-mono text-emerald-300">{liveOrder.approvedBy}</span> confirmed your payment. Your MP3, WAV, and STEM files are now unlocked in your Account Vault.
                    </p>
                  </div>
                </div>
              )}

              {liveOrder.status === 'failed' && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                  This beat request was declined by the cashier. Chat with the cashier below if you already sent funds.
                </div>
              )}

              {/* Live Buyer <-> Cashier Chat */}
              {user && (
                <OrderChatPanel
                  orderId={liveOrder.id}
                  user={user}
                  viewerRole="buyer"
                  viewerName={liveOrder.customerName || user.displayName || 'Buyer'}
                  defaultOpen
                />
              )}

              {/* Summary card */}
              <div className="p-4 rounded-xl bg-[#111118] border border-white/10 space-y-2.5 text-xs">
                <p className="font-mono uppercase tracking-wider text-[#8B5CF6]">Request Summary</p>
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Total</span>
                  <span className="font-mono font-bold text-[#F4F4F6]">
                    {formatMoney(liveOrder.total, liveOrder.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Method</span>
                  <span className="text-[#F4F4F6] capitalize">
                    {liveOrder.paymentProvider.replace('_', ' ')}
                  </span>
                </div>
                <div className="flex justify-between gap-4 text-[#A1A1AA]">
                  <span>Beats</span>
                  <span className="text-[#F4F4F6] text-right">
                    {liveOrder.items.map((i) => `${i.beatTitle} (${i.licenseName})`).join(', ')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSubmittedOrder(null);
                  onClose();
                  onGoToAccount();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-[#181824] hover:bg-[#242436] text-white border border-white/15 rounded-lg transition-colors min-h-[44px]"
              >
                <Download className="w-4 h-4 text-[#8B5CF6]" />
                <span>{liveOrder.status === 'paid' ? 'Download My Beat Now' : 'Track Live in My Account'}</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <p className="font-display font-bold text-lg text-[#F4F4F6]">Your cart is empty</p>
              <p className="text-sm text-[#A1A1AA]">
                Preview any beat in the marketplace and select a license tier to request it.
              </p>
            </div>
          ) : (
            <>
              {/* Currency & Items */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                  Selected Licenses
                </span>
                <div className="inline-flex p-0.5 bg-[#14141E] border border-white/10 rounded-lg">
                  {(['UGX', 'USD'] as CurrencyCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onChangeCurrency(code)}
                      className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md ${
                        currency === code ? 'bg-[#7C3AED] text-white' : 'text-[#A1A1AA]'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {items.map((item) => (
                  <div
                    key={item.beat.id}
                    className="p-3.5 rounded-xl bg-[#111118] border border-white/[0.08] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#181824] shrink-0">
                        <BeatArtwork beat={item.beat} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-display font-bold text-sm text-[#F4F4F6] truncate">
                          {item.beat.title}
                        </p>
                        <p className="text-xs text-[#A1A1AA] truncate">
                          {item.license.name} · {item.license.formats.join('+')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#F4F4F6]">
                        {formatMoney(item.price, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.beat.id)}
                        aria-label={`Remove ${item.beat.title}`}
                        className="p-1.5 text-[#A1A1AA] hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Promo Code */}
              <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                <label htmlFor="promo-code" className="text-xs font-medium text-[#A1A1AA]">
                  Promotional Discount Code
                </label>
                <div className="flex gap-2">
                  <input
                    id="promo-code"
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Enter code (e.g. BOOMIN20)"
                    className="flex-1 px-3 py-2 text-sm bg-[#111118] border border-white/10 rounded-lg text-[#F4F4F6] font-mono uppercase focus:border-[#7C3AED] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="px-4 py-2 text-xs font-semibold bg-[#181824] hover:bg-[#222234] text-white border border-white/10 rounded-lg"
                  >
                    Apply
                  </button>
                </div>
                {promoError && <p className="text-xs text-red-400">{promoError}</p>}
                {appliedDiscount && (
                  <p className="text-xs text-emerald-400">
                    Code {appliedDiscount.code} applied ({appliedDiscount.percentOff}% off)
                  </p>
                )}
              </div>

              {/* Manual Payment Method Selector & Beat Request Form */}
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <p className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                  Preferred Payment Method
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'mobile_money', label: 'Mobile Money', sub: 'MTN / Airtel MoMo', icon: Smartphone },
                    { id: 'bank_transfer', label: 'Bank Transfer', sub: 'Local / Intl', icon: Building2 },
                    { id: 'cash_studio', label: 'Studio Cash', sub: 'In-Person Desk', icon: Banknote },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id as ManualPaymentMethod)}
                        className={`p-3 sm:p-2.5 rounded-xl border text-left flex sm:block items-center gap-3 sm:space-y-1 transition-colors min-h-[44px] ${
                          active
                            ? 'bg-[#7C3AED]/15 border-[#7C3AED] text-white'
                            : 'bg-[#111118] border-white/10 text-[#A1A1AA]'
                        }`}
                      >
                        <Icon className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F4F4F6] truncate">{m.label}</p>
                          <p className="text-[10px] text-[#A1A1AA] truncate">{m.sub}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* How Request Flow Works */}
                <div className="p-3.5 rounded-xl bg-[#111118] border border-white/[0.08] text-xs text-[#D4D4D8] space-y-1.5 leading-relaxed">
                  <p className="font-semibold text-[#8B5CF6]">How Beat Request Payment Works:</p>
                  <p>
                    1. Send your beat request below — a notification goes straight to our Cashier.
                  </p>
                  <p>
                    2. The Cashier approves your request and sends you the exact number where you must send <span className="font-mono text-white">{formatMoney(totalUsd, currency)}</span>.
                  </p>
                  <p>
                    3. Once the Cashier receives the money, your beat files unlock automatically!
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Artist / Billing Name"
                      aria-label="Artist or billing name"
                      className="px-3 py-2.5 text-base sm:text-sm bg-[#111118] border border-white/10 rounded-lg text-[#F4F4F6] focus:border-[#7C3AED] focus:outline-none"
                    />
                    <input
                      type="tel"
                      value={payerPhone}
                      onChange={(e) => setPayerPhone(e.target.value)}
                      placeholder="Your Phone (e.g. +2567...)"
                      aria-label="Your phone number"
                      className="px-3 py-2.5 text-base sm:text-sm bg-[#111118] border border-white/10 rounded-lg text-[#F4F4F6] focus:border-[#7C3AED] focus:outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="Optional note for the cashier"
                    aria-label="Optional cashier note"
                    className="w-full px-3 py-2.5 text-base sm:text-sm bg-[#111118] border border-white/10 rounded-lg text-[#F4F4F6] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>
              </div>

              {checkoutError && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
                  {checkoutError}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Totals & Request CTA */}
        {!liveOrder && items.length > 0 && (
          <div className="p-5 border-t border-white/[0.08] bg-[#111118] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#A1A1AA]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatMoney(subtotalUsd, currency)}</span>
              </div>
              {discountUsd > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Discount ({appliedDiscount?.code})</span>
                  <span className="font-mono tabular-nums">-{formatMoney(discountUsd, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-[#F4F4F6] pt-2 border-t border-white/[0.08]">
                <span>Total Due</span>
                <span className="font-mono tabular-nums">{formatMoney(totalUsd, currency)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleRequestBeatOrder}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-lg transition-colors min-h-[44px]"
            >
              <Send className="w-4 h-4" />
              <span>{busy ? 'Sending Request...' : 'Request Beat & Notify Cashier'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
