import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { observeHomeFeedEnd } from "@/lib/homeFeedScroll";
import { Helmet } from "react-helmet";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowUpRight,
  Clock,
  Film,
  Flame,
  Image,
  MessageCircle,
  Mic,
  RefreshCw,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import HomeBackToTop from "@/components/home/HomeBackToTop";
import HomeEntrance from "@/components/home/HomeEntrance";
import AppHeader from "@/components/AppHeader";
import PostCard from "@/components/PostCard";
import PostUploader from "@/components/PostUploader";
import MediaViewer from "@/components/MediaViewer";
import ReelsFeed from "@/components/posts/ReelsFeed";
import { stopAllPostPlayback } from "@/components/posts/postPlayback";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabaseClient";
import { nextViewCount } from "@/lib/postMedia";
import { loadHomePosts, loadHomeInvitations } from "@/lib/homeApi";
import { resolveLanguageCode } from "@/lib/studioService";
import {
  appendHomePosts,
  HOME_PAGE_SIZE,
  homeModuleSlots,
  nextHomeSeed,
} from "@/lib/homeExperience";
import {
  DiscoveryModule,
  HomeSearch,
} from "@/components/home/HomeDiscovery";
import "./home-experience.css";
import HomeStories from "@/components/home/HomeStories";
import HomeLivePreviews from "@/components/broadcast/HomeLivePreviews";
import ExploreFamoShowcase from "@/components/home/ManagedHomeShowcase";
import { readPlayback } from "@/lib/mediaResume";
import { cn } from "@/lib/utils";

// Memory only, scoped to the account. Return navigation keeps the same loaded posts.
let homeSession = null;

export default function HomePage() {
  const { user } = useAuth();
  return <HomeExperience key={user?.id || "guest"} />;
}

function HomeExperience() {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const arabic = String(i18n.language || "").startsWith("ar");
  const isRtl =
    typeof i18n.dir === "function"
      ? i18n.dir() === "rtl"
      : /^(ar|ur|fa)\b/i.test(i18n.language || "");
  const key = user?.id || "guest";
  const initial = homeSession?.key === key ? homeSession : null;
  const defaultKind = user?.id ? "foryou" : "latest";

  const [feedKind, setFeedKind] = useState(initial?.feedKind || defaultKind);
  const [reelsOpen, setReelsOpen] = useState(() => searchParams.get("feed") === "reels");
  const [posts, setPosts] = useState(initial?.posts || []);
  const [invitations, setInvitations] = useState(initial?.invitations || null);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState(false);
  const [hasMore, setHasMore] = useState(initial?.hasMore ?? true);
  const [search, setSearch] = useState(false);
  const [composer, setComposer] = useState(false);
  const [mediaIndex, setMediaIndex] = useState(null);
  const [actionHost, setActionHost] = useState(null);
  const [continueItem, setContinueItem] = useState(null);

  const bridge = useRef(null);
  const seed = useRef(nextHomeSeed(initial?.seed));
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

  // Sync `?feed=reels` URL query parameter
  useEffect(() => {
    if (searchParams.get("feed") === "reels") {
      stopAllPostPlayback();
      setReelsOpen(true);
    }
  }, [searchParams]);

  const openReels = useCallback(() => {
    stopAllPostPlayback();
    setReelsOpen(true);
  }, []);

  const closeReels = useCallback(() => {
    stopAllPostPlayback();
    setReelsOpen(false);
    if (searchParams.get("feed") === "reels") {
      const next = new URLSearchParams(searchParams);
      next.delete("feed");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  if (posts.length && invitations && frozenTypes.current === null) {
    frozenTypes.current = ["people", "rooms"].filter(
      (type) => invitations?.[type]?.length
    );
  }

  const media = posts.filter((post) => post.media_url);
  const available = frozenTypes.current || [];
  const slots = homeModuleSlots(posts.length, available, seed.current);
  const create = () => (user ? setComposer((value) => !value) : navigate("/auth"));

  const fetchPosts = useCallback(
    async (reset = false, overrideKind = null) => {
      if (busy.current && !reset) return;
      busy.current = true;
      const run = generation.current;
      const targetKind = overrideKind || feedKindRef.current;
      setLoading(true);
      if (reset) before.current = new Date().toISOString();
      try {
        const limit = HOME_PAGE_SIZE;
        const result = await loadHomePosts({
          userId: user?.id,
          offset: reset ? 0 : offset.current,
          before: before.current,
          limit,
          kind: targetKind,
          language: resolveLanguageCode(i18n.language),
        });
        if (run !== generation.current) return;
        setPosts((previous) =>
          reset ? result.posts : appendHomePosts(previous, result.posts)
        );
        offset.current = (reset ? 0 : offset.current) + result.posts.length;
        setHasMore(result.hasMore);
        setError(false);
      } catch {
        if (run === generation.current) setError(true);
      } finally {
        if (run === generation.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    },
    [user?.id, i18n.language]
  );

  const selectFeedTab = useCallback(
    (nextKind) => {
      if (nextKind === "following" && !user?.id) {
        navigate("/auth");
        return;
      }
      stopAllPostPlayback();
      generation.current += 1;
      busy.current = false;
      offset.current = 0;
      feedKindRef.current = nextKind;
      setFeedKind(nextKind);
      setPosts([]);
      setHasMore(true);
      setError(false);
      void fetchPosts(true, nextKind);
    },
    [user?.id, navigate, fetchPosts]
  );

  useEffect(() => {
    const run = ++generation.current;
    busy.current = false;
    if (homeSession?.key !== key) {
      const startKind = user?.id ? "foryou" : "latest";
      feedKindRef.current = startKind;
      setFeedKind(startKind);
      setPosts([]);
      setInvitations(null);
      offset.current = 0;
      void fetchPosts(true, startKind);
      loadHomeInvitations(user?.id).then((value) => {
        if (run === generation.current) {
          const element = [...document.querySelectorAll(".home-posts .famo-post")].find(
            (post) => post.getBoundingClientRect().bottom > 0
          );
          invitationAnchor.current = element
            ? { element, top: element.getBoundingClientRect().top }
            : null;
          setInvitations(value);
        }
      });
    }
    return () => {
      generation.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  autoPage.current = {
    canLoad:
      !loading &&
      !error &&
      hasMore &&
      mediaIndex === null &&
      !reelsOpen &&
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
  }, [loading, error, hasMore, mediaIndex, reelsOpen, posts.length]);

  useLayoutEffect(() => {
    const anchor = invitationAnchor.current;
    if (anchor?.element.isConnected) {
      window.scrollBy(0, anchor.element.getBoundingClientRect().top - anchor.top);
    }
    invitationAnchor.current = null;
  }, [invitations, posts]);

  useEffect(() => {
    if (mediaIndex !== null || reelsOpen || feedKind !== "latest") return undefined;
    let cancelled = false;
    let running = false;
    const refresh = async () => {
      if (running || document.hidden || document.querySelector('[role="dialog"]')) return;
      running = true;
      try {
        const result = await loadHomePosts({
          userId: user?.id,
          limit: HOME_PAGE_SIZE,
          kind: "latest",
        });
        if (cancelled) return;
        const fresh = result.posts.filter(
          (post) => new Date(post.created_at) > new Date(before.current)
        );
        if (fresh.length) {
          const element = [...document.querySelectorAll(".home-posts .famo-post")].find(
            (node) => node.getBoundingClientRect().bottom > 0
          );
          invitationAnchor.current = element
            ? { element, top: element.getBoundingClientRect().top }
            : null;
          setPosts((previous) => appendHomePosts(fresh, previous));
        }
      } catch {
        /* Keep the current feed on a transient background read failure. */
      } finally {
        running = false;
      }
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [mediaIndex, reelsOpen, feedKind, user?.id]);

  latest.current = {
    key,
    feedKind,
    posts,
    invitations,
    hasMore,
    before: before.current,
    offset: offset.current,
    seed: seed.current,
    types: frozenTypes.current,
  };

  useLayoutEffect(() => {
    if (initial?.scroll) window.scrollTo(0, initial.scroll);
    return () => {
      homeSession = latest.current?.posts.length
        ? { ...latest.current, scroll: window.scrollY }
        : null;
    };
    // Restore only on route entry, never after feed updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        "increment_post_view_with_cooldown",
        { p_post_id: id, p_user_id: user.id }
      );
      if (!failed && data?.success) {
        setPosts((previous) =>
          previous.map((post) =>
            post.id === id
              ? { ...post, view_count: nextViewCount(post.view_count, data) }
              : post
          )
        );
      }
    } catch {
      /* Playback remains available if analytics fail. */
    }
  };

  const feedTabs = [
    {
      id: "foryou",
      label: t("feed.tabs.foryou", arabic ? "لك" : "For You"),
      Icon: Sparkles,
    },
    {
      id: "following",
      label: t("feed.tabs.following", arabic ? "متابَعون" : "Following"),
      Icon: UserCheck,
    },
    {
      id: "latest",
      label: t("feed.tabs.latest", arabic ? "الأحدث" : "Latest"),
      Icon: Clock,
    },
    {
      id: "trending",
      label: t("feed.tabs.trending", arabic ? "الرائج" : "Trending"),
      Icon: Flame,
    },
  ];

  return (
    <div className="famo-home" dir={isRtl ? "rtl" : "ltr"}>
      <HomeBackToTop
        arabic={arabic}
        blocked={mediaIndex !== null || search || composer || reelsOpen}
      />
      <Helmet>
        <title>
          Famo — {arabic ? "لحظات تجمعنا" : "Life is better together"}
        </title>
      </Helmet>
      <div className="home-brand-entrance">
        <AppHeader />
        <HomeEntrance
          arabic={arabic}
          moments={invitations?.moments}
          onSearch={() => setSearch(true)}
          onCreate={() => navigate("/new-post")}
        />
      </div>
      <main className="home-layout">
        <div className="home-stream">
          <ExploreFamoShowcase arabic={arabic} live />
          <HomeLivePreviews />
          <Link
            to="/discover/podcasts"
            className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900"
          >
            🎙 {arabic ? "اكتشف جلسات Podcast" : "Discover Podcasts"}
          </Link>
          <div className="home-composer">
            <span className="home-composer__spark">
              <Sparkles size={21} />
            </span>
            <button onClick={create}>
              {arabic
                ? "إيه اللي خلّاك تبتسم النهارده؟"
                : "What made you smile today?"}
            </button>
            <button
              className="home-icon"
              aria-label={
                arabic ? "شارك صورة أو فيديو" : "Share a photo or video"
              }
              onClick={create}
            >
              <Image size={21} />
            </button>
          </div>
          {composer && user && (
            <section className="home-uploader" aria-label="Create a post">
              <button
                className="home-text-action"
                onClick={() => setComposer(false)}
              >
                {arabic ? "إلغاء" : "Cancel"}
              </button>
              <PostUploader
                onPostCreated={() => {
                  setComposer(false);
                  void fetchPosts(true);
                }}
              />
            </section>
          )}
          <HomeStories stories={invitations?.stories} arabic={arabic} />

          {/* Community Heading + Ranked Feed & Reels Switcher */}
          <div className="space-y-2.5 pt-1">
            <div className="home-feed-heading">
              <span>{arabic ? "لحظات من المجتمع" : "From the community"}</span>
              <span>
                {feedTabs.find((item) => item.id === feedKind)?.label ||
                  (arabic ? "الأحدث" : "Latest moments")}
              </span>
            </div>

            <div
              role="tablist"
              aria-label={t("feed.tabs.aria", "Feed modes")}
              className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400",
                      active
                        ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                        : "border-slate-200/90 bg-white/90 text-slate-600 hover:border-slate-300 hover:bg-white"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={openReels}
                className="ms-auto inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-500 to-pink-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              >
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>🎬 {t("feed.tabs.reels", arabic ? "ريلز" : "Reels")}</span>
              </button>
            </div>
          </div>

          <div className="famo-wall home-posts" aria-busy={loading}>
            {posts.map((post, index) => (
              <React.Fragment key={post.id}>
                <PostCard
                  silentPreview
                  previewBlocked={mediaIndex !== null || reelsOpen}
                  post={post}
                  currentUserId={user?.id}
                  onUpdate={() => refreshPost(post.id)}
                  mediaActionHost={
                    media[mediaIndex]?.id === post.id ? actionHost : null
                  }
                  onOpenMedia={(id, playback) => {
                    bridge.current = playback;
                    setMediaIndex(media.findIndex((item) => item.id === id));
                  }}
                />
                {slots
                  .filter((slot) => slot.after === index + 1)
                  .map((slot) => (
                    <DiscoveryModule
                      key={slot.after}
                      type={slot.type}
                      seed={seed.current}
                      {...invitations}
                      arabic={arabic}
                    />
                  ))}
              </React.Fragment>
            ))}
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
                  {arabic
                    ? "بنجهز لك اللحظات…"
                    : "Bringing the moments together…"}
                </span>
              </div>
            )}
            {error && (
              <div className="home-state" role="status">
                <RefreshCw />
                <h2>{arabic ? "نجرّب تاني؟" : "Let’s reconnect."}</h2>
                <p>
                  {arabic
                    ? "مش قادرين نحمّل اللحظات دلوقتي."
                    : "We couldn’t load these moments right now."}
                </p>
                {!!posts.length && (
                  <p className="home-retry-note">
                    {arabic
                      ? "المنشورات اللي حمّلتها لسه موجودة."
                      : "Your loaded moments are still here."}
                  </p>
                )}
                <button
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
                    ? arabic
                      ? "بنحاول تاني…"
                      : "Trying again…"
                    : arabic
                      ? "حاول تاني"
                      : "Try again"}
                </button>
              </div>
            )}
            {!loading && !error && !posts.length && (
              <div className="home-state">
                <MessageCircle size={32} />
                <h2>
                  {feedKind === "following"
                    ? arabic
                      ? "لا توجد لحظات من المتابَعين بعد"
                      : "No moments from people you follow yet."
                    : arabic
                      ? "الحكاية ممكن تبدأ بيك"
                      : "Every community starts with a moment."}
                </h2>
                <p>
                  {feedKind === "following"
                    ? arabic
                      ? "تابع أصدقاءك أو اكتشف مجتمع فامو."
                      : "Follow creators you enjoy or explore For You."
                    : arabic
                      ? "شارك حاجة بتحبها، أو اتعرف على ناس جديدة."
                      : "Share something you love, or find someone to share it with."}
                </p>
                {feedKind === "following" ? (
                  <button onClick={() => selectFeedTab("foryou")}>
                    {arabic ? "استكشف لك" : "Explore For You"}
                  </button>
                ) : (
                  <button onClick={create}>
                    {arabic ? "شارك أول لحظة" : "Share your moment"}
                  </button>
                )}
                <Link to="/search">
                  {arabic ? "اتعرف على ناس" : "Meet new people"}
                </Link>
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
                    {loading ? (arabic ? "بنحمّل…" : "Loading…") : ""}
                  </span>
                ) : (
                  <>
                    <span className="home-title-dot" />
                    <p>
                      {arabic
                        ? "دي كل اللحظات لحد دلوقتي"
                        : "You’re here. You’re all caught up."}
                    </p>
                    <button onClick={() => fetchPosts(true)}>
                      {arabic ? "شوف الجديد" : "Check for new moments"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="home-context-paths">
            <Link to="/rooms">
              <Mic size={19} />
              <span>{arabic ? "الكلام أحلى سوا" : "Find a conversation"}</span>
              <ArrowUpRight size={17} />
            </Link>
            <button onClick={() => setSearch(true)}>
              <Users size={19} />
              <span>{arabic ? "ناس تستاهل تعرفها" : "Find your people"}</span>
              <ArrowUpRight size={17} />
            </button>
          </div>
        </div>
      </main>
      <HomeSearch open={search} onOpenChange={setSearch} arabic={arabic} />
      {continueItem &&
        mediaIndex === null &&
        !search &&
        !composer &&
        !reelsOpen && (
          <aside className="home-continue" aria-label="Continue Watching">
            <button
              onClick={() => {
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
                {arabic ? "كمّل المشاهدة" : "Continue Watching"}
                <small>{continueItem.creator?.name || "Video"}</small>
              </span>
            </button>
            <button
              aria-label="Dismiss Continue Watching"
              onClick={() => setContinueItem(null)}
            >
              ×
            </button>
          </aside>
        )}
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
            name: post.user_name,
            avatar_url: post.user_avatar,
            profile_id: post.user_profile_id,
            ...post.identity,
          },
          onPlay: () => recordView(post.id),
        }))}
        index={mediaIndex}
        onIndexChange={setMediaIndex}
        onClose={(item, state) => {
          setMediaIndex(null);
          if (
            item?.type === "video" &&
            !state?.completed &&
            (state || readPlayback(item.url))?.time > 0
          ) {
            setContinueItem(item);
          } else {
            setContinueItem(null);
          }
        }}
      />
      <ReelsFeed open={reelsOpen} onClose={closeReels} />
    </div>
  );
}
