import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Film,
  Flag,
  Gift,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Share2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { attachPublicIdentity } from '@/lib/publicIdentity';
import { loadPostEngagement, mergePostEngagement } from '@/lib/postEngagement';
import {
  addComment,
  formatCount,
  getComments,
  getFeed,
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
import VideoPostPlayer from '@/components/posts/VideoPostPlayer';
import PostAudioBadge from '@/components/posts/PostAudioBadge';
import ReportPostDialog from '@/components/posts/ReportPostDialog';
import { stopAllPostPlayback } from '@/components/posts/postPlayback';
import ContentShareDialog from '@/components/ContentShareDialog';
import PostGiftPanel from '@/components/PostGiftPanel';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';

const REELS_PAGE_SIZE = 12;

async function fetchPublicVideoReelsFallback(offset, limit, userId) {
  const { data: rows, error } = await supabase
    .from('posts')
    .select(
      `
      id, user_id, type, caption, media_url, thumbnail_url, duration_seconds, visibility,
      is_active, is_public, is_pinned, created_at, view_count,
      filter_preset, text_overlays, trim_start_sec, trim_end_sec,
      audio_track_id, audio_volume, original_audio, repost_of, hashtags
    `
    )
    .eq('is_public', true)
    .eq('is_active', true)
    .eq('visibility', 'public')
    .eq('type', 'video')
    .not('media_url', 'is', null)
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
      user_name: r.profiles?.name || 'Famo member',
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

function ReelCaption({ text }) {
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
          {expanded ? t('feed.less', 'Less') : t('feed.more', 'More')}
        </button>
      )}
    </div>
  );
}

function ReelSlideBase({
  post,
  index,
  active,
  mounted,
  preload,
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
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const poster = safeMediaUrl(post.thumbnailUrl ?? post.thumbnail_url);
  const authorName = post.author?.name || post.user_name || 'Famo member';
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
      className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black"
      aria-roledescription="slide"
      aria-label={t('feed.post.aria', { defaultValue: 'Video by {{name}}', name: authorName })}
    >
      {mounted ? (
        <VideoPostPlayer post={post} active={active} variant="reel" preload={preload} />
      ) : (
        poster && (
          <img
            src={poster}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover opacity-60"
            loading="lazy"
          />
        )
      )}

      {/* Bottom author + caption + licensed audio badge */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 space-y-2.5 bg-gradient-to-t from-black/80 via-black/35 to-transparent pb-6 pe-[4.75rem] ps-4 pt-24">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (authorProfileId) {
                stopAllPostPlayback();
                navigate(`/user/${authorProfileId}`);
              }
            }}
            className="flex min-w-0 items-center gap-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
          >
            <img
              src={authorAvatar}
              alt={authorName}
              className="h-10 w-10 shrink-0 rounded-full border border-white/40 object-cover bg-gray-800"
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
                  {t('feed.following_btn', 'Following')}
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('feed.follow_btn', 'Follow')}
                </>
              )}
            </button>
          )}
        </div>

        <ReelCaption text={post.caption} />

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

      {/* Right-side vertical engagement rail */}
      <div className="absolute bottom-6 end-2.5 z-10 flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={() => onLike(post)}
          aria-label={liked ? t('feed.unlike', 'Unlike') : t('feed.like', 'Like')}
          aria-pressed={liked}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            <Heart className={cn('h-6 w-6', liked && 'fill-rose-500 text-rose-500')} aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold drop-shadow">{formatCount(likesCount, language)}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenComments(post)}
          aria-label={t('feed.comments', 'Comments')}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            <MessageCircle className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold drop-shadow">{formatCount(commentsCount, language)}</span>
        </button>

        {!isSelf && (
          <button
            type="button"
            onClick={() => onOpenGift(post)}
            aria-label={t('feed.gift', 'Send gift')}
            className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
              <Gift className="h-6 w-6 text-amber-300" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold drop-shadow">{t('feed.gift_short', 'Gift')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSave(post)}
          aria-label={saved ? t('feed.unsave', 'Unsave') : t('feed.save', 'Save')}
          aria-pressed={saved}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            <Bookmark className={cn('h-6 w-6', saved && 'fill-amber-400 text-amber-400')} aria-hidden="true" />
          </span>
          {savesCount > 0 && (
            <span className="text-xs font-semibold drop-shadow">{formatCount(savesCount, language)}</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onOpenShare(post)}
          aria-label={t('feed.share', 'Share')}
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
            aria-label={t('feed.report.title', 'Report post')}
            className="flex flex-col items-center gap-1 text-white/80 hover:text-white focus-visible:outline-none"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm">
              <Flag className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>
    </section>
  );
}

const ReelSlide = memo(ReelSlideBase);

/**
 * Full-screen vertical snap Reels experience.
 * When `open` is passed as `false`, unmounts cleanly and stops any active playback.
 */
export default function ReelsFeed({ open = true, onClose, initialPosts = null }) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();

  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const [scroller, setScroller] = useState(null);
  const [posts, setPosts] = useState(() => (Array.isArray(initialPosts) ? initialPosts : []));
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState(false);

  // Interactive dialogs for active reel
  const [commentPost, setCommentPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentSending, setCommentSending] = useState(false);
  const [giftPost, setGiftPost] = useState(null);
  const [sharePost, setSharePost] = useState(null);
  const [reportTarget, setReportTarget] = useState(null); // { post, audioMode }

  const offsetRef = useRef(0);
  const busyRef = useRef(false);

  const loadReels = useCallback(
    async (reset = false) => {
      if (busyRef.current) return;
      busyRef.current = true;
      if (reset) {
        setLoading(true);
        setError(false);
      } else {
        setLoadingMore(true);
      }

      const nextOffset = reset ? 0 : offsetRef.current;
      try {
        let fetched = null;
        if (user?.id) {
          const res = await getFeed({ kind: 'video', limit: REELS_PAGE_SIZE, offset: nextOffset });
          if (res.success) {
            fetched = {
              posts: res.posts,
              rawCount: res.rawCount,
              hasMore: Boolean(res.hasMore ?? res.rawCount >= REELS_PAGE_SIZE),
            };
          }
        }
        if (!fetched) {
          fetched = await fetchPublicVideoReelsFallback(nextOffset, REELS_PAGE_SIZE, user?.id);
        }

        setPosts((prev) => {
          if (reset) return fetched.posts;
          const seen = new Set(prev.map((p) => String(p.id)));
          const additions = fetched.posts.filter((p) => !seen.has(String(p.id)));
          return [...prev, ...additions];
        });
        offsetRef.current = nextOffset + (fetched.rawCount ?? fetched.posts.length);
        setHasMore(Boolean(fetched.hasMore));
        setError(false);
      } catch {
        setError(true);
      } finally {
        busyRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [user?.id]
  );

  useEffect(() => {
    if (!open) {
      stopAllPostPlayback();
      return undefined;
    }
    offsetRef.current = 0;
    setActiveIndex(0);
    void loadReels(true);
    return () => {
      stopAllPostPlayback();
    };
  }, [open, loadReels]);

  // Lock body scroll when open as overlay
  useEffect(() => {
    if (!open || !onClose) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  // Escape closes Reels when no sub-dialog is open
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

  // Track which reel is visible (>= 55%)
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
    if (open && hasMore && !loading && !loadingMore && posts.length > 0 && activeIndex >= posts.length - 3) {
      void loadReels(false);
    }
  }, [open, activeIndex, posts.length, hasMore, loading, loadingMore, loadReels]);

  const patchPost = useCallback((postId, updater) => {
    setPosts((prev) =>
      prev.map((item) => (String(item.id) === String(postId) ? updater(item) : item))
    );
  }, []);

  const requireSignedIn = useCallback(() => {
    if (user?.id) return true;
    stopAllPostPlayback();
    navigate('/auth');
    return false;
  }, [user?.id, navigate]);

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
    setCommentsLoading(true);
    const res = await getComments(post.id, { limit: 40 });
    setComments(res.comments || []);
    setCommentsLoading(false);
  }, []);

  const handleSendComment = async (event) => {
    event.preventDefault();
    if (!commentPost || !commentDraft.trim() || commentSending) return;
    if (!requireSignedIn()) return;
    setCommentSending(true);
    const res = await addComment(commentPost.id, commentDraft.trim());
    setCommentSending(false);
    if (res.success) {
      setCommentDraft('');
      patchPost(commentPost.id, (p) => ({
        ...p,
        commentsCount: Number(p.commentsCount ?? p.comment_count ?? 0) + 1,
        comment_count: Number(p.commentsCount ?? p.comment_count ?? 0) + 1,
      }));
      const refreshed = await getComments(commentPost.id, { limit: 40 });
      setComments(refreshed.comments || []);
    } else {
      toast({
        title: t('feed.errors.title', 'Could not post comment'),
        description: res.message || t('feed.errors.generic', 'Please try again.'),
        variant: 'destructive',
      });
    }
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

  const scrollByReel = useCallback(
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
      scrollByReel(1);
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      event.preventDefault();
      scrollByReel(-1);
    }
  };

  const handleClose = () => {
    stopAllPostPlayback();
    onClose?.();
  };

  if (!open) return null;

  const anyModalOpen = Boolean(commentPost || giftPost || sharePost || reportTarget);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={cn(
        'bg-black text-white',
        onClose ? 'fixed inset-0 z-50 flex flex-col' : 'relative h-[calc(100dvh-4rem)] w-full'
      )}
      role="region"
      aria-label={t('feed.tabs.reels', 'Reels')}
    >
      {/* Top header bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-4 py-3">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/45 px-3.5 py-1.5 text-sm font-bold text-white backdrop-blur-sm">
          <Film className="h-4 w-4 text-rose-400" aria-hidden="true" />
          <span>{t('feed.tabs.reels', 'Reels')}</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadReels(true)}
            disabled={loading}
            aria-label={t('feed.refresh', 'Refresh')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
          </button>

          {onClose && (
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('feed.reels.close', 'Close Reels')}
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
          <p className="text-sm">{t('feed.reels.loading', 'Loading Reels…')}</p>
        </div>
      ) : error && posts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
          <p className="text-sm">{t('feed.reels.error', 'Could not load video moments right now.')}</p>
          <button
            type="button"
            onClick={() => loadReels(true)}
            className="rounded-full bg-rose-500 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-600"
          >
            {t('feed.retry', 'Try again')}
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
          <Film className="h-10 w-10 text-white/50" aria-hidden="true" />
          <p className="text-base font-semibold">{t('feed.reels.empty', 'No video moments yet')}</p>
          {onClose && (
            <button
              type="button"
              onClick={handleClose}
              className="rounded-full bg-white/15 px-5 py-2 text-sm font-semibold text-white hover:bg-white/25"
            >
              {t('feed.reels.back_to_feed', 'Back to feed')}
            </button>
          )}
        </div>
      ) : (
        <div className="relative h-full w-full flex-1 overflow-hidden">
          <div
            ref={setScroller}
            className="h-full w-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            tabIndex={0}
            role="feed"
            aria-label={t('feed.reels.aria', 'Short videos')}
            aria-busy={loadingMore}
            onKeyDown={handleKeyDown}
          >
            {posts.map((post, index) => (
              <ReelSlide
                key={post.id}
                post={post}
                index={index}
                active={index === activeIndex && !anyModalOpen}
                mounted={Math.abs(index - activeIndex) <= 1}
                preload={index === activeIndex || index === activeIndex + 1 ? 'auto' : 'metadata'}
                currentUserId={user?.id}
                language={i18n.language}
                onLike={handleLike}
                onSave={handleSave}
                onFollow={handleFollow}
                onOpenComments={handleOpenComments}
                onOpenGift={handleOpenGift}
                onOpenShare={handleOpenShare}
                onOpenReport={handleOpenReport}
                onOpenCopyright={handleOpenCopyright}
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
              onClick={() => scrollByReel(-1)}
              disabled={activeIndex === 0}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-30"
              aria-label={t('feed.reels.previous', 'Previous video')}
            >
              <ChevronUp className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByReel(1)}
              disabled={activeIndex >= posts.length - 1}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-30"
              aria-label={t('feed.reels.next', 'Next video')}
            >
              <ChevronDown className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Comments Dialog */}
      <Dialog open={Boolean(commentPost)} onOpenChange={(next) => !next && setCommentPost(null)}>
        <DialogContent
          dir={isRtl ? 'rtl' : 'ltr'}
          className="flex max-h-[80vh] w-[calc(100vw-1.5rem)] max-w-md flex-col rounded-2xl bg-white p-4 text-gray-900"
        >
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-bold">
              {t('feed.comments', 'Comments')}
            </DialogTitle>
          </DialogHeader>

          <div className="min-h-[160px] flex-1 space-y-3 overflow-y-auto py-2">
            {commentsLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-rose-500" aria-hidden="true" />
              </div>
            ) : comments.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-400">
                {t('feed.comments_empty', 'Start the conversation with a kind comment.')}
              </p>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="space-y-1.5">
                  <div className="flex items-start gap-2.5 rounded-2xl bg-gray-50 px-3 py-2">
                    <img
                      src={c.author?.avatarUrl || '/default-avatar.svg'}
                      alt=""
                      className="h-7 w-7 shrink-0 rounded-full object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-gray-900">{c.author?.name}</p>
                      <p className="break-words text-sm text-gray-700" dir="auto">
                        {c.content}
                      </p>
                    </div>
                  </div>
                  {c.replies?.length > 0 && (
                    <div className="ms-6 space-y-1.5">
                      {c.replies.map((r) => (
                        <div key={r.id} className="rounded-xl bg-indigo-50/70 px-3 py-1.5">
                          <p className="text-xs font-semibold text-gray-900">{r.author?.name}</p>
                          <p className="break-words text-xs text-gray-700" dir="auto">
                            {r.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendComment} className="flex items-center gap-2 border-t pt-3">
            <input
              type="text"
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value.slice(0, 600))}
              placeholder={t('feed.comment_placeholder', 'Add a comment…')}
              dir="auto"
              className="flex-1 rounded-full bg-gray-100 px-4 py-2 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-rose-300"
            />
            <button
              type="submit"
              disabled={!commentDraft.trim() || commentSending}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-40"
              aria-label={t('feed.send_comment', 'Send comment')}
            >
              {commentSending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>
        </DialogContent>
      </Dialog>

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
}
