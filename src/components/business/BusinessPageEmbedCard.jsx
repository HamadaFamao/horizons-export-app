import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, ExternalLink, Users } from 'lucide-react';
import { getBusinessPageDetail } from '@/lib/phase6Service';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';

const pageDetailCache = new Map();

export default function BusinessPageEmbedCard({ slugOrId, isDark = false }) {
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
      className={`mx-4 mb-3 rounded-2xl overflow-hidden border transition cursor-pointer ${
        isDark
          ? 'border-amber-400/25 bg-white/[0.04] hover:border-amber-400/50'
          : 'border-slate-200 bg-slate-50 hover:border-amber-400/60 hover:bg-amber-50/30'
      }`}
    >
      {page.cover_url ? (
        <div className="h-28 w-full overflow-hidden bg-slate-900 relative">
          <img src={page.cover_url} alt={page.name} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        </div>
      ) : null}

      <div className="p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 flex items-center justify-center border ${
              isDark ? 'border-white/15 bg-slate-900' : 'border-slate-200 bg-white'
            }`}
          >
            {page.logo_url ? (
              <img src={page.logo_url} alt={page.name} className="w-full h-full object-cover" />
            ) : (
              <Building2 className="w-6 h-6 text-amber-500" />
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`font-bold text-sm truncate ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                {page.name}
              </span>
              <VerifiedCheckBadge verified={page.is_verified} size="sm" tone={isDark ? 'dark' : 'light'} />
              <BusinessCategoryChip category={page.category} compact />
            </div>
            {(page.tagline || page.bio) && (
              <p className={`text-xs truncate ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {page.tagline || page.bio}
              </p>
            )}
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
          </div>
        </div>

        <span className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-amber-500 text-slate-950 px-3 py-1.5 text-xs font-black">
          {t('phase7.business_share.visit_page')}
          <ExternalLink className="w-3 h-3" />
        </span>
      </div>
    </div>
  );
}
