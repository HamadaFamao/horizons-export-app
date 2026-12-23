import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Clapperboard,
  Eye,
  Heart,
  Image as ImageIcon,
  Loader2,
  MoreVertical,
  Music2,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { attachPublicIdentity } from '@/lib/publicIdentity';
import { loadPostEngagement, mergePostEngagement } from '@/lib/postEngagement';
import {
  extractRows,
  formatCount,
  formatTimeAgo,
  hydrateMissingPostAudio,
  normalizePost,
  normalizeTextOverlays,
  safeMediaUrl,
} from '@/lib/postsService';
import { getFilterCss } from '@/lib/postFilters';
import { nextViewCount } from '@/lib/postMedia';
import FamoEmptyState from '@/components/FamoEmptyState';
import MediaViewer from '@/components/MediaViewer';
import ReelsFeed from '@/components/posts/ReelsFeed';
import PostOwnerManageDialog from '@/components/posts/PostOwnerManageDialog';
import { useToast } from '@/components/ui/use-toast';

const PAGE_SIZE = 24;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isLiveStory(item) {
  const expiresAt = item.expires_at ?? item.expiresAt;
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs)) return expMs > Date.now();
  }
  const createdMs = Date.parse(item.created_at ?? item.createdAt ?? '');
  if (!Number.isFinite(createdMs)) return false;
  return Date.now() - createdMs < 24 * 3600 * 1000;
}

function GridMediaCard({
  item,
  index,
  contentKind,
  isOwner,
  activeLocale,
  onSelect,
  onManage,
}) {
  const { t } = useTranslation();
  const videoRef = useRef(null);
  const [hovering, setHovering] = useState(false);

  const mediaUrl = safeMediaUrl(item.media_url ?? item.mediaUrl);
  const posterUrl = safeMediaUrl(item.thumbnail_url ?? item.thumbnailUrl);
  const mediaType =
    item.type === 'photo' || item.type === 'image' ? 'photo' : 'video';
  const filterCss = getFilterCss(item.filter_preset ?? item.filterPreset);
  const overlays = normalizeTextOverlays(item.text_overlays ?? item.textOverlays);
  const viewCount = Number(item.view_count ?? item.viewsCount ?? 0);
  const likeCount = Number(item.like_count ?? item.likesCount ?? 0);
  const hasAudio = Boolean(item.audio?.title || item.audio_track_id);
  const live24h = contentKind === 'story' && isLiveStory(item);

  const startPreview = () => {
    setHovering(true);
    const v = videoRef.current;
    if (v && mediaType === 'video') {
      v.muted = true;
      v.play().catch(() => {});
    }
  };

  const stopPreview = () => {
    setHovering(false);
    const v = videoRef.current;
    if (v && mediaType === 'video') {
      try {
        v.pause();
        v.currentTime = Number(item.trim_start_sec || 0);
      } catch {
        /* ignore */
      }
    }
  };

  return (
    <div
      onMouseEnter={startPreview}
      onMouseLeave={stopPreview}
      className="group relative aspect-[9/16] overflow-hidden rounded-2xl bg-slate-900 shadow-sm ring-1 ring-black/5"
    >
      <button
        type="button"
        onClick={() => onSelect(index)}
        onFocus={startPreview}
        onBlur={stopPreview}
        aria-label={t(
          contentKind === 'story'
            ? 'feed_moments.profile_media.card_aria_story'
            : 'feed_moments.profile_media.card_aria_moment',
          { index: index + 1 }
        )}
        className="relative block h-full w-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
      >
        {mediaType === 'video' && mediaUrl ? (
          <video
            ref={videoRef}
            src={mediaUrl}
            poster={posterUrl || undefined}
            muted
            loop
            playsInline
            preload="metadata"
            style={filterCss !== 'none' ? { filter: filterCss } : undefined}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          (mediaUrl || posterUrl) && (
            <img
              src={mediaUrl || posterUrl}
              alt={item.caption || ''}
              loading="lazy"
              style={filterCss !== 'none' ? { filter: filterCss } : undefined}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          )
        )}

        {/* Text overlays preview */}
        {overlays.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            {overlays.slice(0, 2).map((ov) => (
              <span
                key={ov.id}
                style={{
                  left: `${ov.x * 100}%`,
                  top: `${ov.y * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  color: ov.color || '#ffffff',
                }}
                className="absolute max-w-[88%] truncate rounded bg-black/45 px-1.5 py-0.5 text-[10px] font-bold leading-tight shadow"
              >
                {ov.text}
              </span>
            ))}
          </div>
        )}

        {/* Gradient vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/35"
        />

        {/* Top badges: views + Live 24h / audio / photo */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
            <Eye className="h-3 w-3 text-rose-300" aria-hidden="true" />
            {formatCount(viewCount, activeLocale)}
          </span>

          <div className="flex items-center gap-1">
            {isOwner && item.visibility && item.visibility !== 'public' && (
              <span
                title={item.visibility}
                className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-black/60 px-1.5 text-[10px] font-bold text-white backdrop-blur-sm"
              >
                {item.visibility === 'private'
                  ? '🔒'
                  : item.visibility === 'friends'
                    ? '👫'
                    : '👥'}
              </span>
            )}
            {live24h && (
              <span className="rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                {t('feed_moments.profile_media.live_24h')}
              </span>
            )}
            {hasAudio && (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-amber-300 backdrop-blur-sm">
                <Music2 className="h-3 w-3" aria-hidden="true" />
              </span>
            )}
            {mediaType === 'photo' && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-black/50 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                <ImageIcon className="h-2.5 w-2.5" aria-hidden="true" />
                {t('feed_moments.profile_media.photo_badge')}
              </span>
            )}
          </div>
        </div>

        {/* Center play badge for videos when idle */}
        {mediaType === 'video' && !hovering && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm transition group-hover:scale-110 group-hover:bg-rose-500/90"
          >
            <Play className="ms-0.5 h-4 w-4 fill-current" />
          </span>
        )}

        {/* Bottom caption + likes + time */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 space-y-1">
          {item.caption && (
            <p
              dir="auto"
              className="line-clamp-2 text-xs font-medium leading-snug text-white/95 drop-shadow"
            >
              {item.caption}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 text-[10px] text-white/75">
            <span>
              {item.created_at ? formatTimeAgo(item.created_at, activeLocale) : ''}
            </span>
            {likeCount > 0 && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-rose-200">
                <Heart className="h-3 w-3 fill-rose-400 text-rose-400" />
                {formatCount(likeCount, activeLocale)}
              </span>
            )}
          </div>
        </div>
      </button>

      {isOwner && (
        <button
          type="button"
          data-testid="profile-moment-owner-settings-btn"
          onClick={(e) => {
            e.stopPropagation();
            onManage?.(item);
          }}
          aria-label={activeLocale?.startsWith('ar') ? 'إعدادات الفيديو' : 'Video settings'}
          className="absolute bottom-2.5 end-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/25 backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <MoreVertical className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export default function ProfileStoryVideos({
  profileId,
  userId = null,
  contentKind = 'story',
  isOwner = false,
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();

  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const isRtl = i18n.dir() === 'rtl';

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(null);
  const [manageItem, setManageItem] = useState(null);

  const offsetRef = useRef(0);
  const resolvedUuidRef = useRef(null);

  const resolveTargetUuid = useCallback(async () => {
    if (userId && UUID_RE.test(String(userId))) {
      resolvedUuidRef.current = String(userId);
      return resolvedUuidRef.current;
    }
    if (profileId && UUID_RE.test(String(profileId))) {
      resolvedUuidRef.current = String(profileId);
      return resolvedUuidRef.current;
    }
    if (resolvedUuidRef.current) return resolvedUuidRef.current;
    if (!profileId) return null;

    const { data } = await supabase
      .from('v_user_profile_public')
      .select('id')
      .eq('profile_id', Number(profileId))
      .maybeSingle();
    if (data?.id) {
      resolvedUuidRef.current = data.id;
      return data.id;
    }
    return null;
  }, [profileId, userId]);

  const fetchContentPage = useCallback(
    async (reset = false) => {
      if (!profileId && !userId) return;
      const nextOffset = reset ? 0 : offsetRef.current;
      if (reset) {
        setLoading(true);
        setError(false);
      } else {
        setLoadingMore(true);
      }

      const defaultMember = t('feed_moments.common.famo_member');

      try {
        const targetUuid = await resolveTargetUuid();
        let loadedPosts = null;
        let pageHasMore = false;

        // 1. Try Phase 4.5 RPC `get_profile_content_posts` (UUID first, numeric profileId second)
        const candidateIds = [targetUuid, profileId].filter((v) => v != null);
        for (const candidate of candidateIds) {
          const { data, error: rpcErr } = await supabase.rpc(
            'get_profile_content_posts',
            {
              p_profile_id: candidate,
              p_content_kind: contentKind,
              p_limit: PAGE_SIZE,
              p_offset: nextOffset,
            }
          );
          if (!rpcErr && data != null) {
            const rawRows = extractRows(data);
            const normalized = rawRows
              .map((raw) => {
                const norm = normalizePost(raw);
                if (!norm) return null;
                if (norm.business_page_id || norm.businessPageId || norm.business_page) return null;
                const base = raw.post && typeof raw.post === 'object' ? { ...raw, ...raw.post } : raw;
                return {
                  ...norm,
                  content_kind: base.content_kind ?? contentKind,
                  expires_at: base.expires_at ?? null,
                };
              })
              .filter(Boolean);
            await hydrateMissingPostAudio(normalized);
            loadedPosts = normalized;
            pageHasMore = rawRows.length >= PAGE_SIZE;
            break;
          }
        }

        // 2. Direct `.from('posts').eq('content_kind', contentKind)` fallback
        if (loadedPosts === null && targetUuid) {
          let query = supabase
            .from('posts')
            .select(
              `
              id, user_id, type, content_kind, expires_at, caption, media_url, thumbnail_url,
              duration_seconds, visibility, is_active, is_public, is_pinned, created_at, view_count,
              filter_preset, text_overlays, trim_start_sec, trim_end_sec,
              audio_track_id, audio_volume, original_audio, repost_of, hashtags
            `
            )
            .eq('user_id', targetUuid)
            .is('business_page_id', null)
            .eq('content_kind', contentKind)
            .eq('is_active', true)
            .not('media_url', 'is', null);

          if (!isOwner) {
            query = query.eq('is_public', true).eq('visibility', 'public');
          }

          const { data: rows, error: queryErr } = await query
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(nextOffset, nextOffset + PAGE_SIZE - 1);

          if (queryErr) throw queryErr;

          const withIdentity = await attachPublicIdentity(supabase, rows || []);
          const counts = await loadPostEngagement(
            supabase,
            withIdentity.map((r) => r.id),
            user?.id
          );
          const merged = mergePostEngagement(
            withIdentity.map((r) => ({
              ...r,
              user_name: r.profiles?.name || defaultMember,
              user_avatar: r.profiles?.avatar_url || null,
              user_profile_id: r.profiles?.profile_id ?? null,
              identity: r.profiles || null,
            })),
            counts
          );
          loadedPosts = merged
            .map((r) => {
              const norm = normalizePost(r);
              return norm
                ? {
                    ...norm,
                    content_kind: r.content_kind ?? contentKind,
                    expires_at: r.expires_at ?? null,
                  }
                : null;
            })
            .filter(Boolean);
          await hydrateMissingPostAudio(loadedPosts);
          pageHasMore = (rows || []).length >= PAGE_SIZE;
        }

        const finalPosts = loadedPosts || [];
        setItems((prev) => {
          if (reset) return finalPosts;
          const seen = new Set(prev.map((p) => String(p.id)));
          return [
            ...prev,
            ...finalPosts.filter((p) => !seen.has(String(p.id))),
          ];
        });
        offsetRef.current = nextOffset + finalPosts.length;
        setHasMore(pageHasMore);
        setError(false);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [profileId, userId, t, resolveTargetUuid, contentKind, isOwner, user?.id]
  );

  useEffect(() => {
    resolvedUuidRef.current = null;
    offsetRef.current = 0;
    setViewerIndex(null);
    void fetchContentPage(true);
  }, [profileId, userId, contentKind, fetchContentPage]);

  useEffect(() => {
    const onPostDeleted = (event) => {
      const deletedId = event?.detail?.postId;
      if (deletedId == null) return;
      setItems((prev) => prev.filter((p) => String(p.id) !== String(deletedId)));
    };
    const onPostUpdated = (event) => {
      const detail = event?.detail;
      if (!detail || detail.postId == null) return;
      const { postId, ...patch } = detail;
      setItems((prev) =>
        prev.map((p) => (String(p.id) === String(postId) ? { ...p, ...patch } : p))
      );
    };
    window.addEventListener('famo-post-deleted', onPostDeleted);
    window.addEventListener('famo-post-updated', onPostUpdated);
    return () => {
      window.removeEventListener('famo-post-deleted', onPostDeleted);
      window.removeEventListener('famo-post-updated', onPostUpdated);
    };
  }, []);

  const handleCreate = () => {
    navigate(
      contentKind === 'story' ? '/create-moment?mode=story' : '/create-moment'
    );
  };

  const recordStoryView = async (postId) => {
    if (!user?.id || !postId) return;
    try {
      const { data, error: viewErr } = await supabase.rpc(
        'increment_post_view_with_cooldown',
        {
          p_post_id: postId,
          p_user_id: user.id,
        }
      );
      if (!viewErr && data?.success) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === postId
              ? { ...item, view_count: nextViewCount(item.view_count, data) }
              : item
          )
        );
      }
    } catch {
      /* ignore */
    }
  };

  const isStoryMode = contentKind === 'story';

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-4">
      {/* Section Header + Owner CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-pink-500 text-white shadow-sm"
          >
            {isStoryMode ? (
              <Sparkles className="h-4 w-4" />
            ) : (
              <Clapperboard className="h-4 w-4" />
            )}
          </span>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
              {isStoryMode
                ? t('feed_moments.profile_media.stories_title')
                : t('feed_moments.profile_media.moments_title')}
            </h2>
            <p className="text-xs text-slate-500">
              {isStoryMode
                ? t('feed_moments.profile_media.stories_subtitle')
                : t('feed_moments.profile_media.moments_subtitle')}
            </p>
          </div>
        </div>

        {isOwner && (
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 sm:text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {isStoryMode
              ? t('feed_moments.profile_media.create_story')
              : t('feed_moments.profile_media.create_moment')}
          </button>
        )}
      </div>

      {/* Grid / Loading / Error / Empty */}
      {loading ? (
        <div className="py-12 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-rose-500" />
        </div>
      ) : error && items.length === 0 ? (
        <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-6 text-center">
          <p className="text-sm font-medium text-slate-700">
            {t('feed_moments.profile_media.error_loading')}
          </p>
          <button
            type="button"
            onClick={() => fetchContentPage(true)}
            className="mt-3 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white hover:bg-rose-600"
          >
            {t('feed_moments.profile_media.retry')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <FamoEmptyState
          title={
            isStoryMode
              ? isOwner
                ? t('feed_moments.profile_media.empty_stories_owner_title')
                : t('feed_moments.profile_media.empty_stories_visitor_title')
              : isOwner
                ? t('feed_moments.profile_media.empty_moments_owner_title')
                : t('feed_moments.profile_media.empty_moments_visitor_title')
          }
        >
          <p>
            {isStoryMode
              ? isOwner
                ? t('feed_moments.profile_media.empty_stories_owner_desc')
                : t('feed_moments.profile_media.empty_stories_visitor_desc')
              : isOwner
                ? t('feed_moments.profile_media.empty_moments_owner_desc')
                : t('feed_moments.profile_media.empty_moments_visitor_desc')}
          </p>
          {isOwner && (
            <button
              type="button"
              onClick={handleCreate}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {isStoryMode
                ? t('feed_moments.profile_media.create_story')
                : t('feed_moments.profile_media.create_moment')}
            </button>
          )}
        </FamoEmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {items.map((item, idx) => (
              <GridMediaCard
                key={item.id}
                item={item}
                index={idx}
                contentKind={contentKind}
                isOwner={isOwner}
                activeLocale={activeLocale}
                onSelect={(selectedIdx) => setViewerIndex(selectedIdx)}
                onManage={(target) => setManageItem(target)}
              />
            ))}
          </div>

          {hasMore && (
            <button
              type="button"
              onClick={() => fetchContentPage(false)}
              disabled={loadingMore}
              className="w-full rounded-xl py-3 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
            >
              {loadingMore ? (
                <Loader2 className="mx-auto h-5 w-5 animate-spin" />
              ) : (
                t('feed_moments.profile_media.load_more')
              )}
            </button>
          )}
        </>
      )}

      {/* Full-Screen Viewer */}
      {isStoryMode ? (
        <MediaViewer
          items={items.map((story) => ({
            url: story.media_url ?? story.mediaUrl,
            type:
              story.type === 'photo' || story.type === 'image'
                ? 'photo'
                : 'video',
            title: story.caption || story.author?.name || story.user_name,
            poster: story.thumbnail_url ?? story.thumbnailUrl,
            creator: {
              id: story.author?.id || story.user_id,
              name:
                story.author?.name ||
                story.user_name ||
                t('feed_moments.common.famo_member'),
              avatar_url: story.author?.avatarUrl || story.user_avatar,
              profile_id: story.author?.profileId ?? story.user_profile_id,
            },
            onPlay: () => recordStoryView(story.id),
          }))}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      ) : (
        <ReelsFeed
          open={viewerIndex !== null}
          initialPostId={viewerIndex !== null ? items[viewerIndex]?.id : null}
          initialPosts={items}
          momentsOnly
          disablePagination
          onClose={() => setViewerIndex(null)}
        />
      )}

      <PostOwnerManageDialog
        open={Boolean(manageItem)}
        onOpenChange={(next) => {
          if (!next) setManageItem(null);
        }}
        post={manageItem}
        onUpdated={(patched) => {
          if (!patched?.id) return;
          setItems((prev) =>
            prev.map((p) => (String(p.id) === String(patched.id) ? { ...p, ...patched } : p))
          );
          setManageItem(patched);
        }}
        onDeleted={(deletedId) => {
          setItems((prev) => prev.filter((p) => String(p.id) !== String(deletedId)));
          setManageItem(null);
        }}
      />
    </div>
  );
}
