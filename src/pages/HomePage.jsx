import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { observeHomeFeedEnd } from "@/lib/homeFeedScroll";
import { Helmet } from "react-helmet";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowUpRight,
  Mic,
  Users,
  Image,
  RefreshCw,
  Sparkles,
  MessageCircle,
} from "lucide-react";
import HomeBackToTop from "@/components/home/HomeBackToTop";
import HomeEntrance from "@/components/home/HomeEntrance";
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
  nextHomeSeed,
} from "@/lib/homeExperience";
import {
  DiscoveryModule,
  HomeSearch,
} from "@/components/home/HomeDiscovery";
import "./home-experience.css";
import HomeStories from "@/components/home/HomeStories";
import HomeLivePreviews from '@/components/broadcast/HomeLivePreviews';
import ExploreFamoShowcase from "@/components/home/ManagedHomeShowcase";
import { readPlayback } from '@/lib/mediaResume';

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
  const [continueItem,setContinueItem] = useState(null);
  const bridge = useRef(null),
    seed = useRef(nextHomeSeed(initial?.seed)),
    before = useRef(initial?.before || new Date().toISOString());
  const offset = useRef(initial?.offset || 0),
    busy = useRef(false),
    generation = useRef(0),
    latest = useRef(null);
  const invitationAnchor = useRef(null);
  const feedEnd = useRef(null), feedObserver = useRef(null), autoPage = useRef(null);
  const frozenTypes = useRef(initial?.types ?? null);
  if (posts.length && invitations && frozenTypes.current === null)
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
        if (run === generation.current) {
          const element = [...document.querySelectorAll('.home-posts .famo-post')]
            .find((post) => post.getBoundingClientRect().bottom > 0);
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
  }, [key, fetchPosts]);
  autoPage.current = { canLoad: !loading && !error && hasMore && mediaIndex === null && posts.length > 0, fetchPosts };
  useEffect(() => {
    feedObserver.current = observeHomeFeedEnd(feedEnd.current,
      () => autoPage.current.canLoad && !busy.current && !document.querySelector('[role="dialog"]'),
      () => autoPage.current.fetchPosts());
    return () => { feedObserver.current.dispose(); feedObserver.current = null; };
  }, []);
  useEffect(() => { feedObserver.current?.check(); }, [loading, error, hasMore, mediaIndex, posts.length]);

  useLayoutEffect(() => {
    const anchor = invitationAnchor.current;
    if (anchor?.element.isConnected) {
      window.scrollBy(0, anchor.element.getBoundingClientRect().top - anchor.top);
    }
    invitationAnchor.current = null;
  }, [invitations,posts]);
  useEffect(() => {
    if (mediaIndex !== null) return;
    let cancelled=false, running=false;
    const refresh = async () => {
      if (running || document.hidden || document.querySelector('[role="dialog"]')) return;
      running=true;
      try {
        const result=await loadHomePosts({userId:user?.id,limit:HOME_PAGE_SIZE});
        if(cancelled) return;
        const fresh=result.posts.filter(post=>new Date(post.created_at)>new Date(before.current));
        if(fresh.length) {
          const element=[...document.querySelectorAll('.home-posts .famo-post')].find(node=>node.getBoundingClientRect().bottom>0);
          invitationAnchor.current=element?{element,top:element.getBoundingClientRect().top}:null;
          setPosts(previous=>appendHomePosts(fresh,previous));
        }
      } catch { /* Keep the current feed on a transient background read failure. */ }
      finally {running=false;}
    };
    const timer=setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    return()=>{cancelled=true;clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[mediaIndex,user?.id]);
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
      <HomeBackToTop arabic={arabic} blocked={mediaIndex !== null || search || composer} />
      <Helmet>
        <title>
          Famo — {arabic ? "لحظات تجمعنا" : "Life is better together"}
        </title>
      </Helmet>
      <div className="home-brand-entrance">
      <AppHeader />
      <HomeEntrance arabic={arabic} moments={invitations?.moments} onSearch={() => setSearch(true)} onCreate={() => navigate('/new-post')} />
      </div>
      <main className="home-layout">
        <div className="home-stream">
          <ExploreFamoShowcase arabic={arabic} live />
          <HomeLivePreviews/>
          <Link to="/discover/podcasts" className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-amber-50 text-amber-900 text-sm font-semibold">🎙 {arabic ? "اكتشف جلسات Podcast" : "Discover Podcasts"}</Link>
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
                  silentPreview
                  previewBlocked={mediaIndex !== null}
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
                  <div className="home-loading__author"><i /><div><b /><b /></div></div>
                  <div className="home-loading__media" />
                  <div className="home-loading__lines"><b /><b /></div>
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
                {!!posts.length && <p className="home-retry-note">{arabic ? "المنشورات اللي حمّلتها لسه موجودة." : "Your loaded moments are still here."}</p>}
                <button
                  onClick={() => fetchPosts(!posts.length)}
                  disabled={loading}
                >
                  {loading && <RefreshCw size={16} className="home-loading-spin" aria-hidden="true" />}
                  {loading ? (arabic ? "بنحاول تاني…" : "Trying again…") : (arabic ? "حاول تاني" : "Try again")}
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
            <div ref={feedEnd} aria-hidden="true" style={{ height: 1 }} />
            {!error && !!posts.length && (
              <div className="home-feed-end">
                {hasMore ? (
                  <span role="status" aria-live="polite">
                    {loading && <RefreshCw size={16} className="home-loading-spin" aria-hidden="true" />}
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
      {continueItem && mediaIndex === null && !search && !composer && <aside className="home-continue" aria-label="Continue Watching">
        <button onClick={() => { const next=media.findIndex(post=>post.media_url===continueItem.url); if(next>=0){bridge.current=null;setMediaIndex(next);}else setContinueItem(null); }}>
          {continueItem.poster && <img src={continueItem.poster} alt=""/>}<span>{arabic?'كمّل المشاهدة':'Continue Watching'}<small>{continueItem.creator?.name || 'Video'}</small></span>
        </button><button aria-label="Dismiss Continue Watching" onClick={()=>setContinueItem(null)}>×</button>
      </aside>}
      <MediaViewer
        onActionHost={setActionHost}
        playbackBridge={bridge.current}
        items={media.map((post) => ({
          url: post.media_url,
          type: post.type,
          title: post.caption,
          poster: post.thumbnail_url,
          album_id: post.album_id,
          creator: {id:post.user_id, name:post.user_name,avatar_url:post.user_avatar,profile_id:post.user_profile_id,...post.identity},
          onPlay: () => recordView(post.id),
        }))}
        index={mediaIndex}
        onIndexChange={setMediaIndex}
        onClose={(item,state) => { setMediaIndex(null); if(item?.type==='video' && !state?.completed && (state || readPlayback(item.url))?.time>0) setContinueItem(item); else setContinueItem(null); }}
      />
    </div>
  );
}

