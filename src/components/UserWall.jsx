import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { studioReleasePolicy } from '@/lib/audioStudio/releasePolicy.mjs';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import FamoEmptyState from '@/components/FamoEmptyState';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import PostCard from '@/components/PostCard';
import PostUploader from '@/components/PostUploader';
import MediaViewer from '@/components/MediaViewer';
import HomeMomentsShelf from '@/components/home/HomeMomentsShelf';
import ReelsFeed from '@/components/posts/ReelsFeed';
import LongVideoPlayerModal from '@/components/posts/LongVideoPlayerModal';
import { stopAllPostPlayback } from '@/components/posts/postPlayback';
import { isLongFormVideo, isShortReelVideo } from '@/lib/videoFormatHelpers';
import { nextViewCount } from '@/lib/postMedia';
import {
  hydrateMissingPostAudio,
  hydrateMissingPostBusinessPages,
  hydrateMissingPostGiftEligibility,
  normalizePost,
} from '@/lib/postsService';
import { attachPublicIdentity } from '@/lib/publicIdentity';
import { loadPostEngagement, mergePostEngagement } from '@/lib/postEngagement';
import { Loader2, Grid, Film, Image, Megaphone, Repeat2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const LIMIT = 12;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function UserWall({
  profileId,
  userId = null,
  isOwner = false,
  initialFilter = 'all',
  repostMode = 'original', // 'original' | 'reposts' | 'all'
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [filter, setFilter] = useState(initialFilter);
  const [showUploader, setShowUploader] = useState(false);
  const [mediaIndex, setMediaIndex] = useState(null);
  const [mediaActionHost, setMediaActionHost] = useState(null);
  const [userMoments, setUserMoments] = useState([]);
  const [momentsViewer, setMomentsViewer] = useState({ open: false, postId: null });
  const [videoReelViewer, setVideoReelViewer] = useState({ open: false, postId: null });
  const [longVideoPost, setLongVideoPost] = useState(null);
  const playbackBridge = useRef(null);
  const offsetRef = useRef(0);
  const resolvedUuidRef = useRef(null);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const photoPosts = posts.filter((post) => post.media_url && post.type !== 'video');
  const videoPosts = posts.filter((post) => post.media_url && post.type === 'video');

  const resolveTargetUuid = useCallback(async () => {
    if (userId && UUID_RE.test(String(userId))) {
      resolvedUuidRef.current = String(userId);
      return resolvedUuidRef.current;
    }
    if (isOwner && user?.id && UUID_RE.test(String(user.id))) {
      resolvedUuidRef.current = String(user.id);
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
  }, [profileId, userId, isOwner, user?.id]);

  const fetchUserMoments = useCallback(async () => {
    if (initialFilter !== 'all' || repostMode === 'reposts' || (!profileId && !userId)) return;
    try {
      const targetUuid = await resolveTargetUuid();
      if (!targetUuid) {
        setUserMoments([]);
        return;
      }

      const defaultMember = t('feed_moments.common.famo_member');
      let loadedMoments = null;

      const { data, error } = await supabase.rpc('get_profile_content_posts', {
        p_profile_id: targetUuid,
        p_content_kind: 'moment',
        p_limit: 16,
        p_offset: 0,
      });

      if (!error && data != null) {
        const rawRows = Array.isArray(data)
          ? data
          : Array.isArray(data?.posts)
            ? data.posts
            : Array.isArray(data?.items)
              ? data.items
              : [];
        const normalized = rawRows
          .map((raw) => {
            const norm = normalizePost(raw);
            if (!norm) return null;
            if (norm.business_page_id || norm.businessPageId || norm.business_page) return null;
            const base = raw.post && typeof raw.post === 'object' ? { ...raw, ...raw.post } : raw;
            return {
              ...norm,
              content_kind: base.content_kind ?? 'moment',
              expires_at: base.expires_at ?? null,
            };
          })
          .filter(Boolean);
        await hydrateMissingPostAudio(normalized);
        loadedMoments = normalized;
      }

      if (loadedMoments === null) {
        let query = supabase
          .from('posts')
          .select(
            `
            id, user_id, business_page_id, type, content_kind, expires_at, caption, media_url, thumbnail_url,
            duration_seconds, visibility, is_active, is_public, is_pinned, created_at, view_count,
            filter_preset, text_overlays, trim_start_sec, trim_end_sec,
            audio_track_id, audio_volume, original_audio, repost_of, hashtags
          `
          )
          .eq('user_id', targetUuid)
          .is('business_page_id', null)
          .eq('content_kind', 'moment')
          .eq('is_active', true)
          .not('media_url', 'is', null);

        if (!isOwner) {
          query = query.eq('is_public', true).eq('visibility', 'public');
        }

        const { data: rows, error: qErr } = await query
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(0, 15);

        if (!qErr) {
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
          loadedMoments = merged
            .map((r) => {
              const norm = normalizePost(r);
              return norm ? { ...norm, content_kind: r.content_kind ?? 'moment' } : null;
            })
            .filter(Boolean);
          await Promise.all([
            hydrateMissingPostAudio(loadedMoments),
            hydrateMissingPostBusinessPages(loadedMoments),
            hydrateMissingPostGiftEligibility(loadedMoments),
          ]);
        }
      }

      setUserMoments(loadedMoments || []);
    } catch (err) {
      console.error('[UserWall] fetchUserMoments error:', err);
    }
  }, [initialFilter, profileId, userId, resolveTargetUuid, isOwner, user?.id, t]);

  const recordMediaView = async (id) => {
    if (!user?.id) return;
    try {
      const { data, error } = await supabase.rpc('increment_post_view_with_cooldown', {
        p_post_id: id,
        p_user_id: user.id,
      });
      if (!error && data?.success) {
        setPosts((previous) =>
          previous.map((post) =>
            post.id === id
              ? { ...post, view_count: nextViewCount(post.view_count, data) }
              : post
          )
        );
      }
    } catch (error) {
      console.error('[UserWall] view count:', error);
    }
  };

  const fetchPosts = useCallback(
    async (reset = false) => {
      if (!profileId) return;
      let cursor = reset ? 0 : offsetRef.current;
      if (reset) setLoading(true);
      else setLoadingMore(true);

      try {
        const collected = [];
        let moreAvailable = false;
        let attempts = 0;

        while (attempts < 3) {
          attempts += 1;
          const { data, error } = await supabase.rpc('get_user_posts', {
            p_profile_id: profileId,
            p_limit: LIMIT,
            p_offset: cursor,
          });

          if (error) throw error;
          const rawRows = data || [];
          cursor += rawRows.length;
          moreAvailable = rawRows.length === LIMIT;

          if (rawRows.length === 0) break;

          const postIds = rawRows.map((p) => p.post_id).filter(Boolean);
          const extraById = new Map();

          if (postIds.length > 0) {
            const { data: extraRows } = await supabase
              .from('posts')
              .select(
                'id, business_page_id, content_kind, activity_type, filter_preset, text_overlays, trim_start_sec, trim_end_sec, audio_track_id, audio_volume, original_audio'
              )
              .in('id', postIds);
            (extraRows || []).forEach((row) => {
              extraById.set(String(row.id), row);
            });
          }

          const mapped = rawRows.map((p) => {
            const extra = extraById.get(String(p.post_id)) || {};
            const resolvedContentKind =
              extra.content_kind ?? p.content_kind ?? p.post_content_kind ?? null;
            return {
              id: p.post_id,
              user_id: p.post_user_id,
              business_page_id: extra.business_page_id ?? null,
              activity_type: extra.activity_type ?? null,
              user_name: p.post_user_name,
              user_avatar: p.post_user_avatar,
              user_profile_id: p.post_user_profile_id,
              type: p.post_type,
              content_kind: resolvedContentKind,
              visibility: p.post_visibility,
              caption: p.post_caption,
              media_url: p.post_media_url,
              thumbnail_url: p.post_thumbnail_url,
              duration_seconds: p.post_duration_seconds,
              view_count: p.post_view_count,
              like_count: p.like_count,
              comment_count: p.comment_count,
              save_count: p.save_count,
              share_count: p.share_count,
              gift_count: p.gift_count,
              total_gems_from_gifts: p.total_gems_from_gifts,
              is_liked: p.is_liked,
              is_saved: p.is_saved,
              is_pinned: p.is_pinned,
              repost_of: p.repost_of,
              original_user_name: p.original_user_name,
              original_user_profile_id: p.original_user_profile_id,
              created_at: p.post_created_at,
              filter_preset: extra.filter_preset ?? null,
              text_overlays: extra.text_overlays ?? [],
              trim_start_sec: extra.trim_start_sec ?? null,
              trim_end_sec: extra.trim_end_sec ?? null,
              audio_track_id: extra.audio_track_id ?? null,
              audio_volume: extra.audio_volume ?? 1,
              original_audio: extra.original_audio ?? true,
            };
          });

          // Exclude Business Page posts, Moments, and Stories from personal profile wall
          const standardOnly = mapped.filter(
            (p) => !p.business_page_id && p.content_kind !== 'moment' && p.content_kind !== 'story'
          );

          const byRepostMode =
            repostMode === 'reposts'
              ? standardOnly.filter((p) => Boolean(p.repost_of))
              : repostMode === 'original'
              ? standardOnly.filter((p) => !p.repost_of)
              : standardOnly;

          const filtered =
            filter === 'all'
              ? byRepostMode
              : byRepostMode.filter((p) =>
                  filter === 'photo'
                    ? p.type === 'photo' || p.type === 'image'
                    : p.type === filter
                );

          collected.push(...filtered);
          if (collected.length > 0 || !moreAvailable) break;
        }

        await Promise.all([
          hydrateMissingPostAudio(collected),
          hydrateMissingPostBusinessPages(collected),
          hydrateMissingPostGiftEligibility(collected),
        ]);

        offsetRef.current = cursor;
        if (reset) {
          setPosts(collected);
        } else {
          setPosts((prev) => {
            const seen = new Set(prev.map((item) => String(item.id)));
            return [
              ...prev,
              ...collected.filter((item) => !seen.has(String(item.id))),
            ];
          });
        }
        setHasMore(moreAvailable);
      } catch (err) {
        console.error('[UserWall] fetchPosts error:', err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [profileId, filter, repostMode]
  );

  useEffect(() => {
    offsetRef.current = 0;
    void fetchPosts(true);
  }, [profileId, filter, fetchPosts]);

  useEffect(() => {
    void fetchUserMoments();
  }, [fetchUserMoments]);

  useEffect(() => {
    if (!isOwner) return undefined;
    const onWallRefresh = () => {
      offsetRef.current = 0;
      void fetchPosts(true);
    };
    window.addEventListener('famo-wall-refresh', onWallRefresh);
    return () => window.removeEventListener('famo-wall-refresh', onWallRefresh);
  }, [isOwner, fetchPosts]);

  const handlePostCreated = () => {
    setShowUploader(false);
    offsetRef.current = 0;
    void fetchPosts(true);
    void fetchUserMoments();
  };

  const filters = [
    { key: 'all', label: t('feed_moments.wall.filter_all'), icon: Grid },
    { key: 'photo', label: t('feed_moments.wall.filter_photo'), icon: Image },
    { key: 'video', label: t('feed_moments.wall.filter_video'), icon: Film },
  ];

  const showMomentsShelf =
    initialFilter === 'all' &&
    repostMode !== 'reposts' &&
    (userMoments.length > 0 || (isOwner && studioReleasePolicy(import.meta.env).visible));

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="famo-wall space-y-4">
      <MediaViewer
        onActionHost={setMediaActionHost}
        playbackBridge={playbackBridge.current}
        items={photoPosts.map((post) => ({
          url: post.media_url,
          album_id: post.album_id,
          type: post.type,
          title: post.caption,
          poster: post.thumbnail_url,
          onPlay: () => recordMediaView(post.id),
        }))}
        index={mediaIndex}
        onIndexChange={setMediaIndex}
        onClose={() => setMediaIndex(null)}
      />

      <ReelsFeed
        open={momentsViewer.open}
        initialPostId={momentsViewer.postId}
        initialPosts={userMoments}
        momentsOnly
        disablePagination
        onClose={() => setMomentsViewer({ open: false, postId: null })}
      />

      <ReelsFeed
        open={videoReelViewer.open}
        initialPostId={videoReelViewer.postId}
        initialPosts={videoPosts.filter(isShortReelVideo)}
        momentsOnly={false}
        disablePagination
        onClose={() => {
          setVideoReelViewer({ open: false, postId: null });
          void fetchPosts(true);
        }}
      />

      <LongVideoPlayerModal
        open={Boolean(longVideoPost)}
        post={longVideoPost}
        playlist={videoPosts.filter(isLongFormVideo)}
        onClose={() => {
          stopAllPostPlayback();
          setLongVideoPost(null);
        }}
        onSelectPost={(nextPost) => setLongVideoPost(nextPost)}
        isOwner={isOwner}
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
          {repostMode === 'reposts' ? (
            <>
              <Repeat2 className="h-5 w-5 text-rose-500" />
              <span>{isAr ? 'إعادة النشر' : 'Reposts'}</span>
            </>
          ) : initialFilter === 'video' ? (
            t('feed_moments.wall.heading_videos')
          ) : (
            t('feed_moments.wall.heading_posts')
          )}
        </h2>
        {isOwner && repostMode !== 'reposts' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/ads?format=promoted_post')}
              title={t('phase6.ads.promote_posts', { defaultValue: 'Promote Posts & Moments' })}
              aria-label={t('phase6.ads.promote_posts', { defaultValue: 'Promote Posts & Moments' })}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700 transition hover:bg-amber-100"
            >
              <Megaphone className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowUploader(!showUploader)}
              className={cn(
                'rounded-xl px-4 py-2 text-sm font-medium transition',
                showUploader
                  ? 'bg-gray-200 text-gray-700'
                  : 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-sm hover:opacity-90'
              )}
            >
              {showUploader
                ? t('feed_moments.wall.cancel')
                : t('feed_moments.wall.new_post')}
            </button>
          </div>
        )}
      </div>

      {isOwner && repostMode !== 'reposts' && studioReleasePolicy(import.meta.env).visible && (
        <nav aria-label={t('feed_moments.wall.create_nav_aria')}>
          <Link className="moment-entry" to="/create-moment">
            <span aria-hidden="true">🎬</span>{' '}
            {t('feed_moments.wall.create_moment')}
          </Link>
        </nav>
      )}

      {/* Uploader */}
      {isOwner && showUploader && (
        <PostUploader onPostCreated={handlePostCreated} />
      )}

      {/* Distinct Publisher Moments Shelf */}
      {showMomentsShelf && (
        <HomeMomentsShelf
          moments={userMoments}
          onCreateMoment={
            isOwner && studioReleasePolicy(import.meta.env).visible
              ? () => navigate('/create-moment')
              : undefined
          }
          onSelectMoment={(momentId) => setMomentsViewer({ open: true, postId: momentId })}
          onOpenAllMoments={
            userMoments.length > 0
              ? () => setMomentsViewer({ open: true, postId: userMoments[0]?.id || null })
              : undefined
          }
        />
      )}

      {/* Filter Tabs (shown when browsing full wall) */}
      {initialFilter === 'all' && (
        <div className="flex flex-wrap gap-2">
          {filters.map((f) => {
            const Icon = f.icon;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={cn(
                  'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition',
                  filter === f.key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {f.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Posts */}
      {loading ? (
        <div className="py-12 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-400" />
        </div>
      ) : posts.length === 0 ? (
        <FamoEmptyState
          title={
            repostMode === 'reposts'
              ? isAr
                ? 'لا توجد منشورات مُعاد نشرها بعد'
                : 'No reposted posts yet'
              : filter === 'video'
              ? t('feed_moments.wall.empty_video_title')
              : t('feed_moments.wall.empty_posts_title')
          }
        >
          {repostMode === 'reposts'
            ? isAr
              ? 'ستظهر هنا المنشورات التي يعيد صاحب الصفحة نشرها بشكل مستقل عن منشوراته الأصلية.'
              : 'Posts reposted to this profile will appear here separately from original posts.'
            : isOwner
            ? t('feed_moments.wall.empty_owner_desc')
            : t('feed_moments.wall.empty_visitor_desc')}
          {isOwner && repostMode !== 'reposts' && !showUploader && (
            <button
              type="button"
              onClick={() => setShowUploader(true)}
              className="mt-3 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-6 py-2 text-sm font-medium text-white transition hover:opacity-90"
            >
              {t('feed_moments.wall.create_post_cta')}
            </button>
          )}
        </FamoEmptyState>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              previewBlocked={
                mediaIndex !== null ||
                momentsViewer.open ||
                videoReelViewer.open ||
                Boolean(longVideoPost)
              }
              mediaActionHost={
                photoPosts[mediaIndex]?.id === post.id ? mediaActionHost : null
              }
              currentUserId={user?.id}
              onUpdate={() => fetchPosts(true)}
              onOpenMedia={(id, bridge, mediaType) => {
                const tapped = posts.find((item) => String(item.id) === String(id)) || post;
                if (mediaType === 'video' || tapped?.type === 'video') {
                  stopAllPostPlayback();
                  void recordMediaView(id);
                  if (isLongFormVideo(tapped)) {
                    setLongVideoPost(tapped);
                  } else {
                    setVideoReelViewer({ open: true, postId: id });
                  }
                  return;
                }
                playbackBridge.current = bridge;
                setMediaIndex(photoPosts.findIndex((item) => String(item.id) === String(id)));
              }}
            />
          ))}

          {/* Load More */}
          {hasMore && (
            <button
              type="button"
              onClick={() => fetchPosts(false)}
              disabled={loadingMore}
              className="w-full rounded-xl py-3 text-sm font-medium text-indigo-600 transition hover:bg-indigo-50 disabled:opacity-50"
            >
              {loadingMore ? (
                <Loader2 className="mx-auto h-5 w-5 animate-spin" />
              ) : (
                t('feed_moments.wall.load_more')
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
