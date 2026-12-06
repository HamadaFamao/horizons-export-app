import React, { useEffect, useId, useRef, useState } from 'react';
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
import { getBusinessCategoryMeta, getCreatorSalesTier } from '@/lib/phase6Service';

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

/**
 * Custom luxury metallic SVG crest for each Creator Sales Tier:
 * - rising (< $1,000, 20% fee): Faceted Emerald & Champagne Gold hexagonal shield with gleaming 4-point star prism
 * - pro ($1,000–$2,000, 15% fee): Royal Sapphire & Platinum cut-diamond octagonal crest with light facets
 * - elite (>= $2,000, 10% fee): 24K Royal Gold & Obsidian crowned laurel emblem with center diamond gem
 */
export function CreatorTierEmblem({ tierId = 'rising', size = 18, className = '' }) {
  const uid = useId().replace(/:/g, '');

  if (tierId === 'elite') {
    const goldId = `famo-elite-gold-${uid}`;
    const darkId = `famo-elite-core-${uid}`;
    const gemId = `famo-elite-gem-${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`shrink-0 drop-shadow-[0_1px_3px_rgba(245,158,11,0.45)] ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={goldId} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF3B0" />
            <stop offset="35%" stopColor="#F59E0B" />
            <stop offset="70%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#FDE68A" />
          </linearGradient>
          <radialGradient id={darkId} cx="50%" cy="38%" r="60%">
            <stop offset="0%" stopColor="#292014" />
            <stop offset="100%" stopColor="#0C0A09" />
          </radialGradient>
          <linearGradient id={gemId} x1="12" y1="10" x2="20" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="50%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        {/* Scalloped Sovereign Outer Medallion */}
        <path
          d="M16 2L19.5 4.4L23.7 4.2L25.4 8.1L29 10.3L28.2 14.5L30 18.4L27.1 21.5L26.8 25.8L22.7 27L20 30L16 28.6L12 30L9.3 27L5.2 25.8L4.9 21.5L2 18.4L3.8 14.5L3 10.3L6.6 8.1L8.3 4.2L12.5 4.4L16 2Z"
          fill={`url(#${goldId})`}
        />
        {/* Inner Obsidian Vault */}
        <circle cx="16" cy="16" r="10.2" fill={`url(#${darkId})`} stroke="#FEF3C7" strokeWidth="0.9" strokeOpacity="0.85" />
        {/* Laurel Crest Crown */}
        <path
          d="M9.6 18.2L10.8 11.4L13.9 14.1L16 9.8L18.1 14.1L21.2 11.4L22.4 18.2H9.6Z"
          fill={`url(#${gemId})`}
          stroke="#FFFBEB"
          strokeWidth="0.65"
          strokeLinejoin="round"
        />
        {/* Crown Base Band & Sparkle */}
        <rect x="9.6" y="19.4" width="12.8" height="2.2" rx="1.1" fill={`url(#${goldId})`} />
        <circle cx="16" cy="15.5" r="1.4" fill="#FFFBEB" />
      </svg>
    );
  }

  if (tierId === 'pro') {
    const platId = `famo-pro-plat-${uid}`;
    const sapphId = `famo-pro-sapph-${uid}`;
    const facetId = `famo-pro-facet-${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`shrink-0 drop-shadow-[0_1px_3px_rgba(56,189,248,0.4)] ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={platId} x1="3" y1="3" x2="29" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="35%" stopColor="#7DD3FC" />
            <stop offset="70%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#E0F2FE" />
          </linearGradient>
          <linearGradient id={sapphId} x1="6" y1="5" x2="26" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E3A8A" />
            <stop offset="55%" stopColor="#0284C7" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id={facetId} x1="10" y1="9" x2="22" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="#BAE6FD" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        {/* Octagonal Platinum Frame */}
        <polygon
          points="11,2.5 21,2.5 29.5,11 29.5,21 21,29.5 11,29.5 2.5,21 2.5,11"
          fill={`url(#${platId})`}
        />
        {/* Inner Royal Sapphire Body */}
        <polygon
          points="11.8,4.6 20.2,4.6 27.4,11.8 27.4,20.2 20.2,27.4 11.8,27.4 4.6,20.2 4.6,11.8"
          fill={`url(#${sapphId})`}
          stroke="#E0F2FE"
          strokeWidth="0.7"
          strokeOpacity="0.8"
        />
        {/* Cut Diamond Prism */}
        <polygon
          points="16,8.2 23.2,14.5 16,24.2 8.8,14.5"
          fill={`url(#${facetId})`}
          stroke="#FFFFFF"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <path d="M8.8 14.5H23.2M12.4 14.5L16 8.2L19.6 14.5L16 24.2L12.4 14.5Z" stroke="#0369A1" strokeWidth="0.6" strokeOpacity="0.65" />
      </svg>
    );
  }

  // Rising Creator (Emerald & Champagne Gold Hex Shield)
  const rimId = `famo-rising-rim-${uid}`;
  const emId = `famo-rising-em-${uid}`;
  const starId = `famo-rising-star-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 drop-shadow-[0_1px_2px_rgba(16,185,129,0.35)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={rimId} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="45%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#FDE68A" />
        </linearGradient>
        <linearGradient id={emId} x1="7" y1="5" x2="25" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#065F46" />
          <stop offset="60%" stopColor="#047857" />
          <stop offset="100%" stopColor="#022C22" />
        </linearGradient>
        <linearGradient id={starId} x1="11" y1="8" x2="21" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="55%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#FCD34D" />
        </linearGradient>
      </defs>
      {/* Precision Hexagonal Shield */}
      <path
        d="M16 2.4L27.6 8.2V18.4C27.6 24.1 22.6 28 16 30C9.4 28 4.4 24.1 4.4 18.4V8.2L16 2.4Z"
        fill={`url(#${rimId})`}
      />
      <path
        d="M16 4.4L25.6 9.3V18C25.6 22.7 21.4 26 16 27.8C10.6 26 6.4 22.7 6.4 18V9.3L16 4.4Z"
        fill={`url(#${emId})`}
        stroke="#ECFDF5"
        strokeWidth="0.65"
        strokeOpacity="0.7"
      />
      {/* 4-Point Guiding Star Prism */}
      <path
        d="M16 8.4L18.1 13.9L23.6 16L18.1 18.1L16 23.6L13.9 18.1L8.4 16L13.9 13.9L16 8.4Z"
        fill={`url(#${starId})`}
        stroke="#FFFFFF"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const TIER_PILL_STYLES = {
  rising:
    'border-emerald-400/55 bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-amber-400/10 text-emerald-900 dark:border-emerald-400/40 dark:from-emerald-500/20 dark:via-teal-500/15 dark:to-amber-500/10 dark:text-emerald-200',
  pro:
    'border-sky-400/65 bg-gradient-to-r from-sky-500/15 via-indigo-500/15 to-cyan-500/15 text-sky-900 shadow-2xs dark:border-sky-400/45 dark:from-sky-500/20 dark:via-indigo-500/20 dark:to-cyan-500/15 dark:text-sky-100',
  elite:
    'border-amber-400/80 bg-gradient-to-r from-amber-500/20 via-yellow-400/20 to-orange-500/20 text-amber-950 shadow-xs ring-1 ring-amber-400/30 dark:border-amber-400/60 dark:from-amber-500/25 dark:via-yellow-500/20 dark:to-orange-500/20 dark:text-amber-100',
};

export function CreatorTierBadge({
  salesCoinsTotal = 0,
  compact = false,
  showFee = false,
  showPrivateDetails = false,
  className = '',
}) {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const tier = getCreatorSalesTier(salesCoinsTotal);
  const label = isAr ? tier.labelAr : tier.labelEn;
  const pillCls = TIER_PILL_STYLES[tier.id] || TIER_PILL_STYLES.rising;

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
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

  const publicDescAr =
    tier.id === 'elite'
      ? 'شريك النخبة · أعلى شارة تميّز في مساحتك'
      : tier.id === 'pro'
        ? 'مصمم معتمد · شارة تميّز في مساحتك'
        : 'صانع صاعد · شارة مبدع في مساحتك';
  const publicDescEn =
    tier.id === 'elite'
      ? 'Elite Studio · Top Famo Creator Tier'
      : tier.id === 'pro'
        ? 'Pro Designer · Distinguished Space Creator'
        : 'Rising Creator · Your Space Creator';

  const tooltipText = showPrivateDetails
    ? isAr
      ? `${tier.labelAr} · عمولة المنصة ${tier.commissionPct}% (المبيعات: $${tier.usdEquivalent.toFixed(0)})`
      : `${tier.labelEn} · Platform fee ${tier.commissionPct}% (Sales: $${tier.usdEquivalent.toFixed(0)})`
    : isAr
      ? publicDescAr
      : publicDescEn;

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex items-center shrink-0 ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        title={tooltipText}
        aria-label={tooltipText}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1 rounded-full border backdrop-blur-sm font-bold transition ${pillCls} ${
          compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
        }`}
      >
        <CreatorTierEmblem tierId={tier.id} size={compact ? 14 : 16} />
        <span className="truncate">{label}</span>
        {showFee && showPrivateDetails && (
          <span className="opacity-75 font-semibold">
            ({tier.commissionPct}%)
          </span>
        )}
      </button>

      {open && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full start-1/2 -translate-x-1/2 rtl:translate-x-1/2 mb-1.5 z-50 whitespace-nowrap rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg dark:border-white/20 dark:bg-slate-800"
        >
          {tooltipText}
        </span>
      )}
    </span>
  );
}
