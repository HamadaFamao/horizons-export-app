import React from 'react';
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

export function VerifiedCheckBadge({ verified, size = 'sm', label, tone = 'dark' }) {
  const { i18n } = useTranslation();
  if (!verified) return null;
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const iconCls = size === 'lg' ? 'w-5 h-5' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const title = label || (isAr ? 'حساب موثّق رسمياً' : 'Officially Verified');
  const isLight = tone === 'light';

  return (
    <span
      title={title}
      aria-label={title}
      className={`inline-flex items-center gap-1 shrink-0 ${isLight ? 'text-sky-600' : 'text-sky-400'}`}
    >
      <BadgeCheck className={`${iconCls} ${isLight ? 'fill-sky-500/15 text-sky-600' : 'fill-sky-500/20 text-sky-400'}`} />
      {size === 'lg' && (
        <span className={`text-[11px] font-semibold ${isLight ? 'text-sky-700' : 'text-sky-300'}`}>
          {isAr ? 'موثّق رسمياً' : 'Verified'}
        </span>
      )}
    </span>
  );
}

export function BusinessCategoryChip({ category, compact = false, className = '' }) {
  const { i18n } = useTranslation();
  if (!category) return null;
  const meta = getBusinessCategoryMeta(category, i18n.resolvedLanguage || i18n.language || 'en');
  const Icon = CATEGORY_ICONS[meta.icon] || Store;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border bg-gradient-to-r px-2 py-0.5 font-medium ${meta.color} ${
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
      className={`inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200/90 backdrop-blur-sm ${className}`}
    >
      <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />
      <span>{text}</span>
    </span>
  );
}
