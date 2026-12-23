import FamoHeartMark from '@/components/FamoHeartMark';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Download,
  ExternalLink,
  Eye,
  Film,
  Flag,
  Gift,
  Heart,
  Loader2,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Scissors,
  Send,
  Share2,
  Trash2,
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
  deleteComment,
  formatCount,
  getComments,
  getFeed,
  getPostById,
  hashtagSearchPath,
  hydrateMissingPostAudio,
  hydrateMissingPostBusinessPages,
  hydrateMissingPostGiftEligibility,
  normalizePost,
  resolvePostDisplayIdentity,
  safeMediaUrl,
  toggleFollow,
  toggleLike,
  toggleSave,
  tokenizeCaption,
} from '@/lib/postsService';
import { getBusinessPageDetail, toggleFollowBusinessPage } from '@/lib/phase6Service';
import { loadHomeMoments, recordFeedImpressions } from '@/lib/homeApi';
import { createSessionSeed } from '@/lib/homeExperience';
import VideoPostPlayer from '@/components/posts/VideoPostPlayer';
import ReelLiveSlide from '@/components/posts/ReelLiveSlide';
import { buildReelTimeline, isPlayableVideoPost } from '@/lib/reelTimeline';
import { isLongFormVideo } from '@/lib/videoFormatHelpers';
import useActiveLiveBroadcasts from '@/hooks/useActiveLiveBroadcasts';
import PostAudioBadge from '@/components/posts/PostAudioBadge';
import FamoVideoWatermark from '@/components/posts/FamoVideoWatermark';
import QuoteAudioModal from '@/components/posts/QuoteAudioModal';
import { downloadVideoWithFamoWatermark } from '@/lib/videoWatermarkDownload';
import CommentEmojiPopover, { QUICK_BAR_EMOJIS } from '@/components/posts/CommentEmojiPopover';
import ReportPostDialog from '@/components/posts/ReportPostDialog';
import PostOwnerManageDialog from '@/components/posts/PostOwnerManageDialog';
import PostLikersDialog from '@/components/posts/PostLikersDialog';
import PostSeriesBar from '@/components/posts/PostSeriesBar';
import VideoGiftLockedModal from '@/components/posts/VideoGiftLockedModal';
import { stopAllPostPlayback } from '@/components/posts/postPlayback';
import ContentShareDialog from '@/components/ContentShareDialog';
import FriendsPicker from '@/components/FriendsPicker';
import PostCaption from '@/components/PostCaption';
import PostGiftPanel from '@/components/PostGiftPanel';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { creatorHonorTierMeta } from '@/features/competitions/model';
import { activeCreatorHonorTier, useCreatorHonors } from '@/features/competitions/useCreatorHonors';
import HonorTierBadgeIcon from '@/features/competitions/HonorTierBadgeIcon';
import useCommentViewport from '@/hooks/useCommentViewport';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import '@/components/wall-experience.css';

const MOMENTS_PAGE_SIZE = 12;

const isReelEligibleVideo = (post) => isPlayableVideoPost(post) && !isLongFormVideo(post);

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
      id, user_id, business_page_id, type, content_kind, expires_at, caption, media_url, thumbnail_url, duration_seconds, visibility,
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
    query = query
      .or('content_kind.is.null,content_kind.eq.moment')
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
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
  await Promise.all([
    hydrateMissingPostAudio(normalized),
    hydrateMissingPostBusinessPages(normalized),
    hydrateMissingPostGiftEligibility(normalized),
  ]);
  return {
    posts: normalized.filter((p) => momentsOnly || !isLongFormVideo(p)),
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
  creatorHonor = null,
  businessPageFollowing = undefined,
  onLike,
  onOpenLikers,
  onSave,
  onFollow,
  onOpenComments,
  onOpenGift,
  onOpenLockedGift,
  onOpenShare,
  onOpenReport,
  onOpenCopyright,
  onOpenQuoteAudio,
  onOpenOwnerSettings,
  onDownloadVideo,
  downloadingVideo = false,
  onNavigateProfile,
  onBeforeClose,
  onViewCountChange,
  onSeriesSelectPost,
}) {
  const { t } = useTranslation();
  const poster = safeMediaUrl(post.thumbnailUrl ?? post.thumbnail_url);
  const isMomentSlide = momentsOnly || (post.contentKind ?? post.content_kind) === 'moment';
  const displayIdentity = resolvePostDisplayIdentity(
    post,
    t('feed_moments.common.famo_member')
  );
  const isBusinessAuthor = displayIdentity.isBusiness;
  const authorName = displayIdentity.name;
  const authorAvatar = displayIdentity.avatarUrl || '/default-avatar.svg';
  const authorProfileId = displayIdentity.profileId;
  const authorId = post.author?.id || post.user_id;
  const isSelf = Boolean(currentUserId && authorId && String(currentUserId) === String(authorId));
  const isSelfOrOwnBusiness =
    isSelf ||
    Boolean(
      isBusinessAuthor &&
        post.business_page?.owner_user_id &&
        currentUserId &&
        String(post.business_page.owner_user_id) === String(currentUserId)
    );
  const canReceivePostGifts =
    !isBusinessAuthor && post?.author?.can_receive_post_gifts !== false;
  const creatorTierMeta = !isBusinessAuthor
    ? creatorHonorTierMeta(activeCreatorHonorTier(creatorHonor))
    : null;
  const liked = Boolean(post.viewerLiked ?? post.is_liked);
  const saved = Boolean(post.viewerSaved ?? post.is_saved);
  const following = isBusinessAuthor
    ? Boolean(
        businessPageFollowing !== undefined
          ? businessPageFollowing
          : post.business_page?.is_following
      )
    : Boolean(post.viewerFollowing);
  const likesCount = Number(post.likesCount ?? post.like_count ?? 0);
  const commentsCount = Number(post.commentsCount ?? post.comment_count ?? 0);
  const savesCount = Number(post.savesCount ?? post.save_count ?? 0);
  const sharesCount = Number(post.sharesCount ?? post.share_count ?? post.counts?.shares ?? 0);
  const viewsCount = Math.max(0, Number(post.viewsCount ?? post.view_count ?? post.counts?.views ?? 0));

  return (
    <section
      data-reel-index={index}
      className="relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden bg-black"
      aria-roledescription="slide"
      aria-label={t('feed_moments.moments.slide_aria', { name: authorName })}
    >
      <div
        className={cn(
          'relative mx-auto h-full w-full overflow-hidden bg-black shadow-2xl',
          isMomentSlide ? 'max-w-[calc(100dvh*9/16)]' : 'max-w-2xl'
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
            onViewCountChange={onViewCountChange}
            showViewCount={false}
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

        <FamoVideoWatermark
          handle={
            post.business_page?.slug ||
            displayIdentity.username ||
            displayIdentity.profileId ||
            ''
          }
          compact
          className="pointer-events-none absolute top-14 start-3 z-10"
        />

        {/* Bottom author + caption + licensed audio badge (safely elevated above seek bar & mobile footer) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 space-y-2 bg-gradient-to-t from-black/90 via-black/45 to-transparent pb-[max(2.85rem,calc(2rem+env(safe-area-inset-bottom)))] pe-[4.75rem] ps-4 pt-20">
        <div className="pointer-events-auto flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <button
            type="button"
            onClick={() => {
              if (displayIdentity.href) {
                onNavigateProfile(displayIdentity.href);
              } else if (authorProfileId) {
                onNavigateProfile(authorProfileId);
              }
            }}
            className="flex min-w-0 max-w-full items-center gap-2.5 rounded-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <img
              src={authorAvatar}
              alt={authorName}
              className={cn(
                'h-10 w-10 shrink-0 border border-white/40 bg-gray-800 object-cover',
                isBusinessAuthor ? 'rounded-xl' : 'rounded-full'
              )}
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                  e.currentTarget.src = '/default-avatar.svg';
                }
              }}
            />
            <span className="min-w-0 inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-bold text-white drop-shadow">
              <span className="inline-flex min-w-0 max-w-full items-center gap-1" dir="auto">
                <span className="truncate">{authorName}</span>
                <VerifiedCheckBadge
                  verified={
                    isBusinessAuthor
                      ? displayIdentity.verified
                      : Boolean(post.author?.verified || post.user_verified || post.profiles?.verified)
                  }
                  size="sm"
                  tone="dark"
                />
              </span>
              {isBusinessAuthor && displayIdentity.category && (
                <BusinessCategoryChip category={displayIdentity.category} compact tone="dark" />
              )}
              {creatorTierMeta && (
                <span
                  className="inline-flex max-w-[155px] shrink-0 items-center gap-1 rounded-full border border-violet-400/55 bg-gradient-to-r from-violet-950/85 via-fuchsia-900/80 to-amber-500/30 px-2 py-0.5 text-[10px] font-bold leading-tight text-amber-200 shadow-[0_2px_10px_rgba(124,58,237,0.4)] backdrop-blur-sm"
                  title={t(creatorTierMeta.titleKey)}
                >
                  <HonorTierBadgeIcon
                    track="video_creator"
                    tier={creatorTierMeta.tier}
                    size={16}
                    fallback={<Film className="h-2.5 w-2.5 shrink-0 text-amber-300" aria-hidden="true" />}
                  />
                  <span className="truncate">{t(creatorTierMeta.titleKey)}</span>
                </span>
              )}
            </span>
          </button>

          {!isSelfOrOwnBusiness && authorId && (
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

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-white/95 backdrop-blur-sm">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{formatCount(viewsCount, language)}</span>
          </span>
          {post.series?.id && (
            <PostSeriesBar
              postId={post.id}
              seriesPreview={post.series}
              isOwner={isSelf}
              compact
              onSelectPost={onSeriesSelectPost}
            />
          )}
        </div>

        {post.audio && (
          <div className="pointer-events-auto">
            <PostAudioBadge
              audio={post.audio}
              tone="dark"
              onUseSound={() => onOpenQuoteAudio?.(post)}
              onReportCopyright={() => onOpenCopyright(post)}
              className="max-w-[92%]"
            />
          </div>
        )}
      </div>

      {/* Right-side vertical engagement rail (elevated above seek bar & mobile footer) */}
      <div className="absolute bottom-[max(3rem,calc(2.15rem+env(safe-area-inset-bottom)))] end-2.5 z-10 flex flex-col items-center gap-3 sm:gap-4">
        <div className="flex flex-col items-center gap-1 text-white">
          <button
            type="button"
            onClick={() => onLike(post)}
            aria-label={
              liked ? t('feed_moments.moments.unlike') : t('feed_moments.moments.like')
            }
            aria-pressed={liked}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {liked ? <FamoHeartMark size={24} /> : <Heart className="h-6 w-6" aria-hidden="true" />}
          </button>
          {likesCount > 0 ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenLikers?.(post);
              }}
              aria-label={t('feed_moments.likers.open_aria', {
                count: likesCount,
                defaultValue: 'View people who liked this',
              })}
              className="rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums drop-shadow transition hover:bg-white/20 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {formatCount(likesCount, language)}
            </button>
          ) : (
            <span className="text-xs font-semibold tabular-nums drop-shadow">
              {formatCount(likesCount, language)}
            </span>
          )}
        </div>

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

        {!isBusinessAuthor && canReceivePostGifts && !isSelf && (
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

        {!isBusinessAuthor && !canReceivePostGifts && (
          <button
            type="button"
            onClick={() => onOpenLockedGift?.(post)}
            aria-label={
              String(t('feed_moments.moments.gift_aria') || 'Gift') +
              ' (Locked)'
            }
            className="flex flex-col items-center gap-1 text-white/85 focus-visible:outline-none"
          >
            <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
              <Gift className="h-5 w-5 text-white/65" aria-hidden="true" />
              <span className="absolute -bottom-0.5 -end-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-white/40 bg-slate-900/95 text-amber-300 shadow">
                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
            </span>
            <span className="text-[10px] font-semibold text-white/75 drop-shadow">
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
          {sharesCount > 0 && (
            <span className="text-xs font-semibold tabular-nums drop-shadow">
              {formatCount(sharesCount, language)}
            </span>
          )}
        </button>

        <button
          type="button"
          data-testid="reels-quote-audio-btn"
          onClick={() => onOpenQuoteAudio?.(post)}
          aria-label={language?.startsWith('ar') ? 'اقتباس الصوت' : 'Use / Quote Sound'}
          title={language?.startsWith('ar') ? 'اقتباس / استخدام الصوت' : 'Use / Quote Sound'}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fuchsia-600/80 backdrop-blur-sm transition hover:bg-fuchsia-500">
            <Scissors className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-[10px] font-semibold drop-shadow">
            {language?.startsWith('ar') ? 'الصوت' : 'Sound'}
          </span>
        </button>

        <button
          type="button"
          data-testid="reels-download-btn"
          disabled={downloadingVideo}
          onClick={() => onDownloadVideo?.(post)}
          aria-label={language?.startsWith('ar') ? 'حفظ الفيديو' : 'Download Video'}
          title={language?.startsWith('ar') ? 'حفظ الفيديو بعلامة فامو' : 'Download Video'}
          className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm transition hover:bg-black/65">
            {downloadingVideo ? (
              <Loader2 className="h-5 w-5 animate-spin text-amber-300" aria-hidden="true" />
            ) : (
              <Download className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
        </button>

        {!isSelf ? (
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
        ) : (
          <button
            type="button"
            data-testid="reels-owner-settings-btn"
            onClick={() => onOpenOwnerSettings?.(post)}
            aria-label={language?.startsWith('ar') ? 'إعدادات الفيديو' : 'Video settings'}
            title={language?.startsWith('ar') ? 'إعدادات الناشر' : 'Owner settings'}
            className="flex flex-col items-center gap-1 text-white focus-visible:outline-none"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm ring-1 ring-white/25 transition hover:bg-black/75">
              <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-[10px] font-semibold drop-shadow">
              {language?.startsWith('ar') ? 'إعدادات' : 'Manage'}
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
  liveBroadcasts = null,
  includeLive = !disablePagination,
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();

  const isRtl = i18n.dir() === 'rtl';
  const [scroller, setScroller] = useState(null);
  const [posts, setPosts] = useState(() =>
    Array.isArray(initialPosts)
      ? orderWithInitialFirst(initialPosts.filter(isPlayableVideoPost), initialPostId)
      : []
  );
  const [endedLiveIds, setEndedLiveIds] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const { items: fetchedLiveBroadcasts } = useActiveLiveBroadcasts({
    enabled: Boolean(open && includeLive && !disablePagination && liveBroadcasts === null),
    limit: 10,
  });
  const activeLives = useMemo(() => {
    const raw = Array.isArray(liveBroadcasts) ? liveBroadcasts : fetchedLiveBroadcasts;
    if (!endedLiveIds.length) return raw;
    const endedSet = new Set(endedLiveIds.map(String));
    return raw.filter((item) => !endedSet.has(String(item.id)));
  }, [liveBroadcasts, fetchedLiveBroadcasts, endedLiveIds]);
  const timeline = useMemo(
    () =>
      buildReelTimeline(posts, activeLives, {
        includeLive: Boolean(includeLive && !disablePagination),
      }),
    [posts, activeLives, includeLive, disablePagination]
  );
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
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState(null);
  const [deletingCommentId, setDeletingCommentId] = useState(null);
  const [videoReplyChoice, setVideoReplyChoice] = useState(null);
  const commentInputRef = useRef(null);
  const reelStageRef = useRef(null);
  const commentsCloseRef = useRef(null);
  const reelCommentViewport = useCommentViewport(Boolean(commentPost), reelStageRef);
  const [giftPost, setGiftPost] = useState(null);
  const [lockedGiftPost, setLockedGiftPost] = useState(null);
  const [sharePost, setSharePost] = useState(null);
  const [likersPost, setLikersPost] = useState(null);
  const [reportTarget, setReportTarget] = useState(null); // { post, audioMode }
  const [quoteAudioPost, setQuoteAudioPost] = useState(null);
  const [ownerManagePost, setOwnerManagePost] = useState(null);
  const [downloadingPostId, setDownloadingPostId] = useState(null);
  const [bpFollowingMap, setBpFollowingMap] = useState({});
  const fetchedBpFollowRef = useRef(new Set());

  const offsetRef = useRef(0);
  const busyRef = useRef(false);
  const creatorIds = useMemo(
    () => (open ? posts.map((p) => p?.author?.id || p?.user_id).filter(Boolean) : []),
    [open, posts]
  );
  const creatorHonors = useCreatorHonors(creatorIds);

  useEffect(() => {
    if (!open || !user?.id || posts.length === 0) return;
    posts.forEach((p) => {
      const bp = p?.business_page;
      const bpId = bp?.id || p?.business_page_id;
      if (!bpId || fetchedBpFollowRef.current.has(String(bpId))) return;
      fetchedBpFollowRef.current.add(String(bpId));
      getBusinessPageDetail(bp?.slug || bpId)
        .then((res) => {
          if (res && typeof res.is_following === 'boolean') {
            setBpFollowingMap((prev) => ({ ...prev, [String(bpId)]: res.is_following }));
          }
        })
        .catch(() => {});
    });
  }, [open, user?.id, posts]);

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
          ? orderWithInitialFirst(seedItems.filter(isReelEligibleVideo), anchorPostId)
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
          if (single.success && single.post && isReelEligibleVideo(single.post)) {
            anchorItem = single.post;
          }
        }

        if (disablePagination && reset && (baseSeedList.length > 0 || anchorItem)) {
          const combined = anchorItem ? [anchorItem, ...baseSeedList] : baseSeedList;
          await Promise.all([
            hydrateMissingPostBusinessPages(combined),
            hydrateMissingPostGiftEligibility(combined),
          ]);
          setPosts([...combined]);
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
              contentKind: 'short_video',
              limit: MOMENTS_PAGE_SIZE,
              offset: nextOffset,
              seed: effectiveSeed,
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

        const toHydrate = [
          ...(anchorItem ? [anchorItem] : []),
          ...baseSeedList,
          ...(fetched?.posts || []),
        ];
        if (toHydrate.length > 0) {
          await Promise.all([
            hydrateMissingPostBusinessPages(toHydrate),
            hydrateMissingPostGiftEligibility(toHydrate),
          ]);
        }

        setPosts((prev) => {
          const starting = reset
            ? anchorItem
              ? [anchorItem, ...baseSeedList]
              : baseSeedList
            : prev;
          const seen = new Set(starting.map((p) => String(p.id)));
          const additions = (fetched?.posts || []).filter(
            (p) => isReelEligibleVideo(p) && !seen.has(String(p.id))
          );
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
    setEndedLiveIds([]);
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
    const activeEntry = timeline[activeIndex];
    const activePost = activeEntry?.kind === 'post' ? activeEntry.post : null;
    if (!open || !activePost?.id) return undefined;
    const timer = setTimeout(() => {
      void recordFeedImpressions([activePost.id]);
    }, 1200);
    return () => clearTimeout(timer);
  }, [open, activeIndex, timeline]);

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
      if (
        event.key === 'Escape' &&
        !commentPost &&
        !giftPost &&
        !sharePost &&
        !likersPost &&
        !videoReplyChoice &&
        !reportTarget
      ) {
        stopAllPostPlayback();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, commentPost, giftPost, sharePost, likersPost, videoReplyChoice, reportTarget]);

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
  }, [open, scroller, timeline.length]);

  // Infinite scroll when 3 slides from the end
  useEffect(() => {
    if (
      open &&
      hasMore &&
      !disablePagination &&
      !loading &&
      !loadingMore &&
      posts.length > 0 &&
      activeIndex >= timeline.length - 3
    ) {
      void loadMomentsPage({ reset: false });
    }
  }, [
    open,
    activeIndex,
    timeline.length,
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
    setEndedLiveIds([]);
    setActiveIndex(0);
    if (scroller) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }
    void loadMomentsPage({ reset: true, overrideSeed: freshSeed });
  }, [scroller, loadMomentsPage]);

  const handleNavigateProfile = useCallback(
    (targetOrProfileId) => {
      stopAllPostPlayback();
      onClose?.();
      if (typeof targetOrProfileId === 'string' && targetOrProfileId.startsWith('/')) {
        navigate(targetOrProfileId);
      } else {
        navigate(`/user/${targetOrProfileId}`);
      }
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
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('famo-post-engagement-updated', {
              detail: { postId: post.id, liked: resolvedLiked, likeCount: resolvedCount },
            })
          );
        }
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
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('famo-post-engagement-updated', {
              detail: { postId: post.id, saved: resolvedSaved, saveCount: resolvedCount },
            })
          );
        }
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
      const bpId = post.business_page?.id || post.business_page_id;
      if (post.business_page && bpId) {
        const key = String(bpId);
        const wasFollowing = Boolean(
          bpFollowingMap[key] !== undefined ? bpFollowingMap[key] : post.business_page?.is_following
        );
        setBpFollowingMap((prev) => ({ ...prev, [key]: !wasFollowing }));
        try {
          const res = await toggleFollowBusinessPage(bpId);
          setBpFollowingMap((prev) => ({
            ...prev,
            [key]: typeof res?.following === 'boolean' ? res.following : !wasFollowing,
          }));
        } catch {
          setBpFollowingMap((prev) => ({ ...prev, [key]: wasFollowing }));
        }
        return;
      }

      const authorId = post.author?.id || post.user_id;
      if (!authorId) return;
      const wasFollowing = Boolean(post.viewerFollowing);
      setPosts((prev) =>
        prev.map((p) =>
          String(p.author?.id || p.user_id) === String(authorId) && !p.business_page
            ? { ...p, viewerFollowing: !wasFollowing }
            : p
        )
      );
      const res = await toggleFollow(authorId);
      if (!res.success) {
        setPosts((prev) =>
          prev.map((p) =>
            String(p.author?.id || p.user_id) === String(authorId) && !p.business_page
              ? { ...p, viewerFollowing: wasFollowing }
              : p
          )
        );
      }
    },
    [requireSignedIn, bpFollowingMap]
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
      const nextCommentCount = Number(commentPost.commentsCount ?? commentPost.comment_count ?? 0) + 1;
      patchPost(commentPost.id, (p) => ({
        ...p,
        commentsCount: Number(p.commentsCount ?? p.comment_count ?? 0) + 1,
        comment_count: Number(p.commentsCount ?? p.comment_count ?? 0) + 1,
      }));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('famo-post-engagement-updated', {
            detail: { postId: commentPost.id, commentCount: nextCommentCount },
          })
        );
      }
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

  useEffect(() => {
    const onViewUpdated = (event) => {
      const detail = event?.detail;
      if (!detail || detail.postId == null) return;
      const next = Number(detail.viewCount);
      if (!Number.isFinite(next) || next < 0) return;
      patchPost(detail.postId, (p) => {
        const cur = Number(p.viewsCount ?? p.view_count ?? 0);
        const resolved = next === 0 && cur > 0 ? cur : Math.max(cur, next);
        return {
          ...p,
          view_count: resolved,
          viewsCount: resolved,
          counts: { ...(p.counts || {}), views: resolved },
        };
      });
    };
    const onPostShared = (event) => {
      const detail = event?.detail;
      if (!detail || detail.postId == null) return;
      const next = Number(detail.count);
      if (!Number.isFinite(next) || next < 0) return;
      patchPost(detail.postId, (p) => ({
        ...p,
        share_count: next,
        sharesCount: next,
        counts: { ...(p.counts || {}), shares: next },
      }));
    };
    window.addEventListener('famo-post-view-updated', onViewUpdated);
    window.addEventListener('famo-post-shared', onPostShared);
    return () => {
      window.removeEventListener('famo-post-view-updated', onViewUpdated);
      window.removeEventListener('famo-post-shared', onPostShared);
    };
  }, [patchPost]);

  const handleViewCountChange = useCallback(
    (targetPostId, nextCount) => {
      patchPost(targetPostId, (p) => {
        const cur = Number(p.viewsCount ?? p.view_count ?? 0);
        const resolved = nextCount === 0 && cur > 0 ? cur : Math.max(cur, Number(nextCount) || 0);
        return {
          ...p,
          view_count: resolved,
          viewsCount: resolved,
          counts: { ...(p.counts || {}), views: resolved },
        };
      });
    },
    [patchPost]
  );

  const handleOpenLikers = useCallback((post) => {
    setLikersPost(post);
  }, []);

  const handleDownloadReelVideo = useCallback(
    async (targetPost) => {
      const url = safeMediaUrl(targetPost?.mediaUrl ?? targetPost?.media_url);
      if (!url || downloadingPostId) return;
      setDownloadingPostId(targetPost.id);
      const isArLang = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
      const disp = resolvePostDisplayIdentity(targetPost);
      try {
        const res = await downloadVideoWithFamoWatermark({
          videoUrl: url,
          creatorHandle:
            targetPost.business_page?.slug ||
            disp.username ||
            disp.profileId ||
            '',
          postId: targetPost.id,
          durationSeconds: targetPost.durationSeconds ?? targetPost.duration_seconds ?? 0,
        });
        toast({
          title: res.watermarked
            ? isArLang
              ? 'تم حفظ الفيديو بعلامة فامو المائية!'
              : 'Video saved with FAMO watermark!'
            : isArLang
            ? 'بدأ تنزيل الفيديو إلى جهازك'
            : 'Video download started',
        });
      } catch (err) {
        toast({
          title: isArLang ? 'تعذر تنزيل الفيديو' : 'Video download failed',
          description: err?.message,
          variant: 'destructive',
        });
      } finally {
        setDownloadingPostId(null);
      }
    },
    [downloadingPostId, i18n.language, i18n.resolvedLanguage]
  );

  const handleSeriesSelectPost = useCallback(
    (targetId) => {
      stopAllPostPlayback();
      onClose?.();
      navigate(`/post/${targetId}`);
    },
    [onClose, navigate]
  );

  const handleConfirmDeleteReelComment = async (item) => {
    if (!item?.id || !commentPost || deletingCommentId) return;
    setDeletingCommentId(item.id);
    try {
      const res = await deleteComment(item.id);
      if (!res?.success) {
        toast({
          title: t('feed_moments.post_card.delete_failed_title', {
            defaultValue: 'Could not delete',
          }),
          description: res?.message || t('feed_moments.post_card.try_again'),
          variant: 'destructive',
        });
        return;
      }
      const deletedCount = Math.max(1, Number(res.deleted_count ?? res.count ?? 1));
      setComments((prev) =>
        prev
          .filter((root) => String(root.id) !== String(item.id))
          .map((root) => ({
            ...root,
            replies: (root.replies || []).filter((r) => String(r.id) !== String(item.id)),
          }))
      );
      patchPost(commentPost.id, (p) => {
        const nextCount = Math.max(0, Number(p.commentsCount ?? p.comment_count ?? 0) - deletedCount);
        return {
          ...p,
          commentsCount: nextCount,
          comment_count: nextCount,
        };
      });
      setConfirmDeleteCommentId(null);
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleStartReelVideoComment = () => {
    if (!commentPost) return;
    if (!requireSignedIn()) return;
    setVideoReplyChoice({ mode: 'comment', sourcePost: commentPost });
  };

  const handleStartReelVideoReply = (commentItem, parentCommentId = null) => {
    if (!commentPost) return;
    const postOwnerId = commentPost.author?.id || commentPost.user_id;
    if (!user?.id || !postOwnerId || String(user.id) !== String(postOwnerId)) return;
    const targetPostId = commentPost.id;
    setVideoReplyChoice({
      mode: 'reply',
      postId: targetPostId,
      commentId: String(commentItem.id),
      replyToComment: {
        postId: targetPostId,
        commentId: String(commentItem.id),
        parentId: Number(parentCommentId || commentItem.id),
        authorName: commentItem.author?.name || t('feed_moments.common.famo_member'),
        authorAvatar: commentItem.author?.avatarUrl || commentItem.author?.avatar_url || '',
        commentText: commentItem.content || '',
      },
    });
  };

  const handleNavigateReelVideoChoice = (targetKind) => {
    if (!videoReplyChoice) return;
    const choice = videoReplyChoice;
    setVideoReplyChoice(null);
    setCommentPost(null);
    stopAllPostPlayback();
    onClose?.();
    const basePath = targetKind === 'long' ? '/new-post' : '/create-moment';
    const params = new URLSearchParams();
    if (targetKind === 'long') params.set('type', 'video');
    if (choice.mode === 'comment') {
      params.set('commentOnPost', String(choice.sourcePost.id));
      navigate(`${basePath}?${params.toString()}`, {
        state: { sourceVideoPost: choice.sourcePost },
      });
    } else {
      params.set('replyPost', String(choice.postId));
      params.set('replyComment', String(choice.commentId));
      navigate(`${basePath}?${params.toString()}`, {
        state: { replyToComment: choice.replyToComment },
      });
    }
  };

  const handleOpenGift = useCallback(
    (post) => {
      if (post?.business_page || post?.business_page_id || post?.businessPageId) return;
      if (post?.author?.can_receive_post_gifts === false) {
        setLockedGiftPost(post);
        return;
      }
      if (!requireSignedIn()) return;
      setGiftPost(post);
    },
    [requireSignedIn]
  );

  const handleOpenLockedGift = useCallback((post) => {
    if (post?.business_page || post?.business_page_id || post?.businessPageId) return;
    setLockedGiftPost(post);
  }, []);

  const handleOpenShare = useCallback((post) => {
    setSharePost(post);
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

  const anyModalOpen = Boolean(
    commentPost ||
      giftPost ||
      lockedGiftPost ||
      sharePost ||
      likersPost ||
      videoReplyChoice ||
      reportTarget ||
      quoteAudioPost ||
      ownerManagePost
  );
  const commentPostAuthorId = commentPost?.author?.id || commentPost?.user_id || null;
  const isCommentPostOwner = Boolean(
    user?.id && commentPostAuthorId && String(user.id) === String(commentPostAuthorId)
  );

  const reelContent = (
    <div
      ref={reelStageRef}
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
            {timeline.map((entry, index) => {
              if (entry.kind === 'live') {
                return (
                  <ReelLiveSlide
                    key={entry.key}
                    item={entry.broadcast}
                    index={index}
                    active={index === activeIndex && !anyModalOpen}
                    onEnterLive={(liveItem) => {
                      stopAllPostPlayback();
                      onClose?.();
                      navigate(
                        liveItem?.channel_id
                          ? `/live/channel/${liveItem.channel_id}`
                          : `/live/${liveItem?.id}`
                      );
                    }}
                    onEnded={(liveId) => {
                      if (
                        timeline[activeIndex]?.kind === 'live' &&
                        String(timeline[activeIndex]?.broadcast?.id) === String(liveId)
                      ) {
                        return;
                      }
                      setEndedLiveIds((prev) =>
                        prev.includes(String(liveId)) ? prev : [...prev, String(liveId)]
                      );
                    }}
                  />
                );
              }
              const post = entry.post;
              const postAuthorId = post?.author?.id || post?.user_id;
              const postBpId = post?.business_page?.id || post?.business_page_id;
              return (
                <MomentSlide
                  key={entry.key}
                  post={post}
                  index={index}
                  active={index === activeIndex && !anyModalOpen}
                  mounted={Math.abs(index - activeIndex) <= 1}
                  preload={index === activeIndex || index === activeIndex + 1 ? 'auto' : 'metadata'}
                  momentsOnly={momentsOnly}
                  currentUserId={user?.id}
                  language={i18n.resolvedLanguage || i18n.language || 'en'}
                  creatorHonor={postAuthorId ? creatorHonors[String(postAuthorId)] || null : null}
                  businessPageFollowing={
                    postBpId ? bpFollowingMap[String(postBpId)] : undefined
                  }
                  onLike={handleLike}
                  onOpenLikers={handleOpenLikers}
                  onSave={handleSave}
                  onFollow={handleFollow}
                  onOpenComments={handleOpenComments}
                  onOpenGift={handleOpenGift}
                  onOpenLockedGift={handleOpenLockedGift}
                  onOpenShare={handleOpenShare}
                  onOpenReport={handleOpenReport}
                  onOpenCopyright={handleOpenCopyright}
                  onOpenQuoteAudio={(p) => setQuoteAudioPost(p)}
                  onOpenOwnerSettings={(p) => setOwnerManagePost(p)}
                  onDownloadVideo={handleDownloadReelVideo}
                  downloadingVideo={String(downloadingPostId) === String(post.id)}
                  onNavigateProfile={handleNavigateProfile}
                  onBeforeClose={onClose}
                  onViewCountChange={handleViewCountChange}
                  onSeriesSelectPost={handleSeriesSelectPost}
                />
              );
            })}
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
              disabled={activeIndex >= timeline.length - 1}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-30"
              aria-label={t('feed_moments.moments.next')}
            >
              <ChevronDown className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Unified Comments Sheet (Identical Dialog + useCommentViewport behavior as Home PostCard) */}
      <Dialog.Root
        open={Boolean(commentPost)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setCommentPost(null);
            setReplyTarget(null);
            setMentionOpen(false);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="famo-comments-overlay" />
          <Dialog.Content
            dir={isRtl ? 'rtl' : 'ltr'}
            className="famo-comments-sheet"
            style={reelCommentViewport.sheetStyle}
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              commentsCloseRef.current?.focus({ preventScroll: true });
            }}
          >
            <header className="famo-comments-heading">
              <span className="famo-comments-handle" />
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2 pe-2">
                <Dialog.Title>{t('feed_moments.moments.comments')}</Dialog.Title>
                <button
                  type="button"
                  onClick={handleStartReelVideoComment}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
                >
                  <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t('feed_moments.comments_ui.video_comment_btn', {
                      defaultValue: 'تعليق بفيديو',
                    })}
                  </span>
                </button>
              </div>
              <Dialog.Close
                ref={commentsCloseRef}
                aria-label={t('feed_moments.post_card.close_comments')}
              >
                <X size={20} />
              </Dialog.Close>
            </header>

            {/* Scrollable Comments List */}
            <div className="famo-comments-list space-y-3">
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
                  const rootUserId = c.author?.id || c.user_id;
                  const canDeleteRoot = Boolean(
                    user?.id &&
                      ((rootUserId && String(rootUserId) === String(user.id)) ||
                        isCommentPostOwner)
                  );
                  const isConfirmingRoot = String(confirmDeleteCommentId) === String(c.id);
                  const isDeletingRoot = String(deletingCommentId) === String(c.id);
                  return (
                    <div key={c.id} className="space-y-1.5">
                      <div className="flex items-start gap-2.5 rounded-2xl bg-gray-50 px-3 py-2 dark:bg-slate-800/80">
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
                          <p className="truncate text-xs font-semibold text-gray-900 dark:text-slate-100">
                            {authorName}
                          </p>
                          <p className="break-words text-sm text-gray-700 dark:text-slate-200" dir="auto">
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
                              className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-200 bg-fuchsia-50 px-2.5 py-1 text-xs font-bold text-fuchsia-700 hover:bg-fuchsia-100 dark:border-fuchsia-500/40 dark:bg-fuchsia-950/50 dark:text-fuchsia-200 dark:hover:bg-fuchsia-900/60"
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
                          className="text-xs font-medium text-gray-400 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300"
                        >
                          {t('feed_moments.post_card.reply')}
                        </button>

                        {isCommentPostOwner && (
                          <button
                            type="button"
                            onClick={() => handleStartReelVideoReply(c, c.id)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
                          >
                            <Video className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {t('feed_moments.comments_ui.creator_reply_video_btn', {
                                defaultValue: 'الرد بفيديو',
                              })}
                            </span>
                          </button>
                        )}

                        {canDeleteRoot && !isConfirmingRoot && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCommentId(c.id)}
                            aria-label={t('feed_moments.comments_ui.delete_comment_aria', {
                              defaultValue: 'Delete comment',
                            })}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {t('feed_moments.post_card.delete', { defaultValue: 'Delete' })}
                            </span>
                          </button>
                        )}

                        {canDeleteRoot && isConfirmingRoot && (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 dark:border-rose-500/40 dark:bg-rose-950/50">
                            <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-200">
                              {t('feed_moments.comments_ui.delete_comment_confirm', {
                                defaultValue: 'Delete comment?',
                              })}
                            </span>
                            <button
                              type="button"
                              disabled={isDeletingRoot}
                              onClick={() => void handleConfirmDeleteReelComment(c)}
                              className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              {isDeletingRoot ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                t('feed_moments.post_card.delete', { defaultValue: 'Delete' })
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isDeletingRoot}
                              onClick={() => setConfirmDeleteCommentId(null)}
                              className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                            >
                              {t('feed_moments.post_card.cancel', { defaultValue: 'Cancel' })}
                            </button>
                          </div>
                        )}
                      </div>

                      {c.replies?.length > 0 && (
                        <div className="ms-7 space-y-1.5">
                          {c.replies.map((r) => {
                            const replyVideoId = r.videoPostId || r.video_post_id || null;
                            const replyUserId = r.author?.id || r.user_id;
                            const canDeleteReply = Boolean(
                              user?.id &&
                                ((replyUserId && String(replyUserId) === String(user.id)) ||
                                  isCommentPostOwner)
                            );
                            const isConfirmingReply = String(confirmDeleteCommentId) === String(r.id);
                            const isDeletingReply = String(deletingCommentId) === String(r.id);
                            return (
                              <div key={r.id} className="rounded-xl bg-indigo-50/75 px-3 py-1.5 dark:bg-indigo-950/45">
                                <p className="text-xs font-semibold text-gray-900 dark:text-slate-100">
                                  {r.author?.name || t('feed_moments.common.famo_member')}
                                </p>
                                <p className="break-words text-xs text-gray-700 dark:text-slate-200" dir="auto">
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
                                    className="mt-1 inline-flex items-center gap-1 rounded-lg border border-fuchsia-200 bg-white px-2 py-0.5 text-[11px] font-bold text-fuchsia-700 hover:bg-fuchsia-50 dark:border-fuchsia-500/40 dark:bg-fuchsia-950/60 dark:text-fuchsia-200"
                                  >
                                    <Clapperboard className="h-3 w-3" aria-hidden="true" />
                                    <span>
                                      {t('feed_moments.comments_ui.watch_video_reply', {
                                        defaultValue: 'مشاهدة فيديو الرد',
                                      })}
                                    </span>
                                  </button>
                                )}
                                <div className="mt-1 flex flex-wrap items-center gap-3">
                                  {isCommentPostOwner && (
                                    <button
                                      type="button"
                                      onClick={() => handleStartReelVideoReply(r, c.id)}
                                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400"
                                    >
                                      <Video className="h-3 w-3" aria-hidden="true" />
                                      <span>
                                        {t('feed_moments.comments_ui.creator_reply_video_btn', {
                                          defaultValue: 'الرد بفيديو',
                                        })}
                                      </span>
                                    </button>
                                  )}
                                  {canDeleteReply && !isConfirmingReply && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCommentId(r.id)}
                                      aria-label={t('feed_moments.comments_ui.delete_comment_aria', {
                                        defaultValue: 'Delete comment',
                                      })}
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 transition hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                                    >
                                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                                      <span>
                                        {t('feed_moments.post_card.delete', { defaultValue: 'Delete' })}
                                      </span>
                                    </button>
                                  )}
                                  {canDeleteReply && isConfirmingReply && (
                                    <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 dark:border-rose-500/40 dark:bg-rose-950/50">
                                      <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-200">
                                        {t('feed_moments.comments_ui.delete_comment_confirm', {
                                          defaultValue: 'Delete comment?',
                                        })}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={isDeletingReply}
                                        onClick={() => void handleConfirmDeleteReelComment(r)}
                                        className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                      >
                                        {isDeletingReply ? (
                                          <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                                        ) : (
                                          t('feed_moments.post_card.delete', { defaultValue: 'Delete' })
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isDeletingReply}
                                        onClick={() => setConfirmDeleteCommentId(null)}
                                        className="text-[10px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                                      >
                                        {t('feed_moments.post_card.cancel', { defaultValue: 'Cancel' })}
                                      </button>
                                    </div>
                                  )}
                                </div>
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

            {/* Pinned Keyboard-Safe Compose Area (Identical to Home PostCard) */}
            <div className="famo-comments-compose">
              {replyTarget && (
                <div className="flex items-center justify-between text-xs text-indigo-600">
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
                    <X size={16} />
                  </button>
                </div>
              )}

              {mentionOpen && user?.id && (
                <div className="famo-comment-mentions">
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
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {QUICK_BAR_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    disabled={commentSending}
                    onClick={() => handleSelectReelEmoji(emoji)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-50 text-base transition touch-manipulation hover:scale-110 hover:bg-amber-50"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSendComment} className="famo-comments-compose-row">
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
                    'famo-comment-mention-toggle transition touch-manipulation',
                    mentionOpen && 'border-indigo-500 bg-indigo-600 text-white'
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
                  className="flex-1 rounded-full bg-gray-100 px-4 py-2 text-gray-900 outline-none focus:ring-2 focus:ring-indigo-300"
                />

                <button
                  type="submit"
                  disabled={!commentDraft.trim() || commentSending}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white transition hover:bg-indigo-600 disabled:opacity-45"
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
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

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

      {/* Locked Video Gift Eligibility Modal */}
      {lockedGiftPost && (
        <VideoGiftLockedModal
          open={Boolean(lockedGiftPost)}
          onOpenChange={(next) => {
            if (!next) setLockedGiftPost(null);
          }}
          isOwner={Boolean(
            user?.id &&
              lockedGiftPost &&
              String(user.id) === String(lockedGiftPost.author?.id || lockedGiftPost.user_id)
          )}
          authorName={lockedGiftPost?.author?.name || ''}
          onNavigateMonetization={() => {
            setLockedGiftPost(null);
            stopAllPostPlayback();
            onClose?.();
            navigate('/creator');
          }}
        />
      )}

      {/* Quote / Extract Original Audio Modal */}
      {quoteAudioPost && (
        <QuoteAudioModal
          open={Boolean(quoteAudioPost)}
          onOpenChange={(next) => !next && setQuoteAudioPost(null)}
          post={quoteAudioPost}
          isAr={String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar')}
        />
      )}

      {/* Share Dialog */}
      {sharePost && (
        <ContentShareDialog
          open={Boolean(sharePost)}
          onOpenChange={(next) => !next && setSharePost(null)}
          content={{ kind: 'post', id: sharePost.id }}
          onShared={(res) => {
            if (res?.success && res.count != null && Number.isFinite(Number(res.count))) {
              const count = Number(res.count);
              patchPost(sharePost.id, (p) => ({
                ...p,
                share_count: count,
                sharesCount: count,
                counts: { ...(p.counts || {}), shares: count },
              }));
            }
          }}
        />
      )}

      {/* Post Likers Modal */}
      <PostLikersDialog
        postId={likersPost?.id}
        open={Boolean(likersPost)}
        onOpenChange={(next) => !next && setLikersPost(null)}
        initialCount={Number(likersPost?.likesCount ?? likersPost?.like_count ?? 0)}
        onBeforeNavigate={() => {
          stopAllPostPlayback();
          onClose?.();
        }}
      />

      {/* Video Reply Format Choice Dialog (Moment vs Long-Form Video Post) */}
      <Dialog.Root
        open={Boolean(videoReplyChoice)}
        onOpenChange={(next) => {
          if (!next) setVideoReplyChoice(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[124] bg-black/65 backdrop-blur-xs" />
          <Dialog.Content
            dir={isRtl ? 'rtl' : 'ltr'}
            className="fixed left-1/2 top-1/2 z-[125] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <Dialog.Title className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('feed_moments.video_reply.choice_title', {
                    defaultValue: 'Choose video format',
                  })}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('feed_moments.video_reply.choice_subtitle', {
                    defaultValue: 'Record a quick Moment or publish a full Long-Form Video Post',
                  })}
                </Dialog.Description>
              </div>
              <Dialog.Close
                aria-label={t('feed_moments.post_card.cancel', { defaultValue: 'Close' })}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Dialog.Close>
            </div>
            <div className="grid gap-2.5">
              <button
                type="button"
                onClick={() => handleNavigateReelVideoChoice('moment')}
                className="flex items-center gap-3 rounded-xl border border-fuchsia-200 bg-fuchsia-50 px-4 py-3 text-start transition hover:bg-fuchsia-100 dark:border-fuchsia-500/40 dark:bg-fuchsia-950/50 dark:hover:bg-fuchsia-900/60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-600 to-rose-500 text-white">
                  <Clapperboard className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {t('feed_moments.video_reply.choice_moment', {
                      defaultValue: 'Short Moment',
                    })}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {t('feed_moments.video_reply.choice_moment_desc', {
                      defaultValue: 'Quick vertical 9:16 video clip',
                    })}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleNavigateReelVideoChoice('long')}
                className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-start transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white">
                  <Video className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {t('feed_moments.video_reply.choice_long', {
                      defaultValue: 'Long-Form Video Post',
                    })}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {t('feed_moments.video_reply.choice_long_desc', {
                      defaultValue: 'Upload or edit a full video post',
                    })}
                  </p>
                </div>
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Report / DMCA Copyright Dialog */}
      <ReportPostDialog
        post={reportTarget?.post || null}
        audioMode={Boolean(reportTarget?.audioMode)}
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
      />

      {/* Owner Settings Dialog (Privacy, Move to Album, Delete) */}
      <PostOwnerManageDialog
        open={Boolean(ownerManagePost)}
        onOpenChange={(next) => {
          if (!next) setOwnerManagePost(null);
        }}
        post={ownerManagePost}
        onUpdated={(patched) => {
          if (!patched?.id) return;
          patchPost(patched.id, (prev) => ({ ...prev, ...patched }));
          setOwnerManagePost(patched);
        }}
        onDeleted={(deletedId) => {
          const remainingCount = posts.filter((p) => String(p.id) !== String(deletedId)).length;
          setPosts((prev) => prev.filter((p) => String(p.id) !== String(deletedId)));
          setOwnerManagePost(null);
          if (remainingCount === 0) {
            stopAllPostPlayback();
            onClose?.();
          }
        }}
      />
    </div>
  );

  if (onClose && typeof document !== 'undefined') {
    return createPortal(reelContent, document.body);
  }
  return reelContent;
}
