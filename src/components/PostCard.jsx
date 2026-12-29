import FamoHeartMark from '@/components/FamoHeartMark';
import { insertCommentEmoji, insertCommentMention, sendPostComment } from '@/lib/commentMentions';
import PostCaption from './PostCaption';
import { applyVideoSound } from '@/lib/videoSoundPreference';
import { attachCommentIdentity } from '@/lib/publicIdentity';
import { resolveBusinessLogoUrl } from '@/lib/avatarPolicy';
import VideoSoundButton from '@/components/VideoSoundButton';
import useSilentPreview from '@/hooks/useSilentPreview';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { playbackState, readPlayback, savePlayback, restorePlayback } from '@/lib/mediaResume';
import { createPortal } from 'react-dom';
import FamoEmptyState from '@/components/FamoEmptyState';
import React, { Suspense, lazy, useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
const PostGiftPanel = lazy(() => import('@/components/PostGiftPanel'));
const VideoGiftLockedModal = lazy(() => import('@/components/posts/VideoGiftLockedModal'));
const FriendsPicker = lazy(() => import('./FriendsPicker'));
const RepostDialog = lazy(() => import('./RepostDialog'));
const ContentShareDialog = lazy(() => import('@/components/ContentShareDialog'));
const MediaViewer = lazy(() => import('@/components/MediaViewer'));
const PostPrivacySettings = lazy(() => import('@/components/profile/PostPrivacySettings'));
const PostLikersDialog = lazy(() => import('@/components/posts/PostLikersDialog'));
const ReelsFeed = lazy(() => import('@/components/posts/ReelsFeed'));
const LongVideoPlayerModal = lazy(() => import('@/components/posts/LongVideoPlayerModal'));
const ReportPostDialog = lazy(() => import('@/components/posts/ReportPostDialog'));
const PostOwnerManageDialog = lazy(() => import('@/components/posts/PostOwnerManageDialog'));
import { useToast } from '@/components/ui/use-toast';
import {
  Heart,
  MessageCircle,
  Repeat2,
  Bookmark,
  Gift,
  Eye,
  Play,
  Loader2,
  X,
  MoreVertical,
  Share2,
  Volume2,
  VolumeX,
  Clapperboard,
  Video,
  ExternalLink,
  Megaphone,
  ShieldCheck,
  Trash2,
  Check,
  Copy,
  CornerDownLeft,
  Download,
  Film,
  Layers,
  Lock,
  Pencil,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { loadPostEngagement } from '@/lib/postEngagement';
import { nextViewCount } from '@/lib/postMedia';
import * as Dialog from '@radix-ui/react-dialog';
import './wall-experience.css';
import useCommentViewport from '@/hooks/useCommentViewport';
import ProfileIdentity from '@/components/ProfileIdentity';
import { BusinessCategoryChip, PromotedDisclosureChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import BusinessPageEmbedCard from '@/components/business/BusinessPageEmbedCard';
import { recordAdCampaignEvent } from '@/lib/phase6Service';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import { ensureStudioSvgFilters, getFilterCss } from '@/lib/postFilters';
import {
  deleteComment,
  deleteMyPost,
  formatTimeAgo,
  normalizeAudio,
  normalizePost,
  normalizeTextOverlays,
  recordViewProgress,
  updateComment,
  updateMyPost,
} from '@/lib/postsService';
import PostAudioBadge from '@/components/posts/PostAudioBadge';
import { getPostTemplateBadge } from '@/lib/studioTemplates';
import FamoVideoWatermark from '@/components/posts/FamoVideoWatermark';
import { downloadVideoWithFamoWatermark } from '@/lib/videoWatermarkDownload';
import { formatEpisodeDuration, isLongFormVideo } from '@/lib/videoFormatHelpers';
import CommentEmojiPopover, { QUICK_BAR_EMOJIS } from '@/components/posts/CommentEmojiPopover';
import { InteractiveMediaOverlays } from '@/components/posts/VideoPostPlayer';
import PostSeriesBar from '@/components/posts/PostSeriesBar';
import {
  claimPlayback,
  postAudioPlayer,
  releasePlayback,
  stopAllPostPlayback,
  useElementSize,
  useInView,
  useVoiceRoomActive,
} from '@/components/posts/postPlayback';

const FIRST_PROGRESS_MS = 3000;
const PROGRESS_INTERVAL_MS = 10000;
const MIN_FINAL_PROGRESS_MS = 1500;

export default function PostCard({
  post,
  currentUserId,
  variant = 'light',
  onUpdate,
  onOpenMedia,
  mediaActionHost,
  silentPreview = false,
  previewBlocked = false,
  initialOpenComments = false,
  highlightCommentId = null,
  hideSeriesBar = false,
}) {
  const { t, i18n } = useTranslation();
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const isArabic = activeLocale.startsWith('ar');
  const isRtl = i18n.dir() === 'rtl';
  const isDark = variant === 'dark';

  const { requireQuality } = useQualityGate();
  const navigate = useNavigate();
  const { toast } = useToast();
  const voiceActive = useVoiceRoomActive();
  const [setMediaSizeRef, mediaSize] = useElementSize();
  const [setInViewRef, cardInView] = useInView({ threshold: 0.5 });

  const [shareOpen, setShareOpen] = useState(false);
  const [showLikers, setShowLikers] = useState(false);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState(null);
  const [deletingCommentId, setDeletingCommentId] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [copiedCommentId, setCopiedCommentId] = useState(null);
  const copyTimerRef = useRef(null);
  const [videoReplyChoice, setVideoReplyChoice] = useState(null);
  const videoViewTriggeredRef = useRef(null);
  const [localActionHost, setLocalActionHost] = useState(null);
  const actionHost = mediaActionHost || localActionHost;
  const openFromMedia = (action) => {
    actionHost?.dismiss();
    requestAnimationFrame(action);
  };

  const initialLiked = Boolean(post.is_liked ?? post.viewerLiked);
  const initialSaved = Boolean(post.is_saved ?? post.viewerSaved);
  const [liked, setLiked] = useState(initialLiked);
  const [saved, setSaved] = useState(initialSaved);
  const [likeCount, setLikeCount] = useState(Number(post.like_count ?? post.likesCount ?? 0));
  const [commentCount, setCommentCount] = useState(Number(post.comment_count ?? post.commentsCount ?? 0));
  const [saveCount, setSaveCount] = useState(Number(post.save_count ?? post.savesCount ?? post.counts?.saves ?? 0));
  const [shareCount, setShareCount] = useState(Number(post.share_count ?? post.sharesCount ?? post.counts?.shares ?? 0));
  const [repostCount, setRepostCount] = useState(Number(post.repost_count ?? post.counts?.reposts ?? 0));

  useEffect(() => {
    setLikeCount(Number(post.like_count ?? post.likesCount ?? 0));
    setLiked(Boolean(post.is_liked ?? post.viewerLiked));
  }, [post.id, post.like_count, post.likesCount, post.is_liked, post.viewerLiked]);

  useEffect(() => {
    setSaved(Boolean(post.is_saved ?? post.viewerSaved));
    setSaveCount(Number(post.save_count ?? post.savesCount ?? post.counts?.saves ?? 0));
  }, [post.id, post.is_saved, post.viewerSaved, post.save_count, post.savesCount, post.counts?.saves]);

  useEffect(() => {
    setCommentCount(Number(post.comment_count ?? post.commentsCount ?? 0));
  }, [post.id, post.comment_count, post.commentsCount]);

  useEffect(() => {
    setShareCount(Number(post.share_count ?? post.sharesCount ?? post.counts?.shares ?? 0));
    setRepostCount(Number(post.repost_count ?? post.counts?.reposts ?? 0));
  }, [post.id, post.share_count, post.sharesCount, post.repost_count, post.counts?.shares, post.counts?.reposts]);

  const refreshCommentCount = async () => {
    try {
      const counts = await loadPostEngagement(supabase, [post.id], currentUserId);
      const value = counts.get(String(post.id));
      if (value) setCommentCount(value.comment_count);
    } catch {
      /* Keep the last confirmed count */
    }
  };

  const [viewCount, setViewCount] = useState(Number(post.view_count ?? post.viewsCount ?? 0));
  const prevViewPostIdRef = useRef(post.id);
  useEffect(() => {
    const incoming = Math.max(0, Number(post.view_count ?? post.viewsCount ?? 0));
    if (String(prevViewPostIdRef.current) !== String(post.id)) {
      prevViewPostIdRef.current = post.id;
      videoViewTriggeredRef.current = null;
      setViewCount(incoming);
    } else if (incoming > 0) {
      setViewCount((prev) => Math.max(prev, incoming));
    }
  }, [post.id, post.view_count, post.viewsCount]);

  const applyServerViewCount = useCallback(
    (res) => {
      if (!res?.success) return;
      setViewCount((current) => {
        const computed = nextViewCount(current, res);
        const resolved = computed === 0 && current > 0 ? current : Math.max(current, computed);
        if (
          resolved !== current ||
          (res.view_count != null && Number.isFinite(Number(res.view_count)))
        ) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('famo-post-view-updated', {
                detail: { postId: post.id, viewCount: resolved },
              })
            );
          }
        }
        return resolved;
      });
    },
    [post.id]
  );

  useEffect(() => {
    const onViewUpdated = (event) => {
      const detail = event?.detail;
      if (!detail || String(detail.postId) !== String(post.id)) return;
      const next = Number(detail.viewCount);
      if (Number.isFinite(next) && next >= 0) {
        setViewCount((prev) => (next === 0 && prev > 0 ? prev : Math.max(prev, next)));
      }
    };
    const onPostShared = (event) => {
      const detail = event?.detail;
      if (!detail || String(detail.postId) !== String(post.id)) return;
      const next = Number(detail.count);
      if (Number.isFinite(next) && next >= 0) {
        setShareCount(next);
      }
    };
    const onEngagementUpdated = (event) => {
      const detail = event?.detail;
      if (!detail || String(detail.postId) !== String(post.id)) return;
      if (typeof detail.liked === 'boolean') setLiked(detail.liked);
      if (detail.likeCount != null && Number.isFinite(Number(detail.likeCount))) {
        setLikeCount(Math.max(0, Number(detail.likeCount)));
      }
      if (typeof detail.saved === 'boolean') setSaved(detail.saved);
      if (detail.saveCount != null && Number.isFinite(Number(detail.saveCount))) {
        setSaveCount(Math.max(0, Number(detail.saveCount)));
      }
      if (detail.commentCount != null && Number.isFinite(Number(detail.commentCount))) {
        setCommentCount(Math.max(0, Number(detail.commentCount)));
      }
    };
    window.addEventListener('famo-post-view-updated', onViewUpdated);
    window.addEventListener('famo-post-shared', onPostShared);
    window.addEventListener('famo-post-engagement-updated', onEngagementUpdated);
    return () => {
      window.removeEventListener('famo-post-view-updated', onViewUpdated);
      window.removeEventListener('famo-post-shared', onPostShared);
      window.removeEventListener('famo-post-engagement-updated', onEngagementUpdated);
    };
  }, [post.id]);

  const [showComments, setShowComments] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportAudioMode, setReportAudioMode] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showPostPermissions, setShowPostPermissions] = useState(false);
  const [showOwnerAlbumDialog, setShowOwnerAlbumDialog] = useState(false);
  const [showRepostConfirm, setShowRepostConfirm] = useState(false);
  const [activeLongVideoPost, setActiveLongVideoPost] = useState(null);
  const [downloadingVideo, setDownloadingVideo] = useState(false);
  const [comments, setComments] = useState([]);

  const author = {
    id: post.user_id || post.author?.id,
    profile_id: post.user_profile_id ?? post.author?.profileId,
    name: post.user_name || post.author?.name,
    avatar_url: post.user_avatar || post.author?.avatarUrl,
    ...(post.identity || post.profiles || {}),
  };
  const identityFor = useSharedIdentities([
    author,
    ...comments.flatMap((comment) => [
      { ...comment.profiles, id: comment.user_id },
      ...(comment.replies || []).map((reply) => reply.profiles),
    ]),
  ]);

  const [newComment, setNewComment] = useState('');
  const [mentionOpen, setMentionOpen] = useState(false);
  const [commentError, setCommentError] = useState('');
  const commentLock = useRef(false);
  const commentScope = useRef(null);
  const commentKey = `${String(post.id)}:${String(currentUserId)}`;
  if (commentScope.current?.key !== commentKey) {
    commentScope.current = { key: commentKey, active: true };
  }
  useEffect(() => {
    const scope = commentScope.current;
    scope.active = true;
    return () => {
      scope.active = false;
    };
  }, [commentKey]);

  const [replyTo, setReplyTo] = useState(null);
  const [replyContent, setReplyContent] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [showGiftPanel, setShowGiftPanel] = useState(false);
  const [showGiftLockedModal, setShowGiftLockedModal] = useState(false);
  const [postGifts, setPostGifts] = useState([]);
  const [showGifts, setShowGifts] = useState(false);
  const [loadingGifts, setLoadingGifts] = useState(false);

  const videoRef = useRef(null);
  const [videoSize, setVideoSize] = useState(null);
  const [videoFrameReady, setVideoFrameReady] = useState(false);
  const previewMuted = useRef(true);
  const [cardMuted, setCardMuted] = useState(true);
  const [templateBadge, setTemplateBadge] = useState(null);

  const mediaUrl = post.media_url || post.mediaUrl || null;
  const thumbnailUrl = post.thumbnail_url || post.thumbnailUrl || null;
  const postType = post.type === 'image' ? 'photo' : post.type || 'photo';
  const filterCss = getFilterCss(post.filterPreset ?? post.filter_preset);
  const overlays = normalizeTextOverlays(post.textOverlays ?? post.text_overlays);
  const postAudio = post.audio || normalizeAudio(post.audio_track || post.post_audio_tracks);
  const musicUrl = postAudio?.audioUrl || postAudio?.audio_url || null;
  const audioVolume = post.audioVolume ?? post.audio_volume ?? 1;
  const originalAudio = post.originalAudio ?? post.original_audio ?? true;
  const rawTrimStart = post.trimStart ?? post.trim_start_sec ?? null;
  const rawTrimEnd = post.trimEnd ?? post.trim_end_sec ?? null;
  const hasTrim = rawTrimStart != null || rawTrimEnd != null;
  const trimStart = Math.max(0, Number(rawTrimStart) || 0);
  const trimEnd = rawTrimEnd != null && Number(rawTrimEnd) > trimStart ? Number(rawTrimEnd) : null;

  useEffect(() => {
    previewMuted.current = true;
    setCardMuted(true);
    setVideoSize(null);
    setVideoFrameReady(false);
  }, [mediaUrl, post.id]);

  useEffect(() => {
    let alive = true;
    setTemplateBadge(null);
    if (!post?.id || postType !== 'video') return undefined;
    void getPostTemplateBadge(post.id).then((badge) => {
      if (alive && badge) setTemplateBadge(badge);
    });
    return () => {
      alive = false;
    };
  }, [post?.id, postType]);

  const commentsButton = useRef(null);
  const commentInput = useRef(null);
  const commentsClose = useRef(null);
  const commentsListRef = useRef(null);
  const commentsPosition = useRef(0);
  const postElement = useRef(null);
  const commentViewport = useCommentViewport(showComments, postElement);
  const playbackBridge = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [showLightbox, setShowLightbox] = useState(false);
  const [showVideoReel, setShowVideoReel] = useState(false);
  const longVideoMode = postType === 'video' && isLongFormVideo(post);
  const authorHandle =
    post.business_page?.slug ||
    author?.username ||
    author?.settings?.username ||
    (author?.profile_id ? String(author.profile_id) : '');

  const handleDownloadPostVideo = async (event) => {
    event?.stopPropagation();
    if (!mediaUrl || downloadingVideo) return;
    setDownloadingVideo(true);
    try {
      const res = await downloadVideoWithFamoWatermark({
        videoUrl: mediaUrl,
        creatorHandle: authorHandle,
        postId: post.id,
        durationSeconds: post.duration_seconds ?? post.durationSeconds ?? 0,
      });
      toast({
        title: res.watermarked
          ? isArabic
            ? 'تم حفظ الفيديو بعلامة فامو المائية!'
            : 'Video saved with FAMO watermark!'
          : isArabic
          ? 'بدأ تنزيل الفيديو إلى جهازك'
          : 'Video download started',
      });
    } catch (err) {
      toast({
        title: isArabic ? 'تعذر تنزيل الفيديو' : 'Video download failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setDownloadingVideo(false);
    }
  };

  useEffect(() => {
    ensureStudioSvgFilters();
  }, []);

  const setCardElementRefs = useCallback(
    (node) => {
      postElement.current = node;
      setInViewRef(node);
    },
    [setInViewRef]
  );

  useSilentPreview(videoRef, silentPreview, previewBlocked || showComments || showVideoReel, previewMuted);

  // ---- Watch progress reporting (`record_post_view_progress`) -------------------------
  const watchRef = useRef({ watched: 0, lastTime: null, sent: 0, lastSentAt: 0, completed: false });
  const flushWatchProgress = useCallback(
    (force = false) => {
      if (!currentUserId || !post.id) return;
      const state = watchRef.current;
      const video = videoRef.current;
      const clipEnd = trimEnd ?? video?.duration ?? post.duration_seconds ?? post.durationSeconds ?? 0;
      const durationMs = Math.max(0, Math.round((Number(clipEnd || 0) - trimStart) * 1000));
      const unsent = state.watched - state.sent;
      const now = Date.now();
      const due =
        state.sent === 0
          ? state.watched >= FIRST_PROGRESS_MS
          : unsent >= PROGRESS_INTERVAL_MS && now - state.lastSentAt >= PROGRESS_INTERVAL_MS;
      const finalFlush = force && state.watched >= MIN_FINAL_PROGRESS_MS && unsent > 400;
      if (!due && !finalFlush) return;
      state.sent = state.watched;
      state.lastSentAt = now;
      void recordViewProgress(post.id, {
        watchMs: state.watched,
        durationMs,
        completed: state.completed,
      }).then((res) => applyServerViewCount(res));
    },
    [currentUserId, post.id, post.duration_seconds, post.durationSeconds, trimEnd, trimStart, applyServerViewCount]
  );

  const flushWatchRef = useRef(flushWatchProgress);
  useEffect(() => {
    flushWatchRef.current = flushWatchProgress;
  }, [flushWatchProgress]);

  useEffect(() => {
    watchRef.current = { watched: 0, lastTime: null, sent: 0, lastSentAt: 0, completed: false };
    return () => {
      flushWatchRef.current(true);
    };
  }, [post.id]);

  // Impression progress for photo/text posts when visible >= 2.5s
  const staticImpressionSent = useRef(false);
  useEffect(() => {
    staticImpressionSent.current = false;
  }, [post.id]);

  useEffect(() => {
    if (postType === 'video' || !currentUserId || !cardInView || staticImpressionSent.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      staticImpressionSent.current = true;
      void recordViewProgress(post.id, { watchMs: 2500, durationMs: 2500, completed: true }).then(
        (res) => applyServerViewCount(res)
      );
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [postType, currentUserId, cardInView, post.id, applyServerViewCount]);

  // ---- Voice room active -> mute card & pause licensed audio --------------------------
  useEffect(() => {
    if (!voiceActive) return;
    previewMuted.current = true;
    setCardMuted(true);
    if (videoRef.current) {
      videoRef.current.muted = true;
    }
    postAudioPlayer.pause();
  }, [voiceActive]);

  // ---- Sync licensed audio playback with mute state, visibility & voice rooms ---------
  const playbackOwnerKey = `card-${post.id}`;
  useEffect(() => {
    if (!musicUrl) return undefined;
    const video = videoRef.current;
    const isMediaEligible = postType === 'video' ? playing : cardInView;
    const shouldPlayLicensed =
      Boolean(isMediaEligible) &&
      !cardMuted &&
      !voiceActive &&
      !previewBlocked &&
      !showLightbox &&
      !showVideoReel &&
      !showComments;

    if (!shouldPlayLicensed) {
      releasePlayback(playbackOwnerKey);
      return undefined;
    }

    if (postType === 'video' && video) {
      // Keep volume > 0 so VideoSoundButton stays in unmuted state even when originalAudio is false
      video.volume = originalAudio === false ? 0.001 : 0.35;
    }

    claimPlayback(playbackOwnerKey, () => {
      previewMuted.current = true;
      setCardMuted(true);
      if (videoRef.current) videoRef.current.muted = true;
      postAudioPlayer.pause();
    });
    void postAudioPlayer.play(musicUrl, audioVolume);

    return () => {
      postAudioPlayer.pause();
      releasePlayback(playbackOwnerKey);
    };
  }, [
    musicUrl,
    postType,
    playing,
    cardInView,
    cardMuted,
    voiceActive,
    previewBlocked,
    showLightbox,
    showVideoReel,
    showComments,
    originalAudio,
    audioVolume,
    playbackOwnerKey,
  ]);

  // Pause photo licensed audio if scrolled away
  useEffect(() => {
    if (postType !== 'video' && !cardInView && !cardMuted) {
      setCardMuted(true);
    }
  }, [postType, cardInView, cardMuted]);

  const openMedia = () => {
    const inline = videoRef.current;
    const bridge = inline
      ? {
          url: mediaUrl,
          time: inline.currentTime,
          paused: inline.paused,
          muted: inline.muted,
          volume: inline.volume,
          rate: inline.playbackRate,
          restore: (state) => {
            if (!inline.isConnected) return;
            inline.currentTime = state.time;
            inline.muted = silentPreview ? previewMuted.current : state.muted;
            inline.volume = state.volume;
            inline.playbackRate = state.rate;
            applyVideoSound(inline);
            setCardMuted(inline.muted || inline.volume === 0);
            if (!silentPreview && !state.paused) {
              inline
                .play()
                .then(() => setPlaying(true))
                .catch(() => setPlaying(false));
            }
          },
        }
      : null;
    playbackBridge.current = bridge;
    inline?.pause();
    postAudioPlayer.pause();
    if (postType === 'video') {
      stopAllPostPlayback();
      void recordVideoView();
    }
    if (onOpenMedia) {
      onOpenMedia(post.id, bridge, postType);
    } else if (postType === 'video') {
      setShowVideoReel(true);
    } else {
      setShowLightbox(true);
    }
  };

  useEffect(
    () => () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    },
    []
  );

  const fetchPostGifts = async () => {
    setLoadingGifts(true);
    try {
      const { data } = await supabase
        .from('post_gifts')
        .select(
          `
          id, gems_awarded, coins_spent, created_at,
          sender:sender_id (name, avatar_url, profile_id),
          gift:gift_id (name_en, name_ar, icon_url)
        `
        )
        .eq('post_id', post.id)
        .order('created_at', { ascending: false })
        .limit(20);
      setPostGifts(data || []);
    } finally {
      setLoadingGifts(false);
    }
  };

  const handleLike = async () => {
    if (!currentUserId) return;
    const prev = liked;
    setLiked(!liked);
    setLikeCount(prev ? likeCount - 1 : likeCount + 1);
    try {
      const { data, error } = await supabase.rpc('toggle_post_like', { p_post_id: post.id });
      if (error) throw error;
      setLiked(data.liked);
      setLikeCount(Number(data.like_count));
    } catch {
      setLiked(prev);
      setLikeCount(prev ? likeCount + 1 : likeCount - 1);
    }
  };

  const handleSave = async () => {
    if (!currentUserId) return;
    const prev = saved;
    setSaved(!prev);
    setSaveCount((c) => Math.max(0, prev ? c - 1 : c + 1));
    try {
      await supabase.rpc('toggle_post_save', { p_post_id: post.id });
    } catch {
      setSaved(prev);
      setSaveCount((c) => Math.max(0, prev ? c + 1 : c - 1));
    }
  };

  const handleShare = () => {
    if (actionHost) openFromMedia(() => setShareOpen(true));
    else setShareOpen(true);
  };

  const recordVideoView = useCallback(async () => {
    if (!currentUserId || !post.id) return;
    if (String(videoViewTriggeredRef.current) === String(post.id)) return;
    videoViewTriggeredRef.current = post.id;
    try {
      const { data, error: viewErr } = await supabase.rpc('increment_post_view_with_cooldown', {
        p_post_id: post.id,
        p_user_id: currentUserId,
      });
      if (!viewErr && data?.success) {
        applyServerViewCount(data);
      }
    } catch {
      /* ignore analytics error */
    }
  }, [currentUserId, post.id, applyServerViewCount]);

  const fetchComments = useCallback(async () => {
    setLoadingComments(true);
    try {
      const { data } = await supabase
        .from('post_comments')
        .select('*, replies:post_comments(id, user_id, content, created_at, edited_at, video_post_id, is_active)')
        .eq('post_id', post.id)
        .eq('is_active', true)
        .is('parent_id', null)
        .order('created_at', { ascending: true })
        .limit(50);
      const filtered = (data || []).map((row) => ({
        ...row,
        replies: (row.replies || []).filter((r) => r.is_active !== false),
      }));
      setComments(await attachCommentIdentity(supabase, filtered));
    } finally {
      setLoadingComments(false);
    }
  }, [post.id]);

  const canDeleteCommentItem = useCallback(
    (item) => {
      if (!currentUserId || !item) return false;
      const itemUserId = item.user_id || item.author?.id;
      const postOwnerId = post?.user_id || post?.author?.id || null;
      return Boolean(
        (itemUserId && String(itemUserId) === String(currentUserId)) ||
          (postOwnerId && String(postOwnerId) === String(currentUserId))
      );
    },
    [currentUserId, post?.user_id, post?.author?.id]
  );

  const canEditCommentItem = useCallback(
    (item) => {
      if (!currentUserId || !item) return false;
      const itemUserId = item.user_id || item.author?.id;
      return Boolean(itemUserId && String(itemUserId) === String(currentUserId));
    },
    [currentUserId]
  );

  const handleStartEditComment = (item) => {
    if (!item?.id) return;
    const initialText = String(item.content || '');
    setConfirmDeleteCommentId(null);
    setReplyTo(null);
    setReplyContent('');
    setMentionOpen(false);
    setCommentError('');
    setEditingCommentId(item.id);
    setEditingCommentText(initialText);
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => {
        const input = commentInput.current;
        if (input) {
          input.focus({ preventScroll: true });
          try {
            input.setSelectionRange(initialText.length, initialText.length);
          } catch {
            /* ignore selection error on unsupported inputs */
          }
        }
        document
          .getElementById(`post-comment-${item.id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const handleCancelEditComment = () => {
    setEditingCommentId(null);
    setEditingCommentText('');
    setCommentError('');
  };

  let editingCommentItem = null;
  if (editingCommentId != null) {
    for (const root of comments) {
      if (String(root.id) === String(editingCommentId)) {
        editingCommentItem = root;
        break;
      }
      const matchedReply = (root.replies || []).find(
        (r) => String(r.id) === String(editingCommentId)
      );
      if (matchedReply) {
        editingCommentItem = matchedReply;
        break;
      }
    }
  }

  const handleSaveEditComment = async (item) => {
    if (!item?.id || savingCommentEdit) return;
    const trimmed = String(editingCommentText || '').trim();
    if (!trimmed) {
      toast({
        variant: 'destructive',
        title: t('feed_moments.comments_ui.edit_failed_title', {
          defaultValue: 'Could not update comment',
        }),
        description: t('feed.errors.empty', { defaultValue: 'Comment cannot be empty.' }),
      });
      return;
    }
    if (trimmed === String(item.content || '').trim()) {
      handleCancelEditComment();
      return;
    }
    setSavingCommentEdit(true);
    try {
      const res = await updateComment(item.id, trimmed);
      if (!res?.success) {
        toast({
          variant: 'destructive',
          title: t('feed_moments.comments_ui.edit_failed_title', {
            defaultValue: 'Could not update comment',
          }),
          description: res?.message || t('feed_moments.post_card.try_again'),
        });
        return;
      }
      const nextContent = res.content ?? trimmed;
      const nextEditedAt = res.editedAt ?? new Date().toISOString();
      setComments((prev) =>
        prev.map((root) => ({
          ...(String(root.id) === String(item.id)
            ? { ...root, content: nextContent, edited_at: nextEditedAt, editedAt: nextEditedAt }
            : root),
          replies: (root.replies || []).map((r) =>
            String(r.id) === String(item.id)
              ? { ...r, content: nextContent, edited_at: nextEditedAt, editedAt: nextEditedAt }
              : r
          ),
        }))
      );
      handleCancelEditComment();
    } finally {
      setSavingCommentEdit(false);
    }
  };

  const handleCopyComment = async (item) => {
    const text = String(item?.content || '').trim();
    if (!text) return;
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedCommentId(item.id);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedCommentId(null);
      }, 2000);
      toast({
        title: t('feed_moments.comments_ui.copied_toast', {
          defaultValue: 'Comment copied',
        }),
      });
    }
  };

  const handleConfirmDeleteComment = async (item) => {
    if (!item?.id || deletingCommentId) return;
    setDeletingCommentId(item.id);
    try {
      const res = await deleteComment(item.id);
      if (!res?.success) {
        toast({
          variant: 'destructive',
          title: t('feed_moments.post_card.delete_failed_title', {
            defaultValue: 'Could not delete',
          }),
          description: res?.message || t('feed_moments.post_card.try_again'),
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
      setCommentCount((c) => Math.max(0, c - deletedCount));
      setConfirmDeleteCommentId(null);
    } finally {
      setDeletingCommentId(null);
    }
  };

  useEffect(() => {
    if (initialOpenComments || highlightCommentId) {
      setShowComments(true);
      void fetchComments();
    }
  }, [initialOpenComments, highlightCommentId, fetchComments]);

  useEffect(() => {
    if (!showComments || highlightCommentId) return;
    if (commentsListRef.current) {
      commentsListRef.current.scrollTop = commentsPosition.current;
    }
  }, [showComments, highlightCommentId]);

  useEffect(() => {
    if (!showComments || !highlightCommentId || comments.length === 0) return undefined;
    const timer = window.setTimeout(() => {
      const targetEl = document.getElementById(`post-comment-${highlightCommentId}`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [showComments, highlightCommentId, comments]);

  const handleToggleComments = () => {
    if (!showComments) void fetchComments();
    setShowComments(!showComments);
  };

  const submitComment = async (content, parentId = null) => {
    if (!content.trim() || !currentUserId || commentLock.current) return;
    const scope = commentScope.current;
    commentLock.current = true;
    setSubmittingComment(true);
    setCommentError('');
    try {
      await sendPostComment(supabase, { postId: post.id, content, parentId });
      if (commentScope.current !== scope || !scope.active) return;
      if (parentId != null) {
        setReplyContent('');
        setReplyTo(null);
      } else {
        setNewComment('');
      }
      setMentionOpen(false);
      void fetchComments();
      void refreshCommentCount();
    } catch (error) {
      if (commentScope.current === scope && scope.active) setCommentError(error.message);
    } finally {
      commentLock.current = false;
      if (commentScope.current === scope && scope.active) setSubmittingComment(false);
    }
  };

  const handleSubmitComment = () => submitComment(newComment);
  const handleSubmitReply = (parentId) => submitComment(replyContent, parentId);

  const selectCommentFriend = (person) => {
    const input = commentInput.current;
    const isEditing = Boolean(editingCommentItem);
    const text = isEditing ? editingCommentText : replyTo ? replyContent : newComment;
    try {
      const next = insertCommentMention(
        text,
        person,
        input?.selectionStart ?? text.length,
        input?.selectionEnd ?? text.length
      );
      if (isEditing) setEditingCommentText(next.text);
      else if (replyTo) setReplyContent(next.text);
      else setNewComment(next.text);
      setMentionOpen(false);
      setCommentError('');
      requestAnimationFrame(() => {
        input?.focus({ preventScroll: true });
        input?.setSelectionRange(next.cursor, next.cursor);
      });
    } catch {
      setCommentError(t('feed_moments.post_card.friend_unavailable'));
    }
  };

  const handleSelectCommentEmoji = (emoji) => {
    const input = commentInput.current;
    const isEditing = Boolean(editingCommentItem);
    const text = isEditing ? editingCommentText : replyTo ? replyContent : newComment;
    const next = insertCommentEmoji(
      text,
      emoji,
      input?.selectionStart ?? text.length,
      input?.selectionEnd ?? text.length
    );
    if (isEditing) setEditingCommentText(next.text);
    else if (replyTo) setReplyContent(next.text);
    else setNewComment(next.text);
    setCommentError('');
    requestAnimationFrame(() => {
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const isPostOwner = Boolean(
    currentUserId && post.user_id && String(currentUserId) === String(post.user_id)
  );

  const handleStartVideoComment = () => {
    if (!currentUserId) {
      navigate('/auth');
      return;
    }
    const normalized = normalizePost(post) || post;
    setVideoReplyChoice({ mode: 'comment', sourcePost: normalized });
  };

  const handleStartVideoReplyToComment = (commentItem, parentCommentId = null) => {
    if (!isPostOwner) return;
    const prof = identityFor({ ...commentItem.profiles, id: commentItem.user_id });
    setVideoReplyChoice({
      mode: 'reply',
      postId: post.id,
      commentId: String(commentItem.id),
      replyToComment: {
        postId: post.id,
        commentId: String(commentItem.id),
        parentId: Number(parentCommentId || commentItem.id),
        authorName: prof?.name || t('feed_moments.common.famo_member'),
        authorAvatar: prof?.avatar_url || '',
        commentText: commentItem.content || '',
      },
    });
  };

  const handleNavigateVideoReplyChoice = (targetKind) => {
    if (!videoReplyChoice) return;
    const choice = videoReplyChoice;
    setVideoReplyChoice(null);
    setShowComments(false);
    const basePath = targetKind === 'long' ? '/new-post' : '/create-moment';
    const params = new URLSearchParams();
    if (targetKind === 'long') params.set('type', 'video');
    if (choice.mode === 'comment') {
      params.set('commentOnPost', String(post.id));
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

  const overlayBoxWidth = mediaSize.width || 360;
  const giftCountNum = Number(post.gift_count || post.giftsCount || 0);
  const isBusinessPost = Boolean(
    post?.business_page || post?.business_page_id || post?.businessPageId
  );
  const creatorEligibleForGifts =
    !isBusinessPost && post?.author?.can_receive_post_gifts !== false;
  const canGiftPost =
    !isBusinessPost &&
    (postType === 'video' || postType === 'photo') &&
    creatorEligibleForGifts;
  const showLockedVideoGift =
    !isBusinessPost && postType === 'video' && !creatorEligibleForGifts;

  return (
    <div
      ref={setCardElementRefs}
      dir={isRtl ? 'rtl' : 'ltr'}
      style={commentViewport.mediaStyle}
      className={cn(
        'famo-post overflow-hidden shadow-sm',
        isDark
          ? 'famo-post--dark rounded-3xl border border-white/10 bg-[#111420] text-white shadow-lg'
          : 'rounded-2xl border border-gray-100 bg-white',
        showComments && 'famo-post--comments',
        commentViewport.typing && 'famo-post--typing'
      )}
    >
      {shareOpen && (
        <Suspense fallback={null}>
          <ContentShareDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            content={{ kind: 'post', id: post.id }}
            onShared={(res) => {
              if (res?.success && res.count != null && Number.isFinite(Number(res.count))) {
                setShareCount(Number(res.count));
              }
            }}
          />
        </Suspense>
      )}

      {showLikers && (
        <Suspense fallback={null}>
          <PostLikersDialog
            postId={post.id}
            open={showLikers}
            onOpenChange={setShowLikers}
            initialCount={likeCount}
          />
        </Suspense>
      )}

      <Dialog.Root
        open={Boolean(videoReplyChoice)}
        onOpenChange={(next) => {
          if (!next) setVideoReplyChoice(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[124] bg-black/60 backdrop-blur-xs" />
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
                onClick={() => handleNavigateVideoReplyChoice('moment')}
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
                onClick={() => handleNavigateVideoReplyChoice('long')}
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

      {actionHost?.node &&
        createPortal(
          <div
            role="toolbar"
            aria-label={t('feed_moments.post_card.actions_toolbar_aria')}
            className="famo-media-action-buttons"
          >
            <button
              aria-label={liked ? t('feed_moments.post_card.unlike') : t('feed_moments.post_card.like')}
              aria-pressed={liked}
              onClick={handleLike}
            >
              {liked ? <FamoHeartMark /> : <Heart aria-hidden="true" />}
              <span>{t('feed_moments.post_card.like')}</span>
            </button>
            <button
              aria-label={t('feed_moments.post_card.comment')}
              onClick={() => openFromMedia(handleToggleComments)}
            >
              <MessageCircle />
              <span>{t('feed_moments.post_card.comment')}</span>
            </button>
            <button aria-label={t('feed_moments.post_card.share')} onClick={handleShare}>
              <Share2 />
              <span>{t('feed_moments.post_card.share')}</span>
            </button>
            <button
              aria-label={t('feed_moments.post_card.repost')}
              onClick={() => openFromMedia(() => setShowRepostConfirm(true))}
            >
              <Repeat2 />
              <span>{t('feed_moments.post_card.repost')}</span>
            </button>
            {canGiftPost && (
              <button
                aria-label={t('feed_moments.post_card.gift')}
                disabled={!currentUserId || currentUserId === post.user_id}
                onClick={() => openFromMedia(() => setShowGiftPanel(true))}
              >
                <Gift />
                <span>{t('feed_moments.post_card.gift')}</span>
              </button>
            )}
            {showLockedVideoGift && (
              <button
                type="button"
                aria-label={isArabic ? 'صندوق الهدايا مقفل' : 'Gift box locked'}
                onClick={() => openFromMedia(() => setShowGiftLockedModal(true))}
              >
                <span className="relative inline-flex">
                  <Gift className="opacity-70" />
                  <Lock className="absolute -bottom-1 -end-1 h-2.5 w-2.5 text-amber-300" />
                </span>
                <span>{t('feed_moments.post_card.gift')}</span>
              </button>
            )}
            <button
              aria-label={saved ? t('feed_moments.post_card.unsave') : t('feed_moments.post_card.save')}
              aria-pressed={saved}
              onClick={handleSave}
            >
              <Bookmark className={saved ? 'fill-indigo-400 text-indigo-400' : ''} />
              <span>{t('feed_moments.post_card.save')}</span>
            </button>
          </div>,
          actionHost.node
        )}

      {/* Header */}
      <div className="flex items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          {post.business_page ? (
            <button
              type="button"
              onClick={() => navigate(`/business/${post.business_page.slug || post.business_page.id}`)}
              className="flex items-center gap-2.5 min-w-0 text-start group"
            >
              <img
                src={resolveBusinessLogoUrl(post.business_page.logo_url)}
                alt={post.business_page.name}
                className="h-10 w-10 rounded-xl object-cover border border-amber-300/40 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={cn('font-bold text-sm group-hover:underline truncate', isDark ? 'text-white' : 'text-gray-900')}>
                    {post.business_page.name}
                  </span>
                  <VerifiedCheckBadge verified={post.business_page.is_verified} size="sm" tone={isDark ? 'dark' : 'light'} />
                  <BusinessCategoryChip category={post.business_page.category} compact />
                </div>
                <div className={cn('text-[11px]', isDark ? 'text-white/55' : 'text-gray-500')}>
                  {post.created_at ? formatTimeAgo(post.created_at, activeLocale) : ''}
                </div>
              </div>
            </button>
          ) : (
            <div className="min-w-0">
              <ProfileIdentity
                compact
                profile={identityFor(author)}
                subtitle={post.created_at ? formatTimeAgo(post.created_at, activeLocale) : ''}
              />
              {(post.activity_type === 'new_photo' || post.activity_type === 'avatar_update') && (
                <p
                  className={cn(
                    'mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                    isDark ? 'bg-sky-500/15 text-sky-200' : 'bg-sky-50 text-sky-700'
                  )}
                >
                  <span aria-hidden="true">
                    {post.activity_type === 'avatar_update' ? '✨' : '📷'}
                  </span>
                  <span>
                    {post.activity_type === 'avatar_update'
                      ? isArabic
                        ? 'قام بتحديث صورة الملف الشخصي'
                        : 'updated their profile photo'
                      : isArabic
                        ? 'نشر صورة جديدة'
                        : 'shared a new photo'}
                  </span>
                </p>
              )}
            </div>
          )}
        </div>

        {post.promotion && (
          <button
            type="button"
            onClick={() => {
              recordAdCampaignEvent(post.promotion.campaign_id, 'click', null);
              if (post.promotion.cta_target) {
                const target = post.promotion.cta_target;
                if (/^https?:\/\//i.test(target)) window.open(target, '_blank', 'noopener,noreferrer');
                else navigate(target.startsWith('/') ? target : `/${target}`);
              } else if (post.business_page) {
                navigate(`/business/${post.business_page.slug || post.business_page.id}`);
              }
            }}
            className="shrink-0"
          >
            <PromotedDisclosureChip label={post.promotion.disclosure_label} />
          </button>
        )}

        {post.is_pinned && (
          <span className="flex items-center gap-1 text-xs font-medium text-amber-500">
            📌 {t('feed_moments.post_card.pinned')}
          </span>
        )}

        {currentUserId === post.user_id && post.visibility && post.visibility !== 'public' && (
          <span className="flex items-center gap-0.5 text-[10px] text-gray-400">
            {post.visibility === 'private'
              ? '🔒'
              : post.visibility === 'friends'
                ? '👫'
                : post.visibility === 'followers'
                  ? '👥'
                  : ''}
          </span>
        )}

        {currentUserId === post.user_id && (
          <DropdownMenu modal={false} dir={isRtl ? 'rtl' : 'ltr'}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'rounded-full p-1.5 transition',
                  isDark
                    ? 'text-white/75 hover:bg-white/10 hover:text-white'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                )}
                aria-label={t('feed_moments.post_card.owner_menu_aria')}
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="z-[95] w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <DropdownMenuItem
                onSelect={() => navigate(`/ads?format=promoted_post&post=${post.id}`)}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-amber-700 focus:bg-amber-50 focus:text-amber-800 dark:text-amber-300 dark:focus:bg-amber-950/50 dark:focus:text-amber-200"
              >
                <Megaphone className="h-4 w-4 text-amber-500" />
                <span>{t('phase6.ads.promote_this_post', { defaultValue: 'Promote Post' })}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={() => navigate(`/ads?tab=delegations&post=${post.id}`)}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-emerald-700 focus:bg-emerald-50 focus:text-emerald-800 dark:text-emerald-300 dark:focus:bg-emerald-950/50 dark:focus:text-emerald-200"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <span>{t('s4.dualTrack.delegateToAgencyCta', { defaultValue: 'Delegate to Ad Agency' })}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={async () => {
                  await supabase
                    .from('posts')
                    .update({ is_pinned: !post.is_pinned })
                    .eq('id', post.id);
                  if (onUpdate) onUpdate();
                }}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:bg-slate-100 dark:text-slate-200 dark:focus:bg-slate-800"
              >
                <span aria-hidden="true">📌</span>
                <span>{post.is_pinned ? t('feed_moments.post_card.unpin') : t('feed_moments.post_card.pin_post')}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={() => setShowPrivacyModal(true)}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:bg-slate-100 dark:text-slate-200 dark:focus:bg-slate-800"
              >
                <span aria-hidden="true">🔒</span>
                <span>{t('feed_moments.post_card.privacy')}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                data-testid="post-card-move-album-btn"
                onSelect={() => setShowOwnerAlbumDialog(true)}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:bg-slate-100 dark:text-slate-200 dark:focus:bg-slate-800"
              >
                <Layers className="h-4 w-4 text-amber-500" aria-hidden="true" />
                <span>{isArabic ? 'نقل إلى ألبوم / سلسلة' : 'Move to Album / Series'}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={() => setShowPostPermissions(true)}
                className="cursor-pointer rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:bg-slate-100 dark:text-slate-200 dark:focus:bg-slate-800"
              >
                {t('feed_moments.post_card.interaction_privacy')}
              </DropdownMenuItem>

              <DropdownMenuSeparator className="my-1 bg-slate-100 dark:bg-slate-800" />

              <DropdownMenuItem
                onSelect={async () => {
                  if (!window.confirm(t('feed_moments.post_card.delete_confirm'))) return;
                  const res = await deleteMyPost(post.id);
                  if (!res.success) {
                    toast({
                      variant: 'destructive',
                      title: t('feed_moments.post_card.delete_failed_title'),
                      description: res.message || t('feed_moments.post_card.try_again'),
                    });
                    return;
                  }
                  if (onUpdate) onUpdate();
                }}
                className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-600 focus:bg-rose-50 focus:text-rose-700 dark:text-rose-400 dark:focus:bg-rose-950/50 dark:focus:text-rose-300"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('feed_moments.post_card.delete')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {currentUserId && currentUserId !== post.user_id && (
          <DropdownMenu modal={false} dir={isRtl ? 'rtl' : 'ltr'}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'ms-auto rounded-full p-1.5 transition',
                  isDark
                    ? 'text-white/70 hover:bg-white/10 hover:text-white'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                )}
                aria-label={t('feed_moments.post_card.report_post_aria')}
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="z-[95] w-52 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 text-slate-800 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <DropdownMenuItem
                onSelect={() => {
                  setReportAudioMode(false);
                  setShowReportModal(true);
                }}
                className="cursor-pointer rounded-lg px-3 py-2.5 text-sm font-medium text-rose-600 focus:bg-rose-50 focus:text-rose-700 dark:text-rose-400 dark:focus:bg-rose-950/50"
              >
                🚩 {t('feed_moments.post_card.report_post')}
              </DropdownMenuItem>
              {postAudio && (
                <>
                  <DropdownMenuSeparator className="my-1 bg-slate-100 dark:bg-slate-800" />
                  <DropdownMenuItem
                    onSelect={() => {
                      setReportAudioMode(true);
                      setShowReportModal(true);
                    }}
                    className="cursor-pointer rounded-lg px-3 py-2.5 text-sm text-slate-700 focus:bg-slate-100 dark:text-slate-200 dark:focus:bg-slate-800"
                  >
                    🎵 {t('feed_moments.post_card.report_audio_copyright')}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {/* Phase 4 ReportPostDialog (`report_post` + DMCA `submit_audio_copyright_report`) */}
      {showReportModal && (
        <Suspense fallback={null}>
          <ReportPostDialog
            post={post}
            audioMode={reportAudioMode}
            open={showReportModal}
            onClose={() => {
              setShowReportModal(false);
              setReportAudioMode(false);
            }}
          />
        </Suspense>
      )}

      <Dialog.Root open={showPostPermissions} onOpenChange={setShowPostPermissions}>
        <Dialog.Portal>
          <Dialog.Overlay className="famo-comments-overlay" />
          <Dialog.Content
            dir={isRtl ? 'rtl' : 'ltr'}
            className="famo-post-permissions"
            aria-describedby={undefined}
          >
            <header className="mb-4 flex items-center justify-between">
              <Dialog.Title className="text-lg font-bold">
                {t('feed_moments.post_card.post_privacy_title')}
              </Dialog.Title>
              <Dialog.Close
                aria-label={t('feed_moments.post_card.close_post_privacy')}
                className="social-action"
              >
                <X size={20} />
              </Dialog.Close>
            </header>
            {showPostPermissions && (
              <Suspense fallback={null}>
                <PostPrivacySettings
                  postId={post.id}
                  userId={currentUserId}
                  currentVisibility={post.visibility}
                />
              </Suspense>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {showOwnerAlbumDialog && (
        <Suspense fallback={null}>
          <PostOwnerManageDialog
            open={showOwnerAlbumDialog}
            onOpenChange={setShowOwnerAlbumDialog}
            post={post}
            initialTab="album"
            onUpdated={() => {
              if (onUpdate) onUpdate();
            }}
            onDeleted={() => {
              setShowOwnerAlbumDialog(false);
              if (onUpdate) onUpdate();
            }}
          />
        </Suspense>
      )}

      {showPrivacyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setShowPrivacyModal(false)}
        >
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-3 font-bold text-gray-900">
              🔒 {t('feed_moments.post_card.post_privacy_title')}
            </h3>
            <div className="space-y-2">
              {[
                {
                  key: 'public',
                  label: t('feed_moments.post_card.vis_public_label'),
                  desc: t('feed_moments.post_card.vis_public_desc'),
                },
                {
                  key: 'followers',
                  label: t('feed_moments.post_card.vis_followers_label'),
                  desc: t('feed_moments.post_card.vis_followers_desc'),
                },
                {
                  key: 'friends',
                  label: t('feed_moments.post_card.vis_friends_label'),
                  desc: t('feed_moments.post_card.vis_friends_desc'),
                },
                {
                  key: 'private',
                  label: t('feed_moments.post_card.vis_private_label'),
                  desc: t('feed_moments.post_card.vis_private_desc'),
                },
              ].map((v) => (
                <button
                  key={v.key}
                  onClick={async () => {
                    const updated = await updateMyPost(post.id, {
                      caption: post.caption ?? '',
                      visibility: v.key,
                    });
                    if (!updated.success) {
                      toast({
                        variant: 'destructive',
                        title: t('feed_moments.post_card.privacy_failed_title'),
                        description: updated.message || t('feed_moments.post_card.try_again'),
                      });
                      return;
                    }
                    setShowPrivacyModal(false);
                    if (onUpdate) onUpdate();
                    toast({
                      title: t('feed_moments.post_card.privacy_updated_toast', { label: v.label }),
                      className: 'bg-green-50 border-green-200 text-green-800',
                    });
                  }}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-xl px-4 py-3 text-start transition',
                    post.visibility === v.key
                      ? 'border border-indigo-200 bg-indigo-50'
                      : 'bg-gray-50 hover:bg-gray-100'
                  )}
                >
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{v.label}</p>
                    <p className="text-xs text-gray-400">{v.desc}</p>
                  </div>
                  {post.visibility === v.key && (
                    <span className="ms-auto font-bold text-indigo-600">✓</span>
                  )}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowPrivacyModal(false)}
              className="mt-3 w-full rounded-xl bg-gray-100 py-2.5 text-sm font-medium text-gray-600 transition hover:bg-gray-200"
            >
              {t('feed_moments.post_card.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Media + CSS Filter + Text Overlays + Trim Bounds */}
      {mediaUrl && (
        <div ref={setMediaSizeRef} className="famo-post-media relative bg-black">
          {postType === 'video' ? (
            <div
              className="famo-post-video relative mx-auto w-full"
              style={{
                aspectRatio:
                  videoSize?.url === mediaUrl
                    ? videoSize.ratio
                    : post.content_kind === 'moment'
                      ? '9 / 16'
                      : '4 / 5',
                '--post-video-ratio':
                  videoSize?.url === mediaUrl
                    ? videoSize.ratio
                    : post.content_kind === 'moment'
                      ? '9 / 16'
                      : '4 / 5',
              }}
            >
              <video
                ref={videoRef}
                src={mediaUrl}
                poster={post.thumbnail_url || undefined}
                className="h-full w-full object-cover"
                style={filterCss !== 'none' ? { filter: filterCss } : undefined}
                loop={!hasTrim}
                controls={!silentPreview && playing}
                muted={silentPreview}
                preload={cardInView ? 'auto' : post.thumbnail_url ? 'none' : 'metadata'}
                playsInline
                onLoadedMetadata={(event) => {
                  const video = event.currentTarget;
                  if (video.videoWidth && video.videoHeight) {
                    setVideoSize({
                      url: mediaUrl,
                      ratio: `${video.videoWidth} / ${video.videoHeight}`,
                    });
                  }
                  if (!silentPreview) restorePlayback(video, readPlayback(mediaUrl));
                  if (trimStart > 0 && video.currentTime < trimStart) {
                    video.currentTime = trimStart;
                  } else if (
                    !silentPreview &&
                    video.paused &&
                    video.currentTime === 0 &&
                    Number.isFinite(video.duration) &&
                    video.duration > 0.1
                  ) {
                    try {
                      video.currentTime = 0.01;
                    } catch {
                      /* Ignore browsers disallowing pre-play seek. */
                    }
                  }
                  applyVideoSound(video);
                  setCardMuted(video.muted || video.volume === 0);
                }}
                onLoadedData={() => setVideoFrameReady(true)}
                onSeeked={() => setVideoFrameReady(true)}
                onVolumeChange={(event) => {
                  const video = event.currentTarget;
                  setCardMuted(video.muted || video.volume === 0);
                }}
                onTimeUpdate={(event) => {
                  const video = event.currentTarget;
                  const current = video.currentTime;
                  const end = trimEnd ?? video.duration;
                  const state = watchRef.current;

                  if (state.lastTime != null && !video.paused) {
                    const delta = (current - state.lastTime) * 1000;
                    if (delta > 0 && delta < 2000) state.watched += delta;
                  }
                  state.lastTime = current;

                  if (hasTrim && Number.isFinite(end) && current >= end - 0.05) {
                    state.completed = true;
                    state.lastTime = null;
                    video.currentTime = trimStart;
                    if (!cardMuted && musicUrl && !voiceActive) {
                      postAudioPlayer.restart();
                    }
                    if (!video.paused) video.play().catch(() => {});
                  } else if (Number.isFinite(end) && end > trimStart) {
                    const pct = (current - trimStart) / (end - trimStart);
                    if (pct > 0.9) state.completed = true;
                  }

                  flushWatchProgress(false);
                  if (!silentPreview) savePlayback(mediaUrl, playbackState(video));
                }}
                onPlay={() => {
                  setVideoFrameReady(true);
                  setPlaying(true);
                  void recordVideoView();
                }}
                onPause={(event) => {
                  if (!silentPreview) savePlayback(mediaUrl, playbackState(event.currentTarget));
                  watchRef.current.lastTime = null;
                  flushWatchProgress(true);
                  setPlaying(false);
                }}
                onEnded={(event) => {
                  const video = event.currentTarget;
                  watchRef.current.completed = true;
                  watchRef.current.lastTime = null;
                  flushWatchProgress(true);
                  if (hasTrim) {
                    video.currentTime = trimStart;
                    if (!cardMuted && musicUrl && !voiceActive) postAudioPlayer.restart();
                    video.play().catch(() => setPlaying(false));
                  } else {
                    setPlaying(false);
                  }
                }}
              />

              {!videoFrameReady && !playing && thumbnailUrl && (
                <img
                  src={thumbnailUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                />
              )}

              <InteractiveMediaOverlays
                overlays={overlays}
                overlayWidth={overlayBoxWidth}
              />

              <VideoSoundButton
                videoRef={videoRef}
                source={mediaUrl}
                onSoundChange={(muted) => {
                  if (voiceActive && !muted) return;
                  previewMuted.current = muted;
                  setCardMuted(muted);
                }}
              />

              {!playing && (
                <button
                  onClick={openMedia}
                  aria-label={t('feed_moments.post_card.open_video')}
                  className="absolute inset-0 flex items-center justify-center bg-black/20"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 shadow-lg">
                    <Play className="ms-1 h-7 w-7 text-gray-900" />
                  </div>
                </button>
              )}
              {playing && (
                <button
                  onClick={openMedia}
                  aria-label={t('feed_moments.post_card.open_video')}
                  className="absolute inset-0 cursor-pointer"
                />
              )}

              {/* View count + Long Video duration pill + FAMO Watermark */}
              <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur-sm">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{viewCount.toLocaleString(activeLocale)}</span>
                </div>
                {longVideoMode && (
                  <span
                    data-testid="long-video-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/85 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 shadow-xs"
                  >
                    <Film className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {isArabic ? 'حلقة / فيديو طويل' : 'Full Video'}
                      {Number(post.duration_seconds || 0) > 0
                        ? ` · ${formatEpisodeDuration(post.duration_seconds)}`
                        : ''}
                    </span>
                  </span>
                )}
              </div>

              <FamoVideoWatermark
                handle={authorHandle}
                compact
                className="absolute bottom-3 start-3 z-10"
              />
            </div>
          ) : (
            <div className="relative">
              <img
                src={mediaUrl}
                alt={post.caption || t('feed_moments.post_card.post_image_alt')}
                className="h-auto max-h-[min(75dvh,680px)] w-full object-contain bg-black cursor-pointer transition-opacity hover:opacity-95"
                onClick={openMedia}
                style={filterCss !== 'none' ? { filter: filterCss } : undefined}
              />

              <InteractiveMediaOverlays
                overlays={overlays}
                overlayWidth={overlayBoxWidth}
              />

              {/* Sound toggle for photo posts with licensed music */}
              {musicUrl && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (voiceActive) return;
                    setCardMuted((m) => !m);
                  }}
                  aria-label={
                    cardMuted
                      ? t('feed_moments.post_card.unmute_music')
                      : t('feed_moments.post_card.mute_music')
                  }
                  aria-pressed={!cardMuted}
                  className="absolute bottom-3 end-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75"
                >
                  {cardMuted || voiceActive ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Licensed Audio Badge */}
      {postAudio && (
        <div className="px-4 pt-3">
          <PostAudioBadge
            audio={postAudio}
            tone={isDark ? 'dark' : 'light'}
            onReportCopyright={
              currentUserId
                ? () => {
                    setReportAudioMode(true);
                    setShowReportModal(true);
                  }
                : undefined
            }
          />
        </div>
      )}

      {templateBadge?.template_id && (
        <div className="px-4 pt-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/create-moment?template=${encodeURIComponent(templateBadge.template_id)}`);
            }}
            className={cn(
              'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition',
              isDark
                ? 'border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200 hover:bg-fuchsia-500/25'
                : 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800 hover:bg-fuchsia-100'
            )}
          >
            <span aria-hidden="true">🎬</span>
            <span className="truncate">
              {isArabic
                ? `استخدم قالب: ${templateBadge.title_ar || templateBadge.title}`
                : `Use template: ${templateBadge.title || templateBadge.title_ar}`}
            </span>
          </button>
        </div>
      )}

      {/* Caption + Embedded Business Page Preview */}
      {post.caption && (() => {
        const bizMatch = String(post.caption).match(
          /(?:https?:\/\/(?:www\.)?getfamo\.com)?\/business\/([a-zA-Z0-9_-]{2,120})(?:\?access=([a-zA-Z0-9_-]{6,64}))?/i
        );
        const bizSlug = bizMatch ? bizMatch[1] : null;
        const bizAccessToken = bizMatch?.[2] || null;
        const displayCaption = bizSlug
          ? String(post.caption)
              .replace(/(?:https?:\/\/(?:www\.)?getfamo\.com)?\/business\/[a-zA-Z0-9_-]{2,120}(?:\?access=[a-zA-Z0-9_-]{6,64})?/gi, '')
              .trim()
          : post.caption;
        return (
          <>
            {displayCaption && (
              <div className="px-4 py-3">
                <p className={cn('text-sm leading-relaxed', isDark ? 'text-white/90' : 'text-gray-800')} dir="auto">
                  <PostCaption text={displayCaption} />
                </p>
              </div>
            )}
            {bizSlug && (
              <div className={displayCaption ? '' : 'pt-3'}>
                <BusinessPageEmbedCard slugOrId={bizSlug} accessToken={bizAccessToken} isDark={isDark} />
              </div>
            )}
          </>
        );
      })()}

      {/* Promoted Post CTA Strip */}
      {post.promotion?.cta_target && (
        <div className="px-4 pb-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rawTarget = String(post.promotion.cta_target || '').trim();
              if (!rawTarget) return;
              recordAdCampaignEvent(post.promotion.campaign_id, 'click', null).catch(() => {});
              if (rawTarget.startsWith('/')) {
                navigate(rawTarget);
                return;
              }
              const href = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;
              window.open(href, '_blank', 'noopener,noreferrer');
            }}
            className={cn(
              'flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors',
              isDark
                ? 'border-amber-400/30 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
                : 'border-amber-500/30 bg-amber-50 text-amber-900 hover:bg-amber-100'
            )}
          >
            <div className="min-w-0 flex-1">
              <div className={cn('truncate text-xs font-bold', isDark ? 'text-amber-100' : 'text-amber-900')}>
                {post.promotion.cta_label || t('phase6.ads.visit_website', { defaultValue: 'Visit Website' })}
              </div>
              <div className={cn('truncate text-[11px]', isDark ? 'text-amber-200/80' : 'text-amber-700/90')} dir="ltr">
                {String(post.promotion.cta_target).replace(/^https?:\/\//i, '').replace(/\/$/, '')}
              </div>
            </div>
            <ExternalLink className={cn('h-4 w-4 shrink-0', isDark ? 'text-amber-300' : 'text-amber-700')} />
          </button>
        </div>
      )}

      {/* Connected Post/Video Series Strip */}
      {!hideSeriesBar && post.series?.id && (
        <PostSeriesBar
          postId={post.id}
          seriesPreview={post.series}
          isOwner={isPostOwner}
          tone={isDark ? 'dark' : 'light'}
          onSeriesUpdated={onUpdate}
        />
      )}

      {/* Actions Toolbar — unified crisp pill bar across Business Pages, Profiles, and Home Feed */}
      <div className={cn('px-3 sm:px-4 py-2.5 border-t', isDark ? 'border-white/10 bg-white/[0.02]' : 'border-gray-100 bg-gray-50/40')}>
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center flex-wrap gap-1 sm:gap-1.5">
            {/* Like + Clickable Likers Count */}
            <div className="inline-flex items-center">
              <button
                type="button"
                aria-label={liked ? t('feed_moments.post_card.unlike') : t('feed_moments.post_card.like')}
                aria-pressed={liked}
                onClick={handleLike}
                className={cn(
                  'group inline-flex items-center gap-1.5 py-1.5 text-xs font-semibold transition',
                  likeCount > 0 ? 'rounded-s-full ps-2.5 pe-1.5' : 'rounded-full px-2.5',
                  liked
                    ? isDark
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-rose-50 text-rose-600'
                    : isDark
                      ? 'text-white/75 hover:bg-white/10 hover:text-rose-300'
                      : 'text-gray-600 hover:bg-rose-50/70 hover:text-rose-500'
                )}
              >
                {liked ? <FamoHeartMark /> : <Heart className="h-[18px] w-[18px]" aria-hidden="true" />}
              </button>
              {likeCount > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowLikers(true);
                  }}
                  aria-label={t('feed_moments.likers.open_aria', {
                    count: likeCount,
                    defaultValue: 'View people who liked this',
                  })}
                  className={cn(
                    'rounded-e-full py-1.5 ps-1 pe-2.5 text-xs font-semibold tabular-nums transition hover:underline',
                    liked
                      ? isDark
                        ? 'bg-rose-500/20 text-rose-200 hover:text-white'
                        : 'bg-rose-50 text-rose-700 hover:text-rose-800'
                      : isDark
                        ? 'text-white/80 hover:bg-white/10 hover:text-white'
                        : 'text-gray-700 hover:bg-rose-50/70 hover:text-rose-600'
                  )}
                >
                  {likeCount.toLocaleString(activeLocale)}
                </button>
              )}
            </div>

            {/* Comment */}
            <button
              type="button"
              ref={commentsButton}
              aria-label={t('feed_moments.post_card.open_comments')}
              aria-haspopup="dialog"
              aria-expanded={showComments}
              onClick={handleToggleComments}
              className={cn(
                'group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                isDark
                  ? 'text-white/75 hover:bg-white/10 hover:text-sky-300'
                  : 'text-gray-600 hover:bg-blue-50/80 hover:text-blue-600'
              )}
            >
              <MessageCircle className="h-[18px] w-[18px]" />
              {commentCount > 0 && <span>{commentCount.toLocaleString(activeLocale)}</span>}
            </button>

            {/* Repost */}
            <button
              type="button"
              onClick={() => setShowRepostConfirm(true)}
              aria-label={t('feed_moments.post_card.repost')}
              className={cn(
                'group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                isDark
                  ? 'text-white/75 hover:bg-white/10 hover:text-emerald-300'
                  : 'text-gray-600 hover:bg-emerald-50/80 hover:text-emerald-600'
              )}
            >
              <Repeat2 className="h-[18px] w-[18px]" />
              {repostCount > 0 && <span>{repostCount.toLocaleString(activeLocale)}</span>}
            </button>

            {/* Share */}
            <button
              type="button"
              onClick={handleShare}
              aria-label={t('feed_moments.post_card.share')}
              className={cn(
                'group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                isDark
                  ? 'text-white/75 hover:bg-white/10 hover:text-cyan-300'
                  : 'text-gray-600 hover:bg-cyan-50/80 hover:text-cyan-600'
              )}
            >
              <Share2 className="h-[18px] w-[18px]" />
              {shareCount > 0 && <span>{shareCount.toLocaleString(activeLocale)}</span>}
            </button>

            {/* Video Download (Quote Sound available inside fullscreen player) */}
            {postType === 'video' && mediaUrl && (
              <button
                type="button"
                data-testid="post-download-video-btn"
                disabled={downloadingVideo}
                onClick={handleDownloadPostVideo}
                title={isArabic ? 'حفظ الفيديو بعلامة فامو' : 'Save video'}
                aria-label={isArabic ? 'حفظ الفيديو' : 'Download video'}
                className={cn(
                  'group inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                  isDark
                    ? 'text-white/75 hover:bg-white/10 hover:text-amber-300'
                    : 'text-gray-600 hover:bg-amber-50/80 hover:text-amber-600'
                )}
              >
                {downloadingVideo ? (
                  <Loader2 className="h-[16px] w-[16px] animate-spin" />
                ) : (
                  <Download className="h-[16px] w-[16px]" />
                )}
              </button>
            )}

            {/* Gift (video + photo posts when eligible; locked indicator on videos if creator ineligible; disabled on business posts) */}
            {canGiftPost && currentUserId && currentUserId !== post.user_id && (
              <button
                type="button"
                aria-label={t('feed_moments.post_card.gift')}
                onClick={() => setShowGiftPanel(true)}
                className={cn(
                  'group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                  isDark
                    ? 'text-amber-300/90 hover:bg-amber-500/15 hover:text-amber-200'
                    : 'text-purple-600 hover:bg-purple-50 hover:text-purple-700'
                )}
              >
                <Gift className="h-[18px] w-[18px]" />
              </button>
            )}

            {showLockedVideoGift && (
              <button
                type="button"
                aria-label={isArabic ? 'صندوق الهدايا مقفل' : 'Gift box locked'}
                title={isArabic ? 'صندوق الهدايا مقفل — اضغط لمعرفة الشروط' : 'Gift box locked — tap for details'}
                onClick={() => setShowGiftLockedModal(true)}
                className={cn(
                  'group relative inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                  isDark
                    ? 'bg-white/5 text-slate-300/85 hover:bg-amber-500/15 hover:text-amber-200'
                    : 'bg-slate-100/90 text-slate-500 hover:bg-amber-50 hover:text-amber-700'
                )}
              >
                <Gift className="h-[18px] w-[18px] opacity-80" />
                <Lock className="h-3 w-3 text-amber-500" aria-hidden="true" />
              </button>
            )}

            {canGiftPost && giftCountNum > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowGifts(!showGifts);
                  if (!showGifts) fetchPostGifts();
                }}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition',
                  isDark ? 'bg-purple-500/20 text-purple-200 hover:bg-purple-500/30' : 'bg-purple-50 text-purple-600 hover:bg-purple-100'
                )}
              >
                <Gift className="h-3.5 w-3.5" />
                {t('feed_moments.post_card.gifts_count', {
                  count: giftCountNum.toLocaleString(activeLocale),
                })}
              </button>
            )}
          </div>

          {/* Save */}
          <button
            type="button"
            aria-label={saved ? t('feed_moments.post_card.unsave') : t('feed_moments.post_card.save')}
            aria-pressed={saved}
            onClick={handleSave}
            className={cn(
              'group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition shrink-0',
              saved
                ? isDark
                  ? 'bg-indigo-500/25 text-indigo-200'
                  : 'bg-indigo-50 text-indigo-600'
                : isDark
                  ? 'text-white/75 hover:bg-white/10 hover:text-indigo-300'
                  : 'text-gray-600 hover:bg-indigo-50/70 hover:text-indigo-500'
            )}
          >
            <Bookmark className={cn('h-[18px] w-[18px] transition-all', saved && 'fill-indigo-500 text-indigo-500')} />
            {saveCount > 0 && <span>{saveCount.toLocaleString(activeLocale)}</span>}
          </button>
        </div>

        {/* Comments Sheet */}
        <Dialog.Root
          open={showComments}
          onOpenChange={(nextOpen) => {
            setShowComments(nextOpen);
            if (!nextOpen) handleCancelEditComment();
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="famo-comments-overlay" />
            <Dialog.Content
              dir={isRtl ? 'rtl' : 'ltr'}
              className="famo-comments-sheet"
              style={commentViewport.sheetStyle}
              aria-describedby={undefined}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                commentsClose.current?.focus({ preventScroll: true });
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                commentsButton.current?.focus({ preventScroll: true });
              }}
            >
              <header className="famo-comments-heading">
                <span className="famo-comments-handle" />
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2 pe-2">
                  <Dialog.Title>{t('feed_moments.post_card.conversation_title')}</Dialog.Title>
                  {postType === 'video' && currentUserId && (
                    <button
                      type="button"
                      onClick={handleStartVideoComment}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-3 py-1 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
                    >
                      <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {t('feed_moments.comments_ui.video_comment_btn', {
                          defaultValue: 'تعليق بفيديو',
                        })}
                      </span>
                    </button>
                  )}
                </div>
                <Dialog.Close
                  ref={commentsClose}
                  aria-label={t('feed_moments.post_card.close_comments')}
                >
                  <X size={20} />
                </Dialog.Close>
              </header>
              <div
                className="famo-comments-list space-y-3"
                ref={commentsListRef}
                onScroll={(event) => {
                  commentsPosition.current = event.currentTarget.scrollTop;
                }}
              >
                <div className="h-px bg-gray-100" />
                {loadingComments && comments.length === 0 ? (
                  <p className="py-2 text-center text-xs text-gray-400">
                    {t('feed_moments.post_card.loading')}
                  </p>
                ) : comments.length === 0 ? (
                  <FamoEmptyState
                    compact
                    title={t('feed_moments.post_card.empty_comments_title')}
                  >
                    {t('feed_moments.post_card.empty_comments_desc')}
                  </FamoEmptyState>
                ) : (
                  comments.map((c) => {
                    const isHighlighted =
                      highlightCommentId && String(highlightCommentId) === String(c.id);
                    const linkedVideoId = c.video_post_id || c.videoPostId || null;
                    const canDeleteRoot = canDeleteCommentItem(c);
                    const canEditRoot = canEditCommentItem(c);
                    const isEditingRoot = String(editingCommentId) === String(c.id);
                    const isCopiedRoot = String(copiedCommentId) === String(c.id);
                    const isConfirmingRoot = String(confirmDeleteCommentId) === String(c.id);
                    const isDeletingRoot = String(deletingCommentId) === String(c.id);
                    const isEditedRoot = Boolean(c.edited_at || c.editedAt);
                    return (
                      <div
                        key={c.id}
                        id={`post-comment-${c.id}`}
                        className="flex gap-2"
                      >
                        <div className="flex-1">
                          <div
                            className={cn(
                              'rounded-2xl px-3 py-2 transition',
                              isEditingRoot
                                ? 'bg-amber-50/90 ring-2 ring-amber-400 dark:bg-amber-950/40 dark:ring-amber-400/80'
                                : isHighlighted
                                  ? 'bg-rose-50 ring-2 ring-rose-400 dark:bg-rose-950/50'
                                  : 'bg-gray-50 dark:bg-slate-800/80'
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <ProfileIdentity compact profile={identityFor({ ...c.profiles, id: c.user_id })} />
                              <div className="flex items-center gap-1.5">
                                {isEditingRoot && (
                                  <span className="rounded-full bg-amber-200/90 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-500/30 dark:text-amber-200">
                                    {t('feed_moments.comments_ui.editing_now_badge', { defaultValue: 'جاري التعديل...' })}
                                  </span>
                                )}
                                {isEditedRoot && (
                                  <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-700/80 dark:text-slate-300">
                                    {t('feed_moments.comments_ui.edited_badge', { defaultValue: 'معدّل' })}
                                  </span>
                                )}
                              </div>
                            </div>

                            <p className="mt-1 text-sm text-gray-800 dark:text-slate-100" dir="auto">
                              <PostCaption text={c.content || ''} />
                            </p>

                            {linkedVideoId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowComments(false);
                                  navigate(`/post/${linkedVideoId}`);
                                }}
                                className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-200 bg-fuchsia-50 px-2.5 py-1 text-xs font-bold text-fuchsia-700 transition hover:bg-fuchsia-100 dark:border-fuchsia-500/40 dark:bg-fuchsia-950/50 dark:text-fuchsia-200 dark:hover:bg-fuchsia-900/60"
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

                          <div className="ms-1 mt-1.5 flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                handleCancelEditComment();
                                setReplyTo((prev) => (prev === c.id ? null : c.id));
                                setReplyContent('');
                                setMentionOpen(false);
                                setCommentError('');
                                commentInput.current?.focus({ preventScroll: true });
                              }}
                              disabled={submittingComment || savingCommentEdit}
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-200"
                            >
                              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                              <span>{t('feed_moments.post_card.reply')}</span>
                            </button>

                            {Boolean(String(c.content || '').trim()) && (
                              <button
                                type="button"
                                onClick={() => void handleCopyComment(c)}
                                aria-label={t('feed_moments.comments_ui.copy_comment_aria', {
                                  defaultValue: 'نسخ التعليق',
                                })}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                                  isCopiedRoot
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-200'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:bg-sky-950/60 dark:hover:text-sky-200'
                                )}
                              >
                                {isCopiedRoot ? (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                )}
                                <span>
                                  {isCopiedRoot
                                    ? t('feed_moments.comments_ui.copied_btn', { defaultValue: 'تم النسخ' })
                                    : t('feed_moments.comments_ui.copy_comment_btn', { defaultValue: 'نسخ' })}
                                </span>
                              </button>
                            )}

                            {canEditRoot && !isEditingRoot && (
                              <button
                                type="button"
                                onClick={() => handleStartEditComment(c)}
                                aria-label={t('feed_moments.comments_ui.edit_comment_aria', {
                                  defaultValue: 'تعديل التعليق',
                                })}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-amber-500/50 dark:hover:bg-amber-950/60 dark:hover:text-amber-200"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                <span>
                                  {t('feed_moments.comments_ui.edit_comment_btn', {
                                    defaultValue: 'تعديل',
                                  })}
                                </span>
                              </button>
                            )}

                            {isPostOwner && postType === 'video' && (
                              <button
                                type="button"
                                onClick={() => handleStartVideoReplyToComment(c, c.id)}
                                className="inline-flex items-center gap-1 rounded-full border border-fuchsia-200 bg-fuchsia-50 px-2.5 py-1 text-[11px] font-bold text-fuchsia-700 transition hover:bg-fuchsia-100 dark:border-fuchsia-500/40 dark:bg-fuchsia-950/50 dark:text-fuchsia-200 dark:hover:bg-fuchsia-900/60"
                              >
                                <Video className="h-3 w-3" aria-hidden="true" />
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
                                onClick={() => {
                                  handleCancelEditComment();
                                  setConfirmDeleteCommentId(c.id);
                                }}
                                aria-label={t('feed_moments.comments_ui.delete_comment_aria', {
                                  defaultValue: 'Delete comment',
                                })}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-500/50 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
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
                                  onClick={() => void handleConfirmDeleteComment(c)}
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

                          {c.replies && c.replies.length > 0 && (
                            <div className="ms-2 mt-2 space-y-2">
                              {c.replies.map((r) => {
                                const replyHighlighted =
                                  highlightCommentId && String(highlightCommentId) === String(r.id);
                                const replyVideoId = r.video_post_id || r.videoPostId || null;
                                const canDeleteReply = canDeleteCommentItem(r);
                                const canEditReply = canEditCommentItem(r);
                                const isEditingReply = String(editingCommentId) === String(r.id);
                                const isCopiedReply = String(copiedCommentId) === String(r.id);
                                const isConfirmingReply = String(confirmDeleteCommentId) === String(r.id);
                                const isDeletingReply = String(deletingCommentId) === String(r.id);
                                const isEditedReply = Boolean(r.edited_at || r.editedAt);
                                return (
                                  <div
                                    key={r.id}
                                    id={`post-comment-${r.id}`}
                                    className="flex gap-2"
                                  >
                                    <div
                                      className={cn(
                                        'flex-1 rounded-2xl px-3 py-2 transition',
                                        isEditingReply
                                          ? 'bg-amber-50/90 ring-2 ring-amber-400 dark:bg-amber-950/40 dark:ring-amber-400/80'
                                          : replyHighlighted
                                            ? 'bg-rose-50 ring-2 ring-rose-400 dark:bg-rose-950/50'
                                            : 'bg-indigo-50 dark:bg-indigo-950/45'
                                      )}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <ProfileIdentity compact profile={identityFor(r.profiles)} />
                                        <div className="flex items-center gap-1.5">
                                          {isEditingReply && (
                                            <span className="rounded-full bg-amber-200/90 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-500/30 dark:text-amber-200">
                                              {t('feed_moments.comments_ui.editing_now_badge', { defaultValue: 'جاري التعديل...' })}
                                            </span>
                                          )}
                                          {isEditedReply && (
                                            <span className="rounded-full bg-indigo-100/90 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-200">
                                              {t('feed_moments.comments_ui.edited_badge', { defaultValue: 'معدّل' })}
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <p className="mt-1 text-xs text-gray-800 dark:text-slate-100" dir="auto">
                                        <PostCaption text={r.content || ''} />
                                      </p>

                                      {replyVideoId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setShowComments(false);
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
                                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                        {Boolean(String(r.content || '').trim()) && (
                                          <button
                                            type="button"
                                            onClick={() => void handleCopyComment(r)}
                                            aria-label={t('feed_moments.comments_ui.copy_comment_aria', {
                                              defaultValue: 'نسخ التعليق',
                                            })}
                                            className={cn(
                                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition',
                                              isCopiedReply
                                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-200'
                                                : 'border-slate-200/90 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:bg-sky-950/60 dark:hover:text-sky-200'
                                            )}
                                          >
                                            {isCopiedReply ? (
                                              <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                            ) : (
                                              <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                                            )}
                                            <span>
                                              {isCopiedReply
                                                ? t('feed_moments.comments_ui.copied_btn', { defaultValue: 'تم النسخ' })
                                                : t('feed_moments.comments_ui.copy_comment_btn', { defaultValue: 'نسخ' })}
                                            </span>
                                          </button>
                                        )}

                                        {canEditReply && !isEditingReply && (
                                          <button
                                            type="button"
                                            onClick={() => handleStartEditComment(r)}
                                            aria-label={t('feed_moments.comments_ui.edit_comment_aria', {
                                              defaultValue: 'تعديل التعليق',
                                            })}
                                            className="inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-amber-500/50 dark:hover:bg-amber-950/60 dark:hover:text-amber-200"
                                          >
                                            <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                                            <span>
                                              {t('feed_moments.comments_ui.edit_comment_btn', {
                                                defaultValue: 'تعديل',
                                              })}
                                            </span>
                                          </button>
                                        )}

                                        {isPostOwner && postType === 'video' && (
                                          <button
                                            type="button"
                                            onClick={() => handleStartVideoReplyToComment(r, c.id)}
                                            className="inline-flex items-center gap-1 rounded-full border border-fuchsia-200 bg-white px-2 py-0.5 text-[10px] font-bold text-fuchsia-700 transition hover:bg-fuchsia-50 dark:border-fuchsia-500/40 dark:bg-fuchsia-950/60 dark:text-fuchsia-200"
                                          >
                                            <Video className="h-2.5 w-2.5" aria-hidden="true" />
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
                                            onClick={() => {
                                              handleCancelEditComment();
                                              setConfirmDeleteCommentId(r.id);
                                            }}
                                            aria-label={t('feed_moments.comments_ui.delete_comment_aria', {
                                              defaultValue: 'Delete comment',
                                            })}
                                            className="inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-500/50 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                                          >
                                            <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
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
                                              onClick={() => void handleConfirmDeleteComment(r)}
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
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {currentUserId && (
                <div className="famo-comments-compose">
                  {editingCommentItem ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950 dark:border-amber-500/45 dark:bg-amber-950/60 dark:text-amber-100">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Pencil className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                        <span className="shrink-0 font-bold">
                          {t('feed_moments.comments_ui.editing_banner_title', {
                            defaultValue: 'تعديل التعليق',
                          })}
                          :
                        </span>
                        <span className="truncate opacity-80" dir="auto">
                          {editingCommentItem.content}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={savingCommentEdit}
                        onClick={handleCancelEditComment}
                        aria-label={t('feed_moments.comments_ui.cancel_edit_btn', {
                          defaultValue: 'إلغاء',
                        })}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-white dark:bg-slate-800 dark:text-amber-200 dark:hover:bg-slate-700"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {t('feed_moments.comments_ui.cancel_edit_btn', {
                            defaultValue: 'إلغاء',
                          })}
                        </span>
                      </button>
                    </div>
                  ) : replyTo ? (
                    <div className="flex items-center justify-between text-xs text-indigo-600 dark:text-indigo-300">
                      <span>
                        {t('feed_moments.post_card.replying_to', {
                          name:
                            comments.find((c) => c.id === replyTo)?.profiles?.name ||
                            t('feed_moments.common.famo_member'),
                        })}
                      </span>
                      <button
                        type="button"
                        disabled={submittingComment}
                        onClick={() => {
                          setReplyTo(null);
                          setMentionOpen(false);
                          setCommentError('');
                        }}
                        aria-label={t('feed_moments.post_card.cancel_reply')}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : null}
                  {mentionOpen && (
                    <div className="famo-comment-mentions">
                      <Suspense fallback={null}>
                        <FriendsPicker
                          variant="share"
                          actionLabel={t('feed_moments.post_card.mention_action')}
                          disabled={submittingComment || savingCommentEdit}
                          hint={t('feed_moments.post_card.mention_hint')}
                          onSelect={selectCommentFriend}
                        />
                      </Suspense>
                    </div>
                  )}
                  {commentError && (
                    <p role="alert" className="text-sm text-red-600 dark:text-rose-400">
                      {commentError}
                    </p>
                  )}

                  {/* Quick Emoji Bar */}
                  <div className="flex items-center gap-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {QUICK_BAR_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        disabled={submittingComment || savingCommentEdit}
                        onClick={() => handleSelectCommentEmoji(emoji)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-50 text-base transition hover:scale-110 hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-slate-700"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  <div className="famo-comments-compose-row">
                    <CommentEmojiPopover
                      disabled={submittingComment || savingCommentEdit}
                      onSelectEmoji={handleSelectCommentEmoji}
                    />
                    <button
                      type="button"
                      className="famo-comment-mention-toggle"
                      aria-label={t('feed_moments.post_card.mention_friend_aria')}
                      aria-expanded={mentionOpen}
                      disabled={submittingComment || savingCommentEdit}
                      onClick={() => setMentionOpen((v) => !v)}
                    >
                      {' '}
                      @{' '}
                    </button>
                    <input
                      type="text"
                      value={
                        editingCommentItem
                          ? editingCommentText
                          : replyTo
                            ? replyContent
                            : newComment
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (editingCommentItem) setEditingCommentText(val);
                        else if (replyTo) setReplyContent(val);
                        else setNewComment(val);
                        if (/(?:^|\s)@$/.test(val)) {
                          setMentionOpen(true);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && editingCommentItem) {
                          e.preventDefault();
                          handleCancelEditComment();
                          return;
                        }
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (editingCommentItem) void handleSaveEditComment(editingCommentItem);
                          else if (replyTo) void handleSubmitReply(replyTo);
                          else void handleSubmitComment();
                        }
                      }}
                      disabled={submittingComment || savingCommentEdit}
                      maxLength={1000}
                      ref={commentInput}
                      dir="auto"
                      aria-label={
                        editingCommentItem
                          ? t('feed_moments.comments_ui.edit_comment_aria', {
                              defaultValue: 'تعديل التعليق',
                            })
                          : t('feed_moments.post_card.add_comment_aria')
                      }
                      placeholder={
                        editingCommentItem
                          ? t('feed_moments.comments_ui.edit_placeholder', {
                              defaultValue: 'عدّل تعليقك...',
                            })
                          : t('feed_moments.post_card.add_comment_placeholder')
                      }
                      className={cn(
                        'flex-1 rounded-full px-4 py-2 text-sm text-slate-900 outline-none focus:ring-2 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400',
                        editingCommentItem
                          ? 'bg-amber-50 ring-2 ring-amber-400 focus:ring-amber-500 dark:bg-amber-950/35 dark:ring-amber-500/70'
                          : 'bg-gray-100 focus:ring-indigo-300'
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (editingCommentItem) void handleSaveEditComment(editingCommentItem);
                        else if (replyTo) void handleSubmitReply(replyTo);
                        else void handleSubmitComment();
                      }}
                      disabled={
                        editingCommentItem
                          ? !editingCommentText.trim() || savingCommentEdit
                          : !(replyTo ? replyContent : newComment).trim() || submittingComment
                      }
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-full px-4 py-2 text-sm font-medium text-white transition disabled:opacity-50',
                        editingCommentItem
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-indigo-500 hover:bg-indigo-600'
                      )}
                    >
                      {editingCommentItem ? (
                        savingCommentEdit ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          t('feed_moments.comments_ui.save_edit_btn', { defaultValue: 'حفظ' })
                        )
                      ) : replyTo ? (
                        t('feed_moments.post_card.reply')
                      ) : (
                        t('feed_moments.post_card.post_comment')
                      )}
                    </button>
                  </div>
                </div>
              )}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Gifts Section */}
        {showGifts && canGiftPost && (
          <div className="mt-3 space-y-2">
            <div className={cn('h-px', isDark ? 'bg-white/10' : 'bg-gray-100')} />
            <p className={cn('text-xs font-semibold', isDark ? 'text-white/70' : 'text-gray-500')}>
              🎁 {t('feed_moments.post_card.gifts_received')}
            </p>
            {loadingGifts ? (
              <Loader2 className="mx-auto h-4 w-4 animate-spin text-purple-400" />
            ) : postGifts.length === 0 ? (
              <p className={cn('py-2 text-center text-xs', isDark ? 'text-white/45' : 'text-gray-400')}>
                {t('feed_moments.post_card.no_gifts_yet')}
              </p>
            ) : (
              <div className="space-y-2">
                {currentUserId === post.user_id ? (
                  postGifts.map((g) => {
                    const giftDisplayName =
                      (isArabic ? g.gift?.name_ar : g.gift?.name_en) ||
                      g.gift?.name_en ||
                      g.gift?.name_ar ||
                      t('feed_moments.post_card.gift_fallback');
                    return (
                      <div key={g.id} className="flex items-center gap-2">
                        <img
                          src={g.sender?.avatar_url || '/default-avatar.svg'}
                          alt=""
                          className="h-7 w-7 cursor-pointer rounded-full object-cover"
                          onClick={() => navigate(`/user/${g.sender?.profile_id}`)}
                        />
                        <div className="flex-1">
                          <p
                            className={cn(
                              'cursor-pointer text-xs font-semibold hover:underline',
                              isDark ? 'text-white' : 'text-gray-900'
                            )}
                            onClick={() => navigate(`/user/${g.sender?.profile_id}`)}
                          >
                            {g.sender?.name || t('feed_moments.common.famo_member')}
                          </p>
                          <p className={cn('text-xs', isDark ? 'text-white/55' : 'text-gray-400')}>
                            {t('feed_moments.post_card.sent_gift', { gift: giftDisplayName })}
                          </p>
                        </div>
                        <div className="text-end">
                          {g.gift?.icon_url && (
                            <img src={g.gift.icon_url} alt="" className="h-8 w-8 object-contain" />
                          )}
                          <p className="text-xs font-semibold text-emerald-500">
                            +{Number(g.gems_awarded || 0).toLocaleString(activeLocale)} 💎
                          </p>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div
                    className={cn(
                      'flex items-center justify-between rounded-xl p-3',
                      isDark ? 'bg-purple-500/15 border border-purple-400/20' : 'bg-purple-50'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Gift className="h-5 w-5 text-purple-400" />
                      <p className={cn('text-sm font-semibold', isDark ? 'text-purple-200' : 'text-purple-700')}>
                        {t('feed_moments.post_card.gifts_sent_summary', {
                          count: postGifts.length.toLocaleString(activeLocale),
                        })}
                      </p>
                    </div>
                    <p className="text-sm font-bold text-emerald-500">
                      +
                      {postGifts
                        .reduce((sum, g) => sum + (g.gems_awarded || 0), 0)
                        .toLocaleString(activeLocale)}{' '}
                      💎
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {showGiftPanel && canGiftPost && (
        <Suspense fallback={null}>
          <PostGiftPanel
            postId={post.id}
            postRecipientId={post.user_id}
            postType={postType}
            onClose={() => setShowGiftPanel(false)}
            onGiftSent={() => {
              if (onUpdate) onUpdate();
            }}
          />
        </Suspense>
      )}

      {showGiftLockedModal && (
        <Suspense fallback={null}>
          <VideoGiftLockedModal
            open={showGiftLockedModal}
            onOpenChange={setShowGiftLockedModal}
            isOwner={Boolean(
              currentUserId && String(currentUserId) === String(post.user_id)
            )}
            authorName={post.business_page?.name || author?.name || ''}
            onNavigateMonetization={() => navigate('/creator')}
          />
        </Suspense>
      )}

      {/* Repost indicator */}
      {post.repost_of && (
        <div
          className={cn(
            'flex items-center gap-1.5 border-t px-4 pb-2 pt-2 text-xs',
            isDark ? 'border-white/10 text-white/55' : 'border-gray-50 text-gray-400'
          )}
        >
          <span>🔄</span>
          <span className={cn('font-medium', isDark ? 'text-white/70' : 'text-gray-500')}>
            {t('feed_moments.post_card.reposted_from')}
          </span>
          {post.original_user_name && (
            <span
              className="cursor-pointer font-bold text-indigo-400 hover:underline"
              onClick={() => navigate(`/user/${post.original_user_profile_id}`)}
            >
              {post.original_user_name}
            </span>
          )}
        </div>
      )}

      {showVideoReel &&
        typeof document !== 'undefined' &&
        createPortal(
          <Suspense fallback={null}>
            {longVideoMode ? (
              <LongVideoPlayerModal
                open={showVideoReel}
                post={activeLongVideoPost || normalizePost(post) || post}
                onClose={() => {
                  stopAllPostPlayback();
                  setActiveLongVideoPost(null);
                  setShowVideoReel(false);
                  onUpdate?.();
                }}
                onSelectPost={(nextPost) => setActiveLongVideoPost(nextPost)}
                isOwner={Boolean(currentUserId && String(currentUserId) === String(post.user_id))}
              />
            ) : (
              <ReelsFeed
                open={showVideoReel}
                momentsOnly={(post.content_kind ?? post.contentKind) === 'moment'}
                initialPosts={[normalizePost(post) || post]}
                initialPostId={post.id}
                onClose={() => {
                  setShowVideoReel(false);
                  onUpdate?.();
                }}
              />
            )}
          </Suspense>,
          document.body
        )}

      {showLightbox && (
        <Suspense fallback={null}>
          <MediaViewer
            onActionHost={setLocalActionHost}
            playbackBridge={playbackBridge.current}
            items={[
              {
                url: mediaUrl,
                type: postType,
                title: post.caption,
                poster: thumbnailUrl,
                creator: identityFor(author),
                onPlay: recordVideoView,
              },
            ]}
            index={showLightbox ? 0 : null}
            onIndexChange={() => {}}
            onClose={() => {
              setShowLightbox(false);
              setLocalActionHost(null);
            }}
          />
        </Suspense>
      )}

      {showRepostConfirm && (
        <Suspense fallback={null}>
          <RepostDialog
            key={post.id}
            post={{ ...post, type: postType, media_url: mediaUrl, thumbnail_url: thumbnailUrl }}
            userId={currentUserId}
            requireQuality={requireQuality}
            onClose={() => setShowRepostConfirm(false)}
            onSuccess={() => {
              setRepostCount((c) => c + 1);
              toast({
                title: t('feed_moments.post_card.reposted_toast'),
                className: 'bg-green-50 border-green-200 text-green-800',
              });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
