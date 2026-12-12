import { StudioInfo } from '../types';

export interface SocialPlatformLink {
  key: string;
  label: string;
  handle: string;
  href: string;
  accentClass: string;
}

export function normalizeSafeUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^javascript:/i.test(trimmed) || /^data:/i.test(trimmed)) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, '')}`;
}

export function extractSocialHandle(url: string, fallback: string): string {
  try {
    const parsed = new URL(url);
    const seg = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean)[0];
    if (!seg) return fallback;
    return seg.startsWith('@') ? seg : `@${seg}`;
  } catch {
    return fallback;
  }
}

export function buildWhatsAppHref(phone: string, prefill?: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  const query = prefill ? `?text=${encodeURIComponent(prefill)}` : '';
  return `https://wa.me/${digits}${query}`;
}

export function buildMapsHref(studioInfo: StudioInfo): string {
  const cleanCity = (studioInfo.cityCountry || '').replace(/\([^)]*\)/g, '').trim();
  const q = [studioInfo.streetAddress, cleanCity]
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q || 'Mankindye, Kampala, Uganda')}`;
}

export function buildSocialLinks(studioInfo: StudioInfo): SocialPlatformLink[] {
  const items: Array<{
    key: string;
    label: string;
    rawUrl: string;
    fallbackHandle: string;
    accentClass: string;
  }> = [
    {
      key: 'instagram',
      label: 'Instagram',
      rawUrl: studioInfo.instagramUrl,
      fallbackHandle: '@trapexboomin',
      accentClass: 'border-pink-500/35 hover:border-pink-400/70 bg-pink-500/10 text-pink-300',
    },
    {
      key: 'youtube',
      label: 'YouTube',
      rawUrl: studioInfo.youtubeUrl,
      fallbackHandle: '@trapexboomin',
      accentClass: 'border-red-500/35 hover:border-red-400/70 bg-red-500/10 text-red-300',
    },
    {
      key: 'tiktok',
      label: 'TikTok',
      rawUrl: studioInfo.tiktokUrl,
      fallbackHandle: '@trapexboomin',
      accentClass: 'border-cyan-500/35 hover:border-cyan-400/70 bg-cyan-500/10 text-cyan-300',
    },
    {
      key: 'x',
      label: 'X / Twitter',
      rawUrl: studioInfo.xUrl,
      fallbackHandle: '@trapexboomin',
      accentClass: 'border-slate-400/30 hover:border-white/60 bg-white/5 text-[#E4E4E7]',
    },
    {
      key: 'soundcloud',
      label: 'SoundCloud',
      rawUrl: studioInfo.soundcloudUrl,
      fallbackHandle: '@trapexboomin',
      accentClass: 'border-orange-500/35 hover:border-orange-400/70 bg-orange-500/10 text-orange-300',
    },
    {
      key: 'spotify',
      label: 'Spotify',
      rawUrl: studioInfo.spotifyUrl,
      fallbackHandle: 'TRAPEX BOOMIN',
      accentClass: 'border-emerald-500/35 hover:border-emerald-400/70 bg-emerald-500/10 text-emerald-300',
    },
    {
      key: 'facebook',
      label: 'Facebook',
      rawUrl: studioInfo.facebookUrl,
      fallbackHandle: 'TRAPEX BOOMIN',
      accentClass: 'border-blue-500/35 hover:border-blue-400/70 bg-blue-500/10 text-blue-300',
    },
  ];

  const resolved: SocialPlatformLink[] = [];
  for (const item of items) {
    const href = normalizeSafeUrl(item.rawUrl);
    if (!href) continue;
    resolved.push({
      key: item.key,
      label: item.label,
      handle: extractSocialHandle(href, item.fallbackHandle),
      href,
      accentClass: item.accentClass,
    });
  }

  const waHref = buildWhatsAppHref(
    studioInfo.whatsappNumber,
    'Hello TRAPEX BOOMIN, I would like to connect regarding beats or studio sessions.'
  );
  if (waHref) {
    resolved.push({
      key: 'whatsapp',
      label: 'WhatsApp',
      handle: studioInfo.whatsappNumber.trim(),
      href: waHref,
      accentClass: 'border-emerald-500/40 hover:border-emerald-400/75 bg-emerald-500/15 text-emerald-300',
    });
  }

  return resolved;
}
