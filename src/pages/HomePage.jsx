import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Helmet } from "react-helmet";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Search,
  Plus,
  ArrowUpRight,
  Mic,
  Users,
  Image,
  RefreshCw,
  Sparkles,
  MessageCircle,
} from "lucide-react";
import AppHeader from "@/components/AppHeader";
import PostCard from "@/components/PostCard";
import PostUploader from "@/components/PostUploader";
import MediaViewer from "@/components/MediaViewer";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabaseClient";
import { nextViewCount } from "@/lib/postMedia";
import { loadHomePosts, loadHomeInvitations } from "@/lib/homeApi";
import {
  appendHomePosts,
  HOME_PAGE_SIZE,
  homeModuleSlots,
} from "@/lib/homeExperience";
import {
  LiveRibbon,
  DiscoveryModule,
  HomeSearch,
} from "@/components/home/HomeDiscovery";
import "./home-experience.css";
import HomeStories from "@/components/home/HomeStories";

// Memory only, scoped to the account. Return navigation keeps the same loaded posts.
let homeSession = null;
export default function HomePage() {
  const { user } = useAuth();
  return <HomeExperience key={user?.id || "guest"} />;
}
function HomeExperience() {
  const { user } = useAuth(),
    { i18n } = useTranslation(),
    navigate = useNavigate();
  const arabic = i18n.language.startsWith("ar"),
    key = user?.id || "guest";
  const initial = homeSession?.key === key ? homeSession : null;
  const [posts, setPosts] = useState(initial?.posts || []),
    [invitations, setInvitations] = useState(initial?.invitations || null);
  const [loading, setLoading] = useState(!initial),
    [error, setError] = useState(false),
    [hasMore, setHasMore] = useState(initial?.hasMore ?? true);
  const [search, setSearch] = useState(false),
    [composer, setComposer] = useState(false),
    [mediaIndex, setMediaIndex] = useState(null),
    [actionHost, setActionHost] = useState(null);
  const bridge = useRef(null),
    seed = useRef(initial?.seed ?? Math.floor(Math.random() * 100000)),
    before = useRef(initial?.before || new Date().toISOString());
  const offset = useRef(initial?.offset || 0),
    busy = useRef(false),
    generation = useRef(0),
    latest = useRef(null);
  const frozenTypes = useRef(initial?.types ?? null);
  if (posts.length && frozenTypes.current === null)
    frozenTypes.current = ["people", "rooms"].filter(
      (type) => invitations?.[type]?.length,
    );
  const media = posts.filter((post) => post.media_url),
    available = frozenTypes.current || [];
  const slots = homeModuleSlots(posts.length, available, seed.current);
  const create = () =>
    user ? setComposer((value) => !value) : navigate("/auth");
  const fetchPosts = useCallback(
    async (reset = false) => {
      if (busy.current) return;
      busy.current = true;
      const run = generation.current;
      setLoading(true);
      setError(false);
      if (reset) before.current = new Date().toISOString();
      try {
        const limit = HOME_PAGE_SIZE;
        const result = await loadHomePosts({
          userId: user?.id,
          offset: reset ? 0 : offset.current,
          before: before.current,
          limit,
        });
        if (run !== generation.current) return;
        setPosts((previous) =>
          reset ? result.posts : appendHomePosts(previous, result.posts),
        );
        offset.current = (reset ? 0 : offset.current) + limit;
        setHasMore(result.hasMore);
      } catch {
        if (run === generation.current) setError(true);
      } finally {
        if (run === generation.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    },
    [user?.id],
  );
  useEffect(() => {
    const run = ++generation.current;
    busy.current = false;
    if (homeSession?.key !== key) {
      setPosts([]);
      setInvitations(null);
      offset.current = 0;
      fetchPosts(true);
      loadHomeInvitations(user?.id).then((value) => {
        if (run === generation.current) setInvitations(value);
      });
    }
    return () => {
      generation.current++;
    };
  }, [key, fetchPosts]);
  latest.current = {
    key,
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
      });
      setPosts((previous) =>
        previous.flatMap((post) => (post.id === id ? result.posts : post)),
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
        { p_post_id: id, p_user_id: user.id },
      );
      if (!failed && data?.success)
        setPosts((previous) =>
          previous.map((post) =>
            post.id === id
              ? { ...post, view_count: nextViewCount(post.view_count, data) }
              : post,
          ),
        );
    } catch {
      /* Playback remains available if analytics fail. */
    }
  };
  return (
    <div className="famo-home" dir={arabic ? "rtl" : "ltr"}>
      <Helmet>
        <title>
          Famo — {arabic ? "لحظات تجمعنا" : "Life is better together"}
        </title>
      </Helmet>
      <AppHeader />
      <div className="home-toolbar">
        <div>
          <span className="home-eyebrow">
            {arabic ? "لحظات تجمعنا" : "Life is better together"}
          </span>
          <h1>
            {arabic ? "أهلًا بيك في Famo" : "A little closer."}
            <span className="home-title-dot" />
          </h1>
        </div>
        <div className="home-toolbar__actions">
          <button
            className="home-icon"
            onClick={() => setSearch(true)}
            aria-label={arabic ? "ابحث في Famo" : "Search Famo"}
          >
            <Search size={22} />
          </button>
          <button
            className="home-create"
            aria-label={arabic ? "شارك لحظة" : "Share a moment"}
            onClick={create}
            aria-expanded={composer}
          >
            <Plus size={19} />
            <span>{arabic ? "شارك لحظة" : "Share a moment"}</span>
          </button>
        </div>
      </div>
      <main className="home-layout">
        <div className="home-stream">
          <LiveRibbon moments={invitations?.moments} arabic={arabic} />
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
                  fetchPosts(true);
                }}
              />
            </section>
          )}
          <HomeStories stories={invitations?.stories} arabic={arabic} />
          <div className="home-feed-heading">
            <span>{arabic ? "لحظات من المجتمع" : "From the community"}</span>
            <span>{arabic ? "الأحدث" : "Latest moments"}</span>
          </div>
          <div className="famo-wall home-posts" aria-busy={loading}>
            {posts.map((post, index) => (
              <React.Fragment key={post.id}>
                <PostCard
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
                      {...invitations}
                      arabic={arabic}
                    />
                  ))}
              </React.Fragment>
            ))}
            {loading && !posts.length && (
              <div className="home-loading" role="status">
                <div />
                <span>
                  {arabic
                    ? "بنجهز لك اللحظات…"
                    : "Bringing the moments together…"}
                </span>
                <div className="home-loading__media" />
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
                <button
                  onClick={() => fetchPosts(!posts.length)}
                  disabled={loading}
                >
                  {arabic ? "حاول تاني" : "Try again"}
                </button>
              </div>
            )}
            {!loading && !error && !posts.length && (
              <div className="home-state">
                <MessageCircle size={32} />
                <h2>
                  {arabic
                    ? "الحكاية ممكن تبدأ بيك"
                    : "Every community starts with a moment."}
                </h2>
                <p>
                  {arabic
                    ? "شارك حاجة بتحبها، أو اتعرف على ناس جديدة."
                    : "Share something you love, or find someone to share it with."}
                </p>
                <button onClick={create}>
                  {arabic ? "شارك أول لحظة" : "Share your moment"}
                </button>
                <Link to="/search">
                  {arabic ? "اتعرف على ناس" : "Meet new people"}
                </Link>
              </div>
            )}
            {!error && !!posts.length && (
              <div className="home-feed-end">
                {hasMore ? (
                  <button disabled={loading} onClick={() => fetchPosts()}>
                    {loading
                      ? arabic
                        ? "بنحمّل…"
                        : "Loading…"
                      : arabic
                        ? "لحظات أكتر"
                        : "More moments"}
                    <span aria-hidden="true">↓</span>
                  </button>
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
        <aside className="home-companion">
          <span className="home-eyebrow">
            {arabic ? "مكان يشبهك" : "YOUR KIND OF PLACE"}
          </span>
          <h2>
            {arabic
              ? "حكايات أكتر.\nمسافات أقل."
              : "More stories.\nLess distance."}
          </h2>
          <p>
            {arabic
              ? "لحظة صغيرة ممكن تكون بداية صداقة كبيرة."
              : "Sometimes a small hello is the start of something good."}
          </p>
          <div className="home-orbits" aria-hidden="true">
            <span />
            <span />
            <span />
            <img src="/branding/logo-mark.png" alt="" />
          </div>
          <Link to="/rooms">
            <Mic size={19} />
            <span>{arabic ? "اكتشف الغرف" : "Step into a voice room"}</span>
            <ArrowUpRight size={17} />
          </Link>
          <button onClick={() => setSearch(true)}>
            <Users size={19} />
            <span>{arabic ? "اتعرف على ناس" : "Meet someone new"}</span>
            <ArrowUpRight size={17} />
          </button>
          <small>FAMO · {arabic ? "مساحة تجمعنا" : "A place to belong"}</small>
        </aside>
      </main>
      <HomeSearch open={search} onOpenChange={setSearch} arabic={arabic} />
      <MediaViewer
        onActionHost={setActionHost}
        playbackBridge={bridge.current}
        items={media.map((post) => ({
          url: post.media_url,
          type: post.type,
          title: post.caption,
          poster: post.thumbnail_url,
          album_id: post.album_id,
          onPlay: () => recordView(post.id),
        }))}
        index={mediaIndex}
        onIndexChange={setMediaIndex}
        onClose={() => setMediaIndex(null)}
      />
    </div>
  );
}
