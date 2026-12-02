import React, { useEffect, useState } from 'react';
import { Building2, Music2, ShieldAlert, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { listBusinessPages } from '@/lib/phase6Service';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';

/**
 * Lets owners and authorized moderators toggle between publishing as their personal account
 * or one of their active Business Pages. Automatically adapts to Light & Dark modes.
 */
export default function BusinessIdentitySelector({
  value,
  onChange,
  showCommercialNotice = true,
  compact = false,
  light = null,
  className = '',
}) {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setPages([]);
      return undefined;
    }
    setLoading(true);
    listBusinessPages({ ownerId: user.id, limit: 25 })
      .then((rows) => {
        if (!active) return;
        setPages((rows || []).filter((r) => r.is_active !== false));
      })
      .catch(() => {
        if (active) setPages([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  if (!user?.id || (!loading && pages.length === 0)) {
    return null;
  }

  const selectedPage = pages.find((p) => p.id === value) || null;
  const forceLight = light === true;
  const forceDark = light === false;

  const containerTone = forceLight
    ? 'border-slate-200 bg-slate-50/80'
    : forceDark
      ? 'border-white/10 bg-white/[0.04]'
      : 'border-slate-200 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.04]';

  const headingTone = forceLight
    ? 'text-slate-800'
    : forceDark
      ? 'text-white/85'
      : 'text-slate-800 dark:text-white/85';

  const iconTone = forceLight
    ? 'text-amber-600'
    : forceDark
      ? 'text-amber-400'
      : 'text-amber-600 dark:text-amber-400';

  return (
    <div className={`rounded-2xl border p-3 space-y-2 ${containerTone} ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-semibold flex items-center gap-1.5 ${headingTone}`}>
          <Building2 className={`w-3.5 h-3.5 ${iconTone}`} />
          {isAr ? 'هوية النشر' : 'Publish Identity'}
        </span>
        {selectedPage && (
          <div className="flex items-center gap-1.5">
            <BusinessCategoryChip category={selectedPage.category} compact />
            <VerifiedCheckBadge verified={selectedPage.is_verified} size="sm" />
          </div>
        )}
      </div>

      <div className={`flex flex-wrap gap-2 ${compact ? 'text-xs' : 'text-sm'}`}>
        <button
          type="button"
          onClick={() => onChange?.(null, null)}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium border transition ${
            !value
              ? forceLight
                ? 'border-fuchsia-400 bg-fuchsia-50 text-fuchsia-800'
                : forceDark
                  ? 'border-fuchsia-500/60 bg-fuchsia-500/20 text-white'
                  : 'border-fuchsia-400 bg-fuchsia-50 text-fuchsia-800 dark:border-fuchsia-500/60 dark:bg-fuchsia-500/20 dark:text-white'
              : forceLight
                ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                : forceDark
                  ? 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-white/70 dark:hover:bg-white/10'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>{isAr ? 'حسابي الشخصي' : 'Personal Account'}</span>
        </button>

        {pages.map((page) => {
          const isSelected = value === page.id;
          return (
            <button
              key={page.id}
              type="button"
              onClick={() => onChange?.(page.id, page)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium border transition ${
                isSelected
                  ? forceLight
                    ? 'border-amber-400 bg-amber-50 text-amber-900'
                    : forceDark
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                      : 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/70 dark:bg-amber-500/20 dark:text-amber-100'
                  : forceLight
                    ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    : forceDark
                      ? 'border-white/10 bg-white/5 text-white/75 hover:bg-white/10'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-white/75 dark:hover:bg-white/10'
              }`}
            >
              {page.logo_url ? (
                <img src={page.logo_url} alt={page.name} className="w-4 h-4 rounded-full object-cover" />
              ) : (
                <Building2 className={`w-3.5 h-3.5 ${iconTone}`} />
              )}
              <span className="max-w-[140px] truncate">{page.name}</span>
              <VerifiedCheckBadge verified={page.is_verified} size="sm" />
            </button>
          );
        })}
      </div>

      {showCommercialNotice && selectedPage && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 text-[11px] ${
            forceLight
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : forceDark
                ? 'border-amber-400/25 bg-amber-500/10 text-amber-100/90'
                : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-100/90'
          }`}
        >
          <Music2 className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${iconTone}`} />
          <span>
            {isAr
              ? 'النشر بصفة صفحة أعمال يقيّد الصوتيات تلقائياً بالمقاطع المرخصة للاستخدام التجاري فقط، مع إبقاء محتواك في التدفق العام للمستخدمين.'
              : 'Publishing as a Business Page restricts background music to commercially licensed tracks while keeping your content in the main public feed.'}
          </span>
        </div>
      )}

      {loading && (
        <div className="text-[11px] flex items-center gap-1.5 text-slate-500 dark:text-white/50">
          <ShieldAlert className="w-3 h-3" />
          <span>{isAr ? 'جارٍ تحميل صفحات الأعمال...' : 'Loading business pages...'}</span>
        </div>
      )}
    </div>
  );
}
