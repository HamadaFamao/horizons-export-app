import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, Clapperboard, Eye, Film, Heart, Megaphone, Play, Plus, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PostUploader from '@/components/PostUploader';
import MediaViewer from '@/components/MediaViewer';
import ReelsFeed from '@/components/posts/ReelsFeed';
import { formatCount, safeMediaUrl } from '@/lib/postsService';

export default function BusinessPageFeedSection({
  detail,
  detailPosts = [],
  isOwner = false,
  showPageComposer = false,
  setShowPageComposer,
  onPostCreated,
  isAr = false,
}) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || 'en';

  const [reelViewer, setReelViewer] = useState({
    open: false,
    postId: null,
    posts: [],
    momentsOnly: false,
  });
  const [mediaIndex, setMediaIndex] = useState(null);

  const { pageMoments, pageStandardPosts, pageVideos, photoItems, photoIndexById } = useMemo(() => {
    const moments = [];
    const standard = [];
    for (const post of detailPosts) {
      if (post?.content_kind === 'moment') moments.push(post);
      else standard.push(post);
    }
    const videos = standard.filter((p) => p.type === 'video' && safeMediaUrl(p.media_url || p.mediaUrl));
    const photos = standard.filter((p) => p.type === 'photo' && safeMediaUrl(p.media_url || p.mediaUrl));
    const idxMap = new Map();
    const mappedPhotos = photos.map((p, idx) => {
      idxMap.set(String(p.id), idx);
      return {
        url: safeMediaUrl(p.media_url || p.mediaUrl),
        type: 'photo',
        title: p.caption || detail?.name || '',
        poster: safeMediaUrl(p.thumbnail_url || p.thumbnailUrl) || undefined,
      };
    });
    return {
      pageMoments: moments,
      pageStandardPosts: standard,
      pageVideos: videos,
      photoItems: mappedPhotos,
      photoIndexById: idxMap,
    };
  }, [detailPosts, detail?.name]);

  const handleOpenPost = (post) => {
    if (!post) return;
    if (post.content_kind === 'moment') {
      setReelViewer({
        open: true,
        postId: post.id,
        posts: pageMoments.length ? pageMoments : [post],
        momentsOnly: true,
      });
      return;
    }
    if (post.type === 'video' && safeMediaUrl(post.media_url || post.mediaUrl)) {
      setReelViewer({
        open: true,
        postId: post.id,
        posts: pageVideos.length ? pageVideos : [post],
        momentsOnly: false,
      });
      return;
    }
    const photoIdx = photoIndexById.get(String(post.id));
    if (photoIdx !== undefined) {
      setMediaIndex(photoIdx);
      return;
    }
    navigate(`/post/${post.id}`);
  };

  return (
    <div className="space-y-4">
      <ReelsFeed
        open={reelViewer.open}
        initialPostId={reelViewer.postId}
        initialPosts={reelViewer.posts}
        momentsOnly={reelViewer.momentsOnly}
        disablePagination
        onClose={() => setReelViewer({ open: false, postId: null, posts: [], momentsOnly: false })}
      />

      <MediaViewer
        items={photoItems}
        index={mediaIndex}
        onIndexChange={setMediaIndex}
        onClose={() => setMediaIndex(null)}
      />

      {/* Section Header & Owner Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400" />
          {t('phase6.moments.page_posts_moments_heading', {
            defaultValue: isAr ? 'منشورات ولحظات الصفحة' : 'Page Posts & Moments',
          })}
        </h3>
        {isOwner && detail?.id && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => setShowPageComposer((v) => !v)}
              className="bg-amber-500 hover:bg-amber-600 text-black font-semibold text-xs"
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
              className="border-fuchsia-400/45 bg-fuchsia-500/20 text-xs font-semibold text-fuchsia-100 hover:bg-fuchsia-500/30 hover:text-white"
            >
              <Camera className="w-3.5 h-3.5 me-1" />
              {t('phase6.moments.create_moment_btn', { defaultValue: isAr ? 'إنشاء لحظة' : 'Create Moment' })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigate(`/ads?page=${detail.id}`)}
              title={t('phase6.moments.promote_page', { defaultValue: isAr ? 'ترويج محتوى الصفحة' : 'Promote Page Content' })}
              className="border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 hover:text-amber-100 text-xs px-2.5"
            >
              <Megaphone className="w-3.5 h-3.5" />
            </Button>
          </div>
        )}
      </div>

      {isOwner && showPageComposer && detail?.id && (
        <div className="rounded-2xl border border-white/15 bg-white p-3 text-slate-900">
          <PostUploader
            defaultBusinessPageId={detail.id}
            lockBusinessPage
            onPostCreated={onPostCreated}
          />
        </div>
      )}

      {/* Distinct 9:16 Page Moments Shelf */}
      {(pageMoments.length > 0 || isOwner) && (
        <section
          aria-label={t('phase6.moments.page_moments_shelf_aria', { defaultValue: 'Page Moments' })}
          className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-r from-fuchsia-950/35 via-[#101322] to-amber-950/25 p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-rose-500 text-white shadow">
                <Clapperboard className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                    {t('phase6.moments.page_moments_title', { defaultValue: isAr ? 'لحظات الصفحة' : 'Page Moments' })}
                  </h4>
                  {pageMoments.length > 0 && (
                    <span className="rounded-full bg-fuchsia-500/20 border border-fuchsia-400/30 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                      {pageMoments.length}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-white/60 truncate">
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
                className="shrink-0 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 py-1 text-[11px] font-semibold text-fuchsia-100 hover:bg-fuchsia-500/30 hover:text-white transition"
              >
                {t('phase6.moments.watch_all_moments', { defaultValue: isAr ? 'مشاهدة الكل' : 'Watch All' })}
              </button>
            )}
          </div>

          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 no-scrollbar">
            {isOwner && detail?.id && (
              <button
                type="button"
                onClick={() => navigate(`/create-moment?page=${detail.id}`)}
                className="group flex aspect-[9/16] w-[112px] sm:w-[128px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-fuchsia-400/45 bg-fuchsia-500/10 p-3 text-center transition hover:bg-fuchsia-500/20 hover:border-fuchsia-300"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-rose-500 text-white shadow group-hover:scale-105 transition">
                  <Plus className="h-5 w-5" />
                </span>
                <span className="text-[11px] font-bold text-fuchsia-100 leading-tight">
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
                  className="group relative aspect-[9/16] w-[112px] sm:w-[128px] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/15 bg-black text-start shadow-md hover:border-fuchsia-400/60 transition"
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

      {/* Standard Page Posts Grid */}
      {pageStandardPosts.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-white/55">
          {pageMoments.length > 0
            ? t('phase6.moments.no_standard_posts_only_moments', {
                defaultValue: isAr ? 'لا توجد منشورات عادية بعد — يمكنك تصفح لحظات الصفحة في الشريط أعلاه.' : 'No standard posts yet — explore Page Moments in the shelf above.',
              })
            : t('phase6.moments.no_page_posts', {
                defaultValue: isAr
                  ? 'لا توجد منشورات مرتبطة بهذه الصفحة بعد. يمكن للمالك اختيار اسم الصفحة أثناء النشر لتظهر هنا وفي الصفحة الرئيسية.'
                  : 'No posts published under this business page yet.',
              })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {pageStandardPosts.map((post) => {
            const thumb = safeMediaUrl(post.thumbnail_url || post.media_url);
            const mediaSrc = safeMediaUrl(post.media_url || post.mediaUrl);
            const isVideo = post.type === 'video' && Boolean(mediaSrc);
            return (
              <div
                key={post.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenPost(post)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenPost(post);
                  }
                }}
                className="cursor-pointer rounded-2xl overflow-hidden border border-white/10 bg-white/[0.04] hover:border-amber-400/40 transition flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                {thumb || mediaSrc ? (
                  <div className="relative aspect-[4/3] bg-black overflow-hidden group">
                    {isVideo && !post.thumbnail_url ? (
                      <video
                        src={mediaSrc}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition"
                      />
                    ) : (
                      <img
                        src={thumb || mediaSrc}
                        alt={post.caption || detail?.name || ''}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition"
                      />
                    )}
                    {isVideo && (
                      <>
                        <div className="pointer-events-none absolute inset-0 bg-black/20 group-hover:bg-black/10 transition" />
                        <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white border border-white/25 backdrop-blur-sm group-hover:scale-110 group-hover:bg-amber-500 transition">
                          <Play className="h-5 w-5 fill-current ms-0.5" />
                        </span>
                        <span className="pointer-events-none absolute top-2 end-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                          <Film className="h-3 w-3 text-amber-300" />
                          {post.duration_seconds ? `${Math.round(post.duration_seconds)}s` : 'Video'}
                        </span>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="aspect-[4/3] bg-gradient-to-br from-slate-800 to-slate-950 p-4 flex items-center justify-center text-xs text-white/75 text-center">
                    {post.caption}
                  </div>
                )}
                <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                  <p className="text-xs text-white/90 line-clamp-2">{post.caption || detail?.name}</p>
                  <div className="flex items-center justify-between text-[11px] text-white/50 pt-1">
                    <span>{post.like_count || 0} ❤️</span>
                    <span>{post.view_count || 0} 👁️</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
