import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, ExternalLink, Lock, Users } from 'lucide-react';
import { getBusinessPageDetail } from '@/lib/phase6Service';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';

const pageDetailCache = new Map();

export default function BusinessPageEmbedCard({
  slugOrId,
  accessToken = null,
  pageData = null,
  isDark,
  compact = false,
}) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');
  const resolvedSlugOrId = slugOrId || pageData?.slug || pageData?.id || '';
  const cacheKey = resolvedSlugOrId ? `${resolvedSlugOrId}::${accessToken || ''}` : '';
  const [page, setPage] = useState(() => pageData || (cacheKey ? pageDetailCache.get(cacheKey) || null : null));

  useEffect(() => {
    if (pageData) {
      setPage(pageData);
      return undefined;
    }
    if (!resolvedSlugOrId) return undefined;
    if (cacheKey && pageDetailCache.has(cacheKey)) {
      setPage(pageDetailCache.get(cacheKey));
      return undefined;
    }
    let active = true;
    getBusinessPageDetail(resolvedSlugOrId, accessToken || null)
      .then((res) => {
        if (!active || !res || res._privateBlocked) return;
        if (cacheKey) pageDetailCache.set(cacheKey, res);
        setPage(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pageData, resolvedSlugOrId, accessToken, cacheKey]);

  const activePage = pageData || page;
  if (!activePage || (!resolvedSlugOrId && !pageData)) return null;

  const badgeTone = isDark === true && !compact ? 'dark' : isDark === false ? 'light' : undefined;
  const effectiveToken =
    accessToken ||
    (activePage.is_unlisted ? activePage.access_token || activePage.private_access_token || null : null);
  const targetPath = `/business/${activePage.slug || activePage.id}${
    effectiveToken ? `?access=${encodeURIComponent(effectiveToken)}` : ''
  }`;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        navigate(targetPath);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          navigate(targetPath);
        }
      }}
      className={
        compact
          ? 'mt-2 block w-full max-w-[265px] rounded-xl overflow-hidden border border-slate-200 bg-white text-slate-900 shadow-sm hover:border-amber-400/70 dark:border-white/15 dark:bg-slate-900 dark:text-white transition cursor-pointer text-start'
          : `mx-4 mb-3 rounded-2xl overflow-hidden border transition cursor-pointer ${
              isDark === true
                ? 'border-amber-400/25 bg-white/[0.04] hover:border-amber-400/50'
                : isDark === false
                  ? 'border-slate-200 bg-slate-50 hover:border-amber-400/60 hover:bg-amber-50/30'
                  : 'border-slate-200 bg-slate-50 hover:border-amber-400/60 hover:bg-amber-50/30 dark:border-amber-400/25 dark:bg-white/[0.04] dark:hover:border-amber-400/50'
            }`
      }
    >
      {!compact && activePage.cover_url ? (
        <div className="relative h-24 w-full overflow-hidden bg-slate-900">
          <img src={activePage.cover_url} alt={activePage.name} className="w-full h-full object-cover" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
          {activePage.is_unlisted && (
            <span className="absolute top-2 end-2 inline-flex items-center gap-1 rounded-full bg-indigo-950/85 border border-indigo-400/40 px-2 py-0.5 text-[10px] font-bold text-indigo-100">
              <Lock className="w-2.5 h-2.5" />
              {isAr ? 'خاص بالرابط' : 'Private Link'}
            </span>
          )}
        </div>
      ) : (
        <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500" />
      )}
      <div className={compact ? 'p-2.5 flex items-center justify-between gap-2' : 'p-3.5 flex items-center justify-between gap-3'}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`${compact ? 'w-10 h-10 rounded-xl p-0.5' : 'w-14 h-14 rounded-xl p-1'} overflow-hidden shrink-0 flex items-center justify-center border ${
              isDark === true && !compact
                ? 'border-white/15 bg-slate-900'
                : 'border-slate-200 bg-white dark:border-white/15 dark:bg-slate-900'
            }`}
          >
            {activePage.logo_url ? (
              <img src={activePage.logo_url} alt={activePage.name} className="w-full h-full rounded-lg object-contain" />
            ) : (
              <Building2 className={compact ? 'w-4 h-4 text-amber-500' : 'w-6 h-6 text-amber-500'} />
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1 flex-wrap">
              <span
                className={`font-bold ${compact ? 'text-xs' : 'text-sm'} truncate ${
                  isDark === true && !compact
                    ? 'text-white'
                    : isDark === false
                      ? 'text-slate-900'
                      : 'text-slate-900 dark:text-white'
                }`}
              >
                {activePage.name}
              </span>
              <VerifiedCheckBadge verified={activePage.is_verified} size="sm" tone={badgeTone} />
              {!compact && <BusinessCategoryChip category={activePage.category} compact />}
              {compact && activePage.is_unlisted && (
                <Lock className="w-3 h-3 text-indigo-500 shrink-0" />
              )}
            </div>
            {(activePage.tagline || activePage.bio) && (
              <p
                className={`${compact ? 'text-[11px] line-clamp-1' : 'text-xs truncate'} ${
                  isDark === true && !compact
                    ? 'text-slate-300'
                    : isDark === false
                      ? 'text-slate-600'
                      : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {activePage.tagline || activePage.bio}
              </p>
            )}
            {!compact && (
              <div
                className={`text-[11px] flex items-center gap-1 ${
                  isDark === true
                    ? 'text-slate-400'
                    : isDark === false
                      ? 'text-slate-500'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Users className="w-3 h-3 text-amber-500" />
                <span>
                  {Number(activePage.followers_count || 0).toLocaleString(locale)} {t('phase7.business_share.followers_label')}
                </span>
              </div>
            )}
          </div>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1 rounded-xl border font-bold ${
            compact ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-xs'
          } ${
            isDark === true && !compact
              ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
              : 'border-amber-500/35 bg-amber-100 text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-200'
          }`}
        >
          <span>{t('phase7.business_share.visit_btn')}</span>
          <ExternalLink className="w-3 h-3" />
        </span>
      </div>
    </div>
  );
}
