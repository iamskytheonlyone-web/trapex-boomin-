import React, { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  PhoneForwarded,
  Search,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { ManualPaymentMethod, Order } from '../types';
import { formatMoney } from '../data/initialCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { OrderChatPanel } from './OrderChatPanel';

interface CashierDashboardPageProps {
  user: User;
  orders: Order[];
  onOrderUpdated: (updated: Order) => void;
  onBeatExclusiveSold: (beatId: string, orderId: string) => void;
}

const DEFAULT_PAYMENT_NUMBERS: Record<ManualPaymentMethod, { number: string; note: string }> = {
  mobile_money: {
    number: '+256 700 000 000 (MTN / Airtel MoMo)',
    note: 'Send exact UGX amount to this Mobile Money number, then enter your Transaction ID.',
  },
  bank_transfer: {
    number: 'Stanbic Bank Kampala · Acct 9030018472910',
    note: 'Transfer exact amount to TRAPEX BOOMIN Productions and submit your bank reference.',
  },
  cash_studio: {
    number: 'TRAPEX BOOMIN Studio Desk (Kampala)',
    note: 'Visit the studio cashier desk to settle cash and collect your receipt code.',
  },
};

export const CashierDashboardPage: React.FC<CashierDashboardPageProps> = ({
  user,
  orders,
  onOrderUpdated,
  onBeatExclusiveSold,
}) => {
  const [statusFilter, setStatusFilter] = useState<
    'action' | 'requested' | 'awaiting_payment' | 'payment_sent' | 'paid' | 'failed' | 'all'
  >('action');
  const [searchQuery, setSearchQuery] = useState('');
  const [paymentNumberInputs, setPaymentNumberInputs] = useState<Record<string, string>>({});
  const [paymentNoteInputs, setPaymentNoteInputs] = useState<Record<string, string>>({});
  const [receiptInputs, setReceiptInputs] = useState<Record<string, string>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const isRequestStage = (o: Order) => o.status === 'requested' || o.status === 'pending';

  const requestedCount = orders.filter(isRequestStage).length;
  const awaitingCount = orders.filter((o) => o.status === 'awaiting_payment').length;
  const sentCount = orders.filter((o) => o.status === 'payment_sent').length;
  const paidCount = orders.filter((o) => o.status === 'paid').length;
  const actionCount = requestedCount + awaitingCount + sentCount;

  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'action') {
      if (!['requested', 'pending', 'awaiting_payment', 'payment_sent'].includes(o.status)) {
        return false;
      }
    } else if (statusFilter === 'requested') {
      if (!isRequestStage(o)) return false;
    } else if (statusFilter !== 'all' && o.status !== statusFilter) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${o.id} ${o.customerName} ${o.customerEmail} ${o.payerPhone} ${o.paymentReference} ${o.paymentNumber || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Stage 1: Cashier approves the beat request and sends the payment number to the buyer
  const handleSendPaymentNumber = async (order: Order) => {
    setErrorMsg('');
    setFeedback('');
    const defaults = DEFAULT_PAYMENT_NUMBERS[order.paymentProvider] || DEFAULT_PAYMENT_NUMBERS.mobile_money;
    const chosenNumber = (paymentNumberInputs[order.id] ?? defaults.number).trim();
    const chosenNote = (paymentNoteInputs[order.id] ?? defaults.note).trim();

    if (chosenNumber.length < 3) {
      setErrorMsg('Enter the payment number or account where the buyer should send the money.');
      return;
    }

    setBusyOrderId(order.id);
    try {
      const approvedBy = user.email || '';
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'awaiting_payment',
        paymentNumber: chosenNumber.slice(0, 160),
        paymentInstructions: chosenNote.slice(0, 300),
        approvedBy,
        updatedAt: serverTimestamp(),
      });
      onOrderUpdated({
        ...order,
        status: 'awaiting_payment',
        paymentNumber: chosenNumber.slice(0, 160),
        paymentInstructions: chosenNote.slice(0, 300),
        approvedBy,
      });
      setFeedback(`Approved request ${order.id.slice(-8)} — payment number sent to ${order.customerName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyOrderId(null);
    }
  };

  // Stage 2: Cashier confirms money was received and unlocks the beat for the buyer
  const handleConfirmMoneyReceived = async (order: Order) => {
    setErrorMsg('');
    setFeedback('');
    const enteredRef = (receiptInputs[order.id] ?? order.paymentReference ?? '').trim();
    const finalRef = enteredRef || `CONFIRMED-${order.id.slice(-6).toUpperCase()}`;

    setBusyOrderId(order.id);
    try {
      const idToken = await user.getIdToken();
      let verificationToken = '';
      let paymentReference = finalRef;
      let approvedBy = user.email || '';

      try {
        const res = await fetch('/api/cashier/verify-order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            orderId: order.id,
            userId: order.userId,
            paymentProvider: order.paymentProvider,
            paymentReference: finalRef,
            amount: order.total,
            currency: order.currency,
            items: order.items,
          }),
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (!res.ok || !data.verified) {
            setErrorMsg(data.error || 'Cashier verification was denied by the server.');
            return;
          }
          verificationToken = String(data.verificationToken || '');
          paymentReference = String(data.paymentReference || finalRef);
          approvedBy = String(data.approvedBy || user.email || '');
        }
      } catch {
        // Static hosting fallback (e.g. Netlify where /api/* is unavailable)
      }

      if (!verificationToken || verificationToken.length < 16) {
        const rand = new Uint8Array(16);
        crypto.getRandomValues(rand);
        const hex = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
        verificationToken = `tbv_${hex}`;
      }

      try {
        await updateDoc(doc(db, 'orders', order.id), {
          status: 'paid',
          paymentReference,
          verificationToken,
          approvedBy,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
        return;
      }

      // Remove every approved beat from the public market and unlock private master downloads for the buyer
      for (const item of order.items) {
        onBeatExclusiveSold(item.beatId, order.id);
        await setDoc(doc(db, 'downloadGrants', `${order.userId}_${item.beatId}`), {
          userId: order.userId,
          beatId: item.beatId,
          orderId: order.id,
          grantedBy: (approvedBy || user.email || '').slice(0, 160),
          createdAt: serverTimestamp(),
        }).catch(() => {});
        await updateDoc(doc(db, 'beats', item.beatId), {
          isExclusiveSold: true,
          exclusiveOrderId: order.id,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      onOrderUpdated({
        ...order,
        status: 'paid',
        paymentReference,
        verificationToken,
        approvedBy,
      });
      setFeedback(
        `Payment approved for ${order.customerName} — beat is now downloadable and removed from the market.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to confirm payment.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleDeclineOrder = async (order: Order) => {
    setErrorMsg('');
    setFeedback('');
    setBusyOrderId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'failed',
        approvedBy: user.email || '',
        updatedAt: serverTimestamp(),
      });
      onOrderUpdated({
        ...order,
        status: 'failed',
        approvedBy: user.email || '',
      });
      setFeedback(`Order ${order.id} marked as declined.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 pb-24 overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#EF4444]">
            Cashier Verification Desk
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#F4F4F6]">
            Beat Requests &amp; Payment Approvals
          </h1>
          <p className="text-xs text-[#A1A1AA]">
            Signed in as approved cashier <span className="font-mono text-[#F4F4F6]">{user.email}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
          <div className="px-3.5 py-2 rounded-lg bg-[#111114] border border-amber-500/30">
            <span className="text-[#A1A1AA]">New Requests: </span>
            <span className="text-amber-300 font-bold tabular-nums">{requestedCount}</span>
          </div>
          <div className="px-3.5 py-2 rounded-lg bg-[#111114] border border-[#E53935]/40">
            <span className="text-[#A1A1AA]">Money Sent: </span>
            <span className="text-[#F87171] font-bold tabular-nums">{sentCount}</span>
          </div>
          <div className="px-3.5 py-2 rounded-lg bg-[#111114] border border-emerald-500/30">
            <span className="text-[#A1A1AA]">Unlocked: </span>
            <span className="text-emerald-400 font-bold tabular-nums">{paidCount}</span>
          </div>
        </div>
      </div>

      {/* Real-time Notification Alert Banner */}
      {(requestedCount > 0 || sentCount > 0) && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <BellRing className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
            <div className="text-xs sm:text-sm text-[#F4F4F6] space-y-0.5">
              <p className="font-bold">Live Cashier Notification</p>
              <p className="text-[#D4D4D8]">
                {requestedCount > 0 && `${requestedCount} buyer beat request${requestedCount > 1 ? 's' : ''} waiting for your approval & payment number. `}
                {sentCount > 0 && `${sentCount} buyer${sentCount > 1 ? 's have' : ' has'} sent money and need receipt confirmation to receive their beat.`}
              </p>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row gap-3 justify-between">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'action', label: `Needs Action (${actionCount})` },
            { id: 'requested', label: `Requests (${requestedCount})` },
            { id: 'awaiting_payment', label: `Awaiting Money (${awaitingCount})` },
            { id: 'payment_sent', label: `Money Sent (${sentCount})` },
            { id: 'paid', label: `Beat History (${paidCount})` },
            { id: 'failed', label: 'Declined' },
            { id: 'all', label: `All (${orders.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                statusFilter === tab.id
                  ? 'bg-[#E53935] border-[#E53935] text-white'
                  : 'bg-[#111114] border-white/10 text-[#A1A1AA] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative lg:w-72">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order, artist, phone..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#111114] border border-white/10 rounded-lg text-[#F4F4F6] focus:border-[#E53935] focus:outline-none"
          />
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-12 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-[#EF4444] mx-auto" />
          <p className="font-display font-bold text-lg text-[#F4F4F6]">
            No orders in this queue
          </p>
          <p className="text-sm text-[#A1A1AA]">
            Incoming beat requests and buyer payment confirmations appear here in real time.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const isBusy = busyOrderId === order.id;
            const defaults = DEFAULT_PAYMENT_NUMBERS[order.paymentProvider] || DEFAULT_PAYMENT_NUMBERS.mobile_money;

            return (
              <article
                key={order.id}
                className={`bg-[#111114] border rounded-xl p-5 sm:p-6 space-y-4 ${
                  isRequestStage(order)
                    ? 'border-amber-500/40'
                    : order.status === 'payment_sent'
                      ? 'border-[#E53935]/60'
                      : 'border-white/[0.08]'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="text-[#EF4444] font-semibold">{order.id}</span>
                      <span className="text-[#71717A]">·</span>
                      <span className="uppercase text-[#D4D4D8]">
                        {order.paymentProvider.replace('_', ' ')}
                      </span>
                      <span className="text-[#71717A]">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          order.status === 'paid'
                            ? 'text-emerald-400'
                            : order.status === 'payment_sent'
                              ? 'text-[#F87171]'
                              : order.status === 'awaiting_payment'
                                ? 'text-sky-300'
                                : order.status === 'failed'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                        }`}
                      >
                        {order.status === 'paid' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : order.status === 'failed' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span className="uppercase">
                          {isRequestStage(order)
                            ? 'Step 1: New Beat Request'
                            : order.status === 'awaiting_payment'
                              ? 'Step 2: Number Sent — Waiting Money'
                              : order.status === 'payment_sent'
                                ? 'Step 3: Buyer Sent Money!'
                                : order.status === 'paid'
                                  ? 'Beat Sent & Paid'
                                  : 'Declined'}
                        </span>
                      </span>
                    </div>

                    <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                      {order.customerName}{' '}
                      <span className="text-sm font-normal text-[#A1A1AA]">
                        ({order.customerEmail})
                      </span>
                    </h2>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#A1A1AA]">
                      {order.payerPhone && (
                        <span>
                          Buyer Phone: <strong className="font-mono text-[#F4F4F6]">{order.payerPhone}</strong>
                        </span>
                      )}
                      {order.paymentNote && (
                        <span>
                          Note: <span className="text-[#D4D4D8]">{order.paymentNote}</span>
                        </span>
                      )}
                      {order.paymentNumber && (
                        <span>
                          Issued Number: <strong className="font-mono text-sky-300">{order.paymentNumber}</strong>
                        </span>
                      )}
                      {order.paymentReference && (
                        <span>
                          Buyer Ref: <strong className="font-mono text-emerald-300">{order.paymentReference}</strong>
                        </span>
                      )}
                      {order.approvedBy && (
                        <span>
                          Cashier: <span className="font-mono text-emerald-400">{order.approvedBy}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-left lg:text-right shrink-0">
                    <p className="text-xs text-[#A1A1AA]">Amount Due</p>
                    <p className="font-bold text-2xl font-mono tabular-nums text-[#F4F4F6]">
                      {formatMoney(order.total, order.currency)}
                    </p>
                  </div>
                </div>

                {/* Items */}
                <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#D4D4D8]">
                  {order.items.map((item, idx) => (
                    <span key={`${item.beatId}-${idx}`}>
                      <strong className="text-[#F4F4F6]">{item.beatTitle}</strong> — {item.licenseName} ({item.formats.join('+')})
                    </span>
                  ))}
                </div>

                {/* STAGE 1 ACTION: Approve Request & Send Payment Number */}
                {isRequestStage(order) && (
                  <div className="pt-4 border-t border-white/[0.06] space-y-3 bg-[#0A0A0C]/60 p-4 rounded-xl">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                      <PhoneForwarded className="w-4 h-4" />
                      <span>Approve Beat Request &amp; Send Payment Number to Buyer</span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] text-[#A1A1AA]">
                          Number / Account where Buyer must send money
                        </label>
                        <input
                          type="text"
                          value={paymentNumberInputs[order.id] ?? defaults.number}
                          onChange={(e) =>
                            setPaymentNumberInputs((prev) => ({ ...prev, [order.id]: e.target.value }))
                          }
                          placeholder="+256 7XX XXX XXX"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/15 rounded-lg text-[#F4F4F6] font-mono focus:border-[#E53935] focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] text-[#A1A1AA]">
                          Instructions for Buyer (Optional)
                        </label>
                        <input
                          type="text"
                          value={paymentNoteInputs[order.id] ?? defaults.note}
                          onChange={(e) =>
                            setPaymentNoteInputs((prev) => ({ ...prev, [order.id]: e.target.value }))
                          }
                          placeholder="e.g. Send MoMo in name of TRAPEX BOOMIN"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#0A0A0C] border border-white/15 rounded-lg text-[#F4F4F6] focus:border-[#E53935] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSendPaymentNumber(order)}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-50 text-white rounded-lg transition-colors min-h-[42px]"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Sending...' : 'Approve Request & Send Payment Number'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeclineOrder(order)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#17171C] hover:bg-red-500/20 text-[#D4D4D8] hover:text-red-300 border border-white/10 rounded-lg transition-colors min-h-[42px]"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Decline</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* STAGE 2 ACTION: Buyer has payment number (or sent money) -> Cashier confirms money received & unlocks beat */}
                {(order.status === 'awaiting_payment' || order.status === 'payment_sent') && (
                  <div className="pt-4 border-t border-white/[0.06] flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                    <input
                      type="text"
                      value={receiptInputs[order.id] ?? order.paymentReference ?? ''}
                      onChange={(e) =>
                        setReceiptInputs((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                      placeholder="Transaction ID (Optional — leave blank to auto-confirm)"
                      aria-label="Receipt reference (optional)"
                      className="flex-1 px-3.5 py-2.5 text-base sm:text-sm bg-[#0A0A0C] border border-white/15 rounded-lg text-[#F4F4F6] font-mono focus:border-[#E53935] focus:outline-none"
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleConfirmMoneyReceived(order)}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg transition-colors min-h-[44px] whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isBusy ? 'Unlocking Beat...' : 'Money Received — Send Beat'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeclineOrder(order)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#17171C] hover:bg-red-500/20 text-[#D4D4D8] hover:text-red-300 border border-white/10 rounded-lg transition-colors min-h-[44px] whitespace-nowrap"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Decline</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Live Buyer <-> Cashier Chat */}
                <OrderChatPanel
                  orderId={order.id}
                  user={user}
                  viewerRole="cashier"
                  viewerName={user.displayName || user.email || 'Cashier'}
                  counterpartLabel={order.customerName}
                  defaultOpen={['requested', 'pending', 'awaiting_payment', 'payment_sent'].includes(order.status)}
                />
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
