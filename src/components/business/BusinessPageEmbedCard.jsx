import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, ExternalLink, Users } from 'lucide-react';
import { getBusinessPageDetail } from '@/lib/phase6Service';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';

const pageDetailCache = new Map();

export default function BusinessPageEmbedCard({ slugOrId, isDark = false, compact = false }) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const [page, setPage] = useState(() => pageDetailCache.get(slugOrId) || null);

  useEffect(() => {
    if (!slugOrId) return undefined;
    if (pageDetailCache.has(slugOrId)) {
      setPage(pageDetailCache.get(slugOrId));
      return undefined;
    }
    let active = true;
    getBusinessPageDetail(slugOrId)
      .then((res) => {
        if (!active || !res) return;
        pageDetailCache.set(slugOrId, res);
        setPage(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [slugOrId]);

  if (!slugOrId || !page) return null;

  const visualBanner = page.cover_url || (compact ? page.logo_url : null);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/business/${page.slug || page.id}`);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          navigate(`/business/${page.slug || page.id}`);
        }
      }}
      className={
        compact
          ? 'mt-2 block w-full max-w-[265px] rounded-xl overflow-hidden border border-slate-200 bg-white text-slate-900 shadow-sm hover:border-amber-400/70 transition cursor-pointer text-start'
          : `mx-4 mb-3 rounded-2xl overflow-hidden border transition cursor-pointer ${
              isDark
                ? 'border-amber-400/25 bg-white/[0.04] hover:border-amber-400/50'
                : 'border-slate-200 bg-slate-50 hover:border-amber-400/60 hover:bg-amber-50/30'
            }`
      }
    >
      {visualBanner ? (
        <div className={`${compact ? 'h-24' : 'h-28'} w-full overflow-hidden bg-slate-900 relative`}>
          <img
            src={visualBanner}
            alt={page.name}
            className={
              page.cover_url
                ? 'w-full h-full object-cover'
                : 'w-full h-full object-cover blur-md scale-110 opacity-80'
            }
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        </div>
      ) : null}

      <div className={compact ? 'p-2.5 flex items-center justify-between gap-2' : 'p-3.5 flex items-center justify-between gap-3'}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`${compact ? 'w-9 h-9 rounded-lg' : 'w-12 h-12 rounded-xl'} overflow-hidden shrink-0 flex items-center justify-center border ${
              isDark && !compact ? 'border-white/15 bg-slate-900' : 'border-slate-200 bg-white'
            }`}
          >
            {page.logo_url ? (
              <img src={page.logo_url} alt={page.name} className="w-full h-full object-cover" />
            ) : (
              <Building2 className={compact ? 'w-4 h-4 text-amber-500' : 'w-6 h-6 text-amber-500'} />
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1 flex-wrap">
              <span
                className={`font-bold ${compact ? 'text-xs' : 'text-sm'} truncate ${
                  isDark && !compact ? 'text-white' : 'text-slate-900'
                }`}
              >
                {page.name}
              </span>
              <VerifiedCheckBadge
                verified={page.is_verified}
                size="sm"
                tone={isDark && !compact ? 'dark' : 'light'}
              />
              {!compact && <BusinessCategoryChip category={page.category} compact />}
            </div>
            {(page.tagline || page.bio) && (
              <p
                className={`${compact ? 'text-[11px] line-clamp-1' : 'text-xs truncate'} ${
                  isDark && !compact ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {page.tagline || page.bio}
              </p>
            )}
            {!compact && (
              <div
                className={`text-[11px] flex items-center gap-1 ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                <Users className="w-3 h-3 text-amber-500" />
                <span>
                  {Number(page.followers_count || 0).toLocaleString(locale)}{' '}
                  {t('phase7.business_share.followers_unit')}
                </span>
              </div>
            )}
          </div>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1 rounded-xl bg-amber-500 text-slate-950 font-black ${
            compact ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-xs'
          }`}
        >
          {t('phase7.business_share.visit_page')}
          <ExternalLink className="w-3 h-3" />
        </span>
      </div>
    </div>
  );
}
