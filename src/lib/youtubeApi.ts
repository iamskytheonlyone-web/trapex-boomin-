import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db } from './firebase';
import { YouTubeFeedResponse, YouTubeVideoItem } from '../types';

const TRAPEX_DEFAULT_CHANNEL_ID = 'UCLpMydGR-JOp8w22dv7TpoA';
const TRAPEX_DEFAULT_CHANNEL_URL = 'https://www.youtube.com/@trapexboomin';
const CACHE_STORAGE_KEY = 'trapex_yt_feed_cache_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

export function extractYoutubeVideoIdClient(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (
    ![
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
      'youtu.be',
    ].includes(host)
  ) {
    return null;
  }
  let candidate = '';
  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (parsed.pathname.startsWith('/watch')) {
    candidate = parsed.searchParams.get('v') || '';
  } else if (
    parsed.pathname.startsWith('/shorts/') ||
    parsed.pathname.startsWith('/embed/') ||
    parsed.pathname.startsWith('/live/')
  ) {
    candidate = parsed.pathname.split('/').filter(Boolean)[1] || '';
  }
  return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

function resolveChannelMeta(rawUrl: string): {
  channelId: string;
  handle: string;
  channelUrl: string;
} {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return {
      channelId: TRAPEX_DEFAULT_CHANNEL_ID,
      handle: '@trapexboomin',
      channelUrl: TRAPEX_DEFAULT_CHANNEL_URL,
    };
  }
  if (/^UC[a-zA-Z0-9_-]{20,24}$/.test(trimmed)) {
    return {
      channelId: trimmed,
      handle: trimmed,
      channelUrl: `https://www.youtube.com/channel/${trimmed}`,
    };
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts[0] === 'channel' && parts[1] && /^UC[a-zA-Z0-9_-]{20,24}$/.test(parts[1])) {
      return {
        channelId: parts[1],
        handle: parts[1],
        channelUrl: `https://www.youtube.com/channel/${parts[1]}`,
      };
    }
    const handle = parts[0]?.startsWith('@') ? parts[0] : '@trapexboomin';
    const isTrapex = handle.toLowerCase() === '@trapexboomin';
    return {
      channelId: isTrapex ? TRAPEX_DEFAULT_CHANNEL_ID : '',
      handle,
      channelUrl: parsed.toString(),
    };
  } catch {
    return {
      channelId: TRAPEX_DEFAULT_CHANNEL_ID,
      handle: '@trapexboomin',
      channelUrl: TRAPEX_DEFAULT_CHANNEL_URL,
    };
  }
}

async function fetchJsonIfAvailable<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, init);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !contentType.includes('application/json')) {
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchFirestorePinnedVideos(): Promise<YouTubeVideoItem[]> {
  try {
    const snap = await getDocs(collection(db, 'youtubeVideos'));
    const list: YouTubeVideoItem[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const videoId = typeof data.videoId === 'string' ? data.videoId : d.id;
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return;
      list.push({
        videoId,
        title: String(data.title || 'TRAPEX BOOMIN Beat'),
        authorName: String(data.authorName || 'Trapex Boomin'),
        thumbnailUrl: String(data.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`),
        watchUrl: String(data.watchUrl || `https://www.youtube.com/watch?v=${videoId}`),
        embedUrl: String(data.embedUrl || `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`),
        beatId: typeof data.beatId === 'string' && data.beatId ? data.beatId : undefined,
        isPinned: true,
      });
    });
    return list;
  } catch {
    return [];
  }
}

function mergePinnedAndChannelVideos(
  pinned: YouTubeVideoItem[],
  channelVideos: YouTubeVideoItem[]
): YouTubeVideoItem[] {
  const seen = new Set(pinned.map((v) => v.videoId));
  return [...pinned, ...channelVideos.filter((v) => !seen.has(v.videoId))];
}

function readCachedFeed(channelKey: string): YouTubeFeedResponse | null {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      channelKey: string;
      expiresAt: number;
      data: YouTubeFeedResponse;
    };
    if (parsed.channelKey === channelKey && parsed.expiresAt > Date.now() && parsed.data?.videos?.length > 0) {
      return parsed.data;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedFeed(channelKey: string, data: YouTubeFeedResponse): void {
  try {
    localStorage.setItem(
      CACHE_STORAGE_KEY,
      JSON.stringify({ channelKey, expiresAt: Date.now() + CACHE_TTL_MS, data })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchYoutubeFeedHybrid(
  youtubeUrl: string,
  forceRefresh = false
): Promise<YouTubeFeedResponse> {
  const meta = resolveChannelMeta(youtubeUrl);
  const cacheKey = meta.channelId || meta.handle;

  // 1) Try Express server route first (works in AI Studio & Node full-stack deployments)
  const params = new URLSearchParams();
  if (youtubeUrl) params.set('channelUrl', youtubeUrl);
  if (forceRefresh) params.set('refresh', '1');

  const backendFeed = await fetchJsonIfAvailable<YouTubeFeedResponse>(
    `/api/youtube/feed?${params.toString()}`
  );
  const firestorePinned = await fetchFirestorePinnedVideos();

  if (backendFeed && backendFeed.ok) {
    const combinedPinned = mergePinnedAndChannelVideos(
      firestorePinned,
      (backendFeed.pinnedVideos || []).map((v) => ({ ...v, isPinned: true }))
    );
    const mergedVideos = mergePinnedAndChannelVideos(combinedPinned, backendFeed.videos || []);
    const result: YouTubeFeedResponse = {
      ...backendFeed,
      pinnedVideos: combinedPinned,
      videos: mergedVideos,
    };
    if (mergedVideos.length > 0) {
      writeCachedFeed(cacheKey, result);
    }
    return result;
  }

  // 2) Static host fallback (e.g. Netlify): use short local cache unless user clicked Sync
  if (!forceRefresh) {
    const cached = readCachedFeed(cacheKey);
    if (cached) {
      const mergedVideos = mergePinnedAndChannelVideos(firestorePinned, cached.videos);
      return {
        ...cached,
        pinnedVideos: firestorePinned,
        videos: mergedVideos,
      };
    }
  }

  // 3) Live browser-safe YouTube RSS -> JSON sync (works directly from trapex-boomin.netlify.app)
  const targetChannelId = meta.channelId || TRAPEX_DEFAULT_CHANNEL_ID;
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(targetChannelId)}`;
  let channelTitle = 'Trapex Boomin';
  let rssVideos: YouTubeVideoItem[] = [];

  try {
    const rssRes = await fetch(
      `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`
    );
    if (rssRes.ok) {
      const rssJson = (await rssRes.json()) as {
        status?: string;
        feed?: { title?: string; author?: string };
        items?: Array<{
          title?: string;
          pubDate?: string;
          link?: string;
          guid?: string;
          author?: string;
          thumbnail?: string;
        }>;
      };
      if (rssJson.status === 'ok' && Array.isArray(rssJson.items)) {
        channelTitle = rssJson.feed?.title || rssJson.feed?.author || channelTitle;
        rssVideos = rssJson.items
          .map((item) => {
            const fromGuid = (item.guid || '').split(':').pop() || '';
            const videoId =
              extractYoutubeVideoIdClient(item.link || '') ||
              (/^[a-zA-Z0-9_-]{11}$/.test(fromGuid) ? fromGuid : null);
            if (!videoId) return null;
            let publishedAt: string | undefined;
            if (item.pubDate) {
              const rawDate = item.pubDate.includes('T')
                ? item.pubDate
                : `${item.pubDate.replace(' ', 'T')}Z`;
              const parsedDate = new Date(rawDate);
              if (!Number.isNaN(parsedDate.getTime())) {
                publishedAt = parsedDate.toISOString();
              }
            }
            return {
              videoId,
              title: (item.title || 'Trapex Boomin Instrumental').trim(),
              authorName: (item.author || channelTitle).trim(),
              thumbnailUrl:
                item.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
              embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
              publishedAt,
            } as YouTubeVideoItem;
          })
          .filter((x): x is YouTubeVideoItem => x !== null);
      }
    }
  } catch {
    // Fall back to cached/pinned cleanly
  }

  const merged = mergePinnedAndChannelVideos(firestorePinned, rssVideos);
  const result: YouTubeFeedResponse = {
    ok: true,
    mode: rssVideos.length > 0 ? 'youtube_public_feed' : 'pinned_only',
    apiKeyConfigured: false,
    channel: {
      channelId: targetChannelId,
      title: channelTitle,
      handle: meta.handle,
      channelUrl: meta.channelUrl,
    },
    pinnedVideos: firestorePinned,
    videos: merged,
  };

  if (merged.length > 0) {
    writeCachedFeed(cacheKey, result);
  }
  return result;
}

export async function resolveYoutubeVideoHybrid(rawUrl: string): Promise<YouTubeVideoItem> {
  const videoId = extractYoutubeVideoIdClient(rawUrl);
  if (!videoId) {
    throw new Error('Please paste a valid YouTube watch, youtu.be, or Shorts link.');
  }

  const backend = await fetchJsonIfAvailable<{ ok: boolean; video?: YouTubeVideoItem }>(
    `/api/youtube/oembed?url=${encodeURIComponent(rawUrl.trim())}`
  );
  if (backend?.ok && backend.video) {
    return backend.video;
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
  try {
    const noembed = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`
    );
    if (noembed.ok) {
      const meta = (await noembed.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (meta.title) {
        return {
          videoId,
          title: meta.title,
          authorName: meta.author_name || 'Trapex Boomin',
          thumbnailUrl:
            meta.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          watchUrl,
          embedUrl,
          isPinned: true,
        };
      }
    }
  } catch {
    // Return safe fallback
  }

  return {
    videoId,
    title: 'TRAPEX BOOMIN Studio Video',
    authorName: 'Trapex Boomin',
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    watchUrl,
    embedUrl,
    isPinned: true,
  };
}

export async function pinYoutubeVideoHybrid(
  user: User,
  rawUrl: string,
  beatId?: string
): Promise<YouTubeVideoItem> {
  const video = await resolveYoutubeVideoHybrid(rawUrl);
  const cleanBeatId = (beatId || '').trim().slice(0, 128);

  // Persist to Firestore so it syncs immediately across Netlify & all browsers
  await setDoc(doc(db, 'youtubeVideos', video.videoId), {
    videoId: video.videoId,
    title: video.title.slice(0, 200),
    authorName: video.authorName.slice(0, 120),
    thumbnailUrl: video.thumbnailUrl.slice(0, 500),
    watchUrl: video.watchUrl.slice(0, 500),
    embedUrl: video.embedUrl.slice(0, 500),
    beatId: cleanBeatId,
    addedBy: (user.email || '').toLowerCase().slice(0, 160),
    createdAt: serverTimestamp(),
  });

  // Also notify Express backend if running
  try {
    const idToken = await user.getIdToken();
    await fetch('/api/youtube/videos', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ url: rawUrl.trim(), beatId: cleanBeatId || undefined }),
    });
  } catch {
    // Ignore when hosted on static Netlify
  }

  try {
    localStorage.removeItem(CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }

  return { ...video, beatId: cleanBeatId || undefined, isPinned: true };
}

export async function deletePinnedYoutubeVideoHybrid(
  user: User,
  videoId: string
): Promise<void> {
  await deleteDoc(doc(db, 'youtubeVideos', videoId));
  try {
    const idToken = await user.getIdToken();
    await fetch(`/api/youtube/videos/${encodeURIComponent(videoId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
  } catch {
    // Ignore when hosted on static Netlify
  }
  try {
    localStorage.removeItem(CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
