import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Play,
  Trash2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getPostSeriesContext, managePostSeries } from '@/lib/postsService';
import { cn } from '@/lib/utils';

function EpisodeTypeIcon({ type }) {
  if (type === 'video') return <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (type === 'photo' || type === 'image') {
    return <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

export default function PostSeriesBar({
  postId,
  seriesPreview = null,
  isOwner = false,
  tone = 'light',
  compact = false,
  alwaysLoad = false,
  onSelectPost = null,
  onSeriesUpdated = null,
  onPlayAllSeries = null,
  className = '',
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(activeLocale);

  const [seriesCtx, setSeriesCtx] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mutating, setMutating] = useState(false);

  const fetchContext = useCallback(async () => {
    if (!postId) return;
    setLoading(true);
    try {
      const res = await getPostSeriesContext(postId);
      if (res?.success && res.found && res.series) {
        setSeriesCtx(res.series);
      } else if (res?.success && !res.found) {
        setSeriesCtx(null);
      }
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    setSeriesCtx(null);
    setExpanded(false);
    if (!postId) return;
    if (alwaysLoad || (!compact && seriesPreview?.id)) {
      void fetchContext();
    }
  }, [postId, alwaysLoad, compact, seriesPreview?.id, fetchContext]);

  const activeSeries = seriesCtx || (seriesPreview?.id ? seriesPreview : null);
  if (!activeSeries) return null;

  const items = Array.isArray(seriesCtx?.items) ? seriesCtx.items : [];
  const position = Number(
    seriesCtx?.current_position ?? seriesPreview?.position ?? 1
  );
  const totalItems = Number(
    seriesCtx?.total_items ?? seriesPreview?.total_items ?? seriesPreview?.totalItems ?? (items.length || 1)
  );
  const prevPostId = seriesCtx?.prev_post_id || null;
  const nextPostId = seriesCtx?.next_post_id || null;
  const isDarkTone = tone === 'dark';

  const jumpToPost = (targetId) => {
    if (!targetId || String(targetId) === String(postId)) return;
    setSheetOpen(false);
    if (onSelectPost) {
      onSelectPost(targetId);
    } else {
      navigate(`/post/${targetId}`);
    }
  };

  const handleToggleExpand = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !seriesCtx && !loading) {
      void fetchContext();
    }
  };

  const handleOpenCompactSheet = (event) => {
    event?.stopPropagation();
    setSheetOpen(true);
    if (!seriesCtx && !loading) {
      void fetchContext();
    }
  };

  const handlePlayAllClick = (event) => {
    event?.stopPropagation();
    setSheetOpen(false);
    const firstId = items[0]?.post_id || postId;
    if (onPlayAllSeries) {
      onPlayAllSeries(firstId, items);
    } else if (firstId) {
      navigate(`/post/${firstId}?autoplaySeries=1`);
    }
  };

  const handleMove = async (index, delta) => {
    const targetIndex = index + delta;
    if (
      mutating ||
      !seriesCtx?.id ||
      targetIndex < 0 ||
      targetIndex >= items.length
    ) {
      return;
    }
    const nextItems = [...items];
    const [moved] = nextItems.splice(index, 1);
    nextItems.splice(targetIndex, 0, moved);
    const reorderedIds = nextItems.map((it) => Number(it.post_id));

    setMutating(true);
    try {
      const res = await managePostSeries('reorder', {
        series_id: seriesCtx.id,
        post_ids: reorderedIds,
      });
      if (res?.success) {
        await fetchContext();
        onSeriesUpdated?.();
      }
    } finally {
      setMutating(false);
    }
  };

  const handleRemoveFromSeries = async (targetPostId) => {
    if (mutating || !targetPostId) return;
    setMutating(true);
    try {
      const res = await managePostSeries('remove_post', {
        post_id: Number(targetPostId),
      });
      if (res?.success) {
        if (String(targetPostId) === String(postId)) {
          setSeriesCtx(null);
          setExpanded(false);
          setSheetOpen(false);
        } else {
          await fetchContext();
        }
        onSeriesUpdated?.();
      }
    } finally {
      setMutating(false);
    }
  };

  const renderEpisodesList = (listDark = false) => {
    if (loading && items.length === 0) {
      return (
        <div className="flex items-center justify-center gap-2 py-4 text-xs opacity-75">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{t('feed_moments.post_card.loading', { defaultValue: 'Loading…' })}</span>
        </div>
      );
    }
    if (items.length === 0) return null;

    return (
      <div className="space-y-1.5">
        {seriesCtx?.description && (
          <p
            className={cn(
              'px-1 pb-1 text-xs leading-relaxed',
              listDark ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
            )}
            dir="auto"
          >
            {seriesCtx.description}
          </p>
        )}
        {items.map((item, idx) => {
          const isCurrent = String(item.post_id) === String(postId);
          return (
            <div
              key={String(item.post_id)}
              className={cn(
                'flex items-center gap-2.5 rounded-xl border p-2 transition',
                isCurrent
                  ? listDark
                    ? 'border-indigo-400/60 bg-indigo-500/20 text-white'
                    : 'border-indigo-300 bg-indigo-100/80 text-indigo-950 dark:border-indigo-400/50 dark:bg-indigo-500/20 dark:text-white'
                  : listDark
                    ? 'border-white/10 bg-white/5 text-slate-100 hover:bg-white/10'
                    : 'border-slate-200/80 bg-white/85 text-slate-800 hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:bg-slate-800'
              )}
            >
              <button
                type="button"
                onClick={() => jumpToPost(item.post_id)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-start focus-visible:outline-none"
              >
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums',
                    isCurrent
                      ? 'bg-indigo-600 text-white'
                      : listDark
                        ? 'bg-white/15 text-white/90'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                  )}
                >
                  {item.position || idx + 1}
                </span>

                {item.thumbnail_url ? (
                  <img
                    src={item.thumbnail_url}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                      listDark ? 'bg-white/10 text-white/80' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    )}
                  >
                    <EpisodeTypeIcon type={item.type} />
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold" dir="auto">
                    {item.caption?.trim() ||
                      t('feed_moments.series.episode_fallback', {
                        position: item.position || idx + 1,
                        defaultValue: `Episode ${item.position || idx + 1}`,
                      })}
                  </p>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                      <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                      {t('feed_moments.series.current_badge', { defaultValue: 'Current' })}
                    </span>
                  )}
                </div>
              </button>

              {isOwner && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={mutating || idx === 0}
                    onClick={() => void handleMove(idx, -1)}
                    aria-label={t('feed_moments.series.move_up_aria', {
                      defaultValue: 'Move episode up',
                    })}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white/80 text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={mutating || idx === items.length - 1}
                    onClick={() => void handleMove(idx, 1)}
                    aria-label={t('feed_moments.series.move_down_aria', {
                      defaultValue: 'Move episode down',
                    })}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white/80 text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void handleRemoveFromSeries(item.post_id)}
                    aria-label={t('feed_moments.series.remove_aria', {
                      defaultValue: 'Remove from series',
                    })}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 disabled:opacity-35 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  if (compact) {
    return (
      <>
        <button
          type="button"
          onClick={handleOpenCompactSheet}
          className={cn(
            'pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-full border border-indigo-400/45 bg-indigo-950/75 px-2.5 py-1 text-[11px] font-semibold text-indigo-100 shadow-sm backdrop-blur-sm transition hover:bg-indigo-900/90',
            className
          )}
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-indigo-300" aria-hidden="true" />
          <span className="truncate" dir="auto">
            {t('feed_moments.series.part_of', {
              position,
              total: totalItems,
              defaultValue: `Part ${position} of ${totalItems}`,
            })}{' '}
            · {activeSeries.title}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
        </button>

        <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
          <DialogContent
            dir={isRtl ? 'rtl' : 'ltr'}
            className="z-[125] flex max-h-[80dvh] max-w-md flex-col gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <DialogHeader className="pe-6 text-start">
              <div className="flex items-center justify-between gap-2">
                <DialogTitle className="flex items-center gap-2 text-base font-bold min-w-0">
                  <Layers className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
                  <span className="truncate" dir="auto">
                    {activeSeries.title}
                  </span>
                </DialogTitle>
                {totalItems > 1 && (
                  <button
                    type="button"
                    data-testid="series-play-all-btn"
                    onClick={handlePlayAllClick}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-indigo-700"
                  >
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>{activeLocale.startsWith('ar') ? 'تشغيل القائمة كاملة' : 'Play All'}</span>
                  </button>
                )}
              </div>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                {t('feed_moments.series.part_of', {
                  position,
                  total: totalItems,
                  defaultValue: `Part ${position} of ${totalItems}`,
                })}
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {renderEpisodesList(false)}
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={cn(
        'border-y px-3.5 py-2.5 transition-colors',
        isDarkTone
          ? 'border-indigo-400/25 bg-indigo-950/45 text-slate-100'
          : 'border-indigo-200/80 bg-indigo-50/75 text-slate-900 dark:border-indigo-500/30 dark:bg-indigo-950/45 dark:text-slate-100',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggleExpand}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-2 text-start focus-visible:outline-none"
        >
          <span
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
              isDarkTone
                ? 'bg-indigo-500/25 text-indigo-200'
                : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200'
            )}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold" dir="auto">
              {t('feed_moments.series.part_of', {
                position,
                total: totalItems,
                defaultValue: `Part ${position} of ${totalItems}`,
              })}{' '}
              · {activeSeries.title}
            </p>
          </div>
          {expanded ? (
            <ChevronUp className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {totalItems > 1 && (
            <button
              type="button"
              data-testid="series-play-all-btn"
              onClick={handlePlayAllClick}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-indigo-600 px-2.5 text-[11px] font-bold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>{activeLocale.startsWith('ar') ? 'تشغيل القائمة' : 'Play All'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={!prevPostId}
            onClick={() => jumpToPost(prevPostId)}
            aria-label={t('feed_moments.series.prev_aria', {
              defaultValue: 'Previous episode',
            })}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition disabled:opacity-35',
              isDarkTone
                ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-indigo-200 dark:hover:bg-slate-700'
            )}
          >
            <ChevronLeft className={cn('h-3.5 w-3.5', isRtl && 'rotate-180')} aria-hidden="true" />
            <span className="hidden sm:inline">
              {t('feed_moments.series.prev_short', { defaultValue: 'Prev' })}
            </span>
          </button>

          <button
            type="button"
            disabled={!nextPostId}
            onClick={() => jumpToPost(nextPostId)}
            aria-label={t('feed_moments.series.next_aria', {
              defaultValue: 'Next episode',
            })}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition disabled:opacity-35',
              isDarkTone
                ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-indigo-200 dark:hover:bg-slate-700'
            )}
          >
            <span className="hidden sm:inline">
              {t('feed_moments.series.next_short', { defaultValue: 'Next' })}
            </span>
            <ChevronRight className={cn('h-3.5 w-3.5', isRtl && 'rotate-180')} aria-hidden="true" />
          </button>
        </div>
      </div>

      {expanded && <div className="mt-2.5">{renderEpisodesList(isDarkTone)}</div>}
    </div>
  );
}
