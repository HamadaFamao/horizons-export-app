import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, Clapperboard, Eye, Film, Heart, Image, Pin, PinOff, Play, Plus, Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useIsDarkMode from '@/hooks/useIsDarkMode';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { toggleBusinessPagePinPost } from '@/lib/phase6Service';
import PostCard from '@/components/PostCard';
import PostUploader from '@/components/PostUploader';
import MediaViewer from '@/components/MediaViewer';
import ReelsFeed from '@/components/posts/ReelsFeed';
import { formatCount, safeMediaUrl } from '@/lib/postsService';
import { DEFAULT_BUSINESS_LOGO_URL } from '@/lib/avatarPolicy';

export default function BusinessPageFeedSection({
  detail,
  detailPosts = [],
  canPublish = false,
  mediaOnly = false,
  showPageComposer = false,
  setShowPageComposer,
  onPostCreated,
  isAr = false,
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isDark = useIsDarkMode();
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || 'en';

  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'photo' | 'video' | 'moment'
  const [reelViewer, setReelViewer] = useState({
    open: false,
    postId: null,
    posts: [],
    momentsOnly: false,
  });
  const [mediaIndex, setMediaIndex] = useState(null);
  const [mediaActionHost, setMediaActionHost] = useState(null);
  const playbackBridge = useRef(null);

  const { pageMoments, pageStandardPosts, pageVideos, pageReelClips, mediaPosts, photoItems, allMediaOnly } = useMemo(() => {
    const moments = [];
    const standard = [];
    const reelClips = [];
    for (const post of detailPosts) {
      const hasMedia = Boolean(safeMediaUrl(post?.media_url || post?.mediaUrl));
      if (post?.type === 'video' && hasMedia) {
        reelClips.push(post);
      }
      if (post?.content_kind === 'moment') moments.push(post);
      else standard.push(post);
    }
    const videos = standard.filter((p) => p.type === 'video' && safeMediaUrl(p.media_url || p.mediaUrl));
    const photos = standard.filter((p) => p.type === 'photo' && safeMediaUrl(p.media_url || p.mediaUrl));
    const mappedPhotos = photos.map((p) => ({
      url: safeMediaUrl(p.media_url || p.mediaUrl),
      type: 'photo',
      title: p.caption || detail?.name || '',
      poster: safeMediaUrl(p.thumbnail_url || p.thumbnailUrl) || undefined,
      creator: {
        id: p.user_id,
        name: detail?.name || p.business_page?.name || p.user_name,
        avatar_url: detail?.logo_url || p.business_page?.logo_url || DEFAULT_BUSINESS_LOGO_URL,
        profile_id: p.user_profile_id,
        business_page: p.business_page || detail || null,
      },
    }));
    const visualPosts = detailPosts.filter(
      (p) => (p.type === 'photo' || p.type === 'video') && safeMediaUrl(p.media_url || p.mediaUrl)
    );
    return {
      pageMoments: moments,
      pageStandardPosts: standard,
      pageVideos: videos,
      pageReelClips: reelClips,
      mediaPosts: photos,
      photoItems: mappedPhotos,
      allMediaOnly: visualPosts,
    };
  }, [detailPosts, detail]);

  const handleOpenPost = (post, bridge = null) => {
    if (!post) return;
    if (post.content_kind === 'moment' || (post.type === 'video' && safeMediaUrl(post.media_url || post.mediaUrl))) {
      setReelViewer({
        open: true,
        postId: post.id,
        posts: pageReelClips.length ? pageReelClips : [post],
        momentsOnly: false,
      });
      return;
    }
    const photoIdx = mediaPosts.findIndex((item) => String(item.id) === String(post.id));
    if (photoIdx >= 0) {
      playbackBridge.current = bridge;
      setMediaIndex(photoIdx);
      return;
    }
    navigate(`/post/${post.id}`);
  };

  const filteredGallery = useMemo(() => {
    if (!mediaOnly) return [];
    if (mediaFilter === 'photo') return allMediaOnly.filter((p) => p.type === 'photo');
    if (mediaFilter === 'video') return allMediaOnly.filter((p) => p.type === 'video' && p.content_kind !== 'moment');
    if (mediaFilter === 'moment') return pageMoments;
    return allMediaOnly;
  }, [mediaOnly, mediaFilter, allMediaOnly, pageMoments]);

  if (mediaOnly) {
    return (
      <div className="space-y-3">
        <ReelsFeed
          open={reelViewer.open}
          initialPostId={reelViewer.postId}
          initialPosts={reelViewer.posts}
          momentsOnly={reelViewer.momentsOnly}
          disablePagination
          onClose={() => {
            setReelViewer({ open: false, postId: null, posts: [], momentsOnly: false });
            onPostCreated?.();
          }}
        />
        <MediaViewer
          onActionHost={setMediaActionHost}
          playbackBridge={playbackBridge.current}
          items={photoItems}
          index={mediaIndex}
          onIndexChange={setMediaIndex}
          onClose={() => setMediaIndex(null)}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: isAr ? 'الكل' : 'All', icon: Sparkles },
              { id: 'photo', label: isAr ? 'الصور' : 'Photos', icon: Image },
              { id: 'video', label: isAr ? 'الفيديو' : 'Videos', icon: Film },
              { id: 'moment', label: isAr ? 'اللحظات' : 'Moments', icon: Clapperboard },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMediaFilter(id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  mediaFilter === id
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white/75 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {pageReelClips.length > 1 && (
            <button
              type="button"
              onClick={() => handleOpenPost(pageReelClips[0])}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 to-rose-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:opacity-95 transition"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>
                {isAr
                  ? `تصفح كل المقاطع بالسحب (${pageReelClips.length})`
                  : `Swipe All Clips (${pageReelClips.length})`}
              </span>
            </button>
          )}
        </div>

        {filteredGallery.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/55">
            {isAr ? 'لا توجد صور أو مقاطع فيديو في هذا القسم بعد.' : 'No media items in this section yet.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filteredGallery.map((item) => {
              const thumb = safeMediaUrl(item.thumbnail_url || item.thumbnailUrl) || safeMediaUrl(item.media_url || item.mediaUrl);
              const isVideo = item.type === 'video';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenPost(item)}
                  className="group relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-start shadow-xs dark:border-white/10"
                >
                  {isVideo && !safeMediaUrl(item.thumbnail_url || item.thumbnailUrl) ? (
                    <video
                      src={safeMediaUrl(item.media_url || item.mediaUrl)}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    thumb && <img src={thumb} alt={item.caption || detail?.name || ''} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                  {isVideo && (
                    <span className="pointer-events-none absolute top-2 end-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                      <Play className="h-3.5 w-3.5 fill-current ms-0.5" />
                    </span>
                  )}
                  <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between text-[10px] font-semibold text-white">
                    <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" /> {formatCount(item.view_count || 0, lang)}</span>
                    <span className="inline-flex items-center gap-1"><Heart className="h-3 w-3 text-rose-400" /> {formatCount(item.like_count || 0, lang)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ReelsFeed
        open={reelViewer.open}
        initialPostId={reelViewer.postId}
        initialPosts={reelViewer.posts}
        momentsOnly={reelViewer.momentsOnly}
        disablePagination
        onClose={() => {
          setReelViewer({ open: false, postId: null, posts: [], momentsOnly: false });
          onPostCreated?.();
        }}
      />

      <MediaViewer
        onActionHost={setMediaActionHost}
        playbackBridge={playbackBridge.current}
        items={photoItems}
        index={mediaIndex}
        onIndexChange={setMediaIndex}
        onClose={() => setMediaIndex(null)}
      />

      {/* Section Header & Authorized Publisher Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          {t('phase6.moments.page_posts_moments_heading', {
            defaultValue: isAr ? 'منشورات ولحظات الصفحة' : 'Page Posts & Moments',
          })}
        </h3>
        {canPublish && detail?.id && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => setShowPageComposer((v) => !v)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs"
            >
              <Plus className="w-3.5 h-3.5 me-1" />
              {showPageComposer
                ? t('phase6.moments.close_composer', { defaultValue: isAr ? 'إغلاق المحرر' : 'Close Composer' })
                : t('phase6.moments.create_post', { defaultValue: isAr ? 'إنشاء منشور' : 'Create Post' })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigate(`/create-moment?page=${detail.id}`)}
              className="border-fuchsia-300 bg-fuchsia-50 text-xs font-semibold text-fuchsia-800 hover:bg-fuchsia-100 dark:border-fuchsia-400/45 dark:bg-fuchsia-500/20 dark:text-fuchsia-100 dark:hover:bg-fuchsia-500/30 dark:hover:text-white"
            >
              <Camera className="w-3.5 h-3.5 me-1" />
              {t('phase6.moments.create_moment_btn', { defaultValue: isAr ? 'إنشاء لحظة' : 'Create Moment' })}
            </Button>
          </div>
        )}
      </div>

      {canPublish && showPageComposer && detail?.id && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xs dark:border-white/15 dark:bg-[#111420] dark:text-white">
          <PostUploader
            defaultBusinessPageId={detail.id}
            lockBusinessPage
            onPostCreated={onPostCreated}
          />
        </div>
      )}

      {/* Distinct 9:16 Page Moments Shelf */}
      {(pageMoments.length > 0 || canPublish) && (
        <section
          aria-label={t('phase6.moments.page_moments_shelf_aria', { defaultValue: 'Page Moments' })}
          className="rounded-2xl border border-fuchsia-200 bg-gradient-to-r from-fuchsia-50/80 via-white to-amber-50/70 p-3.5 space-y-3 shadow-xs dark:border-fuchsia-500/30 dark:from-fuchsia-950/35 dark:via-[#101322] dark:to-amber-950/25"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-rose-500 text-white shadow">
                <Clapperboard className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    {t('phase6.moments.page_moments_title', { defaultValue: isAr ? 'لحظات الصفحة' : 'Page Moments' })}
                  </h4>
                  {pageMoments.length > 0 && (
                    <span className="rounded-full bg-fuchsia-100 border border-fuchsia-200 px-2 py-0.5 text-[10px] font-bold text-fuchsia-800 dark:bg-fuchsia-500/20 dark:border-fuchsia-400/30 dark:text-fuchsia-200">
                      {pageMoments.length}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-white/60 truncate">
                  {t('phase6.moments.page_moments_subtitle', {
                    defaultValue: isAr ? 'مقاطع قصيرة سريعة من الصفحة — اضغط للمشاهدة بملء الشاشة' : 'Short 9:16 Moments from this page — tap to watch fullscreen',
                  })}
                </p>
              </div>
            </div>

            {pageMoments.length > 0 && (
              <button
                type="button"
                onClick={() => handleOpenPost(pageMoments[0])}
                className="shrink-0 rounded-full border border-fuchsia-300 bg-white px-3 py-1 text-[11px] font-semibold text-fuchsia-700 hover:bg-fuchsia-50 dark:border-fuchsia-400/40 dark:bg-fuchsia-500/20 dark:text-fuchsia-100 dark:hover:bg-fuchsia-500/30 dark:hover:text-white transition"
              >
                {t('phase6.moments.watch_all_moments', { defaultValue: isAr ? 'مشاهدة الكل' : 'Watch All' })}
              </button>
            )}
          </div>

          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {canPublish && detail?.id && (
              <button
                type="button"
                onClick={() => navigate(`/create-moment?page=${detail.id}`)}
                className="group flex aspect-[9/16] w-[112px] sm:w-[128px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-fuchsia-300 bg-fuchsia-50/70 p-3 text-center transition hover:bg-fuchsia-100/70 hover:border-fuchsia-400 dark:border-fuchsia-400/45 dark:bg-fuchsia-500/10 dark:hover:bg-fuchsia-500/20 dark:hover:border-fuchsia-300"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-rose-500 text-white shadow group-hover:scale-105 transition">
                  <Plus className="h-5 w-5" />
                </span>
                <span className="text-[11px] font-bold text-fuchsia-900 dark:text-fuchsia-100 leading-tight">
                  {t('phase6.moments.add_moment_card', { defaultValue: isAr ? 'إضافة لحظة' : 'Add Moment' })}
                </span>
              </button>
            )}

            {pageMoments.map((moment) => {
              const videoSrc = safeMediaUrl(moment.media_url || moment.mediaUrl);
              const posterSrc = safeMediaUrl(moment.thumbnail_url || moment.thumbnailUrl);
              return (
                <button
                  key={moment.id}
                  type="button"
                  onClick={() => handleOpenPost(moment)}
                  className="group relative aspect-[9/16] w-[112px] sm:w-[128px] shrink-0 snap-start overflow-hidden rounded-2xl border border-slate-200 bg-black text-start shadow-md hover:border-fuchsia-400/60 dark:border-white/15 transition"
                >
                  {videoSrc ? (
                    <video
                      src={videoSrc}
                      poster={posterSrc || undefined}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    posterSrc && (
                      <img src={posterSrc} alt={moment.caption || detail?.name || ''} className="h-full w-full object-cover" />
                    )
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/35" />

                  <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between text-[10px] font-semibold text-white/90">
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 backdrop-blur-sm">
                      <Eye className="h-3 w-3 text-fuchsia-300" />
                      {formatCount(moment.view_count || 0, lang)}
                    </span>
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-fuchsia-500/80 text-white">
                      <Film className="h-2.5 w-2.5" />
                    </span>
                  </div>

                  <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm group-hover:bg-fuchsia-500/90 group-hover:scale-110 transition">
                    <Play className="h-4 w-4 fill-current ms-0.5" />
                  </span>

                  <div className="pointer-events-none absolute inset-x-2 bottom-2 space-y-0.5">
                    {moment.caption && (
                      <p dir="auto" className="line-clamp-2 text-[10px] font-medium leading-tight text-white/95 drop-shadow">
                        {moment.caption}
                      </p>
                    )}
                    <div className="flex items-center gap-1 text-[10px] text-rose-200">
                      <Heart className="h-2.5 w-2.5 fill-rose-400 text-rose-400" />
                      <span>{formatCount(moment.like_count || 0, lang)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Standard Full-Width Business Page Posts Feed */}
      {pageStandardPosts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/55">
          {pageMoments.length > 0
            ? t('phase6.moments.no_standard_posts_only_moments', {
                defaultValue: isAr ? 'لا توجد منشورات عادية بعد — يمكنك تصفح لحظات الصفحة في الشريط أعلاه.' : 'No standard posts yet — explore Page Moments in the shelf above.',
              })
            : t('phase6.moments.no_page_posts', {
                defaultValue: isAr
                  ? 'لا توجد منشورات مرتبطة بهذه الصفحة بعد. يمكن للمالك والمشرفين النشر باسم الصفحة لتظهر هنا وفي الصفحة الرئيسية.'
                  : 'No posts published under this business page yet.',
              })}
        </div>
      ) : (
        <div className="space-y-4">
          {pageStandardPosts.map((post) => (
            <div key={post.id} className="space-y-1.5">
              {(post.is_pinned || canPublish) && (
                <div className="flex items-center justify-between gap-2 px-1">
                  {post.is_pinned ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      <Pin className="w-3 h-3" />
                      <span>{isAr ? 'منشور مثبّت أعلى المساحة' : 'Pinned in Space'}</span>
                    </span>
                  ) : (
                    <span />
                  )}
                  {canPublish && detail?.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await toggleBusinessPagePinPost(detail.id, post.id);
                          toast({
                            title: res?.is_pinned
                              ? isAr ? 'تم تثبيت المنشور أعلى المساحة' : 'Post pinned to top of Space'
                              : isAr ? 'تم إلغاء تثبيت المنشور' : 'Post unpinned',
                          });
                          onPostCreated?.();
                        } catch (err) {
                          toast({
                            title: isAr ? 'تعذر تغيير التثبيت' : 'Pin failed',
                            description: err?.message,
                            variant: 'destructive',
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-amber-400 hover:text-amber-700 dark:border-white/15 dark:bg-white/5 dark:text-white/70 dark:hover:text-amber-300 transition"
                    >
                      {post.is_pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                      <span>{post.is_pinned ? (isAr ? 'إلغاء التثبيت' : 'Unpin') : (isAr ? 'تثبيت' : 'Pin Post')}</span>
                    </button>
                  )}
                </div>
              )}
              <PostCard
                silentPreview
                post={post}
                variant={isDark ? 'dark' : 'light'}
                currentUserId={user?.id}
                mediaActionHost={mediaPosts[mediaIndex]?.id === post.id ? mediaActionHost : null}
                onUpdate={onPostCreated}
                onOpenMedia={(_id, bridge) => handleOpenPost(post, bridge)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
