import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Globe, ShieldCheck } from 'lucide-react';

export default function RegionalDirectorBadge({ badge, clickable = false, className = '' }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  if (!badge?.has_badge) return null;

  const isDirector = String(badge.role || '').toLowerCase() === 'director';
  const roleText = isDirector
    ? isAr
      ? 'مدير إقليمي'
      : 'Regional Director'
    : isAr
      ? 'إدارة إقليمية'
      : 'Regional Admin';
  const label = badge.division_name ? `${roleText} · ${badge.division_name}` : roleText;

  const pillClass = `inline-flex items-center gap-1.5 rounded-full border border-emerald-400/60 bg-gradient-to-r from-emerald-50 via-teal-50 to-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-900 shadow-xs dark:border-emerald-500/50 dark:from-emerald-950/60 dark:via-teal-950/50 dark:to-amber-950/40 dark:text-emerald-200 ${className}`;

  const inner = (
    <>
      {isDirector ? (
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
      ) : (
        <Globe className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
      )}
      <span className="truncate">{label}</span>
    </>
  );

  if (clickable) {
    return (
      <Link
        to="/partner/division"
        data-testid="regional-director-badge"
        className={`${pillClass} hover:brightness-95 transition`}
      >
        {inner}
      </Link>
    );
  }

  return (
    <span data-testid="regional-director-badge" className={pillClass}>
      {inner}
    </span>
  );
}
