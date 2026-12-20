import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { observeHomeFeedEnd } from '@/lib/homeFeedScroll';
import { Helmet } from 'react-helmet';
import {
  Link,
  useNavigate,
  useNavigationType,
  useSearchParams,
} from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Clapperboard,
  Clock,
  Eye,
  Film,
  Flame,
  Image,
  Layers,
  MessageCircle,
  Mic,
  PenSquare,
  Play,
  RefreshCw,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import HomeBackToTop from '@/components/home/HomeBackToTop';
import ActiveCircleStrip from '@/components/home/ActiveCircleStrip';
import useActiveLiveBroadcasts from '@/hooks/useActiveLiveBroadcasts';
import SuggestedAccountsStrip from '@/components/home/SuggestedAccountsStrip';
import HomeMomentsShelf from '@/components/home/HomeMomentsShelf';
import HomeBusinessPagesShelf from '@/components/home/HomeBusinessPagesShelf';
import AppHeader from '@/components/AppHeader';
import PostCard from '@/components/PostCard';
const HomeChampionshipsStrip = lazy(() => import('@/features/competitions/HomeChampionshipsStrip'));
const PostUploader = lazy(() => import('@/components/PostUploader'));
const MediaViewer = lazy(() => import('@/components/MediaViewer'));
const ReelsFeed = lazy(() => import('@/components/posts/ReelsFeed'));
const LongVideoPlayerModal = lazy(() => import('@/components/posts/LongVideoPlayerModal'));
import { formatEpisodeDuration, isLongFormVideo } from '@/lib/videoFormatHelpers';
import {
  CONTENT_PREFERENCES_EVENT,
  filterHiddenLongVideos,
  readContentPreferences,
} from '@/lib/contentPreferences';
import { stopAllPostPlayback } from '@/components/posts/postPlayback';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { nextViewCount } from '@/lib/postMedia';
import {
  getFeed,
  getPostsViewCounts,
  resolvePostDisplayIdentity,
  safeMediaUrl,
} from '@/lib/postsService';
import {
  loadHomeInvitations,
  loadHomeMoments,
  loadHomePosts,
  recordFeedImpressions,
} from '@/lib/homeApi';
import { resolveLanguageCode } from '@/lib/studioService';
import {
  appendHomePosts,
  buildHomeFeedInterleaveMap,
  createSessionSeed,
  hashSessionSeed,
  HOME_PAGE_SIZE,
  rotateMomentsForShelf,
} from '@/lib/homeExperience';
import {
  DiscoveryModule,
  HomeSearch,
} from '@/components/home/HomeDiscovery';
import './home-experience.css';
import HomeStories from '@/components/home/HomeStories';
import HomeLivePreviews from '@/components/broadcast/HomeLivePreviews';
import ExploreFamoShowcase from '@/components/home/ManagedHomeShowcase';
import { getActiveAdsBundle } from '@/lib/phase6Service';
import {
  HomeCampaignCarouselShelf,
  HomeBannerAdSlot,
  AdSenseFeedSlot,
} from '@/components/ads/HomeAdPlacements';
import { readPlayback } from '@/lib/mediaResume';
import { cn } from '@/lib/utils';

const SESSION_CACHE_MAX_AGE_MS = 90_000;
const IMPRESSION_MIN_VISIBLE_MS = 1_200;
const IMPRESSION_FLUSH_INTERVAL_MS = 4_000;
const PULL_REFRESH_THRESHOLD_PX = 68;

// Restored across POP and recent in-app navigation within 90 seconds for instant return.
let homeSession = null;

export default function HomePage() {
  const { user } = useAuth();
  return <HomeExperience key={user?.id || 'guest'} />;
}

function isMomentsQueryParam(searchParams) {
  const feedParam = searchParams.get('feed');
  return feedParam === 'moments' || feedParam === 'reels';
}

function HomeExperience() {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();

  const isRtl = i18n.dir() === 'rtl';
  const key = user?.id || 'guest';

  const canRestoreSession =
    homeSession?.key === key &&
    Array.isArray(homeSession?.posts) &&
    homeSession.posts.length > 0 &&
    Date.now() - Number(homeSession.savedAt || 0) < SESSION_CACHE_MAX_AGE_MS;

  const initial = canRestoreSession ? homeSession : null;
  const defaultKind = user?.id ? 'foryou' : 'latest';

  const [sessionSeed, setSessionSeed] = useState(
    () => initial?.sessionSeed || createSessionSeed()
  );
  const [feedKind, setFeedKind] = useState(initial?.feedKind || defaultKind);
  const [momentsViewer, setMomentsViewer] = useState(() => ({
    open: isMomentsQueryParam(searchParams),
    postId: searchParams.get('moment') || null,
  }));
  const [videoReelViewer, setVideoReelViewer] = useState({
    open: false,
    postId: null,
  });
  const [longVideoPost, setLongVideoPost] = useState(null);
  const [posts, setPosts] = useState(initial?.posts || []);
  const [moments, setMoments] = useState(initial?.moments || []);
  const [invitations, setInvitations] = useState(initial?.invitations || null);
  const [adsBundle, setAdsBundle] = useState({
    carousel_shelves: [],
    banners: [],
    adsense: null,
  });
  const [loading, setLoading] = useState(!initial);
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [error, setError] = useState(false);
  const [hasMore, setHasMore] = useState(initial?.hasMore ?? true);
  const [search, setSearch] = useState(false);
  const [composer, setComposer] = useState(false);
  const [mediaIndex, setMediaIndex] = useState(null);
  const [actionHost, setActionHost] = useState(null);
  const [continueItem, setContinueItem] = useState(null);
  const [contentPrefs, setContentPrefs] = useState(() => readContentPreferences());

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncPrefs = (e) => setContentPrefs(e?.detail || readContentPreferences());
    window.addEventListener(CONTENT_PREFERENCES_EVENT, syncPrefs);
    return () => window.removeEventListener(CONTENT_PREFERENCES_EVENT, syncPrefs);
  }, []);

  const visibleEpisodePosts = useMemo(
    () => (feedKind === 'episodes' ? filterHiddenLongVideos(posts, contentPrefs) : posts),
    [feedKind, posts, contentPrefs]
  );

  const bridge = useRef(null);
  const sessionSeedRef = useRef(sessionSeed);
  sessionSeedRef.current = sessionSeed;
  const before = useRef(initial?.before || new Date().toISOString());
  const offset = useRef(initial?.offset || 0);
  const busy = useRef(false);
  const generation = useRef(0);
  const latest = useRef(null);
  const invitationAnchor = useRef(null);
  const feedEnd = useRef(null);
  const feedObserver = useRef(null);
  const autoPage = useRef(null);
  const frozenTypes = useRef(initial?.types ?? null);
  const feedKindRef = useRef(feedKind);
  feedKindRef.current = feedKind;
  const restoredInitialRef = useRef(Boolean(initial));

  // Scroll impression tracking refs
  const feedStreamRef = useRef(null);
  const pendingImpressionsRef = useRef(new Set());
  const flushedImpressionsRef = useRef(new Set());
  const visibilityTimersRef = useRef(new Map());

  // Touch pull-to-refresh tracking ref
  const pullStartYRef = useRef(null);

  const numericSeed = useMemo(() => hashSessionSeed(sessionSeed), [sessionSeed]);

  const applyViewCountsMap = useCallback((countsMap) => {
    if (!countsMap || typeof countsMap !== 'object') return;
    const mapObj =
      countsMap.counts && typeof countsMap.counts === 'object'
        ? countsMap.counts
        : countsMap;
    if (Object.keys(mapObj).length === 0) return;

    const patchList = (list) => {
      if (!Array.isArray(list) || list.length === 0) return list;
      let changed = false;
      const next = list.map((item) => {
        const raw = mapObj[String(item.id)] ?? mapObj[item.id];
        const serverCount = Number(raw);
        if (!Number.isFinite(serverCount) || serverCount < 0) return item;
        const prevCount = Number(item.view_count ?? item.viewsCount ?? 0);
        const authoritative = Math.max(prevCount, serverCount);
        if (authoritative === prevCount && item.view_count === authoritative) {
          return item;
        }
        changed = true;
        return {
          ...item,
          view_count: authoritative,
          ...(item.viewsCount !== undefined ? { viewsCount: authoritative } : {}),
        };
      });
      return changed ? next : list;
    };

    setPosts(patchList);
    setMoments(patchList);
  }, []);

  const syncPostsViewCounts = useCallback(
    async (postIds) => {
      const cleanIds = [
        ...new Set(
          (Array.isArray(postIds) ? postIds : [])
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0)
        ),
      ];
      if (cleanIds.length === 0) return;
      try {
        const countsMap = await getPostsViewCounts(cleanIds);
        applyViewCountsMap(countsMap);
      } catch {
        /* Keep existing view counts if sync fails */
      }
    },
    [applyViewCountsMap]
  );

  const flushImpressions = useCallback(async () => {
    if (pendingImpressionsRef.current.size === 0) return;
    const batch = Array.from(pendingImpressionsRef.current);
    pendingImpressionsRef.current.clear();
    batch.forEach((id) => flushedImpressionsRef.current.add(id));
    await recordFeedImpressions(batch);
    await syncPostsViewCounts(batch);
  }, [syncPostsViewCounts]);

  // Sync `?search=1` and `'famo-open-search'` event to open HomeSearch
  useEffect(() => {
    if (searchParams.get('search') === '1') {
      setSearch(true);
      const next = new URLSearchParams(searchParams);
      next.delete('search');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const handleOpenSearch = () => setSearch(true);
    window.addEventListener('famo-open-search', handleOpenSearch);
    return () => window.removeEventListener('famo-open-search', handleOpenSearch);
  }, []);

  // Keep Home feed and moments synced with live view/share mutations from cards, reels & modals
  useEffect(() => {
    const handleViewUpdated = (event) => {
      const postId = event?.detail?.postId;
      const viewCount = Number(event?.detail?.viewCount);
      if (!postId || !Number.isFinite(viewCount) || viewCount < 0) return;
      applyViewCountsMap({ [String(postId)]: viewCount });
    };

    const handlePostShared = (event) => {
      const postId = event?.detail?.postId;
      const shareCount = Number(event?.detail?.count);
      if (!postId || !Number.isFinite(shareCount) || shareCount < 0) return;
      const patchShare = (list) =>
        Array.isArray(list)
          ? list.map((item) =>
              String(item.id) === String(postId)
                ? {
                    ...item,
                    share_count: shareCount,
                    ...(item.sharesCount !== undefined
                      ? { sharesCount: shareCount }
                      : {}),
                  }
                : item
            )
          : list;
      setPosts(patchShare);
      setMoments(patchShare);
    };

    const handleEngagementUpdated = (event) => {
      const detail = event?.detail;
      const postId = detail?.postId;
      if (!postId) return;
      const patchPost = (list) =>
        Array.isArray(list)
          ? list.map((item) => {
              if (String(item.id) !== String(postId)) return item;
              const next = { ...item };
              if (typeof detail.liked === 'boolean') {
                next.is_liked = detail.liked;
                if (next.viewerLiked !== undefined) next.viewerLiked = detail.liked;
              }
              if (detail.likeCount != null && Number.isFinite(Number(detail.likeCount))) {
                const count = Math.max(0, Number(detail.likeCount));
                next.like_count = count;
                if (next.likesCount !== undefined) next.likesCount = count;
              }
              if (typeof detail.saved === 'boolean') {
                next.is_saved = detail.saved;
                if (next.viewerSaved !== undefined) next.viewerSaved = detail.saved;
              }
              if (detail.saveCount != null && Number.isFinite(Number(detail.saveCount))) {
                const count = Math.max(0, Number(detail.saveCount));
                next.save_count = count;
                if (next.savesCount !== undefined) next.savesCount = count;
              }
              if (detail.commentCount != null && Number.isFinite(Number(detail.commentCount))) {
                const count = Math.max(0, Number(detail.commentCount));
                next.comment_count = count;
                if (next.commentsCount !== undefined) next.commentsCount = count;
              }
              return next;
            })
          : list;
      setPosts(patchPost);
      setMoments(patchPost);
    };

    window.addEventListener('famo-post-view-updated', handleViewUpdated);
    window.addEventListener('famo-post-shared', handlePostShared);
    window.addEventListener('famo-post-engagement-updated', handleEngagementUpdated);
    return () => {
      window.removeEventListener('famo-post-view-updated', handleViewUpdated);
      window.removeEventListener('famo-post-shared', handlePostShared);
      window.removeEventListener('famo-post-engagement-updated', handleEngagementUpdated);
    };
  }, [applyViewCountsMap]);

  // Sync `?feed=moments` URL query parameter
  useEffect(() => {
    if (isMomentsQueryParam(searchParams)) {
      stopAllPostPlayback();
      setMomentsViewer({
        open: true,
        postId: searchParams.get('moment') || null,
      });
    }
  }, [searchParams]);

  const openMomentsViewer = useCallback((postId = null) => {
    stopAllPostPlayback();
    setMomentsViewer({ open: true, postId });
  }, []);

  const closeMomentsViewer = useCallback(() => {
    stopAllPostPlayback();
    setMomentsViewer({ open: false, postId: null });
    void syncPostsViewCounts(moments.map((m) => m.id));
    if (isMomentsQueryParam(searchParams) || searchParams.has('moment')) {
      const next = new URLSearchParams(searchParams);
      next.delete('feed');
      next.delete('moment');
      setSearchParams(next, { replace: true });
    }
  }, [moments, searchParams, setSearchParams, syncPostsViewCounts]);

  if (posts.length && invitations && frozenTypes.current === null) {
    frozenTypes.current = ['people', 'crush', 'rooms', 'games'].filter(
      (type) => invitations?.[type]?.length
    );
  }

  const media = useMemo(
    () => posts.filter((post) => post.media_url && post.type !== 'video'),
    [posts]
  );
  const feedVideoPosts = useMemo(
    () => posts.filter((post) => post.media_url && post.type === 'video'),
    [posts]
  );
  const { items: homeLiveBroadcasts } = useActiveLiveBroadcasts({ limit: 10 });
  const frozenAvailable = frozenTypes.current;
  const interleavedSlots = useMemo(
    () =>
      buildHomeFeedInterleaveMap({
        postCount: posts.length,
        hasMoments: true,
        hasLiveNow: homeLiveBroadcasts.length > 0,
        hasBusinessPages: Boolean(invitations?.businessPages?.length),
        hasSuggestedAccounts: Boolean(user?.id),
        hasChampionships: true,
        discoveryTypes: frozenAvailable || [],
        adCarouselCount: adsBundle?.carousel_shelves?.length || 0,
        adBannerCount: adsBundle?.banners?.length || 0,
        adsenseEnabled: Boolean(adsBundle?.adsense?.enabled),
        seed: numericSeed,
      }),
    [posts.length, homeLiveBroadcasts.length, invitations?.businessPages?.length, user?.id, frozenAvailable, adsBundle, numericSeed]
  );

  const handleToggleInlineComposer = useCallback(() => {
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    setComposer((value) => !value);
  }, [user?.id, navigate]);

  const handleNewPost = useCallback(() => {
    stopAllPostPlayback();
    navigate(user?.id ? '/new-post' : '/auth');
  }, [user?.id, navigate]);

  const handleCreateMoment = useCallback(() => {
    stopAllPostPlayback();
    navigate(user?.id ? '/create-moment' : '/auth');
  }, [user?.id, navigate]);

  const fetchMomentsForFeed = useCallback(
    async (targetKind, activeSeed, expectedRun) => {
      try {
        const result = await loadHomeMoments({
          userId: user?.id,
          kind: targetKind,
          limit: 20,
          offset: 0,
          seed: activeSeed,
          language: resolveLanguageCode(i18n.language),
        });
        if (expectedRun === generation.current) {
          setMoments(result.posts || []);
        }
      } catch {
        /* Moments shelf degrades gracefully if network fails */
      }
    },
    [user?.id, i18n.language]
  );

  const fetchPosts = useCallback(
    async (reset = false, overrideKind = null, overrideSeed = null) => {
      if (busy.current && !reset) return;
      busy.current = true;
      const run = generation.current;
      const targetKind = overrideKind || feedKindRef.current;
      const activeSeed = overrideSeed || sessionSeedRef.current;
      setLoading(true);
      if (reset) before.current = new Date().toISOString();
      try {
        const limit = HOME_PAGE_SIZE;
        if (targetKind === 'episodes') {
          const epRes = await getFeed({
            kind: 'video',
            contentKind: 'long_video',
            limit,
            offset: reset ? 0 : offset.current,
            seed: activeSeed,
          });
          if (run !== generation.current) return;
          if (!epRes?.success) {
            setError(true);
            return;
          }
          const episodes = (epRes.posts || []).filter(isLongFormVideo);
          setPosts((previous) =>
            reset ? episodes : appendHomePosts(previous, episodes)
          );
          offset.current = (reset ? 0 : offset.current) + (epRes.rawCount || episodes.length);
          setHasMore(Boolean(epRes.hasMore));
          setError(false);
          return;
        }
        const result = await loadHomePosts({
          userId: user?.id,
          offset: reset ? 0 : offset.current,
          before: before.current,
          limit,
          kind: targetKind,
          language: resolveLanguageCode(i18n.language),
          seed: activeSeed,
          contentKind: 'standard',
        });
        if (run !== generation.current) return;
        const standardPosts = (result.posts || []).filter(
          (item) => !item.content_kind || item.content_kind === 'long_video'
        );
        setPosts((previous) =>
          reset ? standardPosts : appendHomePosts(previous, standardPosts)
        );
        offset.current = (reset ? 0 : offset.current) + standardPosts.length;
        setHasMore(result.hasMore);
        setError(false);
      } catch {
        if (run === generation.current) setError(true);
      } finally {
        if (run === generation.current) {
          busy.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [user?.id, i18n.language]
  );

  const refreshAdsBundle = useCallback(
    async (expectedRun = generation.current) => {
      try {
        const countryCode = user?.living_in_code || user?.country_code || null;
        const bundle = await getActiveAdsBundle(countryCode);
        if (bundle && expectedRun === generation.current) {
          setAdsBundle(bundle);
        }
      } catch {
        /* Promotional shelves are optional */
      }
    },
    [user?.living_in_code, user?.country_code]
  );

  useEffect(() => {
    void refreshAdsBundle(generation.current);
  }, [refreshAdsBundle]);

  const handleRefreshFeed = useCallback(async () => {
    stopAllPostPlayback();
    await flushImpressions();
    flushedImpressionsRef.current.clear();

    const freshSeed = createSessionSeed();
    sessionSeedRef.current = freshSeed;
    setSessionSeed(freshSeed);
    setRefreshing(true);

    generation.current += 1;
    const run = generation.current;
    busy.current = false;
    offset.current = 0;
    frozenTypes.current = invitations
      ? ['people', 'crush', 'rooms'].filter((type) => invitations?.[type]?.length)
      : null;

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    const currentKind = feedKindRef.current;
    void fetchPosts(true, currentKind, freshSeed);
    void fetchMomentsForFeed(currentKind, freshSeed, run);
    void refreshAdsBundle(run);
    loadHomeInvitations(user?.id).then((value) => {
      if (run === generation.current) {
        setInvitations(value);
      }
    });
  }, [flushImpressions, invitations, fetchPosts, fetchMomentsForFeed, refreshAdsBundle, user?.id]);

  const selectFeedTab = useCallback(
    async (nextKind) => {
      if (nextKind === 'following' && !user?.id) {
        navigate('/auth');
        return;
      }
      stopAllPostPlayback();
      await flushImpressions();
      flushedImpressionsRef.current.clear();

      const freshSeed = createSessionSeed();
      sessionSeedRef.current = freshSeed;
      setSessionSeed(freshSeed);

      generation.current += 1;
      const run = generation.current;
      busy.current = false;
      offset.current = 0;
      feedKindRef.current = nextKind;
      setFeedKind(nextKind);
      setPosts([]);
      setHasMore(true);
      setError(false);
      void fetchPosts(true, nextKind, freshSeed);
      void fetchMomentsForFeed(nextKind, freshSeed, run);
    },
    [user?.id, navigate, flushImpressions, fetchPosts, fetchMomentsForFeed]
  );

  // Initial load on mount / user switch (skipped only if valid homeSession cache was restored)
  useEffect(() => {
    const run = ++generation.current;
    busy.current = false;

    if (restoredInitialRef.current) {
      restoredInitialRef.current = false;
      const restoredIds = [
        ...(initial?.posts || []).map((p) => p.id),
        ...(initial?.moments || []).map((m) => m.id),
      ];
      void syncPostsViewCounts(restoredIds);
      return () => {
        generation.current += 1;
      };
    }

    const startKind = user?.id ? 'foryou' : 'latest';
    const freshSeed = createSessionSeed();
    sessionSeedRef.current = freshSeed;
    setSessionSeed(freshSeed);
    feedKindRef.current = startKind;
    setFeedKind(startKind);
    setPosts([]);
    setMoments([]);
    setInvitations(null);
    offset.current = 0;

    void fetchPosts(true, startKind, freshSeed);
    void fetchMomentsForFeed(startKind, freshSeed, run);
    loadHomeInvitations(user?.id).then((value) => {
      if (run === generation.current) {
        const element = [
          ...document.querySelectorAll('.home-posts .famo-post'),
        ].find((post) => post.getBoundingClientRect().bottom > 0);
        invitationAnchor.current = element
          ? { element, top: element.getBoundingClientRect().top }
          : null;
        setInvitations(value);
      }
    });

    return () => {
      generation.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Scroll Impression Tracking: IntersectionObserver (>= 1.2s visible) + 4s batch flush
  useEffect(() => {
    const container = feedStreamRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const timers = visibilityTimersRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const rawId = entry.target.getAttribute('data-feed-post-id');
          const postId = Number(rawId);
          if (!Number.isInteger(postId) || postId <= 0) return;

          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            if (
              !timers.has(postId) &&
              !flushedImpressionsRef.current.has(postId) &&
              !pendingImpressionsRef.current.has(postId)
            ) {
              const handle = setTimeout(() => {
                timers.delete(postId);
                pendingImpressionsRef.current.add(postId);
              }, IMPRESSION_MIN_VISIBLE_MS);
              timers.set(postId, handle);
            }
          } else if (timers.has(postId)) {
            clearTimeout(timers.get(postId));
            timers.delete(postId);
          }
        });
      },
      { threshold: [0, 0.55] }
    );

    container
      .querySelectorAll('[data-feed-post-id]')
      .forEach((node) => observer.observe(node));

    return () => {
      observer.disconnect();
      timers.forEach((handle) => clearTimeout(handle));
      timers.clear();
    };
  }, [posts]);

  useEffect(() => {
    const interval = setInterval(() => {
      void flushImpressions();
    }, IMPRESSION_FLUSH_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      void flushImpressions();
    };
  }, [flushImpressions]);

  autoPage.current = {
    canLoad:
      !loading &&
      !error &&
      hasMore &&
      mediaIndex === null &&
      !momentsViewer.open &&
      !videoReelViewer.open &&
      posts.length > 0,
    fetchPosts,
  };

  useEffect(() => {
    feedObserver.current = observeHomeFeedEnd(
      feedEnd.current,
      () =>
        autoPage.current.canLoad &&
        !busy.current &&
        !document.querySelector('[role="dialog"]'),
      () => autoPage.current.fetchPosts()
    );
    return () => {
      feedObserver.current.dispose();
      feedObserver.current = null;
    };
  }, []);

  useEffect(() => {
    feedObserver.current?.check();
  }, [
    loading,
    error,
    hasMore,
    mediaIndex,
    momentsViewer.open,
    videoReelViewer.open,
    posts.length,
  ]);

  useLayoutEffect(() => {
    const anchor = invitationAnchor.current;
    if (anchor?.element.isConnected) {
      window.scrollBy(
        0,
        anchor.element.getBoundingClientRect().top - anchor.top
      );
    }
    invitationAnchor.current = null;
  }, [invitations, posts]);

  latest.current = {
    key,
    sessionSeed,
    feedKind,
    posts,
    moments,
    invitations,
    hasMore,
    before: before.current,
    offset: offset.current,
    types: frozenTypes.current,
  };

  useLayoutEffect(() => {
    if (navType === 'POP' && initial?.scroll) {
      window.scrollTo(0, initial.scroll);
    } else if (initial && navType !== 'POP') {
      window.scrollTo(0, 0);
    }
    return () => {
      homeSession = latest.current?.posts.length
        ? {
            ...latest.current,
            savedAt: Date.now(),
            scroll: window.scrollY,
          }
        : null;
    };
    // Restore only on route entry, never after feed updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Touch Pull-to-Refresh gesture at top of Home
  const handleTouchStart = (e) => {
    if (
      window.scrollY > 4 ||
      refreshing ||
      loading ||
      momentsViewer.open ||
      videoReelViewer.open ||
      mediaIndex !== null
    ) {
      pullStartYRef.current = null;
      return;
    }
    pullStartYRef.current = e.touches?.[0]?.clientY ?? null;
  };

  const handleTouchMove = (e) => {
    if (pullStartYRef.current == null) return;
    const currentY = e.touches?.[0]?.clientY ?? pullStartYRef.current;
    const delta = currentY - pullStartYRef.current;
    if (delta > 8 && window.scrollY <= 4) {
      setPullDistance(Math.min(96, Math.round(delta * 0.55)));
    } else if (delta < 0) {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= PULL_REFRESH_THRESHOLD_PX && !refreshing) {
      setPullDistance(0);
      void handleRefreshFeed();
    } else {
      setPullDistance(0);
    }
    pullStartYRef.current = null;
  };

  const refreshPost = async (id) => {
    try {
      const result = await loadHomePosts({
        postId: id,
        userId: user?.id,
        limit: 1,
        kind: feedKind,
      });
      setPosts((previous) =>
        previous.flatMap((post) => (post.id === id ? result.posts : post))
      );
    } catch {
      setError(true);
    }
  };

  const recordView = async (id) => {
    if (!user?.id) return;
    try {
      const { data, error: failed } = await supabase.rpc(
        'increment_post_view_with_cooldown',
        { p_post_id: id, p_user_id: user.id }
      );
      if (!failed && data?.success) {
        let resolvedCount = null;
        setPosts((previous) =>
          previous.map((post) => {
            if (post.id !== id) return post;
            const nextCount = nextViewCount(post.view_count, data);
            resolvedCount = nextCount;
            return { ...post, view_count: nextCount };
          })
        );
        if (resolvedCount != null) {
          window.dispatchEvent(
            new CustomEvent('famo-post-view-updated', {
              detail: { postId: id, viewCount: resolvedCount },
            })
          );
        }
      } else {
        await syncPostsViewCounts([id]);
      }
    } catch {
      /* Playback remains available if analytics fail. */
    }
  };

  const feedTabs = [
    {
      id: 'foryou',
      label: t('feed_moments.home.tab_foryou'),
      Icon: Sparkles,
    },
    {
      id: 'following',
      label: t('feed_moments.home.tab_following'),
      Icon: UserCheck,
    },
    {
      id: 'latest',
      label: t('feed_moments.home.tab_latest'),
      Icon: Clock,
    },
    {
      id: 'trending',
      label: t('feed_moments.home.tab_trending'),
      Icon: Flame,
    },
    {
      id: 'episodes',
      label: isRtl ? 'الحلقات الكاملة' : 'Full Episodes',
      Icon: Film,
    },
  ];

  return (
    <div
      className="famo-home"
      dir={isRtl ? 'rtl' : 'ltr'}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <HomeBackToTop
        blocked={
          mediaIndex !== null ||
          search ||
          composer ||
          momentsViewer.open ||
          videoReelViewer.open
        }
      />
      <Helmet>
        <title>{t('feed_moments.home.page_title')}</title>
      </Helmet>

      {pullDistance > 12 && (
        <div
          role="status"
          style={{ height: `${pullDistance}px` }}
          className="flex items-center justify-center overflow-hidden bg-sky-50/90 text-xs font-semibold text-sky-700 transition-all dark:bg-slate-800/90 dark:text-cyan-300"
        >
          <RefreshCw
            className={cn(
              'me-1.5 h-3.5 w-3.5 transition-transform',
              pullDistance >= PULL_REFRESH_THRESHOLD_PX && 'rotate-180'
            )}
            aria-hidden="true"
          />
          {pullDistance >= PULL_REFRESH_THRESHOLD_PX
            ? t('feed_moments.home.release_to_refresh')
            : t('feed_moments.home.pull_to_refresh')}
        </div>
      )}

      <div className="home-brand-entrance">
        <AppHeader onOpenSearch={() => setSearch(true)} />
        <ActiveCircleStrip />
      </div>

      <main className="home-layout">
        <div className="home-stream">
          <ExploreFamoShowcase live />

          <div className="home-quick-create-row mx-3 mb-2.5 flex items-center gap-2 sm:mx-0">
            <button
              type="button"
              onClick={handleCreateMoment}
              aria-label={t('feed_moments.entrance.create_moment')}
              className="btn-gradient inline-flex h-9 flex-1 items-center justify-center gap-1.5 !rounded-full px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 sm:flex-none"
            >
              <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('feed_moments.entrance.create_moment')}</span>
            </button>

            <button
              type="button"
              onClick={handleNewPost}
              aria-label={t('feed_moments.entrance.new_post')}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300 sm:flex-none"
            >
              <PenSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('feed_moments.entrance.new_post')}</span>
            </button>
          </div>

          <div className="home-composer">
            <span className="home-composer__spark">
              <Sparkles size={21} />
            </span>
            <button type="button" onClick={handleToggleInlineComposer}>
              {t('feed_moments.home.composer_prompt')}
            </button>
            <button
              type="button"
              className="home-icon"
              aria-label={t('feed_moments.home.share_media_aria')}
              onClick={handleToggleInlineComposer}
            >
              <Image size={21} />
            </button>
          </div>

          {composer && user && (
            <section
              className="home-uploader"
              aria-label={t('feed_moments.home.create_post_section_aria')}
            >
              <button
                type="button"
                className="home-text-action"
                onClick={() => setComposer(false)}
              >
                {t('feed_moments.home.cancel')}
              </button>
              <Suspense fallback={null}>
                <PostUploader
                  onPostCreated={() => {
                    setComposer(false);
                    void handleRefreshFeed();
                  }}
                />
              </Suspense>
            </section>
          )}

          {/* Active 24h Stories bar (+ Add Story ring for signed-in users) */}
          <HomeStories stories={invitations?.stories} />

          {/* Community Heading + Ranked Feed Tabs + Visible Refresh Feed Button */}
          <div className="space-y-2.5 pt-1">
            <div className="home-feed-heading">
              <span>{t('feed_moments.home.community_heading')}</span>
              <span>
                {feedTabs.find((item) => item.id === feedKind)?.label ||
                  t('feed_moments.home.tab_latest')}
              </span>
            </div>

            <div className="flex items-center gap-2.5 pb-1">
              <div
                role="tablist"
                aria-label={t('feed_moments.home.tabs_aria')}
                className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {feedTabs.map(({ id, label, Icon }) => {
                  const active = feedKind === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => selectFeedTab(id)}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
                        active
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-cyan-400 dark:bg-cyan-400 dark:text-slate-950'
                          : 'border-slate-200/90 bg-white/90 text-slate-600 hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleRefreshFeed}
                disabled={loading || refreshing}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-200 bg-sky-50/90 px-2.5 py-1 text-[11px] font-semibold text-sky-700 shadow-xs transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60 dark:border-cyan-500/40 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-slate-700"
              >
                <RefreshCw
                  className={cn(
                    'h-3 w-3',
                    (refreshing || (loading && posts.length === 0)) &&
                      'animate-spin'
                  )}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">
                  {refreshing
                    ? t('feed_moments.home.refreshing_feed')
                    : t('feed_moments.home.refresh_feed')}
                </span>
              </button>
            </div>
          </div>

          <div
            ref={feedStreamRef}
            className="famo-wall home-posts"
            aria-busy={loading}
          >
            {feedKind === 'episodes' ? (
              visibleEpisodePosts.length > 0 ? (
                <div
                  data-testid="home-episodes-feed"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 px-2 sm:px-0 py-1"
                >
                  {visibleEpisodePosts.map((post) => {
                    const thumb = safeMediaUrl(post.thumbnail_url || post.thumbnailUrl);
                    const vid = safeMediaUrl(post.media_url || post.mediaUrl);
                    const dur = Number(post.duration_seconds ?? post.durationSeconds ?? 0);
                    const iden = resolvePostDisplayIdentity(post);
                    return (
                      <button
                        key={post.id}
                        type="button"
                        data-testid={`home-episode-card-${post.id}`}
                        onClick={() => {
                          stopAllPostPlayback();
                          void recordView(post.id);
                          setLongVideoPost(post);
                        }}
                        className="group text-start rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:border-amber-400 transition"
                      >
                        <div className="relative aspect-video bg-black overflow-hidden">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              className="w-full h-full object-cover group-hover:scale-105 transition"
                              loading="lazy"
                            />
                          ) : vid ? (
                            <video
                              src={vid}
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : null}
                          <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/10 transition">
                            <span className="h-11 w-11 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-lg">
                              <Play className="w-5 h-5 fill-current ms-0.5" />
                            </span>
                          </div>
                          {post.series?.title && (
                            <span className="absolute top-2 start-2 inline-flex items-center gap-1 rounded-full bg-indigo-600/90 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                              <Layers className="w-3 h-3" />
                              <span className="truncate max-w-[140px]">{post.series.title}</span>
                            </span>
                          )}
                          {dur > 0 && (
                            <span className="absolute bottom-2 end-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                              {formatEpisodeDuration(dur)}
                            </span>
                          )}
                        </div>

                        <div className="p-3 space-y-1.5">
                          <p
                            dir="auto"
                            className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug"
                          >
                            {post.caption || iden?.name || (isRtl ? 'حلقة فيديو كاملة' : 'Full Video Episode')}
                          </p>
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {iden?.avatarUrl && (
                                <img
                                  src={iden.avatarUrl}
                                  alt=""
                                  className="h-5 w-5 rounded-full object-cover shrink-0"
                                />
                              )}
                              <span className="truncate font-semibold">{iden?.name}</span>
                            </div>
                            <span className="inline-flex items-center gap-1 tabular-nums shrink-0 text-[11px]">
                              <Eye className="w-3.5 h-3.5" />
                              {Number(post.view_count ?? post.viewsCount ?? 0).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null
            ) : (
              posts.map((post, index) => {
              const slot = interleavedSlots[index];
              const shelfMoments =
                slot?.kind === 'moments'
                  ? rotateMomentsForShelf(moments, slot.shelfNumber, numericSeed, 8)
                  : [];

              return (
                <React.Fragment key={post.id}>
                  <div data-feed-post-id={post.id}>
                    <PostCard
                      silentPreview
                      previewBlocked={
                        mediaIndex !== null ||
                        momentsViewer.open ||
                        videoReelViewer.open ||
                        Boolean(longVideoPost)
                      }
                      post={post}
                      currentUserId={user?.id}
                      onUpdate={() => refreshPost(post.id)}
                      mediaActionHost={
                        media[mediaIndex]?.id === post.id ? actionHost : null
                      }
                      onOpenMedia={(id, playback, mediaType) => {
                        if (mediaType === 'video' || post.type === 'video') {
                          stopAllPostPlayback();
                          void recordView(id);
                          if (isLongFormVideo(post)) {
                            setLongVideoPost(post);
                          } else {
                            setVideoReelViewer({ open: true, postId: id });
                          }
                          return;
                        }
                        bridge.current = playback;
                        setMediaIndex(
                          media.findIndex((item) => item.id === id)
                        );
                      }}
                    />
                  </div>

                  {slot?.kind === 'moments' &&
                    (shelfMoments.length > 0 || slot.shelfNumber === 0) && (
                      <HomeMomentsShelf
                        moments={shelfMoments}
                        onCreateMoment={handleCreateMoment}
                        onSelectMoment={(momentId) =>
                          openMomentsViewer(momentId)
                        }
                        onOpenAllMoments={() => openMomentsViewer(null)}
                      />
                    )}

                  {slot?.kind === 'live_now' && homeLiveBroadcasts.length > 0 && (
                    <HomeLivePreviews prefetchedItems={homeLiveBroadcasts} />
                  )}

                  {slot?.kind === 'suggested_accounts' && <SuggestedAccountsStrip />}

                  {slot?.kind === 'business_pages' && (
                    <HomeBusinessPagesShelf
                      pages={invitations?.businessPages || []}
                      signedIn={Boolean(user?.id)}
                    />
                  )}

                  {slot?.kind === 'championships' && (
                    <Suspense fallback={null}>
                      <HomeChampionshipsStrip />
                    </Suspense>
                  )}

                  {slot?.kind === 'discovery' && (
                    <DiscoveryModule
                      type={slot.type}
                      seed={numericSeed + index + 1}
                      onExplorePeople={() => setSearch(true)}
                      {...invitations}
                    />
                  )}

                  {slot?.kind === 'ad_carousel' &&
                    adsBundle?.carousel_shelves?.[slot.adIndex] && (
                      <HomeCampaignCarouselShelf
                        campaign={adsBundle.carousel_shelves[slot.adIndex]}
                      />
                    )}

                  {slot?.kind === 'ad_banner' &&
                    adsBundle?.banners?.[slot.adIndex] && (
                      <HomeBannerAdSlot
                        campaign={adsBundle.banners[slot.adIndex]}
                      />
                    )}

                  {slot?.kind === 'adsense' && adsBundle?.adsense?.enabled && (
                    <AdSenseFeedSlot adsenseConfig={adsBundle.adsense} />
                  )}
                </React.Fragment>
              );
              })
            )}

            {!loading && !error && posts.length === 0 && (
              <HomeMomentsShelf
                moments={rotateMomentsForShelf(moments, 0, numericSeed, 8)}
                onCreateMoment={handleCreateMoment}
                onSelectMoment={(momentId) => openMomentsViewer(momentId)}
                onOpenAllMoments={
                  moments.length > 0 ? () => openMomentsViewer(null) : undefined
                }
              />
            )}

            {loading && !posts.length && !error && (
              <div className="home-loading" role="status">
                <div className="home-loading__skeleton" aria-hidden="true">
                  <div className="home-loading__author">
                    <i />
                    <div>
                      <b />
                      <b />
                    </div>
                  </div>
                  <div className="home-loading__media" />
                  <div className="home-loading__lines">
                    <b />
                    <b />
                  </div>
                </div>
                <span className="home-loading__caption">
                  {t('feed_moments.home.loading_caption')}
                </span>
              </div>
            )}

            {error && (
              <div className="home-state" role="status">
                <RefreshCw />
                <h2>{t('feed_moments.home.error_heading')}</h2>
                <p>{t('feed_moments.home.error_body')}</p>
                {!!posts.length && (
                  <p className="home-retry-note">
                    {t('feed_moments.home.error_loaded_note')}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => fetchPosts(!posts.length)}
                  disabled={loading}
                >
                  {loading && (
                    <RefreshCw
                      size={16}
                      className="home-loading-spin"
                      aria-hidden="true"
                    />
                  )}
                  {loading
                    ? t('feed_moments.home.trying_again')
                    : t('feed_moments.home.try_again')}
                </button>
              </div>
            )}

            {!loading && !error && !posts.length && (
              <div className="home-state">
                <MessageCircle size={32} />
                <h2>
                  {feedKind === 'following'
                    ? t('feed_moments.home.empty_following_title')
                    : feedKind === 'episodes'
                    ? isRtl
                      ? 'لا توجد حلقات كاملة بعد'
                      : 'No full episodes yet'
                    : t('feed_moments.home.empty_default_title')}
                </h2>
                <p>
                  {feedKind === 'following'
                    ? t('feed_moments.home.empty_following_body')
                    : feedKind === 'episodes'
                    ? isRtl
                      ? 'انشر أول حلقة أو فيديو عريض 16:9 ليظهر هنا في قسم الحلقات الكاملة.'
                      : 'Publish the first 16:9 full episode to appear here.'
                    : t('feed_moments.home.empty_default_body')}
                </p>
                {feedKind === 'following' ? (
                  <button
                    type="button"
                    onClick={() => selectFeedTab('foryou')}
                  >
                    {t('feed_moments.home.explore_foryou')}
                  </button>
                ) : (
                  <button type="button" onClick={handleToggleInlineComposer}>
                    {t('feed_moments.home.share_first_post')}
                  </button>
                )}
                <button type="button" onClick={() => setSearch(true)}>
                  {t('feed_moments.home.meet_new_people')}
                </button>
              </div>
            )}

            <div ref={feedEnd} aria-hidden="true" style={{ height: 1 }} />

            {!error && !!posts.length && (
              <div className="home-feed-end">
                {hasMore ? (
                  <span role="status" aria-live="polite">
                    {loading && (
                      <RefreshCw
                        size={16}
                        className="home-loading-spin"
                        aria-hidden="true"
                      />
                    )}
                    {loading ? t('feed_moments.home.loading_more') : ''}
                  </span>
                ) : (
                  <>
                    <span className="home-title-dot" />
                    <p>{t('feed_moments.home.caught_up')}</p>
                    <button type="button" onClick={handleRefreshFeed}>
                      {t('feed_moments.home.check_new_posts')}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="home-context-paths">
            <Link to="/rooms">
              <Mic size={19} />
              <span>{t('feed_moments.home.find_conversation')}</span>
              <ArrowUpRight size={17} />
            </Link>
            <button type="button" onClick={() => setSearch(true)}>
              <Users size={19} />
              <span>{t('feed_moments.home.find_your_people')}</span>
              <ArrowUpRight size={17} />
            </button>
          </div>
        </div>
      </main>

      <HomeSearch open={search} onOpenChange={setSearch} />

      {continueItem &&
        mediaIndex === null &&
        !search &&
        !composer &&
        !momentsViewer.open &&
        !videoReelViewer.open && (
          <aside
            className="home-continue"
            aria-label={t('feed_moments.home.continue_watching_aria')}
          >
            <button
              type="button"
              onClick={() => {
                const videoMatch = feedVideoPosts.find(
                  (post) => post.media_url === continueItem.url
                );
                if (videoMatch) {
                  stopAllPostPlayback();
                  setVideoReelViewer({ open: true, postId: videoMatch.id });
                  return;
                }
                const next = media.findIndex(
                  (post) => post.media_url === continueItem.url
                );
                if (next >= 0) {
                  bridge.current = null;
                  setMediaIndex(next);
                } else {
                  setContinueItem(null);
                }
              }}
            >
              {continueItem.poster && <img src={continueItem.poster} alt="" />}
              <span>
                {t('feed_moments.home.continue_watching')}
                <small>
                  {continueItem.creator?.business_page?.name ||
                    continueItem.creator?.name ||
                    t('feed_moments.home.video_fallback')}
                </small>
              </span>
            </button>
            <button
              type="button"
              aria-label={t('feed_moments.home.dismiss_continue_aria')}
              onClick={() => setContinueItem(null)}
            >
              ×
            </button>
          </aside>
        )}

      {mediaIndex !== null && (
        <Suspense fallback={null}>
          <MediaViewer
            onActionHost={setActionHost}
            playbackBridge={bridge.current}
            items={media.map((post) => ({
              url: post.media_url,
              type: post.type,
              title: post.caption,
              poster: post.thumbnail_url,
              album_id: post.album_id,
              creator: {
                id: post.user_id,
                name: post.business_page?.name || post.user_name,
                avatar_url: post.business_page?.logo_url || post.user_avatar,
                profile_id: post.user_profile_id,
                business_page: post.business_page || null,
                ...post.identity,
              },
              onPlay: () => recordView(post.id),
            }))}
            index={mediaIndex}
            onIndexChange={setMediaIndex}
            onClose={(item, state) => {
              setMediaIndex(null);
              if (
                item?.type === 'video' &&
                !state?.completed &&
                (state || readPlayback(item.url))?.time > 0
              ) {
                setContinueItem(item);
              } else {
                setContinueItem(null);
              }
            }}
          />
        </Suspense>
      )}

      {momentsViewer.open && (
        <Suspense fallback={null}>
          <ReelsFeed
            open={momentsViewer.open}
            initialPostId={momentsViewer.postId}
            initialPosts={moments}
            liveBroadcasts={homeLiveBroadcasts}
            momentsOnly
            seed={sessionSeed}
            feedKind={feedKind}
            onClose={closeMomentsViewer}
          />
        </Suspense>
      )}

      {longVideoPost && (
        <Suspense fallback={null}>
          <LongVideoPlayerModal
            open={Boolean(longVideoPost)}
            post={longVideoPost}
            playlist={posts.filter(isLongFormVideo)}
            onClose={() => {
              stopAllPostPlayback();
              setLongVideoPost(null);
            }}
            onSelectPost={(nextPost) => setLongVideoPost(nextPost)}
            isOwner={Boolean(user?.id && longVideoPost?.user_id === user.id)}
          />
        </Suspense>
      )}

      {videoReelViewer.open && (
        <Suspense fallback={null}>
          <ReelsFeed
            open={videoReelViewer.open}
            initialPostId={videoReelViewer.postId}
            initialPosts={feedVideoPosts}
            liveBroadcasts={homeLiveBroadcasts}
            momentsOnly={false}
            seed={sessionSeed}
            feedKind={feedKind}
            onClose={() => {
              stopAllPostPlayback();
              setVideoReelViewer({ open: false, postId: null });
              void syncPostsViewCounts(feedVideoPosts.map((p) => p.id));
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
