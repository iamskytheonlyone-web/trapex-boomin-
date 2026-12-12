import React, { useState } from 'react';
import { CheckCircle2, Mail, MessageCircle, Send } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db } from '../lib/firebase';

interface ContactPageProps {
  user: User | null;
}

export const ContactPage: React.FC<ContactPageProps> = ({ user }) => {
  const [name, setName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmittedId('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit inquiry.');
        return;
      }

      if (user && user.emailVerified) {
        const msgId = `msg_${Date.now()}`;
        await setDoc(doc(db, 'contactMessages', msgId), {
          id: msgId,
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim(),
          message: message.trim(),
          status: 'new',
          createdAt: serverTimestamp(),
        }).catch(() => {
          // Server endpoint already captured the message reliably
        });
      }

      setSubmittedId(data.id || 'received');
      setSubject('');
      setMessage('');
    } catch {
      setError('Network error while sending message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-12 pb-20">
      <div className="space-y-2 border-b border-white/[0.08] pb-6 max-w-2xl">
        <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#8B5CF6]">
          Contact &amp; Licensing Support
        </p>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#F4F4F6]">
          Connect With TRAPEX BOOMIN
        </h1>
        <p className="text-sm sm:text-base text-[#A1A1AA]">
          Questions about custom exclusives, stem delivery, Uganda Mobile Money checkout, or mixing services? Reach our studio team directly.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Contact Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-[#111118] border border-white/[0.08] rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <h2 className="font-display font-bold text-xl text-[#F4F4F6]">Send a Message</h2>

          {submittedId && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3 text-sm text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Message delivered to TRAPEX BOOMIN.</p>
                <p className="text-xs text-emerald-300/80 mt-0.5">
                  Reference ID: {submittedId}. Expect a reply within 24 hours.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="contact-name" className="text-xs font-medium text-[#A1A1AA]">
                Artist / Full Name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] focus:outline-none rounded-lg text-[#F4F4F6]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contact-email" className="text-xs font-medium text-[#A1A1AA]">
                Business Email
              </label>
              <input
                id="contact-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="artist@domain.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] focus:outline-none rounded-lg text-[#F4F4F6]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-subject" className="text-xs font-medium text-[#A1A1AA]">
              Subject
            </label>
            <input
              id="contact-subject"
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Exclusive Rights inquiry, Custom Beat, or Order Support"
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] focus:outline-none rounded-lg text-[#F4F4F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-message" className="text-xs font-medium text-[#A1A1AA]">
              Message
            </label>
            <textarea
              id="contact-message"
              required
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share the beat title, licensing tier, or custom project details..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#09090D] border border-white/10 focus:border-[#7C3AED] focus:outline-none rounded-lg text-[#F4F4F6]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white rounded-lg transition-colors min-h-[44px]"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Sending...' : 'Send Inquiry'}</span>
          </button>
        </form>

        {/* Direct Channels, WhatsApp, Socials & Support */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#111118] border border-white/[0.08] rounded-2xl p-6 space-y-5">
            <h2 className="font-display font-bold text-lg text-[#F4F4F6]">Direct Channels</h2>

            <div className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#8B5CF6] shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-[#F4F4F6]">Business &amp; Licensing Email</p>
                  <a
                    href="mailto:booking@trapexboomin.com"
                    className="text-[#A1A1AA] hover:text-white transition-colors"
                  >
                    booking@trapexboomin.com
                  </a>
                </div>
              </div>

              <div className="pt-2">
                <a
                  href="https://wa.me/256700000000?text=Hello%20TRAPEX%20BOOMIN%2C%20I%20would%20like%20to%20inquire%20about%20a%20beat%20license."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors min-h-[44px]"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Chat on WhatsApp</span>
                </a>
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
              <p className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                Official Socials
              </p>
              <div className="grid grid-cols-2 gap-2.5 text-xs font-medium">
                {[
                  { label: 'Instagram', href: 'https://instagram.com' },
                  { label: 'YouTube', href: 'https://youtube.com' },
                  { label: 'SoundCloud', href: 'https://soundcloud.com' },
                  { label: 'X / Twitter', href: 'https://x.com' },
                ].map((social) => (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2.5 rounded-lg bg-[#161621] hover:bg-[#1E1E2D] border border-white/[0.06] text-[#D4D4D8] hover:text-white transition-colors text-center"
                  >
                    {social.label}
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Customer Support FAQ */}
          <div className="bg-[#111118] border border-white/[0.08] rounded-2xl p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#F4F4F6]">Customer Support</h2>
            <div className="space-y-3 text-xs text-[#A1A1AA] leading-relaxed">
              <div>
                <p className="font-semibold text-[#F4F4F6]">How fast do I receive my beats?</p>
                <p>Orders are paid manually via Mobile Money, bank transfer, or studio cash. As soon as an approved studio cashier verifies your receipt, download links unlock in your Account vault.</p>
              </div>
              <div>
                <p className="font-semibold text-[#F4F4F6]">Can I upgrade my lease later?</p>
                <p>Yes. Contact us with your original Order ID to credit your initial lease toward WAV, Trackout Stems, or Exclusive Rights.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
