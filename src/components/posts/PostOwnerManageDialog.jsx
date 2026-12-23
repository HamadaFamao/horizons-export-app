import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Check,
  FolderPlus,
  Globe,
  Layers,
  Loader2,
  Lock,
  Plus,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import {
  deleteMyPost,
  getPostSeriesContext,
  managePostSeries,
  updateMyPost,
} from '@/lib/postsService';
import { cn } from '@/lib/utils';

const VISIBILITY_OPTIONS = [
  { key: 'public', icon: Globe },
  { key: 'followers', icon: Users },
  { key: 'friends', icon: UserCheck },
  { key: 'private', icon: Lock },
];

export default function PostOwnerManageDialog({
  open,
  onOpenChange,
  post,
  initialTab = 'menu',
  onUpdated = null,
  onDeleted = null,
}) {
  const { i18n } = useTranslation();
  const { toast } = useToast();
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(activeLocale).startsWith('ar');
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa|he)\b/i.test(activeLocale);

  const [tab, setTab] = useState(initialTab || 'menu');
  const [busy, setBusy] = useState(false);

  // Album / series state
  const [albumsLoading, setAlbumsLoading] = useState(false);
  const [albums, setAlbums] = useState([]);
  const [currentSeries, setCurrentSeries] = useState(null);
  const [newAlbumTitle, setNewAlbumTitle] = useState('');

  const visibilityMeta = useCallback(
    (vis) => {
      switch (vis) {
        case 'followers':
          return {
            label: isAr ? 'المتابعون فقط' : 'Followers only',
            desc: isAr ? 'يظهر فقط لمتابعيك' : 'Only visible to your followers',
          };
        case 'friends':
          return {
            label: isAr ? 'الأصدقاء فقط' : 'Friends only',
            desc: isAr ? 'يظهر للأصدقاء المتبادلين فقط' : 'Only visible to mutual friends',
          };
        case 'private':
          return {
            label: isAr ? 'خاص (أنا فقط)' : 'Private (Only me)',
            desc: isAr ? 'لا يظهر إلا لك فقط' : 'Only you can see this video',
          };
        default:
          return {
            label: isAr ? 'عام للجميع' : 'Public',
            desc: isAr ? 'يظهر لكل زوار ومستخدمي فامو' : 'Visible to everyone on Famo',
          };
      }
    },
    [isAr]
  );

  const loadSeriesState = useCallback(async () => {
    if (!post?.id) return;
    setAlbumsLoading(true);
    try {
      const [mineRes, ctxRes] = await Promise.all([
        managePostSeries('list_mine'),
        getPostSeriesContext(post.id),
      ]);
      if (mineRes?.success && Array.isArray(mineRes.series)) {
        setAlbums(mineRes.series);
      }
      if (ctxRes?.success && ctxRes.found && ctxRes.series) {
        setCurrentSeries(ctxRes.series);
      } else if (ctxRes?.success) {
        setCurrentSeries(null);
      }
    } catch {
      /* ignore transient fetch failure */
    } finally {
      setAlbumsLoading(false);
    }
  }, [post?.id]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab || 'menu');
    setBusy(false);
    setNewAlbumTitle('');
    if (post?.series?.id) {
      setCurrentSeries(post.series);
    } else {
      setCurrentSeries(null);
    }
    if (post?.id) {
      void loadSeriesState();
    }
  }, [open, initialTab, post?.id, post?.series, loadSeriesState]);

  if (!post) return null;

  const currentVisibility = post.visibility || (post.is_public === false ? 'private' : 'public');
  const currentVisInfo = visibilityMeta(currentVisibility);
  const attachedSeries = currentSeries || post.series || null;

  const emitUpdated = (patch) => {
    const next = { ...post, ...patch };
    onUpdated?.(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('famo-post-updated', {
          detail: { postId: post.id, ...patch },
        })
      );
    }
  };

  const handleSelectVisibility = async (nextVis) => {
    if (busy || !post?.id) return;
    setBusy(true);
    try {
      const res = await updateMyPost(post.id, {
        caption: post.caption ?? '',
        visibility: nextVis,
      });
      if (!res?.success) {
        toast({
          variant: 'destructive',
          title: isAr ? 'تعذر تحديث الخصوصية' : 'Could not update privacy',
          description: res?.message || '',
        });
        return;
      }
      const meta = visibilityMeta(nextVis);
      emitUpdated({ visibility: nextVis, is_public: nextVis === 'public' });
      toast({
        title: isAr
          ? `تم تحديث الخصوصية إلى: ${meta.label}`
          : `Privacy updated to: ${meta.label}`,
      });
      onOpenChange?.(false);
    } finally {
      setBusy(false);
    }
  };

  const handleMoveToAlbum = async (album) => {
    if (busy || !post?.id || !album?.id) return;
    setBusy(true);
    try {
      const res = await managePostSeries('add_post', {
        series_id: album.id,
        post_id: Number(post.id),
      });
      if (!res?.success) {
        toast({
          variant: 'destructive',
          title: isAr ? 'تعذر نقل الفيديو إلى الألبوم' : 'Could not move video to album',
          description: res?.message || '',
        });
        return;
      }
      const seriesObj = res.series || {
        id: album.id,
        title: album.title,
        position: 1,
        total_items: Number(album.items_count || 0) + 1,
      };
      setCurrentSeries(seriesObj);
      emitUpdated({ series: seriesObj });
      await loadSeriesState();
      toast({
        title: isAr
          ? `تم نقل الفيديو إلى "${album.title}"`
          : `Moved video to "${album.title}"`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFromAlbum = async () => {
    if (busy || !post?.id) return;
    setBusy(true);
    try {
      const res = await managePostSeries('remove_post', {
        post_id: Number(post.id),
      });
      if (!res?.success) {
        toast({
          variant: 'destructive',
          title: isAr ? 'تعذرت الإزالة من الألبوم' : 'Could not remove from album',
          description: res?.message || '',
        });
        return;
      }
      setCurrentSeries(null);
      emitUpdated({ series: null });
      await loadSeriesState();
      toast({
        title: isAr ? 'تمت إزالة الفيديو من الألبوم' : 'Removed video from album',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAndMove = async (e) => {
    e.preventDefault();
    const title = String(newAlbumTitle || '').trim();
    if (title.length < 2 || busy || !post?.id) return;
    setBusy(true);
    try {
      const res = await managePostSeries('create', {
        title,
        is_public: true,
        post_id: Number(post.id),
      });
      if (!res?.success) {
        toast({
          variant: 'destructive',
          title: isAr ? 'تعذر إنشاء الألبوم' : 'Could not create album',
          description: res?.message || '',
        });
        return;
      }
      const ctxRes = await getPostSeriesContext(post.id);
      const nextSeries =
        ctxRes?.success && ctxRes.found && ctxRes.series
          ? ctxRes.series
          : res.series
            ? { id: res.series.id, title: res.series.title || title, position: 1, total_items: 1 }
            : null;
      setCurrentSeries(nextSeries);
      setNewAlbumTitle('');
      emitUpdated({ series: nextSeries });
      await loadSeriesState();
      toast({
        title: isAr
          ? `تم إنشاء الألبوم "${title}" ونقل الفيديو إليه`
          : `Created "${title}" and moved video`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (busy || !post?.id) return;
    setBusy(true);
    try {
      const res = await deleteMyPost(post.id);
      if (!res?.success) {
        toast({
          variant: 'destructive',
          title: isAr ? 'تعذر حذف الفيديو' : 'Could not delete video',
          description: res?.message || '',
        });
        return;
      }
      toast({
        title: isAr ? 'تم حذف الفيديو بنجاح' : 'Video deleted',
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('famo-post-deleted', {
            detail: { postId: post.id },
          })
        );
      }
      onDeleted?.(post.id);
      onOpenChange?.(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange?.(next)}>
      <DialogContent
        data-testid="post-owner-manage-dialog"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="z-[130] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <DialogHeader className="text-start">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            {tab !== 'menu' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setTab('menu')}
                aria-label={isAr ? 'رجوع' : 'Back'}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowLeft className={cn('h-4 w-4', isRtl && 'rotate-180')} />
              </button>
            )}
            <span>
              {tab === 'privacy'
                ? isAr
                  ? 'تعديل خصوصية الفيديو'
                  : 'Edit Video Privacy'
                : tab === 'album'
                  ? isAr
                    ? 'نقل إلى ألبوم / سلسلة'
                    : 'Move to Album / Series'
                  : tab === 'delete'
                    ? isAr
                      ? 'تأكيد حذف الفيديو'
                      : 'Confirm Video Deletion'
                    : isAr
                      ? 'إعدادات الناشر'
                      : 'Owner Settings'}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
            {tab === 'privacy'
              ? isAr
                ? 'اختر من يمكنه مشاهدة هذا الفيديو'
                : 'Choose who can view this video'
              : tab === 'album'
                ? isAr
                  ? 'أضف الفيديو أو انقله إلى ألبوم أو أنشئ ألبوماً جديداً'
                  : 'Move this video to an album or create a new one'
                : tab === 'delete'
                  ? isAr
                    ? 'لا يمكن التراجع عن هذا الإجراء بعد الحذف'
                    : 'This action cannot be undone after deletion'
                  : isAr
                    ? 'تحكم في خصوصية الفيديو أو الألبوم أو الحذف'
                    : 'Manage privacy, album placement, or deletion'}
          </DialogDescription>
        </DialogHeader>

        {tab === 'menu' && (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              data-testid="owner-manage-privacy-tab"
              onClick={() => setTab('privacy')}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-start transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  <Lock className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold">
                    {isAr ? 'تعديل الخصوصية' : 'Edit Privacy'}
                  </span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                    {currentVisInfo.label}
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                {currentVisInfo.label}
              </span>
            </button>

            <button
              type="button"
              data-testid="owner-manage-album-tab"
              onClick={() => setTab('album')}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-start transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                  <Layers className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold">
                    {isAr ? 'نقل إلى ألبوم / سلسلة' : 'Move to Album / Series'}
                  </span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                    {attachedSeries?.title
                      ? `${isAr ? 'حالياً في:' : 'Current:'} ${attachedSeries.title}`
                      : isAr
                        ? 'غير مضاف إلى أي ألبوم'
                        : 'Not in any album'}
                  </span>
                </span>
              </span>
              <FolderPlus className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </button>

            <button
              type="button"
              data-testid="owner-manage-delete-tab"
              onClick={() => setTab('delete')}
              className="flex w-full items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-3 text-start text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-500/25 dark:text-rose-200">
                <Trash2 className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold">
                  {isAr ? 'حذف الفيديو' : 'Delete Video'}
                </span>
                <span className="block text-xs opacity-80">
                  {isAr ? 'إزالة الفيديو من حسابك والمنصة' : 'Remove this video from your profile'}
                </span>
              </span>
            </button>
          </div>
        )}

        {tab === 'privacy' && (
          <div className="space-y-2 pt-1">
            {VISIBILITY_OPTIONS.map(({ key, icon: Icon }) => {
              const meta = visibilityMeta(key);
              const active = currentVisibility === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  data-testid={`owner-manage-visibility-${key}`}
                  onClick={() => void handleSelectVisibility(key)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-start transition disabled:opacity-60',
                    active
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-950 dark:border-indigo-400/60 dark:bg-indigo-500/20 dark:text-white'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">{meta.label}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{meta.desc}</p>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />}
                </button>
              );
            })}
          </div>
        )}

        {tab === 'album' && (
          <div className="space-y-3 pt-1">
            {attachedSeries?.id && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-100">
                <span className="truncate font-bold" dir="auto">
                  {isAr ? 'مضاف حالياً إلى:' : 'In album:'} {attachedSeries.title}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  data-testid="owner-manage-remove-album-btn"
                  onClick={() => void handleRemoveFromAlbum()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/80 px-2 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50 dark:bg-slate-900/70 dark:text-rose-300"
                >
                  <X className="h-3 w-3" />
                  <span>{isAr ? 'إزالة' : 'Remove'}</span>
                </button>
              </div>
            )}

            <div className="max-h-48 space-y-1.5 overflow-y-auto pe-1">
              {albumsLoading && albums.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-5 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{isAr ? 'جاري تحميل الألبومات...' : 'Loading albums...'}</span>
                </div>
              ) : albums.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 py-4 text-center text-xs text-slate-500 dark:border-slate-700">
                  {isAr
                    ? 'لا توجد ألبومات بعد. أنشئ ألبوماً جديداً بالأسفل.'
                    : 'No albums yet. Create one below.'}
                </p>
              ) : (
                albums.map((album) => {
                  const isCurrent =
                    attachedSeries?.id && String(attachedSeries.id) === String(album.id);
                  return (
                    <button
                      key={album.id}
                      type="button"
                      disabled={busy || isCurrent}
                      onClick={() => void handleMoveToAlbum(album)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-start transition disabled:opacity-70',
                        isCurrent
                          ? 'border-amber-400 bg-amber-50/90 dark:border-amber-400/60 dark:bg-amber-500/20'
                          : 'border-slate-200 bg-slate-50 hover:border-amber-300 hover:bg-amber-50/50 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800'
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold" dir="auto">
                          {album.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {Number(album.items_count || 0)} {isAr ? 'عناصر' : 'items'}
                        </p>
                      </div>
                      {isCurrent ? (
                        <Check className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                      ) : (
                        <span className="shrink-0 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                          {isAr ? 'نقل هنا' : 'Move here'}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleCreateAndMove}
              className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700"
            >
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? 'إنشاء ألبوم جديد ونقل الفيديو إليه' : 'Create new album & move video'}
              </label>
              <div className="flex items-center gap-2">
                <Input
                  value={newAlbumTitle}
                  onChange={(e) => setNewAlbumTitle(e.target.value)}
                  placeholder={isAr ? 'اسم الألبوم الجديد...' : 'New album title...'}
                  disabled={busy}
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={busy || newAlbumTitle.trim().length < 2}
                  className="h-9 shrink-0 gap-1 bg-amber-500 font-bold text-slate-950 hover:bg-amber-600"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>{isAr ? 'إنشاء' : 'Create'}</span>
                </Button>
              </div>
            </form>
          </div>
        )}

        {tab === 'delete' && (
          <div className="space-y-4 pt-2">
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs leading-relaxed text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
              {isAr
                ? 'هل أنت متأكد من رغبتك في حذف هذا الفيديو نهائياً من حسابك؟ لن يتمكن الزوار من مشاهدته بعد الآن.'
                : 'Are you sure you want to delete this video from your profile? Visitors will no longer be able to view it.'}
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setTab('menu')}
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="button"
                data-testid="owner-manage-confirm-delete-btn"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
                className="gap-1.5 bg-rose-600 font-bold text-white hover:bg-rose-700"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                <span>{isAr ? 'تأكيد الحذف' : 'Confirm Delete'}</span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
