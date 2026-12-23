import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Eye,
  Film,
  Layers,
  Loader2,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import LongVideoPlayerModal from '@/components/posts/LongVideoPlayerModal';
import FamoVideoWatermark from '@/components/posts/FamoVideoWatermark';
import { stopAllPostPlayback } from '@/components/posts/postPlayback';
import {
  getUserEpisodeAlbums,
  managePostSeries,
  resolvePostDisplayIdentity,
  safeMediaUrl,
} from '@/lib/postsService';
import { formatEpisodeDuration } from '@/lib/videoFormatHelpers';

export default function ProfileEpisodeAlbums({ userId, isOwner = false }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [albums, setAlbums] = useState([]);
  const [standaloneEpisodes, setStandaloneEpisodes] = useState([]);
  const [expandedAlbumIds, setExpandedAlbumIds] = useState({});

  const [playerState, setPlayerState] = useState({
    open: false,
    post: null,
    playlist: [],
    autoPlaySeriesOnOpen: false,
  });

  const [reorderingAlbumId, setReorderingAlbumId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const res = await getUserEpisodeAlbums(userId);
      if (res?.success) {
        const nextAlbums = Array.isArray(res.albums) ? res.albums : [];
        const nextStandalone = Array.isArray(res.standaloneEpisodes)
          ? res.standaloneEpisodes
          : [];
        setAlbums(nextAlbums);
        setStandaloneEpisodes(nextStandalone);
        if (nextAlbums.length > 0) {
          setExpandedAlbumIds((prev) =>
            Object.keys(prev).length > 0 ? prev : { [nextAlbums[0].id]: true }
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateAlbum = async (e) => {
    e.preventDefault();
    const title = String(newTitle || '').trim();
    if (title.length < 2 || creating) return;
    setCreating(true);
    try {
      const res = await managePostSeries('create', {
        title,
        description: String(newDesc || '').trim() || null,
        is_public: true,
      });
      if (!res?.success) {
        toast({
          title: isAr ? 'تعذر إنشاء الألبوم' : 'Could not create album',
          variant: 'destructive',
        });
        return;
      }
      toast({ title: isAr ? 'تم إنشاء ألبوم الحلقات بنجاح' : 'Episode album created' });
      setNewTitle('');
      setNewDesc('');
      setCreateOpen(false);
      await load();
    } finally {
      setCreating(false);
    }
  };

  const openEpisodePlayer = (episode, list, autoPlaySeriesOnOpen = false) => {
    stopAllPostPlayback();
    setPlayerState({
      open: true,
      post: episode,
      playlist: Array.isArray(list) ? list : [episode],
      autoPlaySeriesOnOpen,
    });
  };

  const handleReorderAlbumEpisode = async (album, index, delta) => {
    const epList = Array.isArray(album?.items) ? album.items : [];
    const targetIdx = index + delta;
    if (reorderingAlbumId || targetIdx < 0 || targetIdx >= epList.length) return;
    const nextList = [...epList];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);
    setAlbums((prev) =>
      prev.map((a) => (a.id === album.id ? { ...a, items: nextList } : a))
    );
    setReorderingAlbumId(album.id);
    try {
      const res = await managePostSeries('reorder', {
        series_id: album.id,
        post_ids: nextList.map((e) => Number(e.id)),
      });
      if (!res?.success) {
        toast({
          title: isAr ? 'تعذر إعادة ترتيب الحلقات' : 'Could not reorder episodes',
          variant: 'destructive',
        });
      }
      await load();
    } finally {
      setReorderingAlbumId(null);
    }
  };

  const handleRemoveAlbumEpisode = async (album, epId) => {
    if (reorderingAlbumId || !epId) return;
    setReorderingAlbumId(album.id);
    try {
      const res = await managePostSeries('remove_post', { post_id: Number(epId) });
      if (!res?.success) {
        toast({
          title: isAr ? 'تعذرت إزالة الحلقة من الألبوم' : 'Could not remove episode',
          variant: 'destructive',
        });
      } else {
        toast({ title: isAr ? 'تمت إزالة الحلقة من الألبوم' : 'Episode removed from album' });
      }
      await load();
    } finally {
      setReorderingAlbumId(null);
    }
  };

  if (loading && albums.length === 0 && standaloneEpisodes.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin me-2" />
        <span className="text-sm">{isAr ? 'جاري تحميل ألبومات الحلقات...' : 'Loading episode albums...'}</span>
      </div>
    );
  }

  return (
    <div data-testid="profile-episode-albums" dir={isAr ? 'rtl' : 'ltr'} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-amber-500" />
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            {isAr ? 'ألبومات الحلقات والفيديوهات الطويلة' : 'Episode Albums & Full Videos'}
          </h3>
        </div>

        {isOwner && (
          <Button
            type="button"
            size="sm"
            data-testid="create-episode-album-btn"
            onClick={() => setCreateOpen(true)}
            className="gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
          >
            <Plus className="h-4 w-4" />
            <span>{isAr ? 'إنشاء ألبوم حلقات جديد' : 'New Episode Album'}</span>
          </Button>
        )}
      </div>

      {/* Albums List */}
      {albums.length > 0 && (
        <div className="space-y-4">
          {albums.map((album) => {
            const epList = Array.isArray(album.items) ? album.items : [];
            const isExpanded = Boolean(expandedAlbumIds[album.id]);
            const cover = safeMediaUrl(album.cover_url);
            return (
              <div
                key={album.id}
                data-testid={`episode-album-card-${album.id}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 overflow-hidden shadow-sm"
              >
                <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="relative w-28 sm:w-32 aspect-video rounded-xl overflow-hidden bg-slate-900 shrink-0 border border-slate-200/70 dark:border-slate-700">
                      {cover ? (
                        <img src={cover} alt="" className="w-full h-full object-cover" loading="lazy" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white/40">
                          <Film className="w-6 h-6" />
                        </div>
                      )}
                      <span className="absolute bottom-1 end-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {epList.length} {isAr ? 'حلقات' : 'eps'}
                      </span>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <h4 dir="auto" className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                        {album.title}
                      </h4>
                      {album.description && (
                        <p dir="auto" className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {album.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {epList.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openEpisodePlayer(epList[0], epList, true)}
                        className="h-8 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-amber-500 dark:text-slate-950 text-xs font-bold gap-1"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>{isAr ? 'تشغيل الألبوم' : 'Play All'}</span>
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedAlbumIds((prev) => ({
                          ...prev,
                          [album.id]: !prev[album.id],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          <span>{isAr ? 'إخفاء الحلقات' : 'Hide'}</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          <span>{isAr ? 'عرض الحلقات' : 'Episodes'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-200/80 dark:border-slate-800 p-3 sm:p-4 bg-white/70 dark:bg-slate-950/50">
                    {epList.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-4">
                        {isAr
                          ? 'لم تُنشر حلقات داخل هذا الألبوم بعد. عند نشر فيديو عريض 16:9 اختر هذا الألبوم ليرتبط تلقائيًا.'
                          : 'No episodes added to this album yet.'}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {epList.map((ep, idx) => {
                          const epThumb = safeMediaUrl(ep.thumbnailUrl || ep.thumbnail_url);
                          const epVid = safeMediaUrl(ep.mediaUrl || ep.media_url);
                          const epDur = Number(ep.durationSeconds ?? ep.duration_seconds ?? 0);
                          const iden = resolvePostDisplayIdentity(ep);
                          const isReordering = reorderingAlbumId === album.id;
                          return (
                            <div
                              key={ep.id}
                              className="group flex flex-col rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400 transition shadow-xs"
                            >
                              <button
                                type="button"
                                onClick={() => openEpisodePlayer(ep, epList)}
                                className="flex-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                              >
                                <div className="relative aspect-video bg-black overflow-hidden">
                                  {epThumb ? (
                                    <img
                                      src={epThumb}
                                      alt=""
                                      className="w-full h-full object-cover group-hover:scale-105 transition"
                                      loading="lazy"
                                    />
                                  ) : epVid ? (
                                    <video
                                      src={epVid}
                                      muted
                                      playsInline
                                      preload="metadata"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : null}
                                  <FamoVideoWatermark
                                    handle={iden?.username || iden?.profileId || ''}
                                    compact
                                    className="absolute top-2 end-2"
                                  />
                                  <span className="absolute top-2 start-2 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                                    #{idx + 1}
                                  </span>
                                  {epDur > 0 && (
                                    <span className="absolute bottom-2 end-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                                      {formatEpisodeDuration(epDur)}
                                    </span>
                                  )}
                                </div>
                                <div className="p-2.5 space-y-1">
                                  <p dir="auto" className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                                    {ep.caption || `${isAr ? 'حلقة' : 'Episode'} ${idx + 1}`}
                                  </p>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1 tabular-nums">
                                    <Eye className="h-3 w-3" />
                                    <span>{Number(ep.viewsCount ?? ep.view_count ?? 0).toLocaleString()}</span>
                                  </div>
                                </div>
                              </button>

                              {isOwner && (
                                <div className="flex items-center justify-between gap-1 border-t border-slate-100 dark:border-slate-800 px-2 py-1.5 bg-slate-50/70 dark:bg-slate-900/80">
                                  <div className="flex items-center gap-1">
                                    {epList.length > 1 && (
                                      <>
                                        <button
                                          type="button"
                                          data-testid="album-episode-move-up"
                                          disabled={isReordering || idx === 0}
                                          onClick={() => void handleReorderAlbumEpisode(album, idx, -1)}
                                          aria-label={isAr ? 'تقديم الحلقة' : 'Move episode up'}
                                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                        >
                                          <ArrowUp className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          data-testid="album-episode-move-down"
                                          disabled={isReordering || idx === epList.length - 1}
                                          onClick={() => void handleReorderAlbumEpisode(album, idx, 1)}
                                          aria-label={isAr ? 'تأخير الحلقة' : 'Move episode down'}
                                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                        >
                                          <ArrowDown className="h-3.5 w-3.5" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isReordering}
                                    onClick={() => void handleRemoveAlbumEpisode(album, ep.id)}
                                    aria-label={isAr ? 'إزالة الحلقة من الألبوم' : 'Remove episode from album'}
                                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-35 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Standalone Long Episodes (Not in any album) */}
      {standaloneEpisodes.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Film className="h-4 w-4 text-amber-500" />
            <span>{isAr ? 'حلقات منفردة' : 'Standalone Episodes'}</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {standaloneEpisodes.map((ep) => {
              const epThumb = safeMediaUrl(ep.thumbnailUrl || ep.thumbnail_url);
              const epVid = safeMediaUrl(ep.mediaUrl || ep.media_url);
              const epDur = Number(ep.durationSeconds ?? ep.duration_seconds ?? 0);
              const iden = resolvePostDisplayIdentity(ep);
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => openEpisodePlayer(ep, standaloneEpisodes)}
                  className="group text-start rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400 transition shadow-xs"
                >
                  <div className="relative aspect-video bg-black overflow-hidden">
                    {epThumb ? (
                      <img
                        src={epThumb}
                        alt=""
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                        loading="lazy"
                      />
                    ) : epVid ? (
                      <video
                        src={epVid}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                    <FamoVideoWatermark
                      handle={iden?.username || iden?.profileId || ''}
                      compact
                      className="absolute top-2 end-2"
                    />
                    {epDur > 0 && (
                      <span className="absolute bottom-2 end-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {formatEpisodeDuration(epDur)}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 space-y-1">
                    <p dir="auto" className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                      {ep.caption || (isAr ? 'فيديو طويل' : 'Full Video')}
                    </p>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1 tabular-nums">
                      <Eye className="h-3 w-3" />
                      <span>{Number(ep.viewsCount ?? ep.view_count ?? 0).toLocaleString()}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty State */}
      {albums.length === 0 && standaloneEpisodes.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
          <Film className="h-8 w-8 text-amber-500/70 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
            {isAr ? 'لا توجد ألبومات حلقات أو فيديوهات طويلة بعد' : 'No episode albums or full videos yet'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isAr
              ? 'يمكنك إنشاء ألبوم حلقات من هنا أو اختيار وضع «حلقة عريضة 16:9» عند نشر فيديو لترتيب حلقاتك في سلاسل.'
              : 'Create an episode album or publish a 16:9 Episode video to organize your full episodes here.'}
          </p>
        </div>
      )}

      <LongVideoPlayerModal
        open={playerState.open}
        post={playerState.post}
        playlist={playerState.playlist}
        autoPlaySeriesOnOpen={playerState.autoPlaySeriesOnOpen}
        onClose={() => {
          stopAllPostPlayback();
          setPlayerState({ open: false, post: null, playlist: [], autoPlaySeriesOnOpen: false });
        }}
        onSelectPost={(nextPost) => setPlayerState((prev) => ({ ...prev, post: nextPost }))}
        isOwner={isOwner}
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent dir={isAr ? 'rtl' : 'ltr'} className="max-w-md">
          <DialogHeader>
            <DialogTitle>{isAr ? 'إنشاء ألبوم حلقات جديد' : 'Create Episode Album'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateAlbum} className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">
                {isAr ? 'اسم الألبوم / السلسلة *' : 'Album Title *'}
              </label>
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={isAr ? 'مثال: بودكاست فامو — الموسم الأول' : 'e.g. Season 1 Episodes'}
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold">
                {isAr ? 'وصف مختصر (اختياري)' : 'Description (optional)'}
              </label>
              <Input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder={isAr ? 'نبذة عن محتوى السلسلة...' : 'Brief description...'}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                disabled={creating || newTitle.trim().length < 2}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {creating ? (isAr ? 'جاري الإنشاء...' : 'Creating...') : (isAr ? 'إنشاء الألبوم' : 'Create')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
