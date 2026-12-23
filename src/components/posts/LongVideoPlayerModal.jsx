import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Film,
  Flag,
  Heart,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  RotateCw,
  Scissors,
  Send,
  Settings2,
  Share2,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import FamoHeartMark from '@/components/FamoHeartMark';
import FamoVideoWatermark from '@/components/posts/FamoVideoWatermark';
import PostSeriesBar from '@/components/posts/PostSeriesBar';
import PostAudioBadge from '@/components/posts/PostAudioBadge';
import QuoteAudioModal from '@/components/posts/QuoteAudioModal';
import ReportPostDialog from '@/components/posts/ReportPostDialog';
import PostOwnerManageDialog from '@/components/posts/PostOwnerManageDialog';
import ContentShareDialog from '@/components/ContentShareDialog';
import {
  CONTENT_PREFERENCES_EVENT,
  filterHiddenLongVideos,
  hideLongVideoPreference,
  isPostHiddenByPreferences,
  readContentPreferences,
  splitCaptionSummary,
} from '@/lib/contentPreferences';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { supabase } from '@/lib/supabaseClient';
import { repostCaption } from '@/lib/postText';
import { downloadVideoWithFamoWatermark } from '@/lib/videoWatermarkDownload';
import { readPlayback, savePlayback } from '@/lib/mediaResume';
import {
  claimPlayback,
  releasePlayback,
  stopAllPostPlayback,
  useVoiceRoomActive,
} from '@/components/posts/postPlayback';
import {
  buildLongVideoPlaylist,
  formatEpisodeDuration,
  resolveLongVideoNavigation,
} from '@/lib/videoFormatHelpers';
import {
  addComment,
  deleteComment,
  formatTimeAgo,
  getComments,
  getFeed,
  getPostById,
  getSeriesDetail,
  normalizePost,
  recordShare,
  recordViewProgress,
  resolvePostDisplayIdentity,
  safeMediaUrl,
  toggleLike,
  toggleSave,
} from '@/lib/postsService';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const LONG_VIDEO_PLAYBACK_OWNER = 'long-video-cinema-player';
const AUTOPLAY_PREF_KEY = 'famo_long_video_autoplay_v1';

function readAutoplayPref() {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(AUTOPLAY_PREF_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function writeAutoplayPref(value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTOPLAY_PREF_KEY, value ? '1' : '0');
  } catch {
    /* ignore storage errors */
  }
}

function teardownVideoElement(el) {
  if (!el) return;
  try {
    el.muted = true;
    el.pause();
    el.removeAttribute('src');
    if ('srcObject' in el) el.srcObject = null;
    el.load();
  } catch {
    /* ignore teardown errors on detached elements */
  }
}

function pauseOtherPageVideos(exceptEl) {
  if (typeof document === 'undefined') return;
  try {
    document.querySelectorAll('video').forEach((v) => {
      if (v === exceptEl) return;
      if (v.closest('[data-live-broadcast]') || v.closest('.live-experience')) return;
      try {
        v.pause();
      } catch {
        /* ignore */
      }
    });
  } catch {
    /* ignore */
  }
}

export default function LongVideoPlayerModal({
  open,
  post,
  playlist = [],
  onClose,
  onSelectPost,
  isOwner = false,
  autoPlaySeriesOnOpen = false,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const { user } = useAuth() || {};
  const qualityGate = useQualityGate?.() || {};
  const requireQuality =
    typeof qualityGate.requireQuality === 'function' ? qualityGate.requireQuality : () => true;

  const videoRef = useRef(null);
  const stageRef = useRef(null);
  const commentInputRef = useRef(null);
  const voiceActive = useVoiceRoomActive();

  const [activePost, setActivePost] = useState(() => (post ? normalizePost(post) || post : null));
  const [historyStack, setHistoryStack] = useState(() => {
    const initial = post ? normalizePost(post) || post : null;
    return initial ? [initial] : [];
  });
  const [historyCursor, setHistoryCursor] = useState(() => (post ? 0 : -1));
  const historyStackRef = useRef(historyStack);
  historyStackRef.current = historyStack;
  const historyCursorRef = useRef(historyCursor);
  historyCursorRef.current = historyCursor;
  const wasOpenRef = useRef(false);
  const fetchedOffsetRef = useRef(0);
  const hasMoreVideosRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const [fetchedVideos, setFetchedVideos] = useState([]);
  const [seriesPosts, setSeriesPosts] = useState([]);
  const [seriesRefreshTick, setSeriesRefreshTick] = useState(0);
  const [loadingSuggested, setLoadingSuggested] = useState(false);

  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  playingRef.current = playing;
  const lastPointerTypeRef = useRef('mouse');
  const [muted, setMuted] = useState(false);
  const [autoplayNext, setAutoplayNext] = useState(() => readAutoplayPref());
  const [autoplayCountdown, setAutoplayCountdown] = useState(null);
  const [ownerManageOpen, setOwnerManageOpen] = useState(false);
  const [isDarkTheme, setIsDarkTheme] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  const openRef = useRef(open);
  openRef.current = open;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const voiceActiveRef = useRef(voiceActive);
  voiceActiveRef.current = voiceActive;
  const playTokenRef = useRef(0);
  const userPausedRef = useRef(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(() => Number(post?.duration_seconds || 0));
  const [speedIdx, setSpeedIdx] = useState(1);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [endedPrompt, setEndedPrompt] = useState(false);
  const [resumePill, setResumePill] = useState('');
  const lastSavedSecRef = useRef(0);
  const [viewportLayout, setViewportLayout] = useState(() => ({
    top: 0,
    height: typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 800,
    keyboardOpen: false,
  }));

  const [downloading, setDownloading] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [repostOpen, setRepostOpen] = useState(false);
  const [repostBusy, setRepostBusy] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionsView, setOptionsView] = useState('menu');
  const [reportOpen, setReportOpen] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsHideTimerRef = useRef(null);
  const [contentPrefs, setContentPrefs] = useState(() => readContentPreferences());

  // Engagement state for the active long video
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [repostCount, setRepostCount] = useState(0);
  const [shareCount, setShareCount] = useState(0);
  const [commentCount, setCommentCount] = useState(0);

  // Inline live comments state
  const [comments, setComments] = useState([]);
  const [commentsExpanded, setCommentsExpanded] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [replyTo, setReplyTo] = useState(null);

  const mediaUrl = activePost ? safeMediaUrl(activePost.media_url || activePost.mediaUrl) : '';
  const posterUrl = activePost ? safeMediaUrl(activePost.thumbnail_url || activePost.thumbnailUrl) : '';
  const identity = activePost ? resolvePostDisplayIdentity(activePost) : null;
  const creatorHandle = identity?.username || identity?.profileId || '';

  // Follow app light/dark theme dynamically while modal is open
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const syncTheme = () => setIsDarkTheme(root.classList.contains('dark'));
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Initialize watch history on open & append external post selections without wiping history
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setHistoryStack([]);
      setHistoryCursor(-1);
      fetchedOffsetRef.current = 0;
      hasMoreVideosRef.current = true;
      loadingMoreRef.current = false;
      return;
    }
    if (!post) {
      setActivePost(null);
      return;
    }
    const normalized = normalizePost(post) || post;
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setActivePost(normalized);
      setHistoryStack([normalized]);
      setHistoryCursor(0);
      return;
    }
    const currentEntry = historyStackRef.current[historyCursorRef.current];
    if (String(currentEntry?.id || '') !== String(normalized.id || '')) {
      const base =
        historyCursorRef.current >= 0
          ? historyStackRef.current.slice(0, historyCursorRef.current + 1)
          : [];
      const nextStack = [...base, normalized];
      setHistoryStack(nextStack);
      setHistoryCursor(nextStack.length - 1);
      setActivePost(normalized);
    }
  }, [open, post]);

  // Controlled single-element playback + isolation against overlapping/zombie audio
  useEffect(() => {
    const v = videoRef.current;
    if (!open || !activePost?.id || !mediaUrl) {
      playTokenRef.current += 1;
      teardownVideoElement(v);
      releasePlayback(LONG_VIDEO_PLAYBACK_OWNER);
      return undefined;
    }

    releasePlayback(LONG_VIDEO_PLAYBACK_OWNER);
    stopAllPostPlayback();
    pauseOtherPageVideos(v);

    let cancelled = false;
    userPausedRef.current = false;
    const token = ++playTokenRef.current;

    claimPlayback(LONG_VIDEO_PLAYBACK_OWNER, () => {
      playTokenRef.current += 1;
      userPausedRef.current = true;
      try {
        videoRef.current?.pause();
      } catch {
        /* ignore */
      }
      setPlaying(false);
    });

    if (v) {
      try {
        v.pause();
        v.muted = mutedRef.current;
        v.currentTime = 0;
        v.load();
      } catch {
        /* ignore */
      }
      if (!voiceActiveRef.current) {
        const attempt = v.play();
        if (attempt && typeof attempt.then === 'function') {
          attempt
            .then(() => {
              if (
                cancelled ||
                !openRef.current ||
                playTokenRef.current !== token ||
                userPausedRef.current
              ) {
                try {
                  v.pause();
                } catch {
                  /* ignore */
                }
              }
            })
            .catch(() => {
              if (!cancelled) setPlaying(false);
            });
        }
      }
    }

    return () => {
      cancelled = true;
      playTokenRef.current += 1;
      try {
        v?.pause();
      } catch {
        /* ignore */
      }
    };
  }, [open, activePost?.id, mediaUrl]);

  // Guarantee full teardown when closing, hiding tab, or unmounting
  useEffect(() => {
    if (!open) {
      playTokenRef.current += 1;
      teardownVideoElement(videoRef.current);
      releasePlayback(LONG_VIDEO_PLAYBACK_OWNER);
      return undefined;
    }

    const pauseOnHide = () => {
      if (document.hidden) {
        playTokenRef.current += 1;
        userPausedRef.current = true;
        try {
          videoRef.current?.pause();
        } catch {
          /* ignore */
        }
        setPlaying(false);
      }
    };
    const stopOnPageHide = () => {
      playTokenRef.current += 1;
      userPausedRef.current = true;
      teardownVideoElement(videoRef.current);
      releasePlayback(LONG_VIDEO_PLAYBACK_OWNER);
    };

    document.addEventListener('visibilitychange', pauseOnHide);
    window.addEventListener('pagehide', stopOnPageHide);
    return () => {
      document.removeEventListener('visibilitychange', pauseOnHide);
      window.removeEventListener('pagehide', stopOnPageHide);
    };
  }, [open]);

  useEffect(() => {
    if (open && voiceActive) {
      playTokenRef.current += 1;
      userPausedRef.current = true;
      try {
        videoRef.current?.pause();
      } catch {
        /* ignore */
      }
      setPlaying(false);
    }
  }, [open, voiceActive]);

  useEffect(
    () => () => {
      playTokenRef.current += 1;
      teardownVideoElement(videoRef.current);
      releasePlayback(LONG_VIDEO_PLAYBACK_OWNER);
      stopAllPostPlayback();
    },
    []
  );

  // Sync player timers & engagement counters when activePost id changes
  useEffect(() => {
    if (!activePost) return;
    setCurrentTime(0);
    setDuration(Number(activePost.duration_seconds ?? activePost.durationSeconds ?? 0));
    setSpeedIdx(1);
    if (!videoRef.current || videoRef.current.paused || videoRef.current.currentTime === 0) {
      setPlaying(false);
    }
    setEndedPrompt(false);
    setAutoplayCountdown(null);
    setLiked(Boolean(activePost.viewerLiked ?? activePost.viewer_liked));
    setLikeCount(Number(activePost.likesCount ?? activePost.like_count ?? 0));
    setSaved(Boolean(activePost.viewerSaved ?? activePost.viewer_saved));
    setRepostCount(Number(activePost.repostsCount ?? activePost.repost_count ?? 0));
    setShareCount(Number(activePost.sharesCount ?? activePost.share_count ?? 0));
    setCommentCount(Number(activePost.commentsCount ?? activePost.comment_count ?? 0));
    setReplyTo(null);
    setCommentText('');
    setCommentsExpanded(false);
    setDescriptionExpanded(false);
    setOptionsOpen(false);
    setOptionsView('menu');
    setControlsVisible(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePost?.id]);

  // Honor explicit Play-All-Series launch flag
  useEffect(() => {
    if (open && autoPlaySeriesOnOpen) {
      setAutoplayNext(true);
    }
  }, [open, autoPlaySeriesOnOpen]);

  // Sync content preferences when changed anywhere in the app
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncPrefs = (e) => {
      setContentPrefs(e?.detail || readContentPreferences());
    };
    window.addEventListener(CONTENT_PREFERENCES_EVENT, syncPrefs);
    return () => window.removeEventListener(CONTENT_PREFERENCES_EVENT, syncPrefs);
  }, []);

  // Auto-hide video overlay HUD cleanly during playback and clear timer on close
  useEffect(() => {
    if (controlsHideTimerRef.current) {
      clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }
    if (!playing || !open) {
      setControlsVisible(true);
      return undefined;
    }
    controlsHideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, 2500);
    return () => {
      if (controlsHideTimerRef.current) {
        clearTimeout(controlsHideTimerRef.current);
        controlsHideTimerRef.current = null;
      }
    };
  }, [playing, open, activePost?.id]);

  // Fetch strict long-video candidates once per open to populate Next/Prev + Suggested Episodes
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoadingSuggested(true);
    fetchedOffsetRef.current = 0;
    hasMoreVideosRef.current = true;
    loadingMoreRef.current = false;
    getFeed({ kind: 'video', contentKind: 'long_video', limit: 30, offset: 0 })
      .then((res) => {
        if (cancelled) return;
        if (res?.success && Array.isArray(res.posts)) {
          setFetchedVideos(res.posts);
          fetchedOffsetRef.current = Number(res.rawCount ?? res.posts.length ?? 0);
          hasMoreVideosRef.current = Boolean(res.hasMore ?? res.posts.length >= 30);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingSuggested(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Fetch same-series episodes so series items queue in order before other suggestions
  useEffect(() => {
    const sid = activePost?.series?.id;
    if (!open || !sid) {
      setSeriesPosts([]);
      return undefined;
    }
    let cancelled = false;
    getSeriesDetail(sid)
      .then((res) => {
        if (cancelled) return;
        const rawItems = Array.isArray(res?.series?.items) ? res.series.items : [];
        const normalizedItems = rawItems.map(normalizePost).filter(Boolean);
        setSeriesPosts(normalizedItems);
      })
      .catch(() => {
        if (!cancelled) setSeriesPosts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, activePost?.series?.id, seriesRefreshTick]);

  // Keep player container fitted above mobile virtual keyboard using visualViewport
  useEffect(() => {
    if (!open) return undefined;
    try {
      if (window.navigator?.virtualKeyboard) {
        window.navigator.virtualKeyboard.overlaysContent = true;
      }
    } catch {
      /* ignore unsupported virtualKeyboard */
    }
    const vp = window.visualViewport;
    let baseline = Math.max(window.innerHeight || 0, vp?.height || 0);
    let rafId = null;

    const measure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const vpH = vp?.height || window.innerHeight || 800;
        const vpTop = vp?.offsetTop || 0;
        if (vpH > baseline) baseline = vpH;
        const vkHeight = window.navigator?.virtualKeyboard?.boundingRect?.height || 0;
        const vkTop = window.navigator?.virtualKeyboard?.boundingRect?.top;
        const visibleHeight =
          vkHeight && Number.isFinite(vkTop)
            ? Math.max(260, Math.min(vpH, vkTop - vpTop))
            : vpH;
        const keyboardOpen =
          (baseline - visibleHeight > 90 || vkHeight > 0) && (vp?.scale || 1) < 1.15;
        setViewportLayout({ top: vpTop, height: visibleHeight, keyboardOpen });
      });
    };

    vp?.addEventListener('resize', measure);
    vp?.addEventListener('scroll', measure);
    window.navigator?.virtualKeyboard?.addEventListener('geometrychange', measure);
    window.addEventListener('resize', measure);
    document.addEventListener('focusin', measure);
    document.addEventListener('focusout', measure);
    measure();

    return () => {
      cancelAnimationFrame(rafId);
      vp?.removeEventListener('resize', measure);
      vp?.removeEventListener('scroll', measure);
      window.navigator?.virtualKeyboard?.removeEventListener('geometrychange', measure);
      window.removeEventListener('resize', measure);
      document.removeEventListener('focusin', measure);
      document.removeEventListener('focusout', measure);
    };
  }, [open]);

  // Load comments for activePost while video plays
  const loadComments = useCallback(async (postId) => {
    if (!postId) {
      setComments([]);
      return;
    }
    setCommentsLoading(true);
    try {
      const res = await getComments(postId, { limit: 40, offset: 0 });
      if (res?.success && Array.isArray(res.comments)) {
        setComments(res.comments);
      }
    } catch {
      // ignore transient error
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !activePost?.id) return;
    void loadComments(activePost.id);
  }, [open, activePost?.id, loadComments]);

  // Track native HTML5 fullscreen changes
  useEffect(() => {
    if (!open) return undefined;
    const syncFullscreen = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
      setIsNativeFullscreen(Boolean(fsEl));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, [open]);

  const seriesPostIds = useMemo(
    () => new Set(seriesPosts.map((sp) => String(sp.id))),
    [seriesPosts]
  );

  const rawQueue = useMemo(
    () => buildLongVideoPlaylist(activePost, playlist, fetchedVideos, seriesPosts),
    [activePost, playlist, fetchedVideos, seriesPosts]
  );

  const visiblePool = useMemo(() => {
    if (!activePost) return filterHiddenLongVideos(rawQueue, contentPrefs);
    const filteredRest = filterHiddenLongVideos(
      rawQueue.filter((item) => String(item?.id) !== String(activePost.id)),
      contentPrefs
    );
    return [activePost, ...filteredRest];
  }, [rawQueue, activePost, contentPrefs]);

  const captionSummary = useMemo(
    () => splitCaptionSummary(activePost?.caption || ''),
    [activePost?.caption]
  );

  const { prevPost, nextPost, suggestedPosts, unwatchedCount } = useMemo(
    () =>
      resolveLongVideoNavigation({
        pool: visiblePool,
        historyStack,
        historyCursor,
      }),
    [visiblePool, historyStack, historyCursor]
  );

  // Auto-paginate more long videos when nearing the end of unwatched candidates
  useEffect(() => {
    if (
      !open ||
      loadingSuggested ||
      loadingMoreRef.current ||
      !hasMoreVideosRef.current ||
      unwatchedCount > 2 ||
      fetchedVideos.length === 0
    ) {
      return undefined;
    }
    let cancelled = false;
    loadingMoreRef.current = true;
    getFeed({
      kind: 'video',
      contentKind: 'long_video',
      limit: 30,
      offset: fetchedOffsetRef.current,
    })
      .then((res) => {
        if (cancelled) return;
        if (res?.success && Array.isArray(res.posts)) {
          const step = Number(res.rawCount ?? res.posts.length ?? 0);
          fetchedOffsetRef.current += step;
          hasMoreVideosRef.current = Boolean(res.hasMore && step > 0);
          if (res.posts.length > 0) {
            setFetchedVideos((prev) => {
              const seen = new Set(prev.map((item) => String(item?.id)));
              const merged = [...prev];
              for (const item of res.posts) {
                if (item?.id != null && !seen.has(String(item.id))) {
                  seen.add(String(item.id));
                  merged.push(item);
                }
              }
              return merged;
            });
          }
        } else {
          hasMoreVideosRef.current = false;
        }
      })
      .catch(() => {})
      .finally(() => {
        loadingMoreRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [open, loadingSuggested, unwatchedCount, fetchedVideos.length]);

  const commitVideoTransition = useCallback(
    (targetPost) => {
      if (!targetPost?.id) return;
      playTokenRef.current += 1;
      userPausedRef.current = false;
      try {
        videoRef.current?.pause();
      } catch {
        /* ignore */
      }
      const normalized = normalizePost(targetPost) || targetPost;
      setActivePost(normalized);
      setCurrentTime(0);
      setEndedPrompt(false);
      setAutoplayCountdown(null);
      onSelectPost?.(normalized);
      recordViewProgress(normalized.id, { watchMs: 0, durationMs: 0, completed: false }).catch(() => {});
    },
    [onSelectPost]
  );

  const goPrev = useCallback(() => {
    const stack = historyStackRef.current;
    const cursor = historyCursorRef.current;
    if (cursor <= 0 || !stack[cursor - 1]) return;
    const prevIdx = cursor - 1;
    const target = stack[prevIdx];
    setHistoryCursor(prevIdx);
    commitVideoTransition(target);
  }, [commitVideoTransition]);

  const goNext = useCallback(() => {
    const stack = historyStackRef.current;
    const cursor = historyCursorRef.current;
    if (cursor >= 0 && cursor < stack.length - 1 && stack[cursor + 1]) {
      const nextIdx = cursor + 1;
      setHistoryCursor(nextIdx);
      commitVideoTransition(stack[nextIdx]);
      return;
    }
    if (!nextPost) return;
    const normalized = normalizePost(nextPost) || nextPost;
    const base = cursor >= 0 ? stack.slice(0, cursor + 1) : [];
    const nextStack = [...base, normalized];
    setHistoryStack(nextStack);
    setHistoryCursor(nextStack.length - 1);
    commitVideoTransition(normalized);
  }, [commitVideoTransition, nextPost]);

  const selectVideo = useCallback(
    (targetPost) => {
      if (!targetPost?.id) return;
      const normalized = normalizePost(targetPost) || targetPost;
      const stack = historyStackRef.current;
      const cursor = historyCursorRef.current;
      const base = cursor >= 0 ? stack.slice(0, cursor + 1) : [];
      const alreadyAtTail =
        base.length > 0 && String(base[base.length - 1]?.id) === String(normalized.id);
      if (!alreadyAtTail) {
        const nextStack = [...base, normalized];
        setHistoryStack(nextStack);
        setHistoryCursor(nextStack.length - 1);
      }
      commitVideoTransition(normalized);
    },
    [commitVideoTransition]
  );

  const handleSelectSeriesPostId = useCallback(
    async (target) => {
      if (target && typeof target === 'object' && target.id != null) {
        selectVideo(target);
        return;
      }
      const targetId = String(target || '').trim();
      if (!targetId) return;
      const found =
        seriesPosts.find((p) => String(p.id) === targetId) ||
        visiblePool.find((p) => String(p.id) === targetId);
      if (found) {
        selectVideo(found);
        return;
      }
      const res = await getPostById(targetId);
      if (res?.success && res.post) {
        selectVideo(res.post);
      }
    },
    [seriesPosts, visiblePool, selectVideo]
  );

  const handlePlayFullSeries = useCallback(async () => {
    setAutoplayNext(true);
    writeAutoplayPref(true);
    setAutoplayCountdown(null);
    let ordered = seriesPosts;
    if (ordered.length === 0 && activePost?.series?.id) {
      const detail = await getSeriesDetail(activePost.series.id);
      const rawItems = Array.isArray(detail?.series?.items) ? detail.series.items : [];
      ordered = rawItems.map(normalizePost).filter(Boolean);
      setSeriesPosts(ordered);
    }
    if (ordered.length > 0) {
      const first = normalizePost(ordered[0]) || ordered[0];
      setHistoryStack([first]);
      setHistoryCursor(0);
      commitVideoTransition(first);
      toast({
        title: isAr ? 'جاري تشغيل القائمة كاملة بالتسلسل' : 'Playing full series in order',
      });
    }
  }, [seriesPosts, activePost?.series?.id, commitVideoTransition, isAr]);

  // Countdown tick for automatic next video playback
  useEffect(() => {
    if (!open || !endedPrompt || !autoplayNext || autoplayCountdown === null) {
      return undefined;
    }
    if (autoplayCountdown <= 0) {
      setAutoplayCountdown(null);
      if (nextPost) {
        goNext();
      }
      return undefined;
    }
    const timer = setTimeout(() => {
      setAutoplayCountdown((c) => (c === null ? null : c - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [open, endedPrompt, autoplayNext, autoplayCountdown, nextPost, goNext]);

  const handleMinimizeOrClose = useCallback(() => {
    playTokenRef.current += 1;
    userPausedRef.current = true;
    teardownVideoElement(videoRef.current);
    releasePlayback(LONG_VIDEO_PLAYBACK_OWNER);
    stopAllPostPlayback();
    setPlaying(false);
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      try {
        void (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
      } catch {
        // ignore
      }
    }
    onClose?.();
  }, [onClose]);

  const handleExitFullscreenOnly = useCallback(() => {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else if (document.webkitFullscreenElement) {
        document.webkitExitFullscreen?.();
      }
    } catch {
      // ignore
    }
  }, []);

  // Keyboard shortcuts (ignoring while typing in comments or modals)
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e) => {
      const el = document.activeElement;
      const isTyping =
        el &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (isTyping) return;

      if (
        e.key === 'Escape' &&
        !quoteOpen &&
        !shareOpen &&
        !repostOpen &&
        !optionsOpen &&
        !reportOpen
      ) {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          handleExitFullscreenOnly();
        } else {
          handleMinimizeOrClose();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [
    open,
    quoteOpen,
    shareOpen,
    repostOpen,
    optionsOpen,
    reportOpen,
    handleExitFullscreenOnly,
    handleMinimizeOrClose,
  ]);

  useEffect(() => {
    if (!resumePill) return undefined;
    const t = setTimeout(() => setResumePill(''), 4000);
    return () => clearTimeout(t);
  }, [resumePill]);

  if (!open || !activePost) return null;

  const hideControlsNow = () => {
    if (controlsHideTimerRef.current) {
      clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }
    setControlsVisible(false);
  };

  const revealControls = () => {
    setControlsVisible(true);
    if (controlsHideTimerRef.current) {
      clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }
    if (videoRef.current && !videoRef.current.paused) {
      controlsHideTimerRef.current = setTimeout(() => {
        setControlsVisible(false);
      }, 2500);
    }
  };

  const toggleAutoplayNext = () => {
    setAutoplayNext((prev) => {
      const next = !prev;
      writeAutoplayPref(next);
      if (!next) setAutoplayCountdown(null);
      return next;
    });
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    setEndedPrompt(false);
    revealControls();
    if (!v.paused) {
      playTokenRef.current += 1;
      userPausedRef.current = true;
      v.pause();
      setPlaying(false);
      return;
    }

    releasePlayback(LONG_VIDEO_PLAYBACK_OWNER);
    stopAllPostPlayback();
    pauseOtherPageVideos(v);
    userPausedRef.current = false;
    const token = ++playTokenRef.current;
    claimPlayback(LONG_VIDEO_PLAYBACK_OWNER, () => {
      playTokenRef.current += 1;
      userPausedRef.current = true;
      try {
        videoRef.current?.pause();
      } catch {
        /* ignore */
      }
      setPlaying(false);
    });
    if (v.ended) {
      v.currentTime = 0;
      setCurrentTime(0);
    }
    const attempt = v.play();
    if (attempt && typeof attempt.then === 'function') {
      attempt
        .then(() => {
          if (!openRef.current || playTokenRef.current !== token || userPausedRef.current) {
            try {
              v.pause();
            } catch {
              /* ignore */
            }
          }
        })
        .catch(() => {
          setPlaying(false);
        });
    }
  };

  const handleStageVideoClick = () => {
    if (!playing) {
      togglePlay();
      return;
    }
    if (lastPointerTypeRef.current === 'touch') {
      if (controlsVisible) {
        hideControlsNow();
      } else {
        revealControls();
      }
      return;
    }
    togglePlay();
  };

  const handleApplyNotInterested = (mode) => {
    if (!activePost) return;
    const updated = hideLongVideoPreference(activePost, mode);
    setContentPrefs(updated);
    setOptionsOpen(false);
    setOptionsView('menu');
    toast({
      title:
        mode === 'similar_content'
          ? isAr
            ? 'تم إخفاء هذا النوع من المحتوى'
            : 'Hidden this type of content'
          : isAr
          ? 'تم إخفاء هذا الفيديو'
          : 'Hidden this video',
    });
    const cleanedStack = historyStackRef.current.filter(
      (item) =>
        String(item?.id) !== String(activePost.id) &&
        !isPostHiddenByPreferences(item, updated)
    );
    const nextVisible = suggestedPosts.find(
      (p) =>
        String(p?.id) !== String(activePost.id) &&
        !isPostHiddenByPreferences(p, updated)
    );
    if (nextVisible) {
      const normalized = normalizePost(nextVisible) || nextVisible;
      const alreadyInCleaned = cleanedStack.some(
        (item) => String(item?.id) === String(normalized.id)
      );
      const nextStack = alreadyInCleaned ? cleanedStack : [...cleanedStack, normalized];
      const nextIdx = nextStack.findIndex(
        (item) => String(item?.id) === String(normalized.id)
      );
      setHistoryStack(nextStack);
      setHistoryCursor(nextIdx >= 0 ? nextIdx : nextStack.length - 1);
      commitVideoTransition(normalized);
    } else {
      handleMinimizeOrClose();
    }
  };

  const skipBy = (delta) => {
    const v = videoRef.current;
    if (!v) return;
    const next = Math.max(0, Math.min(v.duration || duration || 0, v.currentTime + delta));
    v.currentTime = next;
    setCurrentTime(next);
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
    setSpeedIdx(nextIdx);
    if (videoRef.current) {
      videoRef.current.playbackRate = SPEED_OPTIONS[nextIdx];
    }
  };

  const handleToggleNativeFullscreen = () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      handleExitFullscreenOnly();
      return;
    }
    const el = stageRef.current || videoRef.current;
    if (!el) return;
    if (el.requestFullscreen) {
      void el.requestFullscreen();
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    } else if (videoRef.current?.webkitEnterFullscreen) {
      videoRef.current.webkitEnterFullscreen();
    }
  };

  const handleLike = async () => {
    if (!user?.id) {
      toast({ title: isAr ? 'سجّل الدخول للتفاعل مع الفيديو' : 'Sign in to like' });
      return;
    }
    const prevLiked = liked;
    const prevCount = likeCount;
    setLiked(!prevLiked);
    setLikeCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    const res = await toggleLike(activePost.id);
    if (res?.success) {
      setLiked(Boolean(res.liked));
      if (typeof res.likesCount === 'number') setLikeCount(res.likesCount);
    } else {
      setLiked(prevLiked);
      setLikeCount(prevCount);
    }
  };

  const handleSave = async () => {
    if (!user?.id) {
      toast({ title: isAr ? 'سجّل الدخول لحفظ الفيديو' : 'Sign in to save' });
      return;
    }
    const prev = saved;
    setSaved(!prev);
    const res = await toggleSave(activePost.id);
    if (res?.success) {
      setSaved(Boolean(res.saved));
      toast({
        title: res.saved
          ? isAr ? 'تم حفظ الفيديو في المحفوظات' : 'Saved'
          : isAr ? 'تمت الإزالة من المحفوظات' : 'Removed from saved',
      });
    } else {
      setSaved(prev);
    }
  };

  const handleConfirmRepost = async () => {
    if (repostBusy || !user?.id || !requireQuality()) return;
    setRepostBusy(true);
    try {
      let nextCaption = activePost.caption || '';
      try {
        nextCaption = repostCaption(activePost.caption || '', []);
      } catch {
        nextCaption = activePost.caption || '';
      }
      const { error } = await supabase.from('posts').insert({
        user_id: user.id,
        type: activePost.type || 'video',
        caption: nextCaption,
        media_url: activePost.media_url || activePost.mediaUrl,
        thumbnail_url: activePost.thumbnail_url || activePost.thumbnailUrl,
        duration_seconds: activePost.duration_seconds || activePost.durationSeconds || null,
        visibility: 'public',
        repost_of: activePost.id,
        repost_user_id: activePost.user_id || activePost.author?.id || null,
      });
      if (error) throw error;
      setRepostCount((c) => c + 1);
      setRepostOpen(false);
      toast({
        title: isAr ? 'تمت إعادة نشر الفيديو في صفحتك' : 'Video reposted to your profile',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذرت إعادة النشر' : 'Repost failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setRepostBusy(false);
    }
  };

  const handleShareOpen = () => {
    setShareOpen(true);
    recordShare(activePost.id)
      .then((res) => {
        if (res?.success && res.counted) {
          setShareCount((c) => (typeof res.count === 'number' ? res.count : c + 1));
        }
      })
      .catch(() => {});
  };

  const handleSubmitComment = async (e) => {
    e.preventDefault();
    if (!user?.id) {
      toast({ title: isAr ? 'سجّل الدخول لكتابة تعليق' : 'Sign in to comment' });
      return;
    }
    const clean = String(commentText || '').trim();
    if (!clean || commentSubmitting) return;
    setCommentSubmitting(true);
    try {
      const res = await addComment(activePost.id, clean, replyTo?.id || null);
      if (!res?.success) {
        toast({
          title: isAr ? 'تعذر إرسال التعليق' : 'Could not post comment',
          description: res?.message,
          variant: 'destructive',
        });
        return;
      }
      setCommentText('');
      setReplyTo(null);
      setCommentCount((c) => c + 1);
      await loadComments(activePost.id);
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!commentId) return;
    const res = await deleteComment(commentId);
    if (res?.success) {
      setComments((prev) => prev.filter((c) => String(c.id) !== String(commentId)));
      setCommentCount((c) => Math.max(0, c - (res.count || 1)));
    }
  };

  const handleDownload = async () => {
    if (!mediaUrl || downloading) return;
    setDownloading(true);
    setDownloadPct(0);
    try {
      const res = await downloadVideoWithFamoWatermark({
        videoUrl: mediaUrl,
        creatorHandle,
        postId: activePost.id,
        durationSeconds: duration || activePost.duration_seconds || 0,
        onProgress: (p) => setDownloadPct(Math.round(p * 100)),
      });
      toast({
        title: res.watermarked
          ? isAr ? 'تم حفظ الفيديو بعلامة فامو المائية!' : 'Saved video with FAMO watermark!'
          : isAr ? 'بدأ تنزيل الفيديو إلى جهازك' : 'Video download started',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنزيل الفيديو' : 'Download failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setDownloading(false);
      setDownloadPct(0);
    }
  };

  const isPostOwner = isOwner || (user?.id && String(user.id) === String(activePost.user_id));

  return createPortal(
    <div
      data-testid="long-video-cinema-player"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'مشغل الفيديو الطويل' : 'Full Video Player'}
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        top: `${viewportLayout.top}px`,
        height: `${viewportLayout.height}px`,
      }}
      className="fixed left-0 right-0 z-[70] bg-[#faf9f6]/98 dark:bg-slate-950/95 backdrop-blur-md flex flex-col overflow-y-auto text-slate-900 dark:text-white overscroll-contain"
    >
      {/* Top Cinema Bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200/90 dark:border-white/10 bg-white/95 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:border-amber-400/40 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold shrink-0">
            <Film className="w-3.5 h-3.5" />
            <span>{isAr ? 'فيديو طويل / حلقة' : 'Full Video / Episode'}</span>
          </span>
          {duration > 0 && (
            <span className="text-xs font-semibold text-slate-700 dark:text-white/80 tabular-nums shrink-0">
              {formatEpisodeDuration(duration)}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-white/65 tabular-nums">
            <Eye className="w-3.5 h-3.5" />
            {Number(activePost.view_count ?? activePost.viewsCount ?? 0).toLocaleString()}
          </span>
          {Math.max(visiblePool.length, historyStack.length) > 1 && historyCursor >= 0 && (
            <span className="hidden sm:inline-flex items-center rounded-full bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-white/80 px-2 py-0.5 text-[11px] tabular-nums">
              {historyCursor + 1} / {Math.max(visiblePool.length, historyStack.length)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="long-video-minimize-btn"
            onClick={handleMinimizeOrClose}
            aria-label={isAr ? 'تصغير الشاشة' : 'Minimize player'}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white text-xs font-bold transition"
          >
            <Minimize2 className="w-4 h-4 text-amber-600 dark:text-amber-300" />
            <span>{isAr ? 'تصغير الشاشة' : 'Minimize'}</span>
          </button>
          <button
            type="button"
            data-testid="long-video-close-btn"
            onClick={handleMinimizeOrClose}
            aria-label={isAr ? 'إغلاق المشغل' : 'Close Player'}
            className="h-8 w-8 rounded-full bg-slate-100 hover:bg-rose-500 hover:text-white text-slate-700 dark:bg-white/10 dark:hover:bg-rose-500/80 dark:text-white flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main 2-Column Watch Layout */}
      <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_390px] gap-5 items-start">
        {/* Left/Main Column: Video Stage + Controls + Engagement + Inline Comments */}
        <div className="min-w-0 space-y-3">
          {/* Video Stage */}
          <div
            ref={stageRef}
            onPointerDown={(e) => {
              lastPointerTypeRef.current = e.pointerType || 'mouse';
            }}
            onMouseMove={(e) => {
              if (lastPointerTypeRef.current !== 'touch') {
                revealControls();
              }
            }}
            className={`relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-slate-300/90 dark:border-white/15 shadow-lg dark:shadow-2xl flex items-center justify-center group ${
              viewportLayout.keyboardOpen ? 'max-h-[26vh] sm:max-h-none' : ''
            }`}
          >
            {mediaUrl && (
              <video
                ref={videoRef}
                src={mediaUrl}
                poster={posterUrl || undefined}
                playsInline
                muted={muted}
                onClick={handleStageVideoClick}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  const dur = vid.duration;
                  if (Number.isFinite(dur) && dur > 0) setDuration(dur);
                  vid.playbackRate = SPEED_OPTIONS[speedIdx];
                  lastSavedSecRef.current = 0;
                  const prevSaved = readPlayback(mediaUrl);
                  if (
                    prevSaved &&
                    !prevSaved.completed &&
                    prevSaved.time > 5 &&
                    (!dur || prevSaved.time < dur - 5)
                  ) {
                    vid.currentTime = prevSaved.time;
                    setCurrentTime(prevSaved.time);
                    setResumePill(formatEpisodeDuration(prevSaved.time));
                  }
                }}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  if (!vid.paused && !playingRef.current) {
                    setPlaying(true);
                  }
                  const t = vid.currentTime;
                  setCurrentTime(t);
                  if (Math.abs(t - lastSavedSecRef.current) >= 3) {
                    lastSavedSecRef.current = t;
                    savePlayback(mediaUrl, {
                      time: t,
                      duration: vid.duration || duration || 0,
                      completed: false,
                    });
                  }
                }}
                onPlaying={() => {
                  setPlaying(true);
                  setEndedPrompt(false);
                  setAutoplayCountdown(null);
                }}
                onPlay={() => {
                  setPlaying(true);
                  setEndedPrompt(false);
                  setAutoplayCountdown(null);
                }}
                onPause={(e) => {
                  setPlaying(false);
                  savePlayback(mediaUrl, {
                    time: e.currentTarget.currentTime,
                    duration: e.currentTarget.duration || duration || 0,
                    completed: false,
                  });
                }}
                onEnded={() => {
                  setPlaying(false);
                  savePlayback(mediaUrl, { time: 0, duration: duration || 0, completed: true });
                  if (nextPost) {
                    setEndedPrompt(true);
                    setAutoplayCountdown(autoplayNext ? 3 : null);
                  }
                }}
                className="h-full w-full object-contain cursor-pointer"
              />
            )}

            <FamoVideoWatermark
              handle={creatorHandle}
              className="absolute top-3 end-3 z-10"
            />

            {resumePill && (
              <div
                data-testid="long-video-resume-pill"
                className={`absolute ${
                  isNativeFullscreen ? 'top-14' : 'top-3'
                } start-3 z-20 rounded-full bg-black/75 border border-amber-400/50 px-3 py-1 text-[11px] font-bold text-amber-200 shadow-lg backdrop-blur-sm`}
              >
                {isAr ? `تم استكمال المشاهدة من ${resumePill}` : `Resumed from ${resumePill}`}
              </div>
            )}

            {/* Floating Exit-Fullscreen Button inside stage when native fullscreen is active */}
            {isNativeFullscreen && (
              <button
                type="button"
                data-testid="long-video-exit-fullscreen-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleExitFullscreenOnly();
                }}
                className="absolute top-3 start-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/75 hover:bg-black/90 border border-white/25 px-3 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-sm transition"
              >
                <Minimize2 className="w-4 h-4 text-amber-300" />
                <span>{isAr ? 'تصغير الشاشة' : 'Exit Fullscreen'}</span>
              </button>
            )}

            {/* Symmetric Opposite Navigation Arrows: Previous (history back) & Next (fresh video) */}
            {(visiblePool.length > 1 || historyCursor > 0) && (
              <>
                <button
                  type="button"
                  data-testid="long-video-prev-btn"
                  disabled={!prevPost}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (prevPost) goPrev();
                  }}
                  aria-label={isAr ? 'الفيديو السابق' : 'Previous Video'}
                  title={isAr ? 'الفيديو السابق' : 'Previous Video'}
                  className={`absolute start-2.5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 sm:h-11 sm:w-11 rounded-full border flex items-center justify-center shadow-lg backdrop-blur-sm transition ${
                    prevPost
                      ? 'bg-black/60 hover:bg-amber-500 hover:text-slate-950 border-white/25 text-white cursor-pointer sm:opacity-85 sm:group-hover:opacity-100'
                      : 'bg-black/30 border-white/10 text-white/35 opacity-45 cursor-not-allowed'
                  }`}
                >
                  {isAr ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  data-testid="long-video-next-btn"
                  disabled={!nextPost}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (nextPost) goNext();
                  }}
                  aria-label={isAr ? 'الفيديو التالي' : 'Next Video'}
                  title={isAr ? 'الفيديو التالي' : 'Next Video'}
                  className={`absolute end-2.5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 sm:h-11 sm:w-11 rounded-full border flex items-center justify-center shadow-lg backdrop-blur-sm transition ${
                    nextPost
                      ? 'bg-black/60 hover:bg-amber-500 hover:text-slate-950 border-white/25 text-white cursor-pointer sm:opacity-85 sm:group-hover:opacity-100'
                      : 'bg-black/30 border-white/10 text-white/35 opacity-45 cursor-not-allowed'
                  }`}
                >
                  {isAr ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                </button>
              </>
            )}

            {!playing && !endedPrompt && autoplayCountdown === null && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isAr ? 'تشغيل' : 'Play'}
                className="absolute inset-0 z-10 flex items-center justify-center bg-black/25 pointer-events-auto"
              >
                <span className="h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-xl hover:scale-105 transition">
                  <Play className="w-7 h-7 fill-current ms-0.5" />
                </span>
              </button>
            )}

            {endedPrompt && nextPost && (
              <div className="absolute inset-0 z-30 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center gap-3 p-4 text-center">
                <span className="text-xs font-semibold text-amber-300">
                  {autoplayCountdown !== null && autoplayNext
                    ? isAr
                      ? `سيتم تشغيل الفيديو التالي تلقائياً خلال ${autoplayCountdown} ثوانٍ...`
                      : `Up next in ${autoplayCountdown}s...`
                    : isAr
                      ? 'انتهى الفيديو • التالي:'
                      : 'Ended • Up Next:'}
                </span>
                <p className="text-sm font-bold text-white line-clamp-2 max-w-md">
                  {nextPost.caption || nextPost.author?.name || (isAr ? 'الفيديو التالي' : 'Next Video')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setAutoplayCountdown(null);
                      goNext();
                    }}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                  >
                    <SkipForward className="w-4 h-4 me-1" />
                    <span>{isAr ? 'تشغيل الآن' : 'Play Now'}</span>
                  </Button>
                  {autoplayCountdown !== null && autoplayNext && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="long-video-cancel-autoplay-btn"
                      onClick={() => setAutoplayCountdown(null)}
                      className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                    >
                      <span>{isAr ? 'إلغاء التشغيل التلقائي' : 'Cancel'}</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAutoplayCountdown(null);
                      togglePlay();
                    }}
                    className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                  >
                    <RotateCcw className="w-4 h-4 me-1" />
                    <span>{isAr ? 'إعادة التشغيل' : 'Replay'}</span>
                  </Button>
                </div>
              </div>
            )}

            {/* Transparent Integrated Video HUD (Seekbar, Play/Pause, +/-10s, Speed, Mute, Fullscreen) */}
            <div
              data-testid="long-video-overlay-controls"
              onClick={(e) => e.stopPropagation()}
              className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-3 pt-7 pb-2.5 space-y-1.5 transition-opacity duration-200 ${
                !playing || controlsVisible
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono tabular-nums text-white/90 shrink-0 drop-shadow-xs">
                  {formatEpisodeDuration(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.floor(duration || 1))}
                  value={Math.min(Math.floor(currentTime), Math.max(1, Math.floor(duration || 1)))}
                  onChange={(e) => {
                    revealControls();
                    const val = Number(e.target.value) || 0;
                    if (videoRef.current) videoRef.current.currentTime = val;
                    setCurrentTime(val);
                  }}
                  aria-label={isAr ? 'شريط التقديم والإرجاع' : 'Seek bar'}
                  className="w-full h-1.5 accent-amber-400 cursor-pointer"
                />
                <span className="text-[11px] font-mono tabular-nums text-white/75 shrink-0 drop-shadow-xs">
                  {formatEpisodeDuration(duration)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    data-testid="long-video-play-btn"
                    onClick={togglePlay}
                    aria-label={playing ? (isAr ? 'إيقاف' : 'Pause') : (isAr ? 'تشغيل' : 'Play')}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[11px] shadow-md transition"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                    <span className="hidden xs:inline sm:inline">
                      {playing ? (isAr ? 'إيقاف' : 'Pause') : (isAr ? 'تشغيل' : 'Play')}
                    </span>
                  </button>

                  {(visiblePool.length > 1 || historyCursor > 0) && (
                    <button
                      type="button"
                      disabled={!prevPost}
                      onClick={() => {
                        revealControls();
                        if (prevPost) goPrev();
                      }}
                      aria-label={isAr ? 'السابق' : 'Previous'}
                      className="h-7 w-7 rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm flex items-center justify-center transition disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      revealControls();
                      skipBy(-10);
                    }}
                    aria-label={isAr ? 'إرجاع 10 ثوانٍ' : 'Rewind 10s'}
                    className="inline-flex items-center gap-0.5 h-7 px-2 rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm text-[10.5px] font-bold transition"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>10</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      revealControls();
                      skipBy(10);
                    }}
                    aria-label={isAr ? 'تقديم 10 ثوانٍ' : 'Forward 10s'}
                    className="inline-flex items-center gap-0.5 h-7 px-2 rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm text-[10.5px] font-bold transition"
                  >
                    <span>10</span>
                    <RotateCw className="w-3 h-3" />
                  </button>

                  {(visiblePool.length > 1 || historyCursor > 0) && (
                    <button
                      type="button"
                      disabled={!nextPost}
                      onClick={() => {
                        revealControls();
                        if (nextPost) goNext();
                      }}
                      aria-label={isAr ? 'التالي' : 'Next'}
                      className="h-7 w-7 rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm flex items-center justify-center transition disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      revealControls();
                      cycleSpeed();
                    }}
                    aria-label={isAr ? 'سرعة التشغيل' : 'Playback speed'}
                    className="h-7 px-2 rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm text-[10.5px] font-extrabold tabular-nums transition"
                  >
                    {SPEED_OPTIONS[speedIdx]}x
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      revealControls();
                      setMuted((m) => !m);
                    }}
                    aria-label={muted ? (isAr ? 'إلغاء الكتم' : 'Unmute') : (isAr ? 'كتم الصوت' : 'Mute')}
                    className="h-7 w-7 rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm flex items-center justify-center transition"
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      revealControls();
                      handleToggleNativeFullscreen();
                    }}
                    aria-label={
                      isNativeFullscreen
                        ? isAr ? 'تصغير الشاشة' : 'Exit fullscreen'
                        : isAr ? 'ملء الشاشة' : 'Fullscreen'
                    }
                    className="h-7 w-7 rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm flex items-center justify-center transition"
                  >
                    {isNativeFullscreen ? (
                      <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Streamlined Video Title, Creator Profile, Single Action Bar & Collapsible Description */}
          <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:shadow-none dark:border-white/10 dark:bg-white/[0.04] p-3.5 space-y-3 text-xs">
            {/* Row 1: Video Headline (first line only) + More Menu */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2
                    dir="auto"
                    className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white line-clamp-1 leading-snug"
                  >
                    {captionSummary.firstLine ||
                      identity?.name ||
                      (isAr ? 'فيديو طويل / حلقة' : 'Full Video / Episode')}
                  </h2>
                  {captionSummary.hasExpandable && (
                    <button
                      type="button"
                      data-testid="long-video-description-toggle"
                      aria-expanded={descriptionExpanded}
                      onClick={() => setDescriptionExpanded((prev) => !prev)}
                      className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white/85 px-2 py-0.5 text-[11px] font-bold shrink-0 transition"
                    >
                      <span>
                        {descriptionExpanded
                          ? isAr ? 'إخفاء' : 'Less'
                          : isAr ? 'المزيد' : 'More'}
                      </span>
                      {descriptionExpanded ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                data-testid="long-video-more-menu-btn"
                onClick={() => {
                  setOptionsView('menu');
                  setOptionsOpen(true);
                }}
                aria-label={isAr ? 'خيارات الفيديو' : 'Video options'}
                title={isAr ? 'المزيد من الخيارات' : 'More options'}
                className="h-8 w-8 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white flex items-center justify-center shrink-0 transition"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>

            {captionSummary.hasExpandable && descriptionExpanded && (
              <div
                data-testid="long-video-description-panel"
                className="rounded-xl border border-slate-200/80 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.04] p-3 space-y-2.5"
              >
                <p
                  dir="auto"
                  className="text-slate-700 dark:text-white/85 whitespace-pre-line leading-relaxed text-xs sm:text-sm"
                >
                  {captionSummary.restText || captionSummary.fullText}
                </p>

                {captionSummary.hashtags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {captionSummary.hashtags.map((tag) => (
                      <span
                        key={tag}
                        dir="auto"
                        className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-200 px-2 py-0.5 text-[11px] font-bold"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-white/10 text-[11px] text-slate-500 dark:text-white/60">
                  <div className="flex items-center gap-2 tabular-nums">
                    {(activePost.created_at || activePost.createdAt) && (
                      <span>
                        {formatTimeAgo(activePost.created_at || activePost.createdAt, i18n.language)}
                      </span>
                    )}
                    <span>•</span>
                    <span>
                      {Number(activePost.view_count ?? activePost.viewsCount ?? 0).toLocaleString()}{' '}
                      {isAr ? 'مشاهدة' : 'views'}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="long-video-description-close-btn"
                    onClick={() => setDescriptionExpanded(false)}
                    className="inline-flex items-center gap-0.5 font-bold text-slate-700 hover:text-slate-950 dark:text-white/80 dark:hover:text-white"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إغلاق الوصف' : 'Collapse'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Row 2: Creator Profile + Single Action Bar */}
            <div className="flex items-center justify-between gap-2.5 flex-wrap pt-1 border-t border-slate-100 dark:border-white/10">
              {identity?.name && (
                <Link
                  to={identity.profilePath || '/profile'}
                  onClick={handleMinimizeOrClose}
                  className="inline-flex items-center gap-2 font-bold text-slate-900 hover:text-amber-600 dark:text-white dark:hover:text-amber-300 min-w-0"
                >
                  {identity.avatarUrl && (
                    <img src={identity.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover shrink-0" />
                  )}
                  <span className="text-sm truncate">{identity.name}</span>
                </Link>
              )}

              {/* Single-Instance Live Reaction Pills */}
              <div
                data-testid="long-video-actions-bar"
                className="flex flex-wrap items-center gap-1.5"
              >
                <button
                  type="button"
                  data-testid="long-video-like-btn"
                  onClick={handleLike}
                  aria-pressed={liked}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    liked
                      ? 'bg-rose-50 text-rose-600 border border-rose-200 dark:bg-rose-500/25 dark:text-rose-300 dark:border-rose-400/40'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/85 dark:hover:bg-white/20'
                  }`}
                >
                  {liked ? <FamoHeartMark /> : <Heart className="w-4 h-4" />}
                  <span className="tabular-nums">{likeCount.toLocaleString()}</span>
                </button>

                <button
                  type="button"
                  data-testid="long-video-comments-toggle"
                  aria-expanded={commentsExpanded}
                  onClick={() => {
                    setCommentsExpanded((prev) => {
                      const next = !prev;
                      if (next) {
                        setTimeout(() => commentInputRef.current?.focus(), 120);
                      }
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    commentsExpanded
                      ? 'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-500/25 dark:text-sky-200 dark:border-sky-400/40'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/85 dark:hover:bg-white/20'
                  }`}
                >
                  <MessageCircle className="w-4 h-4 text-sky-600 dark:text-sky-300" />
                  <span className="tabular-nums">{commentCount.toLocaleString()}</span>
                </button>

                <button
                  type="button"
                  data-testid="long-video-repost-btn"
                  onClick={() => {
                    if (!user?.id) {
                      toast({ title: isAr ? 'سجّل الدخول لإعادة النشر' : 'Sign in to repost' });
                      return;
                    }
                    setRepostOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/85 dark:hover:bg-white/20 transition"
                >
                  <Repeat2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />
                  <span className="tabular-nums">{repostCount.toLocaleString()}</span>
                </button>

                <button
                  type="button"
                  data-testid="long-video-save-btn"
                  onClick={handleSave}
                  aria-pressed={saved}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    saved
                      ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/25 dark:text-amber-300 dark:border-amber-400/40'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/85 dark:hover:bg-white/20'
                  }`}
                >
                  <Bookmark className="w-4 h-4" />
                  <span>{isAr ? (saved ? 'محفوظ' : 'حفظ') : (saved ? 'Saved' : 'Save')}</span>
                </button>

                <button
                  type="button"
                  data-testid="long-video-share-btn"
                  onClick={handleShareOpen}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/85 dark:hover:bg-white/20 transition"
                >
                  <Share2 className="w-4 h-4 text-cyan-600 dark:text-cyan-300" />
                  {shareCount > 0 ? (
                    <span className="tabular-nums">{shareCount.toLocaleString()}</span>
                  ) : (
                    <span>{isAr ? 'مشاركة' : 'Share'}</span>
                  )}
                </button>
              </div>
            </div>

            {activePost.series?.id && (
              <PostSeriesBar
                postId={activePost.id}
                seriesPreview={activePost.series}
                isOwner={isPostOwner}
                onSelectPost={handleSelectSeriesPostId}
                onSeriesUpdated={() => setSeriesRefreshTick((n) => n + 1)}
                onPlayAllSeries={handlePlayFullSeries}
              />
            )}

            {activePost.audio && (
              <PostAudioBadge
                audio={activePost.audio}
                tone={isDarkTheme ? 'dark' : 'light'}
                onUseSound={() => {
                  playTokenRef.current += 1;
                  userPausedRef.current = true;
                  videoRef.current?.pause();
                  setQuoteOpen(true);
                }}
              />
            )}
          </div>

          {/* Collapsible Comments Drawer so Suggested Landscape Videos stay immediately reachable */}
          <div
            data-testid="long-video-comments-section"
            className="rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:shadow-none dark:border-white/10 dark:bg-white/[0.04] overflow-hidden"
          >
            <button
              type="button"
              data-testid="long-video-comments-accordion-btn"
              aria-expanded={commentsExpanded}
              onClick={() => setCommentsExpanded((prev) => !prev)}
              className="w-full p-3.5 text-start hover:bg-slate-50 dark:hover:bg-white/[0.03] transition space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>
                    {isAr ? 'التعليقات' : 'Comments'} ({commentCount.toLocaleString()})
                  </span>
                </h3>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-white/90 px-2.5 py-0.5 text-[11px] font-bold">
                  <span>{commentsExpanded ? (isAr ? 'إخفاء' : 'Hide') : (isAr ? 'عرض' : 'Show')}</span>
                  {commentsExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </div>

              {!commentsExpanded && (
                <div className="flex items-center gap-2 text-[11.5px] text-slate-600 dark:text-white/70 ps-5.5">
                  {comments[0] ? (
                    <>
                      <span className="font-bold text-slate-900 dark:text-white/85 shrink-0">
                        {comments[0].author?.name || comments[0].profiles?.name || (isAr ? 'عضو فامو' : 'Member')}:
                      </span>
                      <span dir="auto" className="truncate flex-1 min-w-0">
                        {comments[0].content}
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-500 dark:text-white/55">
                      {isAr ? 'اضغط لفتح التعليقات أو كتابة تعليق...' : 'Tap to open comments or write a comment...'}
                    </span>
                  )}
                </div>
              )}
            </button>

            {commentsExpanded && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-slate-200/80 dark:border-white/10">
                {replyTo && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 dark:bg-sky-500/15 dark:border-sky-400/30 px-2.5 py-1 text-[11px] dark:text-sky-200">
                    <span>
                      {isAr ? 'الرد على:' : 'Replying to:'} {replyTo.author?.name || replyTo.profiles?.name || ''}
                    </span>
                    <button type="button" onClick={() => setReplyTo(null)} className="hover:text-slate-950 dark:hover:text-white">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <form
                  data-testid="long-video-comment-form"
                  onSubmit={handleSubmitComment}
                  className="sticky bottom-0 z-20 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm py-2 flex items-center gap-2 border-b border-slate-200/80 dark:border-white/10"
                >
                  <input
                    ref={commentInputRef}
                    data-testid="long-video-comment-input"
                    type="text"
                    value={commentText}
                    onFocus={() => {
                      setTimeout(() => {
                        commentInputRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                      }, 180);
                    }}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={isAr ? 'اكتب تعليقك أثناء تشغيل الفيديو...' : 'Write a comment while watching...'}
                    className="flex-1 h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-white/15 dark:bg-black/50 dark:text-white dark:placeholder:text-white/45 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={commentSubmitting || !commentText.trim()}
                    className="h-10 px-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shrink-0"
                  >
                    {commentSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </form>

                <div className="max-h-64 overflow-y-auto space-y-2 pe-1">
                  {commentsLoading && comments.length === 0 ? (
                    <div className="text-xs text-slate-500 dark:text-white/50 py-3 text-center">
                      {isAr ? 'جاري تحميل التعليقات...' : 'Loading comments...'}
                    </div>
                  ) : comments.length === 0 ? (
                    <div className="text-xs text-slate-500 dark:text-white/45 py-3 text-center">
                      {isAr ? 'كن أول من يعلّق على هذا الفيديو.' : 'Be the first to comment.'}
                    </div>
                  ) : (
                    comments.map((c) => {
                      const cName = c.author?.name || c.profiles?.name || (isAr ? 'عضو فامو' : 'Member');
                      const cAvatar = safeMediaUrl(c.author?.avatarUrl || c.profiles?.avatar_url);
                      const canDelete = user?.id && String(user.id) === String(c.user_id || c.userId);
                      return (
                        <div
                          key={c.id}
                          className="rounded-xl bg-slate-50 border border-slate-200/80 dark:bg-white/[0.04] dark:border-white/10 px-3 py-2 flex items-start gap-2.5 text-xs"
                        >
                          {cAvatar ? (
                            <img src={cAvatar} alt="" className="h-7 w-7 rounded-full object-cover shrink-0 mt-0.5" />
                          ) : (
                            <div className="h-7 w-7 rounded-full bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-white shrink-0 mt-0.5 flex items-center justify-center font-bold">
                              {cName.slice(0, 1)}
                            </div>
                          )}
                          <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 dark:text-white/95 truncate">{cName}</span>
                              <span className="text-[10px] text-slate-400 dark:text-white/45 shrink-0">
                                {formatTimeAgo(c.created_at || c.createdAt, i18n.language)}
                              </span>
                            </div>
                            <p dir="auto" className="text-slate-700 dark:text-white/85 whitespace-pre-line break-words">
                              {c.content}
                            </p>
                            <div className="flex items-center gap-3 pt-0.5 text-[11px] text-slate-500 dark:text-white/55">
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTo(c);
                                  commentInputRef.current?.focus();
                                }}
                                className="hover:text-amber-600 dark:hover:text-amber-300"
                              >
                                {isAr ? 'رد' : 'Reply'}
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(c.id)}
                                  className="hover:text-rose-500 dark:hover:text-rose-400 inline-flex items-center gap-0.5"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{isAr ? 'حذف' : 'Delete'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    data-testid="long-video-comments-close-btn"
                    onClick={() => setCommentsExpanded(false)}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 px-3 py-1 text-[11px] font-bold dark:text-white/85 transition"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إغلاق التعليقات' : 'Collapse comments'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Side Column: Same-page Suggested Long Videos */}
        <aside
          data-testid="long-video-suggested-list"
          className="rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:shadow-none dark:border-white/10 dark:bg-white/[0.04] p-3.5 space-y-3 lg:sticky lg:top-16"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Film className="w-4 h-4 text-amber-500 dark:text-amber-400" />
              <span>{isAr ? 'فيديوهات مقترحة للمشاهدة' : 'Suggested Videos'}</span>
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="long-video-autoplay-toggle"
                aria-pressed={autoplayNext}
                onClick={toggleAutoplayNext}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold transition ${
                  autoplayNext
                    ? 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-400/60 dark:bg-amber-500/20 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-white/60'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    autoplayNext ? 'bg-amber-500' : 'bg-slate-400 dark:bg-white/35'
                  }`}
                />
                <span>{isAr ? 'التشغيل التلقائي' : 'Autoplay'}</span>
              </button>
              {suggestedPosts.length > 0 && (
                <span className="text-[11px] text-slate-500 dark:text-white/55 tabular-nums">{suggestedPosts.length}</span>
              )}
            </div>
          </div>

          {loadingSuggested && suggestedPosts.length === 0 ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="flex gap-2.5 animate-pulse">
                  <div className="w-32 h-20 rounded-xl bg-slate-200 dark:bg-white/10 shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 rounded bg-slate-200 dark:bg-white/10 w-4/5" />
                    <div className="h-2.5 rounded bg-slate-200 dark:bg-white/10 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : suggestedPosts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-white/50 py-4 text-center">
              {isAr
                ? 'لا توجد فيديوهات مقترحة أخرى متاحة الآن.'
                : 'No other suggested videos right now.'}
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[70vh] overflow-y-auto pe-1">
              {suggestedPosts.map((item, idx) => {
                const thumb = safeMediaUrl(item.thumbnail_url || item.thumbnailUrl);
                const videoSrc = safeMediaUrl(item.media_url || item.mediaUrl);
                const itemIdentity = resolvePostDisplayIdentity(item);
                const itemDur = Number(item.duration_seconds ?? item.durationSeconds ?? 0);
                const isUpNext = nextPost && String(item.id) === String(nextPost.id) && idx === 0;
                const isSameAlbum = Boolean(
                  activePost?.series?.id &&
                    (String(item.series?.id || '') === String(activePost.series.id) ||
                      seriesPostIds.has(String(item.id)))
                );

                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`suggested-video-item-${item.id}`}
                    onClick={() => selectVideo(item)}
                    className={`w-full text-start flex gap-2.5 rounded-xl p-1.5 border transition ${
                      isUpNext
                        ? 'border-amber-300 bg-amber-50 hover:bg-amber-100/70 dark:border-amber-400/40 dark:bg-amber-500/10 dark:hover:bg-amber-500/20'
                        : 'border-slate-200/80 bg-slate-50/70 hover:bg-slate-100 dark:border-white/5 dark:bg-white/[0.02] dark:hover:bg-white/10'
                    }`}
                  >
                    <div className="relative w-32 h-20 rounded-lg overflow-hidden bg-black shrink-0 border border-slate-200 dark:border-white/10">
                      {thumb ? (
                        <img src={thumb} alt="" className="w-full h-full object-cover" loading="lazy" />
                      ) : videoSrc ? (
                        <video src={videoSrc} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white/30">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                      {itemDur > 0 && (
                        <span className="absolute bottom-1 end-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                          {formatEpisodeDuration(itemDur)}
                        </span>
                      )}
                      {isUpNext && (
                        <span className="absolute top-1 start-1 rounded bg-amber-500 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950">
                          {isAr ? 'التالي' : 'Next'}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                      <div className="space-y-0.5">
                        {isSameAlbum && (
                          <span className="inline-block rounded bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-500/25 dark:border-indigo-400/40 px-1.5 py-0.5 text-[9px] font-bold dark:text-indigo-200">
                            {isAr ? 'من نفس الألبوم' : 'Same Album'}
                          </span>
                        )}
                        <p dir="auto" className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                          {item.caption || itemIdentity?.name || (isAr ? 'فيديو فامو' : 'Famo Video')}
                        </p>
                      </div>
                      <div className="space-y-0.5">
                        {itemIdentity?.name && (
                          <div className="text-[11px] text-slate-600 dark:text-white/65 truncate">{itemIdentity.name}</div>
                        )}
                        <div className="text-[10px] text-slate-400 dark:text-white/45 flex items-center gap-1 tabular-nums">
                          <Eye className="w-3 h-3" />
                          <span>{Number(item.view_count ?? item.viewsCount ?? 0).toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {/* Quote Sound Modal (Fullscreen Only) */}
      <QuoteAudioModal
        open={quoteOpen}
        onOpenChange={setQuoteOpen}
        post={activePost}
        isAr={isAr}
      />

      {/* Video Options Closed Dialog (Quote Sound, Download, Not Interested, Report) */}
      <Dialog
        open={optionsOpen}
        onOpenChange={(next) => {
          setOptionsOpen(next);
          if (!next) setOptionsView('menu');
        }}
      >
        <DialogContent
          data-testid="long-video-options-dialog"
          dir={isAr ? 'rtl' : 'ltr'}
          className="max-w-sm rounded-2xl"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
              {optionsView === 'not_interested' ? (
                <>
                  <EyeOff className="w-4 h-4 text-amber-500" />
                  <span>{isAr ? 'عدم الاهتمام بالمحتوى' : 'Not Interested'}</span>
                </>
              ) : (
                <>
                  <MoreHorizontal className="w-4 h-4 text-amber-500" />
                  <span>{isAr ? 'خيارات الفيديو' : 'Video Options'}</span>
                </>
              )}
            </DialogTitle>
          </DialogHeader>

          {optionsView === 'menu' ? (
            <div className="space-y-2 pt-1">
              {isPostOwner && (
                <button
                  type="button"
                  data-testid="long-video-owner-manage-btn"
                  onClick={() => {
                    setOptionsOpen(false);
                    setOwnerManageOpen(true);
                  }}
                  className="w-full flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-100 dark:hover:bg-indigo-500/25 px-3.5 py-2.5 text-sm font-bold text-start transition"
                >
                  <Settings2 className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'إعدادات الناشر (الخصوصية / الألبوم / الحذف)' : 'Owner Settings (Privacy / Album / Delete)'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="long-video-quote-audio-btn"
                onClick={() => {
                  setOptionsOpen(false);
                  playTokenRef.current += 1;
                  userPausedRef.current = true;
                  videoRef.current?.pause();
                  setQuoteOpen(true);
                }}
                className="w-full flex items-center gap-3 rounded-xl border border-fuchsia-200 bg-fuchsia-50/70 hover:bg-fuchsia-100 text-fuchsia-800 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/15 dark:text-fuchsia-100 dark:hover:bg-fuchsia-500/25 px-3.5 py-2.5 text-sm font-bold text-start transition"
              >
                <Scissors className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'اقتباس الصوت' : 'Quote Sound'}</span>
              </button>

              <button
                type="button"
                data-testid="long-video-download-btn"
                disabled={downloading}
                onClick={handleDownload}
                className="w-full flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/15 px-3.5 py-2.5 text-sm font-bold text-start transition disabled:opacity-60"
              >
                {downloading ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {downloading
                    ? `${isAr ? 'جاري التحميل' : 'Downloading'} ${downloadPct || 1}%`
                    : isAr
                    ? 'تحميل الفيديو'
                    : 'Download Video'}
                </span>
              </button>

              <button
                type="button"
                data-testid="long-video-not-interested-btn"
                onClick={() => setOptionsView('not_interested')}
                className="w-full flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/15 px-3.5 py-2.5 text-sm font-bold text-start transition"
              >
                <EyeOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{isAr ? 'عدم الاهتمام' : 'Not Interested'}</span>
              </button>

              <button
                type="button"
                data-testid="long-video-report-btn"
                onClick={() => {
                  if (!user?.id) {
                    toast({ title: isAr ? 'سجّل الدخول للإبلاغ عن الفيديو' : 'Sign in to report' });
                    return;
                  }
                  setOptionsOpen(false);
                  playTokenRef.current += 1;
                  userPausedRef.current = true;
                  videoRef.current?.pause();
                  setReportOpen(true);
                }}
                className="w-full flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25 px-3.5 py-2.5 text-sm font-bold text-start transition"
              >
                <Flag className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'إبلاغ عن الفيديو' : 'Report Video'}</span>
              </button>
            </div>
          ) : (
            <div data-testid="long-video-not-interested-prompt" className="space-y-3 pt-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white leading-relaxed">
                {isAr
                  ? 'هل تريد إخفاء هذا النوع من المحتوى؟'
                  : 'Do you want to hide this type of content?'}
              </p>

              <div className="space-y-2">
                <button
                  type="button"
                  data-testid="not-interested-hide-type-btn"
                  onClick={() => handleApplyNotInterested('similar_content')}
                  className="w-full rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 dark:border-amber-400/40 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 p-3 text-start transition"
                >
                  <div className="text-sm font-extrabold text-amber-900 dark:text-amber-200">
                    {isAr ? '١. نعم' : '1. Yes'}
                  </div>
                  <div className="text-xs text-amber-700 dark:text-amber-200/75 mt-0.5">
                    {isAr
                      ? 'إخفاء هذا الفيديو والمحتوى المشابه له'
                      : 'Hide this video and similar content'}
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="not-interested-hide-only-btn"
                  onClick={() => handleApplyNotInterested('this_video')}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.06] dark:hover:bg-white/15 p-3 text-start transition"
                >
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {isAr ? '٢. هذا الفيديو فقط' : '2. This video only'}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-white/70 mt-0.5">
                    {isAr
                      ? 'إخفاء هذا الفيديو فقط من اقتراحاتك'
                      : 'Hide only this video from your suggestions'}
                  </div>
                </button>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setOptionsView('menu')}
                >
                  {isAr ? 'رجوع' : 'Back'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Report Video Dialog */}
      <ReportPostDialog
        post={activePost}
        open={reportOpen}
        onClose={() => setReportOpen(false)}
      />

      {/* Owner Settings Dialog (Privacy, Album, Delete) */}
      <PostOwnerManageDialog
        open={ownerManageOpen}
        onOpenChange={setOwnerManageOpen}
        post={activePost}
        onUpdated={(patched) => {
          if (!patched?.id) return;
          setActivePost((prev) => (prev && String(prev.id) === String(patched.id) ? { ...prev, ...patched } : prev));
          setSeriesRefreshTick((n) => n + 1);
        }}
        onDeleted={() => {
          setOwnerManageOpen(false);
          handleMinimizeOrClose();
        }}
      />

      {/* Share Sheet */}
      <ContentShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        content={{
          kind: 'post',
          id: activePost.id,
          title: activePost.caption || identity?.name || 'Famo Video',
          path: `/post/${activePost.id}`,
        }}
      />

      {/* Repost Confirmation Dialog (z-[110] safely above z-[70]) */}
      <Dialog open={repostOpen} onOpenChange={(v) => !repostBusy && setRepostOpen(v)}>
        <DialogContent dir={isAr ? 'rtl' : 'ltr'} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Repeat2 className="w-5 h-5 text-emerald-500" />
              <span>{isAr ? 'إعادة نشر الفيديو' : 'Repost Video'}</span>
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            {isAr
              ? 'هل تريد إعادة نشر هذا الفيديو على صفحتك ليظهر لمتابعيك في تبويب «إعادة النشر»؟'
              : 'Repost this video to your profile Reposts tab?'}
          </p>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={repostBusy}
              onClick={() => setRepostOpen(false)}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              type="button"
              disabled={repostBusy}
              onClick={handleConfirmRepost}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {repostBusy
                ? isAr ? 'جاري النشر...' : 'Reposting...'
                : isAr ? 'تأكيد إعادة النشر' : 'Repost'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>,
    document.body
  );
}
