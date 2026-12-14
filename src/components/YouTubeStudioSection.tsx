import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Play, RefreshCw, ShoppingBag, Tv, Youtube } from 'lucide-react';
import { Beat, StudioInfo, YouTubeFeedResponse, YouTubeVideoItem } from '../types';
import { normalizeSafeUrl } from '../lib/studioLinks';
import { fetchYoutubeFeedHybrid } from '../lib/youtubeApi';

interface YouTubeStudioSectionProps {
  studioInfo: StudioInfo;
  beats?: Beat[];
  onPlayBeat?: (beat: Beat) => void;
  onBuyBeat?: (beat: Beat) => void;
  onNavigateAbout?: () => void;
  embedded?: boolean;
}

export const YouTubeStudioSection: React.FC<YouTubeStudioSectionProps> = ({
  studioInfo,
  beats = [],
  onPlayBeat,
  onBuyBeat,
  onNavigateAbout,
  embedded = false,
}) => {
  const [feed, setFeed] = useState<YouTubeFeedResponse | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string>('');
  const [autoplaySelected, setAutoplaySelected] = useState<boolean>(false);

  const loadFeed = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setRefreshing(true);
        setSyncNotice('');
      } else {
        setLoading(true);
      }
      try {
        const data = await fetchYoutubeFeedHybrid(studioInfo.youtubeUrl || '', forceRefresh);
        setFeed(data);
        if (data.videos && data.videos.length > 0) {
          setActiveVideoId((prev) =>
            prev && data.videos.some((v) => v.videoId === prev)
              ? prev
              : data.videos[0].videoId
          );
          if (forceRefresh) {
            setSyncNotice(`Synced ${data.videos.length} live video${data.videos.length === 1 ? '' : 's'}`);
          }
        } else {
          setActiveVideoId('');
          if (forceRefresh) {
            setSyncNotice('No videos found right now. Try again shortly or open the YouTube channel.');
          }
        }
      } catch {
        if (forceRefresh) {
          setSyncNotice('Unable to sync videos right now.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [studioInfo.youtubeUrl]
  );

  useEffect(() => {
    loadFeed(false);
  }, [loadFeed]);

  useEffect(() => {
    if (!syncNotice) return;
    const timer = window.setTimeout(() => setSyncNotice(''), 5000);
    return () => window.clearTimeout(timer);
  }, [syncNotice]);

  const videos = feed?.videos || [];
  const activeVideo: YouTubeVideoItem | undefined =
    videos.find((v) => v.videoId === activeVideoId) || videos[0];
  const safeChannelUrl =
    normalizeSafeUrl(studioInfo.youtubeUrl) ||
    feed?.channel?.channelUrl ||
    'https://www.youtube.com/@trapexboomin';
  const linkedBeat = activeVideo?.beatId
    ? beats.find((b) => b.id === activeVideo.beatId)
    : undefined;

  const isValidVideoId = activeVideo && /^[a-zA-Z0-9_-]{11}$/.test(activeVideo.videoId);

  return (
    <section className={embedded ? 'w-full min-w-0' : 'max-w-7xl mx-auto px-4 sm:px-6 min-w-0'}>
      <div className="bg-[#111118] border border-white/[0.08] rounded-2xl p-4 sm:p-8 space-y-6 overflow-hidden">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-red-400 flex items-center gap-1.5">
              <Youtube className="w-4 h-4 shrink-0" />
              <span>Official YouTube Studio</span>
            </p>
            <h2 className="font-display font-bold text-xl sm:text-2xl text-[#F4F4F6] break-words">
              {feed?.channel?.title && feed.channel.title !== 'TRAPEX BOOMIN'
                ? feed.channel.title
                : 'TRAPEX BOOMIN · Studio Drops & Type Beats'}
            </h2>
            <p className="text-xs sm:text-sm text-[#A1A1AA] break-words">
              Watch live beat visualizers, studio cook-ups, and visual releases directly inside the site.
              {feed?.channel?.subscriberCount
                ? ` · ${Number(feed.channel.subscriberCount).toLocaleString('en-US')} subscribers`
                : ''}
            </p>
            {syncNotice && (
              <p className="text-xs font-mono text-emerald-400 break-words">
                {syncNotice}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => loadFeed(true)}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-[#181824] hover:bg-[#232334] text-[#D4D4D8] border border-white/10 rounded-lg transition-colors min-h-[42px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Sync Videos'}</span>
            </button>

            <a
              href={safeChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-red-600 hover:bg-red-500 text-white rounded-lg transition-colors min-h-[42px]"
            >
              <Youtube className="w-4 h-4 shrink-0" />
              <span>Open YouTube</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>

        {/* Video Showcase Body */}
        {loading && !feed ? (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 aspect-video rounded-xl bg-[#09090D] border border-white/10 animate-pulse" />
            <div className="lg:col-span-4 space-y-3">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-20 rounded-xl bg-[#09090D] border border-white/10 animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : activeVideo && isValidVideoId ? (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Embedded YouTube Player */}
            <div className="lg:col-span-8 min-w-0 space-y-3">
              <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10 shadow-2xl">
                <iframe
                  key={`${activeVideo.videoId}-${autoplaySelected ? 'auto' : 'idle'}`}
                  src={`https://www.youtube.com/embed/${activeVideo.videoId}?rel=0&playsinline=1&modestbranding=1${autoplaySelected ? '&autoplay=1' : ''}`}
                  title={activeVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="w-full h-full border-0"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#09090D] border border-white/10 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm sm:text-base font-display font-bold text-[#F4F4F6] truncate">
                    {activeVideo.title}
                  </p>
                  <p className="text-xs font-mono text-[#A1A1AA] truncate">
                    {activeVideo.authorName}
                    {activeVideo.views
                      ? ` · ${Number(activeVideo.views).toLocaleString('en-US')} views`
                      : ''}
                    {activeVideo.publishedAt
                      ? ` · ${new Date(activeVideo.publishedAt).toLocaleDateString()}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {linkedBeat && onPlayBeat && (
                    <button
                      type="button"
                      onClick={() => onPlayBeat(linkedBeat)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg min-h-[38px]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>30s Preview</span>
                    </button>
                  )}
                  {linkedBeat && onBuyBeat && !linkedBeat.isExclusiveSold && (
                    <button
                      type="button"
                      onClick={() => onBuyBeat(linkedBeat)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg min-h-[38px]"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>License Beat</span>
                    </button>
                  )}
                  <a
                    href={activeVideo.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#181824] hover:bg-[#232334] text-[#F4F4F6] border border-white/10 rounded-lg min-h-[38px]"
                  >
                    <span>Watch on YouTube</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>

            {/* Video Selector List */}
            <div className="lg:col-span-4 min-w-0 space-y-2.5 max-h-[430px] overflow-y-auto pr-0.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                Studio Playlist ({videos.length})
              </p>
              {videos.map((video) => {
                const selected = video.videoId === activeVideo.videoId;
                return (
                  <button
                    key={video.videoId}
                    type="button"
                    onClick={() => {
                      setAutoplaySelected(true);
                      setActiveVideoId(video.videoId);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors flex items-center gap-3 min-w-0 ${
                      selected
                        ? 'bg-[#7C3AED]/15 border-[#7C3AED] text-white'
                        : 'bg-[#09090D] border-white/[0.08] hover:border-white/25 text-[#D4D4D8]'
                    }`}
                  >
                    <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-black shrink-0 border border-white/10">
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                        <Play className="w-4 h-4 text-white fill-current" />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-[#F4F4F6] line-clamp-2 break-words">
                        {video.title}
                      </p>
                      <p className="text-[11px] font-mono text-[#A1A1AA] truncate">
                        {video.isPinned ? 'Featured · ' : ''}
                        {video.authorName}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-5 sm:p-7 rounded-xl bg-[#09090D] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
                <Tv className="w-5 h-5 text-red-400" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold text-[#F4F4F6]">
                  Connected to {feed?.channel?.handle || '@trapexboomin'} on YouTube
                </p>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  New YouTube beat drops and pinned studio videos automatically stream inside this player as soon as they are published or added in Producer Studio.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onNavigateAbout && (
                <button
                  type="button"
                  onClick={onNavigateAbout}
                  className="px-4 py-2.5 text-xs font-semibold bg-[#181824] hover:bg-[#232334] text-[#D4D4D8] border border-white/10 rounded-lg min-h-[42px]"
                >
                  All Social Channels
                </button>
              )}
              <a
                href={safeChannelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-red-600 hover:bg-red-500 text-white rounded-lg min-h-[42px]"
              >
                <span>Visit Channel</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
