import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Loader2, Search, Users } from 'lucide-react';
import { listBusinessPageFollowers } from '@/lib/phase6Service';
import { countryCodeToFlag } from '@/lib/businessGeoHelpers';
import { formatTimeAgo } from '@/lib/postsService';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';

const PAGE_SIZE = 40;

/**
 * Interactive followers directory modal for a Business Page.
 */
export default function BusinessPageFollowersModal({ open, onOpenChange, page }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isRtl = i18n.dir() === 'rtl';
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [followers, setFollowers] = useState([]);
  const [totalCount, setTotalCount] = useState(Number(page?.followers_count || 0));
  const [filteredCount, setFilteredCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!open) {
      setSearchInput('');
      setDebouncedSearch('');
    }
  }, [open]);

  const fetchFollowers = useCallback(
    async ({ offset = 0, append = false } = {}) => {
      if (!open || !page?.id) return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await listBusinessPageFollowers(page.id, {
          search: debouncedSearch,
          limit: PAGE_SIZE,
          offset,
        });
        setTotalCount(res.totalCount);
        setFilteredCount(res.filteredCount);
        setFollowers((prev) => {
          if (!append) return res.followers;
          const seen = new Set(prev.map((item) => String(item.user_id)));
          const extra = res.followers.filter((item) => !seen.has(String(item.user_id)));
          return [...prev, ...extra];
        });
      } catch (err) {
        toast({
          title: t('phase6.followers.load_failed', {
            defaultValue: isAr ? 'تعذر تحميل قائمة المتابعين' : 'Failed to load followers',
          }),
          description: err?.message,
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [open, page?.id, debouncedSearch, t, isAr]
  );

  useEffect(() => {
    if (!open) return;
    void fetchFollowers({ offset: 0, append: false });
  }, [open, debouncedSearch, fetchFollowers]);

  if (!page) return null;

  const hasMore = followers.length < filteredCount;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isRtl ? 'rtl' : 'ltr'}
        className="max-w-md w-[94vw] max-h-[85dvh] overflow-hidden flex flex-col bg-white border border-slate-200 text-slate-900 p-4 sm:p-5 dark:bg-[#0f111a] dark:border-white/15 dark:text-white"
      >
        <DialogHeader className="rtl:ps-8 ltr:pe-8 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300">
              <Users className="h-4 w-4" />
            </span>
            <span className="truncate">
              {t('phase6.followers.title', {
                name: page.name,
                defaultValue: isAr ? `متابعو ${page.name}` : `${page.name} Followers`,
              })}
            </span>
            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-700 dark:bg-white/10 dark:text-white/85 tabular-nums">
              {Number(totalCount || 0).toLocaleString(locale)}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 dark:text-white/60">
            {t('phase6.followers.subtitle', {
              defaultValue: isAr
                ? 'اضغط على أي متابع لزيارة ملفه الشخصي والتعرف على جمهور صفحتك.'
                : 'Tap any follower to view their profile.',
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="relative shrink-0 mt-1">
          <Search className="w-4 h-4 text-slate-400 dark:text-white/45 absolute top-1/2 -translate-y-1/2 start-3" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('phase6.followers.search_placeholder', {
              defaultValue: isAr ? 'ابحث باسم المتابع أو المعرّف...' : 'Search by name or ID...',
            })}
            className="ps-9 h-9 bg-slate-50 border-slate-200 text-slate-900 text-xs sm:text-sm dark:bg-white/5 dark:border-white/15 dark:text-white"
          />
        </div>

        <div className="mt-2 flex-1 min-h-0 max-h-[58dvh] overflow-y-auto divide-y divide-slate-100 dark:divide-white/5 rounded-2xl border border-slate-200/80 bg-slate-50/40 dark:border-white/10 dark:bg-white/[0.02]">
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
            </div>
          ) : followers.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-2 text-slate-500 dark:text-white/55">
              <Users className="h-9 w-9 mx-auto text-fuchsia-500/60" />
              <p className="text-xs font-bold text-slate-800 dark:text-white">
                {debouncedSearch
                  ? t('phase6.followers.no_results', {
                      defaultValue: isAr ? 'لا يوجد متابعون مطابقون لبحثك' : 'No matching followers found',
                    })
                  : t('phase6.followers.empty_title', {
                      defaultValue: isAr ? 'لا يوجد متابعون لهذه الصفحة بعد' : 'No followers yet',
                    })}
              </p>
              {!debouncedSearch && (
                <p className="text-[11px]">
                  {t('phase6.followers.empty_hint', {
                    defaultValue: isAr
                      ? 'شارك رابط صفحتك ومنشوراتك ليبدأ المستخدمون بمتابعتها والظهور هنا.'
                      : 'Share your page and posts so followers appear here.',
                  })}
                </p>
              )}
            </div>
          ) : (
            followers.map((item) => {
              const targetPath = item.profile_id ? `/user/${item.profile_id}` : `/user/${item.user_id}`;
              return (
                <button
                  key={item.user_id}
                  type="button"
                  onClick={() => {
                    onOpenChange?.(false);
                    navigate(targetPath);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-start hover:bg-amber-50/70 dark:hover:bg-white/[0.05] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.avatar_url || '/default-avatar.svg'}
                      alt={item.name || ''}
                      className="h-10 w-10 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0 bg-white dark:bg-slate-800"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="truncate text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          {item.name || t('feed_moments.common.famo_member')}
                        </span>
                        {item.verified && (
                          <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-500" aria-hidden="true" />
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-white/55">
                        {item.profile_id && <span dir="ltr">@{item.profile_id}</span>}
                        {item.country_code && (
                          <span className="inline-flex items-center gap-1">
                            <span>{countryCodeToFlag(item.country_code)}</span>
                            <span>{item.country_code}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {item.followed_at && (
                    <span className="shrink-0 text-[10px] font-medium text-slate-400 dark:text-white/45">
                      {formatTimeAgo(item.followed_at, locale)}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {hasMore && !loading && (
          <div className="pt-2 shrink-0 flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loadingMore}
              onClick={() => void fetchFollowers({ offset: followers.length, append: true })}
              className="w-full border-slate-300 bg-white text-slate-800 hover:bg-slate-100 text-xs font-semibold dark:border-white/20 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
            >
              {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" /> : null}
              {t('phase6.followers.load_more', { defaultValue: isAr ? 'تحميل المزيد' : 'Load More' })}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
