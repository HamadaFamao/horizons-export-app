import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  ExternalLink,
  Flag,
  Gift,
  Heart,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Share2,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { attachPublicIdentity } from '@/lib/publicIdentity';
import { loadPostEngagement, mergePostEngagement } from '@/lib/postEngagement';
import {
  insertCommentEmoji,
  insertCommentMention,
  sendPostComment,
} from '@/lib/commentMentions';
import {
  formatCount,
  getComments,
  getFeed,
  getPostById,
  hashtagSearchPath,
  hydrateMissingPostAudio,
  normalizePost,
  recordShare,
  safeMediaUrl,
  toggleFollow,
  toggleLike,
  toggleSave,
  tokenizeCaption,
} from '@/lib/postsService';
import { loadHomeMoments, recordFeedImpressions } from '@/lib/homeApi';
import { createSessionSeed } from '@/lib/homeExperience';
import VideoPostPlayer from '@/components/posts/VideoPostPlayer';
import PostAudioBadge from '@/components/posts/PostAudioBadge';
import CommentEmojiPopover, { QUICK_BAR_EMOJIS } from '@/components/posts/CommentEmojiPopover';
import ReportPostDialog from '@/components/posts/ReportPostDialog';
import { stopAllPostPlayback } from '@/components/posts/postPlayback';
import ContentShareDialog from '@/components/ContentShareDialog';
import FriendsPicker from '@/components/FriendsPicker';
import PostCaption from '@/components/PostCaption';
import PostGiftPanel from '@/components/PostGiftPanel';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';

const MOMENTS_PAGE_SIZE = 12;

function orderWithInitialFirst(list, initialPostId) {
  if (!Array.isArray(list) || list.length === 0) return [];
  if (initialPostId == null) return list;
  const idx = list.findIndex((item) => String(item.id) === String(initialPostId));
  if (idx <= 0) return list;
  return [...list.slice(idx), ...list.slice(0, idx)];
}

async function fetchPublicMomentsFallback(offset, limit, userId, momentsOnly, defaultMember) {
  let query = supabase
    .from('posts')
    .select(
      `
      id, user_id, type, content_kind, expires_at, caption, media_url, thumbnail_url, duration_seconds, visibility,
      is_active, is_public, is_pinned, created_at, view_count,
      filter_preset, text_overlays, trim_start_sec, trim_end_sec,
      audio_track_id, audio_volume, original_audio, repost_of, hashtags
    `
    )
    .eq('is_public', true)
    .eq('is_active', true)
    .eq('visibility', 'public')
    .eq('type', 'video')
    .not('media_url', 'is', null);

  if (momentsOnly) {
    query = query.eq('content_kind', 'moment');
  } else {
    query = query.or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  }

  const { data: rows, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  const withIdentity = await attachPublicIdentity(supabase, rows || []);
  const counts = await loadPostEngagement(
    supabase,
    withIdentity.map((r) => r.id),
    userId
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
  const normalized = merged.map((r) => normalizePost(r)).filter(Boolean);
  await hydrateMissingPostAudio(normalized);
  return {
    posts: normalized,
    hasMore: (rows || []).length >= limit,
  };
}

function MomentCaption({ text }) {
  const [expanded, setExpanded] = useState(false);
  const { t } = useTranslation();
  if (!text) return null;
  const tokens = tokenizeCaption(text);
  const isLong = text.length > 120;

  return (
    <div className="pointer-events-auto text-sm leading-snug text-white drop-shadow">
      <p className={cn(!expanded && isLong && 'line-clamp-2')} dir="auto">
        {tokens.map((tok, idx) =>
          tok.type === 'hashtag' ? (
            <Link
              key={idx}
              to={hashtagSearchPath(tok.value)}
              onClick={(e) => e.stopPropagation()}
              className="font-semibold text-rose-300 hover:underline"
            >
              {tok.value}
            </Link>
          ) : (
            <React.Fragment key={idx}>{tok.value}</React.Fragment>
          )
        )}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="mt-0.5 text-xs font-semibold text-white/80 hover:text-white"
        >
          {expanded ? t('feed_moments.moments.less') : t('feed_moments.moments.more')}
        </button>
      )}
    </div>
  );
}

function MomentSlideBase({
  post,
  index,
  active,
  mounted,
  preload,
  momentsOnly = false,
  currentUserId,
  language,
  onLike,
  onSave,
  onFollow,
  onOpenComments,
  onOpenGift,
  onOpenShare,
  onOpenReport,
  onOpenCopyright,
  onNavigateProfile,
  onBeforeClose,
}) {
  const { t } = useTranslation();
  const poster = safeMediaUrl(post.thumbnailUrl ?? post.thumbnail_url);
  const isMomentSlide = momentsOnly || (post.contentKind ?? post.content_kind) === 'moment';
  const authorName =
    post.author?.name || post.user_name || t('feed_moments.common.famo_member');
  const authorAvatar = post.author?.avatarUrl || post.user_avatar || '/default-avatar.svg';
  const authorProfileId = post.author?.profileId ?? post.user_profile_id;
  const authorId = post.author?.id || post.user_id;
  const isSelf = Boolean(currentUserId && authorId && String(currentUserId) === String(authorId));
  const liked = Boolean(post.viewerLiked ?? post.is_liked);
  const saved = Boolean(post.viewerSaved ?? post.is_saved);
  const following = Boolean(post.viewerFollowing);
  const likesCount = Number(post.likesCount ?? post.like_count ?? 0);
  const commentsCount = Number(post.commentsCount ?? post.comment_count ?? 0);
  const savesCount = Number(post.savesCount ?? post.save_count ?? 0);

  return (
    <section
      data-reel-index={index}
      className="relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden bg-black"
      aria-roledescription="slide"
      aria-label={t('feed_moments.moments.slide_aria', { name: authorName })}
    >
      <div
        className={cn(
          'relative mx-auto h-full w-full overflow-hidden bg-black',
          isMomentSlide ? 'max-w-[calc(100dvh*9/16)] shadow-2xl' : 'max-w-5xl'
        )}
      >
        {mounted ? (
          <VideoPostPlayer
            post={post}
            active={active}
            variant="reel"
            fit={isMomentSlide ? 'cover' : undefined}
            preload={preload}
            onBeforeNavigate={onBeforeClose}
          />
        ) : (
          poster && (
            <img
              src={poster}
              alt=""
              aria-hidden="true"
              className={cn(
                'h-full w-full opacity-60',
                isMomentSlide ? 'object-cover' : 'object-contain'
              )}
              loading="lazy"
            />
          )
        )}

        {/* Bottom author + caption + licensed audio badge (safely elevated above seek bar & mobile footer) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 space-y-2 bg-gradient-to-t from-black/90 via-black/45 to-transparent pb-[max(2.85rem,calc(2rem+env(safe-area-inset-bottom)))] pe-[4.75rem] ps-4 pt-20">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (authorProfileId) {
                onNavigateProfile(authorProfileId);
              }
            }}
            className="flex min-w-0 items-center gap-2.5 rounded-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <img
              src={authorAvatar}
              alt={authorName}
              className="h-10 w-10 shrink-0 rounded-full border border-white/40 bg-gray-800 object-cover"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                  e.currentTarget.src = '/default-avatar.svg';
                }
              }}
            />
            <span className="truncate text-sm font-bold text-white drop-shadow" dir="auto">
              {authorName}
            </span>
          </button>

          {!isSelf && authorId && (
            <button
              type="button"
              onClick={() => onFollow(post)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                following
                  ? 'border border-white/40 bg-white/15 text-white'
                  : 'bg-rose-500 text-white hover:bg-rose-600'
              )}
            >
              {following ? (
                <>
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('feed_moments.moments.following_btn')}
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('feed_moments.moments.follow_btn')}
                </>
              )}
            </button>
          )}
        </div>

        <MomentCaption text={post.caption} />

        {post.audio && (
          <div className="pointer-events-auto">
            <PostAudioBadge
              audio={post.audio}
              tone="dark"
              onReportCopyright={() => onOpenCopyright(post)}
              className="max-w-[92%]"
            />
          </div>
        )}
      </div>

      {/* Right-side vertical engagement rail (elevated above seek bar & mobile footer) */}
      <div className="absolute bottom-[max(3rem,calc(2.15rem+env(safe-area-inset-bottom)))] end-2.5 z-10 flex flex-col items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onLike(post)}
          aria-label={
            liked ? t('feed_moments.moments.unlike') : t('feed_moments.moments.like')
          }
          aria-pressed={liked}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            <Heart
              className={cn('h-6 w-6', liked && 'fill-rose-500 text-rose-500')}
              aria-hidden="true"
            />
          </span>
          <span className="text-xs font-semibold drop-shadow">
            {formatCount(likesCount, language)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenComments(post)}
          aria-label={t('feed_moments.moments.comments')}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            <MessageCircle className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold drop-shadow">
            {formatCount(commentsCount, language)}
          </span>
        </button>

        {!isSelf && (
          <button
            type="button"
            onClick={() => onOpenGift(post)}
            aria-label={t('feed_moments.moments.gift_aria')}
            className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
              <Gift className="h-6 w-6 text-amber-300" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold drop-shadow">
              {t('feed_moments.moments.gift_short')}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSave(post)}
          aria-label={
            saved ? t('feed_moments.moments.unsave') : t('feed_moments.moments.save')
          }
          aria-pressed={saved}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            <Bookmark
              className={cn('h-6 w-6', saved && 'fill-amber-400 text-amber-400')}
              aria-hidden="true"
            />
          </span>
          {savesCount > 0 && (
            <span className="text-xs font-semibold drop-shadow">
              {formatCount(savesCount, language)}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onOpenShare(post)}
          aria-label={t('feed_moments.moments.share')}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            <Share2 className="h-6 w-6" aria-hidden="true" />
          </span>
        </button>

        {!isSelf && (
          <button
            type="button"
            onClick={() => onOpenReport(post)}
            aria-label={t('feed_moments.moments.report_aria')}
            className="flex flex-col items-center gap-1 text-white/80 hover:text-white focus-visible:outline-none"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm">
              <Flag className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>
      </div>
    </section>
  );
}

const MomentSlide = memo(MomentSlideBase);

/**
 * Full-screen vertical snap Moments viewer.
 * Supports opening directly on `initialPostId` from HomeMomentsShelf or Profile tabs.
 */
export default function ReelsFeed({
  open = true,
  onClose,
  initialPosts = null,
  initialPostId = null,
  momentsOnly = true,
  seed = null,
  feedKind = 'foryou',
  disablePagination = false,
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();

  const isRtl = i18n.dir() === 'rtl';
  const [scroller, setScroller] = useState(null);
  const [posts, setPosts] = useState(() =>
    Array.isArray(initialPosts) ? orderWithInitialFirst(initialPosts, initialPostId) : []
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(!disablePagination);
  const [error, setError] = useState(false);
  const [viewerSeed, setViewerSeed] = useState(() => seed || createSessionSeed());

  // Interactive dialogs for active Moment
  const [commentPost, setCommentPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState(null); // { id, authorName }
  const [mentionOpen, setMentionOpen] = useState(false);
  const [commentSending, setCommentSending] = useState(false);
  const commentInputRef = useRef(null);
  const [vvBox, setVvBox] = useState(null);
  const [giftPost, setGiftPost] = useState(null);
  const [sharePost, setSharePost] = useState(null);
  const [reportTarget, setReportTarget] = useState(null); // { post, audioMode }

  useEffect(() => {
    if (!commentPost || typeof window === 'undefined' || !window.visualViewport) {
      setVvBox(null);
      return undefined;
    }
    const vv = window.visualViewport;
    const syncViewport = () => {
      setVvBox({
        top: Math.max(0, Math.round(vv.offsetTop || 0)),
        height: Math.max(220, Math.round(vv.height || window.innerHeight)),
      });
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, [commentPost]);

  const offsetRef = useRef(0);
  const busyRef = useRef(false);

  useEffect(() => {
    if (seed) setViewerSeed(seed);
  }, [seed]);

  const loadMomentsPage = useCallback(
    async ({ reset = false, overrideSeed = null, anchorPostId = null, seedItems = null } = {}) => {
      if (busyRef.current && !reset) return;
      busyRef.current = true;
      const effectiveSeed = overrideSeed || viewerSeed;
      const defaultMember = t('feed_moments.common.famo_member');

      const baseSeedList =
        reset && Array.isArray(seedItems) && seedItems.length > 0
          ? orderWithInitialFirst(seedItems, anchorPostId)
          : [];

      if (reset) {
        if (baseSeedList.length > 0) {
          setPosts(baseSeedList);
          setLoading(false);
        } else {
          setLoading(true);
        }
        setError(false);
      } else {
        setLoadingMore(true);
      }

      const nextOffset = reset ? 0 : offsetRef.current;

      try {
        let anchorItem = null;
        if (
          reset &&
          anchorPostId != null &&
          !baseSeedList.some((p) => String(p.id) === String(anchorPostId))
        ) {
          const single = await getPostById(anchorPostId);
          if (single.success && single.post) {
            anchorItem = single.post;
          }
        }

        if (disablePagination && reset && (baseSeedList.length > 0 || anchorItem)) {
          const combined = anchorItem ? [anchorItem, ...baseSeedList] : baseSeedList;
          setPosts(combined);
          setHasMore(false);
          setError(false);
          return;
        }

        let fetched = null;
        if (momentsOnly) {
          const res = await loadHomeMoments({
            userId: user?.id,
            kind: feedKind,
            limit: MOMENTS_PAGE_SIZE,
            offset: nextOffset,
            seed: effectiveSeed,
            language: i18n.resolvedLanguage || i18n.language || 'en',
          });
          fetched = {
            posts: res.posts || [],
            rawCount: (res.posts || []).length,
            hasMore: Boolean(res.hasMore),
          };
          if (reset && fetched.posts.length === 0 && baseSeedList.length === 0 && !anchorItem) {
            fetched = await fetchPublicMomentsFallback(
              nextOffset,
              MOMENTS_PAGE_SIZE,
              user?.id,
              true,
              defaultMember
            );
          }
        } else {
          if (user?.id) {
            const res = await getFeed({
              kind: 'video',
              limit: MOMENTS_PAGE_SIZE,
              offset: nextOffset,
            });
            if (res.success) {
              fetched = {
                posts: res.posts,
                rawCount: res.rawCount,
                hasMore: Boolean(res.hasMore ?? res.rawCount >= MOMENTS_PAGE_SIZE),
              };
            }
          }
          if (!fetched) {
            fetched = await fetchPublicMomentsFallback(
              nextOffset,
              MOMENTS_PAGE_SIZE,
              user?.id,
              false,
              defaultMember
            );
          }
        }

        setPosts((prev) => {
          const starting = reset
            ? anchorItem
              ? [anchorItem, ...baseSeedList]
              : baseSeedList
            : prev;
          const seen = new Set(starting.map((p) => String(p.id)));
          const additions = (fetched?.posts || []).filter((p) => !seen.has(String(p.id)));
          const merged = [...starting, ...additions];
          return reset && anchorPostId != null
            ? orderWithInitialFirst(merged, anchorPostId)
            : merged;
        });

        offsetRef.current = nextOffset + (fetched?.rawCount ?? fetched?.posts?.length ?? 0);
        setHasMore(disablePagination ? false : Boolean(fetched?.hasMore));
        setError(false);
      } catch {
        if (baseSeedList.length === 0) setError(true);
      } finally {
        busyRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [
      viewerSeed,
      t,
      disablePagination,
      momentsOnly,
      user?.id,
      feedKind,
      i18n.resolvedLanguage,
      i18n.language,
    ]
  );

  useEffect(() => {
    if (!open) {
      stopAllPostPlayback();
      return undefined;
    }
    offsetRef.current = 0;
    setActiveIndex(0);
    if (scroller) {
      scroller.scrollTo({ top: 0, behavior: 'auto' });
    }
    void loadMomentsPage({
      reset: true,
      anchorPostId: initialPostId,
      seedItems: initialPosts,
    });
    return () => {
      stopAllPostPlayback();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPostId]);

  // Record impression when user watches a Moment slide for >= 1.2s
  useEffect(() => {
    const activePost = posts[activeIndex];
    if (!open || !activePost?.id) return undefined;
    const timer = setTimeout(() => {
      void recordFeedImpressions([activePost.id]);
    }, 1200);
    return () => clearTimeout(timer);
  }, [open, activeIndex, posts]);

  // Lock body scroll when open as overlay
  useEffect(() => {
    if (!open || !onClose) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  // Escape closes Moments when no sub-dialog is open
  useEffect(() => {
    if (!open || !onClose) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !commentPost && !giftPost && !sharePost && !reportTarget) {
        stopAllPostPlayback();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, commentPost, giftPost, sharePost, reportTarget]);

  // Track which Moment slide is visible (>= 55%)
  useEffect(() => {
    if (!open || !scroller || typeof IntersectionObserver === 'undefined') return undefined;
    const ratios = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          ratios.set(
            Number(entry.target.getAttribute('data-reel-index')),
            entry.isIntersecting ? entry.intersectionRatio : 0
          );
        });
        let best = -1;
        let bestRatio = 0.55;
        ratios.forEach((ratio, idx) => {
          if (ratio > bestRatio) {
            best = idx;
            bestRatio = ratio;
          }
        });
        if (best >= 0) setActiveIndex(best);
      },
      { root: scroller, threshold: [0, 0.25, 0.55, 0.75, 1] }
    );
    scroller.querySelectorAll('[data-reel-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [open, scroller, posts.length]);

  // Infinite scroll when 3 slides from the end
  useEffect(() => {
    if (
      open &&
      hasMore &&
      !disablePagination &&
      !loading &&
      !loadingMore &&
      posts.length > 0 &&
      activeIndex >= posts.length - 3
    ) {
      void loadMomentsPage({ reset: false });
    }
  }, [
    open,
    activeIndex,
    posts.length,
    hasMore,
    disablePagination,
    loading,
    loadingMore,
    loadMomentsPage,
  ]);

  const patchPost = useCallback((postId, updater) => {
    setPosts((prev) =>
      prev.map((item) => (String(item.id) === String(postId) ? updater(item) : item))
    );
  }, []);

  const requireSignedIn = useCallback(() => {
    if (user?.id) return true;
    stopAllPostPlayback();
    onClose?.();
    navigate('/auth');
    return false;
  }, [user?.id, onClose, navigate]);

  const handleCreateMoment = useCallback(() => {
    stopAllPostPlayback();
    onClose?.();
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    navigate(momentsOnly ? '/create-moment' : '/new-post');
  }, [user?.id, onClose, navigate, momentsOnly]);

  const handleRefreshMoments = useCallback(() => {
    const freshSeed = createSessionSeed();
    setViewerSeed(freshSeed);
    offsetRef.current = 0;
    setActiveIndex(0);
    if (scroller) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }
    void loadMomentsPage({ reset: true, overrideSeed: freshSeed });
  }, [scroller, loadMomentsPage]);

  const handleNavigateProfile = useCallback(
    (profileId) => {
      stopAllPostPlayback();
      onClose?.();
      navigate(`/user/${profileId}`);
    },
    [onClose, navigate]
  );

  const handleLike = useCallback(
    async (post) => {
      if (!requireSignedIn()) return;
      const wasLiked = Boolean(post.viewerLiked ?? post.is_liked);
      const prevCount = Number(post.likesCount ?? post.like_count ?? 0);
      const nextCount = Math.max(0, prevCount + (wasLiked ? -1 : 1));
      patchPost(post.id, (p) => ({
        ...p,
        viewerLiked: !wasLiked,
        is_liked: !wasLiked,
        likesCount: nextCount,
        like_count: nextCount,
      }));
      const res = await toggleLike(post.id);
      if (res.success) {
        const resolvedLiked = typeof res.liked === 'boolean' ? res.liked : !wasLiked;
        const resolvedCount = res.likesCount == null ? nextCount : res.likesCount;
        patchPost(post.id, (p) => ({
          ...p,
          viewerLiked: resolvedLiked,
          is_liked: resolvedLiked,
          likesCount: resolvedCount,
          like_count: resolvedCount,
        }));
      } else {
        patchPost(post.id, (p) => ({
          ...p,
          viewerLiked: wasLiked,
          is_liked: wasLiked,
          likesCount: prevCount,
          like_count: prevCount,
        }));
      }
    },
    [patchPost, requireSignedIn]
  );

  const handleSave = useCallback(
    async (post) => {
      if (!requireSignedIn()) return;
      const wasSaved = Boolean(post.viewerSaved ?? post.is_saved);
      const prevCount = Number(post.savesCount ?? post.save_count ?? 0);
      const nextCount = Math.max(0, prevCount + (wasSaved ? -1 : 1));
      patchPost(post.id, (p) => ({
        ...p,
        viewerSaved: !wasSaved,
        is_saved: !wasSaved,
        savesCount: nextCount,
        save_count: nextCount,
      }));
      const res = await toggleSave(post.id);
      if (res.success) {
        const resolvedSaved = typeof res.saved === 'boolean' ? res.saved : !wasSaved;
        const resolvedCount = res.savesCount == null ? nextCount : res.savesCount;
        patchPost(post.id, (p) => ({
          ...p,
          viewerSaved: resolvedSaved,
          is_saved: resolvedSaved,
          savesCount: resolvedCount,
          save_count: resolvedCount,
        }));
      } else {
        patchPost(post.id, (p) => ({
          ...p,
          viewerSaved: wasSaved,
          is_saved: wasSaved,
          savesCount: prevCount,
          save_count: prevCount,
        }));
      }
    },
    [patchPost, requireSignedIn]
  );

  const handleFollow = useCallback(
    async (post) => {
      if (!requireSignedIn()) return;
      const authorId = post.author?.id || post.user_id;
      if (!authorId) return;
      const wasFollowing = Boolean(post.viewerFollowing);
      setPosts((prev) =>
        prev.map((p) =>
          String(p.author?.id || p.user_id) === String(authorId)
            ? { ...p, viewerFollowing: !wasFollowing }
            : p
        )
      );
      const res = await toggleFollow(authorId);
      if (!res.success) {
        setPosts((prev) =>
          prev.map((p) =>
            String(p.author?.id || p.user_id) === String(authorId)
              ? { ...p, viewerFollowing: wasFollowing }
              : p
          )
        );
      }
    },
    [requireSignedIn]
  );

  const handleOpenComments = useCallback(async (post) => {
    setCommentPost(post);
    setComments([]);
    setCommentDraft('');
    setReplyTarget(null);
    setMentionOpen(false);
    setCommentsLoading(true);
    const res = await getComments(post.id, { limit: 50 });
    setComments(res.comments || []);
    setCommentsLoading(false);
  }, []);

  const handleSendComment = async (event) => {
    event?.preventDefault();
    if (!commentPost || !commentDraft.trim() || commentSending) return;
    if (!requireSignedIn()) return;
    setCommentSending(true);
    try {
      await sendPostComment(supabase, {
        postId: commentPost.id,
        content: commentDraft.trim(),
        parentId: replyTarget?.id || null,
      });
      setCommentDraft('');
      setReplyTarget(null);
      setMentionOpen(false);
      patchPost(commentPost.id, (p) => ({
        ...p,
        commentsCount: Number(p.commentsCount ?? p.comment_count ?? 0) + 1,
        comment_count: Number(p.commentsCount ?? p.comment_count ?? 0) + 1,
      }));
      const refreshed = await getComments(commentPost.id, { limit: 50 });
      setComments(refreshed.comments || []);
    } catch (err) {
      toast({
        title: t('feed_moments.moments.comment_error_title'),
        description: err?.message || t('feed_moments.moments.comment_error_desc'),
        variant: 'destructive',
      });
    } finally {
      setCommentSending(false);
    }
  };

  const handleSelectReelMention = (person) => {
    const input = commentInputRef.current;
    try {
      const next = insertCommentMention(
        commentDraft,
        person,
        input?.selectionStart ?? commentDraft.length,
        input?.selectionEnd ?? commentDraft.length
      );
      setCommentDraft(next.text);
      setMentionOpen(false);
      requestAnimationFrame(() => {
        input?.focus({ preventScroll: true });
        input?.setSelectionRange(next.cursor, next.cursor);
      });
    } catch {
      toast({
        title: t('feed_moments.post_card.friend_unavailable'),
        variant: 'destructive',
      });
    }
  };

  const handleSelectReelEmoji = (emoji) => {
    const input = commentInputRef.current;
    const next = insertCommentEmoji(
      commentDraft,
      emoji,
      input?.selectionStart ?? commentDraft.length,
      input?.selectionEnd ?? commentDraft.length
    );
    setCommentDraft(next.text);
    requestAnimationFrame(() => {
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const handleStartReelVideoComment = () => {
    if (!commentPost) return;
    if (!requireSignedIn()) return;
    const target = commentPost;
    setCommentPost(null);
    stopAllPostPlayback();
    onClose?.();
    navigate(`/create-moment?commentOnPost=${encodeURIComponent(target.id)}`, {
      state: { sourceVideoPost: target },
    });
  };

  const handleStartReelVideoReply = (commentItem, parentCommentId = null) => {
    if (!commentPost) return;
    const postOwnerId = commentPost.author?.id || commentPost.user_id;
    if (!user?.id || !postOwnerId || String(user.id) !== String(postOwnerId)) return;
    const targetPostId = commentPost.id;
    setCommentPost(null);
    stopAllPostPlayback();
    onClose?.();
    navigate(
      `/create-moment?replyPost=${encodeURIComponent(targetPostId)}&replyComment=${encodeURIComponent(commentItem.id)}`,
      {
        state: {
          replyToComment: {
            postId: targetPostId,
            commentId: String(commentItem.id),
            parentId: Number(parentCommentId || commentItem.id),
            authorName: commentItem.author?.name || t('feed_moments.common.famo_member'),
            authorAvatar: commentItem.author?.avatarUrl || commentItem.author?.avatar_url || '',
            commentText: commentItem.content || '',
          },
        },
      }
    );
  };

  const handleOpenGift = useCallback(
    (post) => {
      if (!requireSignedIn()) return;
      setGiftPost(post);
    },
    [requireSignedIn]
  );

  const handleOpenShare = useCallback((post) => {
    setSharePost(post);
    void recordShare(post.id, 'sheet');
  }, []);

  const handleOpenReport = useCallback(
    (post) => {
      if (!requireSignedIn()) return;
      setReportTarget({ post, audioMode: false });
    },
    [requireSignedIn]
  );

  const handleOpenCopyright = useCallback(
    (post) => {
      if (!requireSignedIn()) return;
      setReportTarget({ post, audioMode: true });
    },
    [requireSignedIn]
  );

  const scrollBySlide = useCallback(
    (direction) => {
      if (!scroller) return;
      scroller.scrollBy({ top: direction * scroller.clientHeight, behavior: 'smooth' });
    },
    [scroller]
  );

  const handleKeyDown = (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowDown' || event.key === 'PageDown') {
      event.preventDefault();
      scrollBySlide(1);
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      event.preventDefault();
      scrollBySlide(-1);
    }
  };

  const handleClose = () => {
    stopAllPostPlayback();
    onClose?.();
  };

  if (!open) return null;

  const anyModalOpen = Boolean(commentPost || giftPost || sharePost || reportTarget);
  const commentPostAuthorId = commentPost?.author?.id || commentPost?.user_id || null;
  const isCommentPostOwner = Boolean(
    user?.id && commentPostAuthorId && String(user.id) === String(commentPostAuthorId)
  );

  const reelContent = (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={cn(
        'bg-black text-white',
        onClose
          ? 'fixed inset-0 z-[70] flex flex-col'
          : 'relative h-[calc(100dvh-8rem)] w-full md:h-[calc(100dvh-4rem)]'
      )}
      role="region"
      aria-label={t('feed_moments.moments.aria_region')}
    >
      {/* Top header bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 to-transparent px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/45 px-3.5 py-1.5 text-sm font-bold text-white backdrop-blur-sm">
          <Clapperboard className="h-4 w-4 text-rose-400" aria-hidden="true" />
          <span>
            {momentsOnly
              ? t('feed_moments.moments.title')
              : t('feed_moments.moments.videos_title', 'Videos')}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleCreateMoment}
            aria-label={
              momentsOnly
                ? t('feed_moments.moments.create_aria')
                : t('feed_moments.moments.new_post_btn', 'New post')
            }
            className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-rose-500 to-pink-500 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {momentsOnly
                ? t('feed_moments.moments.create_btn')
                : t('feed_moments.moments.new_post_btn', 'New post')}
            </span>
          </button>

          {!disablePagination && (
            <button
              type="button"
              onClick={handleRefreshMoments}
              disabled={loading}
              aria-label={t('feed_moments.moments.refresh_aria')}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('feed_moments.moments.close_aria')}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Main vertical snap scroller */}
      {loading && posts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-white/80">
          <Loader2 className="h-8 w-8 animate-spin text-rose-400" aria-hidden="true" />
          <p className="text-sm">{t('feed_moments.moments.loading')}</p>
        </div>
      ) : error && posts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
          <p className="text-sm">{t('feed_moments.moments.error')}</p>
          <button
            type="button"
            onClick={handleRefreshMoments}
            className="rounded-full bg-rose-500 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-600"
          >
            {t('feed_moments.moments.retry')}
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
          <Clapperboard className="h-10 w-10 text-white/50" aria-hidden="true" />
          <p className="text-base font-semibold">{t('feed_moments.moments.empty')}</p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCreateMoment}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-500 to-pink-500 px-5 py-2 text-sm font-bold text-white shadow-sm hover:opacity-95"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {momentsOnly
                ? t('feed_moments.moments.create_btn')
                : t('feed_moments.moments.new_post_btn', 'New post')}
            </button>
            {onClose && (
              <button
                type="button"
                onClick={handleClose}
                className="rounded-full bg-white/15 px-5 py-2 text-sm font-semibold text-white hover:bg-white/25"
              >
                {t('feed_moments.moments.back_to_feed')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="relative h-full w-full flex-1 overflow-hidden">
          <div
            ref={setScroller}
            className="h-full w-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            tabIndex={0}
            role="feed"
            aria-label={t('feed_moments.moments.aria_feed')}
            aria-busy={loadingMore}
            onKeyDown={handleKeyDown}
          >
            {posts.map((post, index) => (
              <MomentSlide
                key={post.id}
                post={post}
                index={index}
                active={index === activeIndex && !anyModalOpen}
                mounted={Math.abs(index - activeIndex) <= 1}
                preload={index === activeIndex || index === activeIndex + 1 ? 'auto' : 'metadata'}
                momentsOnly={momentsOnly}
                currentUserId={user?.id}
                language={i18n.resolvedLanguage || i18n.language || 'en'}
                onLike={handleLike}
                onSave={handleSave}
                onFollow={handleFollow}
                onOpenComments={handleOpenComments}
                onOpenGift={handleOpenGift}
                onOpenShare={handleOpenShare}
                onOpenReport={handleOpenReport}
                onOpenCopyright={handleOpenCopyright}
                onNavigateProfile={handleNavigateProfile}
                onBeforeClose={onClose}
              />
            ))}
            {loadingMore && (
              <div className="flex h-24 w-full snap-start items-center justify-center text-white/70">
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              </div>
            )}
          </div>

          {/* Desktop prev/next controls */}
          <div className="pointer-events-none absolute end-4 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 md:flex">
            <button
              type="button"
              onClick={() => scrollBySlide(-1)}
              disabled={activeIndex === 0}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-30"
              aria-label={t('feed_moments.moments.previous')}
            >
              <ChevronUp className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollBySlide(1)}
              disabled={activeIndex >= posts.length - 1}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-30"
              aria-label={t('feed_moments.moments.next')}
            >
              <ChevronDown className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Keyboard-Safe (`visualViewport`) Unified Comments Bottom Sheet */}
      {commentPost &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            role="dialog"
            aria-modal="true"
            aria-label={t('feed_moments.moments.comments')}
            style={
              vvBox
                ? { top: `${vvBox.top}px`, height: `${vvBox.height}px` }
                : undefined
            }
            className={cn(
              'fixed inset-x-0 z-[105] flex flex-col items-center justify-end bg-black/55 backdrop-blur-[1px]',
              !vvBox && 'inset-y-0'
            )}
            onClick={() => {
              setCommentPost(null);
              setReplyTarget(null);
              setMentionOpen(false);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[86%] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white text-gray-900 shadow-2xl"
            >
              {/* Drag handle + Header */}
              <div className="shrink-0 border-b border-gray-100 px-4 pb-2.5 pt-2">
                <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-gray-300" />
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-gray-900">
                    {t('feed_moments.moments.comments')}
                  </h2>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStartReelVideoComment}
                      className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-3 py-1 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
                    >
                      <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {t('feed_moments.comments_ui.video_comment_btn', {
                          defaultValue: 'تعليق بفيديو',
                        })}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCommentPost(null);
                        setReplyTarget(null);
                        setMentionOpen(false);
                      }}
                      aria-label={t('feed_moments.post_card.close_comments')}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Scrollable Comments List */}
              <div className="min-h-[140px] flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
                {commentsLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-rose-500" aria-hidden="true" />
                  </div>
                ) : comments.length === 0 ? (
                  <p className="py-8 text-center text-sm text-gray-400">
                    {t('feed_moments.moments.comments_empty')}
                  </p>
                ) : (
                  comments.map((c) => {
                    const authorName =
                      c.author?.name || t('feed_moments.common.famo_member');
                    const linkedVideoId = c.videoPostId || c.video_post_id || null;
                    return (
                      <div key={c.id} className="space-y-1.5">
                        <div className="flex items-start gap-2.5 rounded-2xl bg-gray-50 px-3 py-2">
                          <img
                            src={c.author?.avatarUrl || '/default-avatar.svg'}
                            alt=""
                            className="h-7 w-7 shrink-0 rounded-full object-cover"
                            onError={(e) => {
                              if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                                e.currentTarget.src = '/default-avatar.svg';
                              }
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-gray-900">
                              {authorName}
                            </p>
                            <p className="break-words text-sm text-gray-700" dir="auto">
                              <PostCaption text={c.content || ''} />
                            </p>
                            {linkedVideoId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCommentPost(null);
                                  stopAllPostPlayback();
                                  onClose?.();
                                  navigate(`/post/${linkedVideoId}`);
                                }}
                                className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-200 bg-fuchsia-50 px-2.5 py-1 text-xs font-bold text-fuchsia-700 hover:bg-fuchsia-100"
                              >
                                <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {t('feed_moments.comments_ui.watch_video_reply', {
                                    defaultValue: 'مشاهدة فيديو الرد',
                                  })}
                                </span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="ms-9 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTarget((prev) =>
                                prev?.id === c.id ? null : { id: c.id, authorName }
                              );
                              setMentionOpen(false);
                              commentInputRef.current?.focus({ preventScroll: true });
                            }}
                            className="text-xs font-medium text-gray-400 hover:text-indigo-600"
                          >
                            {t('feed_moments.post_card.reply')}
                          </button>

                          {isCommentPostOwner && (
                            <button
                              type="button"
                              onClick={() => handleStartReelVideoReply(c, c.id)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700"
                            >
                              <Video className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {t('feed_moments.comments_ui.creator_reply_video_btn', {
                                  defaultValue: 'الرد بفيديو',
                                })}
                              </span>
                            </button>
                          )}
                        </div>

                        {c.replies?.length > 0 && (
                          <div className="ms-7 space-y-1.5">
                            {c.replies.map((r) => {
                              const replyVideoId = r.videoPostId || r.video_post_id || null;
                              return (
                                <div key={r.id} className="rounded-xl bg-indigo-50/75 px-3 py-1.5">
                                  <p className="text-xs font-semibold text-gray-900">
                                    {r.author?.name || t('feed_moments.common.famo_member')}
                                  </p>
                                  <p className="break-words text-xs text-gray-700" dir="auto">
                                    <PostCaption text={r.content || ''} />
                                  </p>
                                  {replyVideoId && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCommentPost(null);
                                        stopAllPostPlayback();
                                        onClose?.();
                                        navigate(`/post/${replyVideoId}`);
                                      }}
                                      className="mt-1 inline-flex items-center gap-1 rounded-lg border border-fuchsia-200 bg-white px-2 py-0.5 text-[11px] font-bold text-fuchsia-700 hover:bg-fuchsia-50"
                                    >
                                      <Clapperboard className="h-3 w-3" aria-hidden="true" />
                                      <span>
                                        {t('feed_moments.comments_ui.watch_video_reply', {
                                          defaultValue: 'مشاهدة فيديو الرد',
                                        })}
                                      </span>
                                    </button>
                                  )}
                                  {isCommentPostOwner && (
                                    <div className="mt-1">
                                      <button
                                        type="button"
                                        onClick={() => handleStartReelVideoReply(r, c.id)}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700"
                                      >
                                        <Video className="h-3 w-3" aria-hidden="true" />
                                        <span>
                                          {t('feed_moments.comments_ui.creator_reply_video_btn', {
                                            defaultValue: 'الرد بفيديو',
                                          })}
                                        </span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pinned Keyboard-Safe Compose Area (Emoji + @mention + Reply) */}
              <div className="shrink-0 space-y-2 border-t border-gray-100 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
                {replyTarget && (
                  <div className="flex items-center justify-between rounded-xl bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                    <span className="truncate">
                      {t('feed_moments.post_card.replying_to', {
                        name: replyTarget.authorName,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      aria-label={t('feed_moments.post_card.cancel_reply')}
                      className="text-indigo-500 hover:text-indigo-800"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {mentionOpen && user?.id && (
                  <div className="max-h-44 overflow-y-auto rounded-2xl border border-gray-200 bg-gray-50 p-2">
                    <FriendsPicker
                      variant="share"
                      actionLabel={t('feed_moments.post_card.mention_action')}
                      disabled={commentSending}
                      hint={t('feed_moments.post_card.mention_hint')}
                      onSelect={handleSelectReelMention}
                    />
                  </div>
                )}

                {/* Quick Emoji Strip */}
                <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {QUICK_BAR_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      disabled={commentSending}
                      onClick={() => handleSelectReelEmoji(emoji)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-50 text-base transition hover:scale-110 hover:bg-amber-50"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleSendComment} className="flex items-center gap-1.5">
                  <CommentEmojiPopover
                    disabled={commentSending}
                    onSelectEmoji={handleSelectReelEmoji}
                  />

                  <button
                    type="button"
                    disabled={commentSending}
                    aria-label={t('feed_moments.post_card.mention_friend_aria')}
                    aria-expanded={mentionOpen}
                    onClick={() => {
                      if (!requireSignedIn()) return;
                      setMentionOpen((v) => !v);
                    }}
                    className={cn(
                      'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-bold transition',
                      mentionOpen
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-gray-200 bg-white text-gray-700 hover:bg-indigo-50 hover:text-indigo-600'
                    )}
                  >
                    @
                  </button>

                  <input
                    ref={commentInputRef}
                    type="text"
                    value={commentDraft}
                    onChange={(e) => {
                      const val = e.target.value.slice(0, 600);
                      setCommentDraft(val);
                      if (user?.id && /(?:^|\s)@$/.test(val)) {
                        setMentionOpen(true);
                      }
                    }}
                    placeholder={t('feed_moments.moments.comment_placeholder')}
                    dir="auto"
                    className="min-w-0 flex-1 rounded-full bg-gray-100 px-3.5 py-2 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-rose-300"
                  />

                  <button
                    type="submit"
                    disabled={!commentDraft.trim() || commentSending}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-40"
                    aria-label={t('feed_moments.moments.send_comment')}
                  >
                    {commentSending ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </form>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Gift Panel */}
      {giftPost && (
        <PostGiftPanel
          postId={giftPost.id}
          postRecipientId={giftPost.author?.id || giftPost.user_id}
          postType="video"
          onClose={() => setGiftPost(null)}
          onGiftSent={() => setGiftPost(null)}
        />
      )}

      {/* Share Dialog */}
      {sharePost && (
        <ContentShareDialog
          open={Boolean(sharePost)}
          onOpenChange={(next) => !next && setSharePost(null)}
          content={{ kind: 'post', id: sharePost.id }}
        />
      )}

      {/* Report / DMCA Copyright Dialog */}
      <ReportPostDialog
        post={reportTarget?.post || null}
        audioMode={Boolean(reportTarget?.audioMode)}
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
      />
    </div>
  );

  if (onClose && typeof document !== 'undefined') {
    return createPortal(reelContent, document.body);
  }
  return reelContent;
}
