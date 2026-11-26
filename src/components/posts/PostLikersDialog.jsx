import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Heart, Loader2, RefreshCw, Users } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatCount, getPostLikers } from '@/lib/postsService';
import LevelBadge from '@/components/LevelBadge';
import VipBadge from '@/components/VipBadge';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 40;

export default function PostLikersDialog({
  postId,
  open,
  onOpenChange,
  initialCount = 0,
  onBeforeNavigate,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(activeLocale);

  const [likers, setLikers] = useState([]);
  const [totalCount, setTotalCount] = useState(Number(initialCount) || 0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);

  const loadPage = useCallback(
    async ({ offset = 0, append = false } = {}) => {
      if (!postId) return;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(false);
      }

      try {
        const res = await getPostLikers(postId, PAGE_SIZE, offset);
        if (!res.success) {
          if (!append) setError(true);
          return;
        }
        const incoming = Array.isArray(res.likers) ? res.likers : [];
        setTotalCount((prev) =>
          Number.isFinite(Number(res.total_count))
            ? Number(res.total_count)
            : Math.max(prev, incoming.length)
        );
        setLikers((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((item) => String(item.user_id || item.profile_id)));
          return [
            ...prev,
            ...incoming.filter((item) => !seen.has(String(item.user_id || item.profile_id))),
          ];
        });
      } catch {
        if (!append) setError(true);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [postId]
  );

  useEffect(() => {
    if (!open || !postId) return;
    setTotalCount(Number(initialCount) || 0);
    setLikers([]);
    void loadPage({ offset: 0, append: false });
  }, [open, postId, initialCount, loadPage]);

  const handleNavigateUser = (liker) => {
    const target = liker?.profile_id || liker?.user_id;
    if (!target) return;
    onOpenChange?.(false);
    onBeforeNavigate?.();
    navigate(`/user/${target}`);
  };

  const hasMore = likers.length < totalCount;
  const displayTotal = Math.max(totalCount, likers.length, Number(initialCount) || 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isRtl ? 'rtl' : 'ltr'}
        className="z-[125] flex max-h-[82dvh] max-w-md flex-col gap-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <DialogHeader className="border-b border-slate-100 px-5 py-4 text-start dark:border-slate-800">
          <div className="flex items-center gap-2.5 pe-6">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
              <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <span>{t('feed_moments.likers.title', { defaultValue: 'Likes' })}</span>
                {displayTotal > 0 && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {formatCount(displayTotal, activeLocale)}
                  </span>
                )}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                {t('feed_moments.likers.subtitle', {
                  defaultValue: 'People who liked this post',
                })}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-[180px] flex-1 overflow-y-auto px-3 py-3">
          {loading && likers.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-500 dark:text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-rose-500" aria-hidden="true" />
              <p className="text-xs font-medium">
                {t('feed_moments.likers.loading', { defaultValue: 'Loading likes…' })}
              </p>
            </div>
          ) : error && likers.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t('feed_moments.likers.error', { defaultValue: 'Could not load likes.' })}
              </p>
              <button
                type="button"
                onClick={() => void loadPage({ offset: 0, append: false })}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('feed_moments.likers.retry', { defaultValue: 'Try again' })}</span>
              </button>
            </div>
          ) : likers.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-slate-500 dark:text-slate-400">
              <Users className="h-8 w-8 opacity-45" aria-hidden="true" />
              <p className="text-sm font-medium">
                {t('feed_moments.likers.empty', { defaultValue: 'No likes yet.' })}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {likers.map((liker) => {
                const name = liker.name || t('feed_moments.common.famo_member');
                const resolvedLevel =
                  liker.xp != null && Number(liker.xp) > 0
                    ? getLevelFromXp(liker.xp)?.currentLevel || 1
                    : Number(liker.level) > 0
                      ? Number(liker.level)
                      : 1;
                return (
                  <button
                    key={String(liker.user_id || liker.profile_id)}
                    type="button"
                    onClick={() => handleNavigateUser(liker)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition',
                      'hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-slate-800/80'
                    )}
                  >
                    <img
                      src={liker.avatar_url || '/default-avatar.svg'}
                      alt={name}
                      className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-slate-100 object-cover dark:border-slate-700 dark:bg-slate-800"
                      onError={(e) => {
                        if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                          e.currentTarget.src = '/default-avatar.svg';
                        }
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100"
                          dir="auto"
                        >
                          {name}
                        </span>
                        <VerifiedCheckBadge verified={Boolean(liker.verified)} size="sm" />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <LevelBadge level={resolvedLevel} size="xs" />
                        {liker.is_vip && <VipBadge tier={liker.vip_tier || 2} compact />}
                      </div>
                    </div>
                  </button>
                );
              })}

              {hasMore && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadPage({ offset: likers.length, append: true })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>{t('feed_moments.likers.load_more', { defaultValue: 'Load more' })}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
