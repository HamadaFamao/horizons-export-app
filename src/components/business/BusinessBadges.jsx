import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Briefcase,
  Building2,
  Clapperboard,
  Cpu,
  GraduationCap,
  Shirt,
  ShoppingBag,
  Sparkles,
  Store,
  Utensils,
  Wand2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getBusinessCategoryMeta } from '@/lib/phase6Service';

const CATEGORY_ICONS = {
  Utensils,
  ShoppingBag,
  Sparkles,
  Briefcase,
  Building2,
  Cpu,
  Shirt,
  Wand2,
  GraduationCap,
  Clapperboard,
  Store,
};

/**
 * Displays the official verification checkmark icon cleanly without permanent inline text.
 * Hovering, focusing, or tapping/clicking the badge reveals the "Officially Verified" tooltip.
 */
export function VerifiedCheckBadge({ verified, size = 'sm', label, tone, className = '' }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const title =
    label ||
    t('phase6.badges.officially_verified', {
      defaultValue: isAr ? 'حساب موثّق رسمياً' : 'Officially Verified',
    });

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  if (!verified) return null;

  const iconCls = size === 'lg' ? 'w-5 h-5' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const colorCls =
    tone === 'light'
      ? 'text-sky-600'
      : tone === 'dark'
        ? 'text-sky-400'
        : 'text-sky-600 dark:text-sky-400';
  const iconFillCls =
    tone === 'light'
      ? 'fill-sky-500/15 text-sky-600'
      : tone === 'dark'
        ? 'fill-sky-500/20 text-sky-400'
        : 'fill-sky-500/15 text-sky-600 dark:fill-sky-500/20 dark:text-sky-400';

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex items-center shrink-0 ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span
        role="button"
        tabIndex={0}
        title={title}
        aria-label={title}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            setOpen((v) => !v);
          }
        }}
        className={`inline-flex items-center justify-center rounded-full cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${colorCls}`}
      >
        <BadgeCheck className={`${iconCls} ${iconFillCls}`} />
      </span>

      {open && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full start-1/2 -translate-x-1/2 rtl:translate-x-1/2 mb-1.5 z-50 whitespace-nowrap rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg dark:border-white/20 dark:bg-slate-800"
        >
          {title}
        </span>
      )}
    </span>
  );
}

export function BusinessCategoryChip({ category, compact = false, tone = 'auto', className = '' }) {
  const { i18n } = useTranslation();
  if (!category) return null;
  const meta = getBusinessCategoryMeta(category, i18n.resolvedLanguage || i18n.language || 'en');
  const Icon = CATEGORY_ICONS[meta.icon] || Store;
  const toneCls =
    tone === 'dark'
      ? 'border-white/30 bg-black/60 text-white shadow-sm'
      : `bg-gradient-to-r ${meta.color}`;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold backdrop-blur-sm ${toneCls} ${
        compact ? 'text-[10px]' : 'text-[11px]'
      } ${className}`}
    >
      <Icon className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
      <span className="truncate">{meta.label}</span>
    </span>
  );
}

const KNOWN_DISCLOSURE_LABELS = {
  'عرض شريك': { ar: 'عرض شريك', en: 'Partner Spotlight' },
  'partner spotlight': { ar: 'عرض شريك', en: 'Partner Spotlight' },
  'partner offer': { ar: 'عرض شريك', en: 'Partner Offer' },
  'اختيار مميز': { ar: 'اختيار مميز', en: 'Featured Pick' },
  'featured pick': { ar: 'اختيار مميز', en: 'Featured Pick' },
  'ممول': { ar: 'ممول', en: 'Sponsored' },
  sponsored: { ar: 'ممول', en: 'Sponsored' },
};

export function PromotedDisclosureChip({ label, className = '' }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const raw = String(label || '').trim();
  const mapped = KNOWN_DISCLOSURE_LABELS[raw.toLowerCase()] || KNOWN_DISCLOSURE_LABELS[raw];
  const text = mapped ? (isAr ? mapped.ar : mapped.en) : raw || (isAr ? 'عرض شريك' : 'Partner Spotlight');

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-100/90 px-2 py-0.5 text-[10px] font-semibold text-amber-800 backdrop-blur-sm dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-200 ${className}`}
    >
      <Sparkles className="w-2.5 h-2.5 text-amber-600 dark:text-amber-300 shrink-0" />
      <span>{text}</span>
    </span>
  );
}
