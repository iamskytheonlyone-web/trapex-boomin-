import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, MessageCircle, Send } from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { OrderChatMessage } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

interface OrderChatPanelProps {
  orderId: string;
  user: User;
  viewerRole: 'buyer' | 'cashier' | 'admin';
  viewerName: string;
  counterpartLabel?: string;
  defaultOpen?: boolean;
}

function formatMessageTime(ts: unknown): string {
  if (!ts) return 'Sending...';
  try {
    const maybeTimestamp = ts as { toDate?: () => Date; seconds?: number };
    const d =
      typeof maybeTimestamp.toDate === 'function'
        ? maybeTimestamp.toDate()
        : typeof maybeTimestamp.seconds === 'number'
          ? new Date(maybeTimestamp.seconds * 1000)
          : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const OrderChatPanel: React.FC<OrderChatPanelProps> = ({
  orderId,
  user,
  viewerRole,
  viewerName,
  counterpartLabel,
  defaultOpen = false,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [messages, setMessages] = useState<OrderChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen || !orderId || !user) return;
    setChatError('');
    const q = query(
      collection(db, 'orders', orderId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as OrderChatMessage));
      },
      (err) => {
        console.error('Order chat listener error:', err);
        setChatError('Unable to sync live chat messages right now.');
      }
    );
    return () => unsub();
  }, [isOpen, orderId, user]);

  useEffect(() => {
    if (isOpen && messages.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen, messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanText = draft.trim();
    if (!cleanText || sending) return;

    setChatError('');
    setSending(true);
    const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safeName = (viewerName || user.displayName || user.email || 'User').trim().slice(0, 120);

    try {
      await setDoc(doc(db, 'orders', orderId, 'messages', msgId), {
        id: msgId,
        orderId,
        senderId: user.uid,
        senderEmail: (user.email || '').slice(0, 160),
        senderName: safeName,
        senderRole: viewerRole,
        text: cleanText.slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      setDraft('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}/messages/${msgId}`);
      } catch {
        setChatError('Could not send message. Make sure your account is verified.');
      }
    } finally {
      setSending(false);
    }
  };

  const titleLabel =
    viewerRole === 'buyer'
      ? 'Live Chat with Cashier'
      : `Live Chat with ${counterpartLabel || 'Buyer'}`;

  return (
    <div className="rounded-xl bg-[#09090D] border border-white/10 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <MessageCircle className="w-4 h-4 text-[#8B5CF6] shrink-0" />
          <span className="text-xs font-semibold text-[#F4F4F6] truncate">{titleLabel}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
            Live
          </span>
          {isOpen && messages.length > 0 && (
            <span className="text-[10px] font-mono text-[#A1A1AA] shrink-0">
              ({messages.length})
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 text-[#A1A1AA] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#A1A1AA] shrink-0" />
        )}
      </button>

      {isOpen && (
        <div className="border-t border-white/[0.08] flex flex-col">
          <div className="max-h-60 overflow-y-auto p-3 space-y-2.5 bg-[#0B0B11]">
            {messages.length === 0 ? (
              <p className="text-[11px] text-[#A1A1AA] text-center py-4 leading-relaxed">
                {viewerRole === 'buyer'
                  ? 'Ask the studio cashier a question or confirm payment details right here.'
                  : 'Send a direct message to the buyer regarding payment number or beat delivery.'}
              </p>
            ) : (
              messages.map((m) => {
                const isMine =
                  m.senderId === user.uid ||
                  (viewerRole === 'buyer' && m.senderRole === 'buyer') ||
                  (viewerRole !== 'buyer' && m.senderRole !== 'buyer');
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed break-words ${
                        isMine
                          ? 'bg-[#7C3AED] text-white rounded-br-sm'
                          : 'bg-[#181824] text-[#F4F4F6] border border-white/10 rounded-bl-sm'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-0.5 text-[10px] opacity-80 font-mono">
                        <span className="font-semibold">
                          {isMine
                            ? 'You'
                            : m.senderRole === 'buyer'
                              ? m.senderName
                              : `${m.senderName} (${m.senderRole === 'admin' ? 'Admin' : 'Cashier'})`}
                        </span>
                        {formatMessageTime(m.createdAt) && (
                          <span>· {formatMessageTime(m.createdAt)}</span>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap">{m.text}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {chatError && (
            <p className="px-3 py-1.5 text-[11px] text-amber-300 bg-amber-500/10 border-t border-amber-500/20">
              {chatError}
            </p>
          )}

          <form
            onSubmit={handleSend}
            className="p-2.5 border-t border-white/[0.08] bg-[#0D0D14] flex items-center gap-2"
          >
            <input
              type="text"
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                viewerRole === 'buyer'
                  ? 'Message cashier...'
                  : 'Reply to buyer...'
              }
              aria-label={titleLabel}
              className="flex-1 min-w-0 px-3 py-2 text-base sm:text-xs bg-[#14141E] border border-white/15 focus:border-[#7C3AED] rounded-lg text-[#F4F4F6] outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-45 text-white rounded-lg transition-colors min-h-[40px] shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
