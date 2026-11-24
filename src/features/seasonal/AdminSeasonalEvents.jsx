import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  Check,
  Coins,
  Copy,
  Crown,
  ExternalLink,
  Gem,
  Gift,
  Image as ImageIcon,
  Layers,
  Loader2,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Snowflake,
  Sparkles,
  Ticket,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import {
  DEFAULT_RAMADAN_SYMBOLS,
  DEFAULT_WINTER_SYMBOLS,
  FORBIDDEN_TERMS_RE,
  THEME_PRESETS,
  USD_PER_GEM_ESTIMATE,
  buildDefaultDeck,
  estimateMaxUsdReserve,
  formatSeasonTitle,
  formatSymbolLabel,
} from '@/features/seasonal/model';
import { mapSeasonalErrorKey, seasonalAdmin } from '@/features/seasonal/seasonal-api';
import { SeasonalSymbolIcon } from '@/features/seasonal/symbols';

const TIMEZONE_OPTIONS = [
  'Europe/Oslo',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Africa/Cairo',
  'Europe/London',
  'America/New_York',
  'UTC',
];

const STATUS_OPTIONS = ['draft', 'scheduled', 'active', 'ended', 'archived'];
const VIP_TIERS = [0, 1, 2, 3, 4];

const STATUS_LABEL_KEYS = {
  draft: 's3.seasonal.admin.statusDraft',
  scheduled: 's3.seasonal.admin.statusScheduled',
  active: 's3.seasonal.admin.statusActive',
  ended: 's3.seasonal.admin.statusEnded',
  archived: 's3.seasonal.admin.statusArchived',
};

const STATUS_STYLE_MAP = {
  active:
    'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
  scheduled:
    'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700',
  draft:
    'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
  ended:
    'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  archived:
    'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800',
};

const CODE_STATUS_LABEL_KEYS = {
  active: 's3.seasonal.admin.codeStatusActive',
  redeemed: 's3.seasonal.admin.codeStatusRedeemed',
  revoked: 's3.seasonal.admin.codeStatusRevoked',
  expired: 's3.seasonal.admin.codeStatusExpired',
};

const CODE_STATUS_STYLE_MAP = {
  active:
    'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
  redeemed:
    'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700',
  revoked:
    'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700',
  expired:
    'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const THEME_LABEL_KEYS = {
  winter_advent: 's3.seasonal.admin.themeWinter',
  ramadan_lanterns: 's3.seasonal.admin.themeRamadan',
  custom: 's3.seasonal.admin.themeCustom',
};

const CARD_TIER_LABEL_KEYS = {
  loyalty_free: 's3.seasonal.admin.tierLoyaltyFree',
  premium: 's3.seasonal.admin.tierPremium',
  gifted: 's3.seasonal.admin.tierGifted',
};

const WIN_KIND_LABEL_KEYS = {
  instant_corner: 's3.seasonal.admin.winInstantCorner',
  symbol_collection: 's3.seasonal.admin.winSymbolCollection',
};

const DEFAULT_INSTANT_CONFIG = {
  premium_amounts: [500, 1000, 2500, 5000],
  loyalty_amounts: [100, 250, 500, 1000],
};

function clampInt(val, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, num));
}

function editableInt(raw, max = Number.MAX_SAFE_INTEGER) {
  if (raw === '' || raw == null) return '';
  const num = Math.floor(Number(raw));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, num);
}

function sanitizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatNum(val, locale) {
  return (Number(val) || 0).toLocaleString(locale);
}

function formatUsd(val) {
  return `$${(Number(val) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(iso, locale) {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString(locale, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function cloneSymbols(list, fallbackPreset = 'winter_advent') {
  const source =
    Array.isArray(list) && list.length > 0
      ? list
      : fallbackPreset === 'ramadan_lanterns'
        ? DEFAULT_RAMADAN_SYMBOLS
        : DEFAULT_WINTER_SYMBOLS;

  return source.map((sym, idx) => ({
    key: String(sym?.key || `symbol_${idx + 1}`),
    count_required: clampInt(sym?.count_required ?? idx + 3, 3, 12),
    label_en: String(sym?.label_en || sym?.key || ''),
    label_ar: String(sym?.label_ar || sym?.label_en || sym?.key || ''),
    premium_coins: clampInt(sym?.premium_coins ?? 0, 0),
    premium_vip_tier: clampInt(sym?.premium_vip_tier ?? 0, 0, 4),
    premium_vip_days: clampInt(sym?.premium_vip_days ?? 0, 0, 365),
    loyalty_gems: clampInt(sym?.loyalty_gems ?? 0, 0),
    image_url: String(sym?.image_url || '').trim(),
  }));
}

function normalizeInstantAmounts(rawList, fallbackList) {
  const src = Array.isArray(rawList) && rawList.length > 0 ? rawList : fallbackList;
  const unique = Array.from(
    new Set(src.map((n) => clampInt(n, 1)).filter((n) => n > 0))
  );
  return unique.sort((a, b) => a - b);
}

function syncTrackDeck(rawSlots, symbols, instantAmounts, fallbackSlots) {
  const existing = Array.isArray(rawSlots) ? rawSlots : [];
  const defaults = Array.isArray(fallbackSlots) ? fallbackSlots : [];

  const symbolMap = new Map();
  const instantMap = new Map();
  let existingNone = null;

  for (const slot of existing) {
    if (slot?.kind === 'symbol' && slot?.symbol_key) {
      symbolMap.set(slot.symbol_key, slot);
    } else if (slot?.kind === 'instant' && Number(slot?.instant_amount) > 0) {
      instantMap.set(Number(slot.instant_amount), slot);
    } else if (slot?.kind === 'none') {
      existingNone = slot;
    }
  }

  const defaultSymMap = new Map();
  const defaultInstMap = new Map();
  let defaultNone = { kind: 'none', total_slots: 4000, allocated_slots: 0 };

  for (const slot of defaults) {
    if (slot?.kind === 'symbol' && slot?.symbol_key) {
      defaultSymMap.set(slot.symbol_key, slot);
    } else if (slot?.kind === 'instant' && Number(slot?.instant_amount) > 0) {
      defaultInstMap.set(Number(slot.instant_amount), slot);
    } else if (slot?.kind === 'none') {
      defaultNone = slot;
    }
  }

  const symbolRows = [...symbols]
    .reverse()
    .map((sym, revIdx) => {
      const match = symbolMap.get(sym.key) || defaultSymMap.get(sym.key);
      const fallbackTotal = defaults[revIdx]?.total_slots ?? 20;
      return {
        kind: 'symbol',
        symbol_key: sym.key,
        total_slots: clampInt(match?.total_slots ?? fallbackTotal, 0),
        allocated_slots: clampInt(match?.allocated_slots ?? 0, 0),
      };
    });

  const instantRows = [...instantAmounts]
    .sort((a, b) => b - a)
    .map((amt) => {
      const match = instantMap.get(amt) || defaultInstMap.get(amt);
      return {
        kind: 'instant',
        instant_amount: amt,
        total_slots: clampInt(match?.total_slots ?? 100, 0),
        allocated_slots: clampInt(match?.allocated_slots ?? 0, 0),
      };
    });

  const noneRow = {
    kind: 'none',
    total_slots: clampInt(existingNone?.total_slots ?? defaultNone?.total_slots ?? 4000, 0),
    allocated_slots: clampInt(existingNone?.allocated_slots ?? 0, 0),
  };

  return [...symbolRows, ...instantRows, noneRow];
}

function syncDeckStructure(rawDeck, symbols, instantConfig, themePreset = 'winter_advent') {
  const defaults = buildDefaultDeck(themePreset);
  const deck = rawDeck && typeof rawDeck === 'object' ? rawDeck : {};
  return {
    premium: syncTrackDeck(
      deck.premium,
      symbols,
      instantConfig.premium_amounts,
      defaults.premium
    ),
    loyalty_free: syncTrackDeck(
      deck.loyalty_free,
      symbols,
      instantConfig.loyalty_amounts,
      defaults.loyalty_free
    ),
  };
}

function seasonToForm(season) {
  const preset = THEME_PRESETS[season?.theme_preset] ? season.theme_preset : 'winter_advent';
  const symbols = cloneSymbols(season?.symbols_config, preset);
  const instantConfig = {
    premium_amounts: normalizeInstantAmounts(
      season?.instant_win_config?.premium_amounts,
      DEFAULT_INSTANT_CONFIG.premium_amounts
    ),
    loyalty_amounts: normalizeInstantAmounts(
      season?.instant_win_config?.loyalty_amounts,
      DEFAULT_INSTANT_CONFIG.loyalty_amounts
    ),
  };

  return {
    id: season?.id || null,
    slug: String(season?.slug || THEME_PRESETS[preset].defaultSlug),
    theme_preset: preset,
    cover_image_url: String(season?.cover_image_url || '').trim(),
    title_en: String(season?.title_en || ''),
    title_ar: String(season?.title_ar || ''),
    subtitle_en: String(season?.subtitle_en || ''),
    subtitle_ar: String(season?.subtitle_ar || ''),
    status: STATUS_OPTIONS.includes(season?.status) ? season.status : 'draft',
    starts_on: String(season?.starts_on || new Date().toISOString().slice(0, 10)).slice(0, 10),
    days_count: clampInt(season?.days_count ?? THEME_PRESETS[preset].defaultDays, 1, 31),
    timezone: String(season?.timezone || 'Europe/Oslo'),
    claim_deadline_days: clampInt(season?.claim_deadline_days ?? 14, 1, 90),
    premium_price_coins: clampInt(season?.premium_price_coins ?? 2500, 100),
    max_premium_cards_per_user: clampInt(season?.max_premium_cards_per_user ?? 10, 1, 100),
    premium_max_coins_budget: clampInt(season?.premium_max_coins_budget ?? 25000000, 0),
    loyalty_enabled: season?.loyalty_enabled !== false,
    loyalty_min_activity_days: clampInt(season?.loyalty_min_activity_days ?? 0, 0),
    loyalty_max_gems_budget: clampInt(season?.loyalty_max_gems_budget ?? 1000000, 0),
    symbols_config: symbols,
    instant_win_config: instantConfig,
    prize_pool_deck: syncDeckStructure(
      season?.prize_pool_deck,
      symbols,
      instantConfig,
      preset
    ),
    revision: Number(season?.revision || 1),
  };
}

function createUniqueSlug(baseSlug, existingSeasons = []) {
  const taken = new Set(existingSeasons.map((s) => String(s?.slug || '').toLowerCase()));
  if (!taken.has(baseSlug)) return baseSlug;
  let counter = 2;
  while (taken.has(`${baseSlug}-${counter}`) && counter < 999) {
    counter += 1;
  }
  return `${baseSlug}-${counter}`;
}

function createStarterDraft(presetKey, existingSeasons = []) {
  const preset = THEME_PRESETS[presetKey] ? presetKey : 'winter_advent';
  const todayStr = new Date().toISOString().slice(0, 10);
  const isRamadan = preset === 'ramadan_lanterns';
  const isCustom = preset === 'custom';

  const titleEn = isRamadan
    ? 'FAMO Ramadan Lanterns'
    : isCustom
      ? 'FAMO Custom Seasonal Calendar'
      : 'FAMO Winter Advent';
  const titleAr = isRamadan
    ? 'فوانيس رمضان'
    : isCustom
      ? 'نتيجة FAMO الموسمية المخصصة'
      : '24 يوم مفاجآت الشتاء';
  const subtitleEn = isRamadan
    ? '30 blessed nights of crescent surprises — Golden Last-10-Nights glow, Two Ways to Win, shareable gift codes, and Ramadan festive rewards.'
    : isCustom
      ? 'Custom seasonal scratch calendar — Two Ways to Win: instant daily corner matches + cumulative seasonal symbol rewards.'
      : '24 festive scratch windows from Dec 1 to Dec 24 — Two Ways to Win: instant daily corner matches + cumulative seasonal symbol rewards.';
  const subtitleAr = isRamadan
    ? '30 ليلة من مفاجآت الهلال — إضاءة ذهبية مميزة للعشر الأواخر، طريقتان للفوز، وأكواد هدايا رمضانية للأصدقاء.'
    : isCustom
      ? 'نتيجة خدش موسمية مخصصة — طريقتان للفوز: ربح يومي فوري بتطابق 3 زوايا + تجميع الرموز الموسمية لجوائز كبرى.'
      : '24 نافذة خدش شتوية من 1 إلى 24 ديسمبر — طريقتان للفوز: ربح يومي فوري بتطابق 3 زوايا + تجميع الرموز الموسمية لجوائز كبرى.';

  const symbols = cloneSymbols(
    isRamadan ? DEFAULT_RAMADAN_SYMBOLS : DEFAULT_WINTER_SYMBOLS,
    preset
  );
  const instantConfig = {
    premium_amounts: [...DEFAULT_INSTANT_CONFIG.premium_amounts],
    loyalty_amounts: [...DEFAULT_INSTANT_CONFIG.loyalty_amounts],
  };

  return {
    id: null,
    slug: createUniqueSlug(THEME_PRESETS[preset].defaultSlug, existingSeasons),
    theme_preset: preset,
    cover_image_url: '',
    title_en: titleEn,
    title_ar: titleAr,
    subtitle_en: subtitleEn,
    subtitle_ar: subtitleAr,
    status: 'draft',
    starts_on: preset === 'winter_advent' && todayStr < '2026-12-01' ? '2026-12-01' : todayStr,
    days_count: THEME_PRESETS[preset].defaultDays,
    timezone: 'Europe/Oslo',
    claim_deadline_days: 14,
    premium_price_coins: 2500,
    max_premium_cards_per_user: 10,
    premium_max_coins_budget: isRamadan ? 30000000 : 25000000,
    loyalty_enabled: true,
    loyalty_min_activity_days: 0,
    loyalty_max_gems_budget: 1000000,
    symbols_config: symbols,
    instant_win_config: instantConfig,
    prize_pool_deck: syncDeckStructure(
      buildDefaultDeck(preset),
      symbols,
      instantConfig,
      preset
    ),
    revision: 1,
  };
}

function summarizeDeckSlots(slots = []) {
  let total = 0;
  let allocated = 0;
  for (const slot of slots) {
    total += Math.max(0, Number(slot?.total_slots || 0));
    allocated += Math.max(0, Number(slot?.allocated_slots || 0));
  }
  return { total, allocated, remaining: Math.max(0, total - allocated) };
}

function formatOdds(totalCards, slotCount) {
  if (!totalCards || !slotCount) return '—';
  return `1 : ${Math.max(1, Math.round(totalCards / slotCount)).toLocaleString('en-US')}`;
}

function StatusBadge({ status }) {
  const { t } = useTranslation();
  const key = STATUS_LABEL_KEYS[status] || STATUS_LABEL_KEYS.draft;
  const style = STATUS_STYLE_MAP[status] || STATUS_STYLE_MAP.draft;
  return (
    <Badge
      variant="outline"
      className={`text-[11px] font-semibold capitalize ${style}`}
    >
      {t(key, { defaultValue: status || 'draft' })}
    </Badge>
  );
}

function KpiCard({ icon: Icon, iconTone, title, value, sub, extra }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between min-w-0">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-snug">
          {title}
        </span>
        <span
          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconTone}`}
        >
          <Icon className="w-4 h-4" />
        </span>
      </div>
      <div className="mt-2.5 text-xl font-black text-slate-900 dark:text-slate-100 truncate">
        {value}
      </div>
      {sub && (
        <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 break-words">
          {sub}
        </div>
      )}
      {extra && (
        <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">
          {extra}
        </div>
      )}
    </div>
  );
}

function InstantAmountEditor({
  label,
  amounts,
  accentClass,
  unitLabel,
  onAdd,
  onRemove,
  t,
  locale,
}) {
  const [draftVal, setDraftVal] = useState('');

  const handleAdd = () => {
    const parsed = clampInt(draftVal, 0);
    if (parsed <= 0) return;
    onAdd(parsed);
    setDraftVal('');
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5">
      <div className="text-xs font-bold text-slate-700 dark:text-slate-200">{label}</div>
      <div className="flex flex-wrap gap-2">
        {amounts.map((amt) => (
          <span
            key={amt}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${accentClass}`}
          >
            <span>
              {formatNum(amt, locale)} {unitLabel}
            </span>
            <button
              type="button"
              onClick={() => onRemove(amt)}
              aria-label={t('s3.seasonal.admin.removeAmountAria', {
                amount: amt,
                defaultValue: `Remove ${amt}`,
              })}
              className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2 pt-1">
        <Input
          type="number"
          min="1"
          step="50"
          value={draftVal}
          onChange={(e) => setDraftVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder={t('s3.seasonal.admin.instantAmountPlaceholder', {
            defaultValue: 'Amount...',
          })}
          className="h-8 max-w-[160px] bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAdd}
          className="h-8 px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          <Plus className="w-3.5 h-3.5 me-1" />
          {t('s3.seasonal.admin.addAmountBtn', { defaultValue: 'Add' })}
        </Button>
      </div>
    </div>
  );
}

function DeckTrackPanel({
  title,
  slots,
  totalDeckCards,
  unitLabel,
  badgeTone,
  onChangeSlotTotal,
  t,
  locale,
}) {
  const nonSymbolSlots = slots.filter((s) => s.kind !== 'symbol');

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">{title}</h4>
        <Badge variant="outline" className={`text-[11px] ${badgeTone}`}>
          {formatNum(totalDeckCards, locale)}
        </Badge>
      </div>
      <div className="space-y-2">
        {nonSymbolSlots.map((slot) => {
          const isNone = slot.kind === 'none';
          const slotKey = isNone ? 'none' : `instant_${slot.instant_amount}`;
          const allocated = Number(slot.allocated_slots || 0);
          const rawTotal = slot?.total_slots ?? 0;
          const total = Number(rawTotal || 0);
          const overflow = total < allocated;
          const odds = formatOdds(totalDeckCards, total);

          return (
            <div
              key={slotKey}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {isNone
                    ? t('s3.seasonal.admin.noneSlotLabel', {
                        defaultValue: 'Standard Non-Winning / Near-Miss Cards',
                      })
                    : t('s3.seasonal.admin.instantSlotLabel', {
                        amount: `${formatNum(slot.instant_amount, locale)} ${unitLabel}`,
                        defaultValue: `Instant Match: ${slot.instant_amount} ${unitLabel}`,
                      })}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                  <span>
                    {t('s3.seasonal.admin.allocatedRatio', {
                      allocated: formatNum(allocated, locale),
                      total: formatNum(total, locale),
                      defaultValue: `Allocated: ${allocated} / ${total}`,
                    })}
                  </span>
                  {!isNone && (
                    <span>
                      ·{' '}
                      {t('s3.seasonal.admin.slotOddsPreview', {
                        odds,
                        defaultValue: `Odds: ${odds}`,
                      })}
                    </span>
                  )}
                </div>
              </div>
              <Input
                type="number"
                min="0"
                step="1"
                aria-label={slotKey}
                value={rawTotal}
                onChange={(e) =>
                  onChangeSlotTotal(
                    slot.kind,
                    isNone ? null : slot.instant_amount,
                    editableInt(e.target.value)
                  )
                }
                onBlur={(e) =>
                  onChangeSlotTotal(
                    slot.kind,
                    isNone ? null : slot.instant_amount,
                    clampInt(e.target.value, 0)
                  )
                }
                className={`h-8 w-24 text-xs font-mono bg-white dark:bg-slate-950 ${
                  overflow ? 'border-amber-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DeckSlotInputCell({ slot, onChange, onBlur, t, locale }) {
  const allocated = Number(slot?.allocated_slots || 0);
  const totalVal = slot?.total_slots ?? 0;
  const overflow = Number(totalVal || 0) < allocated;

  return (
    <td className="p-2">
      <div className="space-y-1">
        <Input
          type="number"
          min="0"
          value={totalVal}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onBlur(e.target.value)}
          className={`h-8 w-24 text-xs font-mono dark:bg-slate-950 ${
            overflow ? 'border-amber-500' : 'dark:border-slate-700'
          }`}
        />
        <div className="text-[10px] text-slate-500 dark:text-slate-400">
          {t('s3.seasonal.admin.allocatedRatio', {
            allocated: formatNum(allocated, locale),
            total: formatNum(totalVal || 0, locale),
            defaultValue: `Allocated: ${allocated} / ${totalVal || 0}`,
          })}
        </div>
      </div>
    </td>
  );
}

/**
 * Admin studio for managing Safe Hybrid seasonal scratch calendars, budgets,
 * 10-symbol ladders, fixed deck slot allocations, payouts, and gift codes.
 */
export default function AdminSeasonalEvents() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [seasons, setSeasons] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(() => createStarterDraft('winter_advent', []));
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [revokingCodeId, setRevokingCodeId] = useState(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingSymbolKey, setUploadingSymbolKey] = useState(null);

  const [recentPayouts, setRecentPayouts] = useState([]);
  const [recentGiftCodes, setRecentGiftCodes] = useState([]);

  const detailReqSeqRef = useRef(0);
  const selectedIdRef = useRef(null);
  selectedIdRef.current = selectedId;

  const selectedSeason = useMemo(
    () => seasons.find((s) => s.id === selectedId) || null,
    [seasons, selectedId]
  );

  const showErrorToast = useCallback(
    (titleKey, fallbackTitle, err) => {
      toast({
        title: t(titleKey, { defaultValue: fallbackTitle }),
        description: t(mapSeasonalErrorKey(err), {
          defaultValue: err?.message || '',
        }),
        variant: 'destructive',
      });
    },
    [t, toast]
  );

  const loadEconomicsDetail = useCallback(
    async (seasonId) => {
      if (!seasonId) {
        setRecentPayouts([]);
        setRecentGiftCodes([]);
        return;
      }
      const reqId = ++detailReqSeqRef.current;
      setLoadingDetail(true);
      try {
        const res = await seasonalAdmin.getEconomicsDetail(seasonId);
        if (detailReqSeqRef.current !== reqId) return;
        setRecentPayouts(Array.isArray(res?.recent_payouts) ? res.recent_payouts : []);
        setRecentGiftCodes(Array.isArray(res?.recent_gift_codes) ? res.recent_gift_codes : []);
      } catch (err) {
        if (detailReqSeqRef.current !== reqId) return;
        setRecentPayouts([]);
        setRecentGiftCodes([]);
        showErrorToast(
          's3.seasonal.admin.toasts.loadError',
          'Could not load seasonal events',
          err
        );
      } finally {
        if (detailReqSeqRef.current === reqId) {
          setLoadingDetail(false);
        }
      }
    },
    [showErrorToast]
  );

  const selectSeason = useCallback(
    (season) => {
      if (!season) return;
      setSelectedId(season.id);
      setForm(seasonToForm(season));
      setHasUnsavedChanges(false);
      setConfirmRevokeId(null);
      void loadEconomicsDetail(season.id);
    },
    [loadEconomicsDetail]
  );

  const loadSeasons = useCallback(
    async (preferredId = null) => {
      setLoadingList(true);
      try {
        const res = await seasonalAdmin.listSeasons();
        const rows = Array.isArray(res?.seasons) ? res.seasons : [];
        setSeasons(rows);

        const targetId = preferredId || selectedIdRef.current;
        const target = rows.find((s) => s.id === targetId) || rows[0] || null;
        if (target) {
          selectSeason(target);
        } else {
          setSelectedId(null);
          setForm(createStarterDraft('winter_advent', []));
          setRecentPayouts([]);
          setRecentGiftCodes([]);
        }
      } catch (err) {
        showErrorToast(
          's3.seasonal.admin.toasts.loadError',
          'Could not load seasonal events',
          err
        );
      } finally {
        setLoadingList(false);
      }
    },
    [selectSeason, showErrorToast]
  );

  useEffect(() => {
    void loadSeasons();
  }, [loadSeasons]);

  const patchForm = useCallback((patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setHasUnsavedChanges(true);
  }, []);

  const handleStartNewSeason = (presetKey) => {
    detailReqSeqRef.current += 1;
    setSelectedId(null);
    setForm(createStarterDraft(presetKey, seasons));
    setRecentPayouts([]);
    setRecentGiftCodes([]);
    setConfirmRevokeId(null);
    setHasUnsavedChanges(true);
  };

  const handleLoadSymbolPreset = (presetKey) => {
    const isRamadan = presetKey === 'ramadan_lanterns';
    const nextSymbols = cloneSymbols(
      isRamadan ? DEFAULT_RAMADAN_SYMBOLS : DEFAULT_WINTER_SYMBOLS,
      presetKey
    );
    setForm((prev) => ({
      ...prev,
      symbols_config: nextSymbols,
      prize_pool_deck: syncDeckStructure(
        prev.prize_pool_deck,
        nextSymbols,
        prev.instant_win_config,
        presetKey
      ),
    }));
    setHasUnsavedChanges(true);
    toast({
      title: t('s3.seasonal.admin.toasts.symbolsLoadedTitle', {
        defaultValue: 'Symbol preset loaded',
      }),
      description: t('s3.seasonal.admin.toasts.symbolsLoadedDesc', {
        defaultValue:
          'Loaded 10 default symbols and synchronized deck keys. Click Save Season to persist.',
      }),
    });
  };

  const handleUpdateSymbol = (index, patch) => {
    setForm((prev) => {
      const nextSymbols = prev.symbols_config.map((sym, idx) =>
        idx === index ? { ...sym, ...patch } : sym
      );
      return {
        ...prev,
        symbols_config: nextSymbols,
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleUpdateSymbolDeckSlots = (track, symbolKey, totalSlots) => {
    setForm((prev) => {
      const trackSlots = Array.isArray(prev.prize_pool_deck?.[track])
        ? prev.prize_pool_deck[track]
        : [];
      const exists = trackSlots.some(
        (s) => s.kind === 'symbol' && s.symbol_key === symbolKey
      );
      const nextTrackSlots = exists
        ? trackSlots.map((s) =>
            s.kind === 'symbol' && s.symbol_key === symbolKey
              ? { ...s, total_slots: totalSlots }
              : s
          )
        : [
            ...trackSlots,
            {
              kind: 'symbol',
              symbol_key: symbolKey,
              total_slots: totalSlots,
              allocated_slots: 0,
            },
          ];

      return {
        ...prev,
        prize_pool_deck: {
          ...prev.prize_pool_deck,
          [track]: nextTrackSlots,
        },
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleUpdateOtherDeckSlots = (track, kind, instantAmount, totalSlots) => {
    setForm((prev) => {
      const trackSlots = Array.isArray(prev.prize_pool_deck?.[track])
        ? prev.prize_pool_deck[track]
        : [];
      const nextTrackSlots = trackSlots.map((s) => {
        if (kind === 'none' && s.kind === 'none') {
          return { ...s, total_slots: totalSlots };
        }
        if (
          kind === 'instant' &&
          s.kind === 'instant' &&
          Number(s.instant_amount) === Number(instantAmount)
        ) {
          return { ...s, total_slots: totalSlots };
        }
        return s;
      });
      return {
        ...prev,
        prize_pool_deck: {
          ...prev.prize_pool_deck,
          [track]: nextTrackSlots,
        },
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleInstantChipChange = (trackKey, action, amount) => {
    const field = trackKey === 'loyalty_free' ? 'loyalty_amounts' : 'premium_amounts';
    setForm((prev) => {
      const current = prev.instant_win_config?.[field] || [];
      let nextList;
      if (action === 'add') {
        nextList = normalizeInstantAmounts([...current, amount], current);
      } else {
        nextList = current.filter((v) => Number(v) !== Number(amount));
      }
      const nextInstantConfig = {
        ...prev.instant_win_config,
        [field]: nextList,
      };
      return {
        ...prev,
        instant_win_config: nextInstantConfig,
        prize_pool_deck: syncDeckStructure(
          prev.prize_pool_deck,
          prev.symbols_config,
          nextInstantConfig,
          prev.theme_preset
        ),
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleSave = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (saving) return;

    const cleanSlug = sanitizeSlug(form.slug);
    const titleEn = String(form.title_en || '').trim();
    const titleAr = String(form.title_ar || '').trim();

    if (!titleEn || !titleAr || !cleanSlug) {
      toast({
        title: t('s3.seasonal.admin.toasts.actionError', { defaultValue: 'Action failed' }),
        description: t('s3.seasonal.admin.toasts.missingFields', {
          defaultValue: 'English title, Arabic title, and a valid slug are required.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const textToInspect = [
      titleEn,
      titleAr,
      form.subtitle_en,
      form.subtitle_ar,
      cleanSlug,
      ...form.symbols_config.flatMap((s) => [s.label_en, s.label_ar, s.key]),
    ].join(' ');

    if (FORBIDDEN_TERMS_RE.test(textToInspect)) {
      toast({
        title: t('s3.seasonal.admin.toasts.actionError', { defaultValue: 'Action failed' }),
        description: t('s3.seasonal.admin.toasts.forbiddenTerms', {
          defaultValue:
            'Please remove prohibited terms from titles, slug, or symbol labels.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const normalizedSymbols = cloneSymbols(form.symbols_config, form.theme_preset);
    const normalizedInstant = {
      premium_amounts: normalizeInstantAmounts(
        form.instant_win_config?.premium_amounts,
        DEFAULT_INSTANT_CONFIG.premium_amounts
      ),
      loyalty_amounts: normalizeInstantAmounts(
        form.instant_win_config?.loyalty_amounts,
        DEFAULT_INSTANT_CONFIG.loyalty_amounts
      ),
    };
    const normalizedDeck = syncDeckStructure(
      form.prize_pool_deck,
      normalizedSymbols,
      normalizedInstant,
      form.theme_preset
    );

    const payload = {
      ...(form.id ? { id: form.id } : {}),
      slug: cleanSlug,
      theme_preset: form.theme_preset,
      cover_image_url: String(form.cover_image_url || '').trim(),
      title_en: titleEn,
      title_ar: titleAr,
      subtitle_en: String(form.subtitle_en || '').trim(),
      subtitle_ar: String(form.subtitle_ar || '').trim(),
      status: form.status,
      starts_on: form.starts_on,
      days_count: clampInt(form.days_count, 1, 31),
      timezone: String(form.timezone || 'Europe/Oslo').trim() || 'Europe/Oslo',
      claim_deadline_days: clampInt(form.claim_deadline_days, 1, 90),
      premium_price_coins: clampInt(form.premium_price_coins, 100),
      max_premium_cards_per_user: clampInt(form.max_premium_cards_per_user, 1, 100),
      premium_max_coins_budget: clampInt(form.premium_max_coins_budget, 0),
      loyalty_enabled: Boolean(form.loyalty_enabled),
      loyalty_min_activity_days: clampInt(form.loyalty_min_activity_days, 0),
      loyalty_max_gems_budget: clampInt(form.loyalty_max_gems_budget, 0),
      symbols_config: normalizedSymbols,
      instant_win_config: normalizedInstant,
      prize_pool_deck: normalizedDeck,
    };

    setSaving(true);
    try {
      const res = await seasonalAdmin.saveSeason(payload);
      const savedId = res?.season?.id || form.id;
      toast({
        title: t('s3.seasonal.admin.toasts.savedTitle', { defaultValue: 'Season saved' }),
        description: t('s3.seasonal.admin.toasts.savedDesc', {
          title: isAr ? titleAr : titleEn,
          defaultValue: `${titleEn} configuration and prize deck updated.`,
        }),
      });
      await loadSeasons(savedId);
    } catch (err) {
      showErrorToast('s3.seasonal.admin.toasts.actionError', 'Action failed', err);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!form.id || togglingStatus) return;
    const nextStatus = form.status === 'active' ? 'draft' : 'active';
    setTogglingStatus(true);
    try {
      await seasonalAdmin.toggleStatus(form.id, nextStatus);
      toast({
        title: t('s3.seasonal.admin.toasts.statusUpdatedTitle', {
          defaultValue: 'Status updated',
        }),
        description: t('s3.seasonal.admin.toasts.statusUpdatedDesc', {
          status: t(STATUS_LABEL_KEYS[nextStatus] || STATUS_LABEL_KEYS.draft, {
            defaultValue: nextStatus,
          }),
          defaultValue: `Season is now ${nextStatus}.`,
        }),
      });
      await loadSeasons(form.id);
    } catch (err) {
      showErrorToast('s3.seasonal.admin.toasts.actionError', 'Action failed', err);
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleRevokeGiftCode = async (giftCodeId) => {
    if (!giftCodeId || revokingCodeId) return;
    setRevokingCodeId(giftCodeId);
    try {
      await seasonalAdmin.revokeGiftCode(giftCodeId, true);
      setConfirmRevokeId(null);
      toast({
        title: t('s3.seasonal.admin.toasts.revokedTitle', {
          defaultValue: 'Gift code revoked & refunded',
        }),
        description: t('s3.seasonal.admin.toasts.revokedDesc', {
          defaultValue: 'Coins were refunded to the buyer wallet.',
        }),
      });
      await loadSeasons(selectedIdRef.current);
    } catch (err) {
      showErrorToast('s3.seasonal.admin.toasts.actionError', 'Action failed', err);
    } finally {
      setRevokingCodeId(null);
    }
  };

  const handleCopyCode = async (codeStr) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(codeStr);
      }
      toast({
        title: t('s3.seasonal.admin.toasts.copiedTitle', { defaultValue: 'Copied' }),
        description: t('s3.seasonal.admin.toasts.copiedDesc', {
          code: codeStr,
          defaultValue: `Gift code ${codeStr} copied to clipboard.`,
        }),
      });
    } catch {
      // Clipboard fallback omitted if blocked by browser
    }
  };

  const uploadSeasonalAsset = async (file, assetName) => {
    const ext =
      file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const safeSlug = sanitizeSlug(form.slug) || 'season';
    const safeAsset = String(assetName || 'asset')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    const filePath = `seasonal-assets/${safeSlug}/${safeAsset}-${Date.now()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('Gifts')
      .upload(filePath, file, { upsert: true });
    if (uploadErr) throw uploadErr;
    const { data: pub } = supabase.storage.from('Gifts').getPublicUrl(filePath);
    return pub?.publicUrl || '';
  };

  const handleUploadCoverAsset = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    try {
      const publicUrl = await uploadSeasonalAsset(file, 'cover');
      if (publicUrl) {
        patchForm({ cover_image_url: publicUrl });
        toast({
          title: t('s3.seasonal.admin.toasts.uploadSuccessTitle', {
            defaultValue: 'Artwork uploaded',
          }),
          description: t('s3.seasonal.admin.toasts.uploadSuccessDesc', {
            defaultValue: 'Click Save Season to publish this design live.',
          }),
        });
      }
    } catch (err) {
      showErrorToast('s3.seasonal.admin.toasts.actionError', 'Upload failed', err);
    } finally {
      setUploadingCover(false);
    }
  };

  const handleUploadSymbolAsset = async (idx, symKey, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSymbolKey(symKey);
    try {
      const publicUrl = await uploadSeasonalAsset(file, `sym-${symKey}`);
      if (publicUrl) {
        handleUpdateSymbol(idx, { image_url: publicUrl });
        toast({
          title: t('s3.seasonal.admin.toasts.uploadSuccessTitle', {
            defaultValue: 'Artwork uploaded',
          }),
          description: t('s3.seasonal.admin.toasts.uploadSuccessDesc', {
            defaultValue: 'Click Save Season to publish this design live.',
          }),
        });
      }
    } catch (err) {
      showErrorToast('s3.seasonal.admin.toasts.actionError', 'Upload failed', err);
    } finally {
      setUploadingSymbolKey(null);
    }
  };

  const premiumDeckMap = useMemo(() => {
    const map = new Map();
    for (const slot of form.prize_pool_deck?.premium || []) {
      if (slot?.kind === 'symbol' && slot?.symbol_key) {
        map.set(slot.symbol_key, slot);
      }
    }
    return map;
  }, [form.prize_pool_deck]);

  const loyaltyDeckMap = useMemo(() => {
    const map = new Map();
    for (const slot of form.prize_pool_deck?.loyalty_free || []) {
      if (slot?.kind === 'symbol' && slot?.symbol_key) {
        map.set(slot.symbol_key, slot);
      }
    }
    return map;
  }, [form.prize_pool_deck]);

  const premiumDeckTotals = useMemo(
    () => summarizeDeckSlots(form.prize_pool_deck?.premium || []),
    [form.prize_pool_deck]
  );
  const loyaltyDeckTotals = useMemo(
    () => summarizeDeckSlots(form.prize_pool_deck?.loyalty_free || []),
    [form.prize_pool_deck]
  );

  const stats = selectedSeason?.stats || {};
  const loyaltyPaidGems = Number(selectedSeason?.loyalty_gems_paid || 0);
  const loyaltyMaxGems = Number(
    selectedSeason?.loyalty_max_gems_budget ?? form.loyalty_max_gems_budget ?? 0
  );
  const premiumCoinsPaid = Number(selectedSeason?.premium_coins_paid || 0);
  const premiumCoinsReserved = Number(selectedSeason?.premium_coins_reserved || 0);
  const premiumCoinsBudget = Number(
    selectedSeason?.premium_max_coins_budget ?? form.premium_max_coins_budget ?? 0
  );
  const usdRate = Number(stats.usd_per_gem || USD_PER_GEM_ESTIMATE);
  const maxUsdCap = estimateMaxUsdReserve(loyaltyMaxGems, usdRate);
  const paidUsdEstimate = estimateMaxUsdReserve(loyaltyPaidGems, usdRate);
  const previewLoyaltyUsd = estimateMaxUsdReserve(
    form.loyalty_max_gems_budget,
    USD_PER_GEM_ESTIMATE
  );

  const customTimezoneIncluded = TIMEZONE_OPTIONS.includes(form.timezone);
  const publicPreviewHref = form.id && form.slug ? `/seasonal/${form.slug}` : '/seasonal';

  return (
    <div
      dir={i18n.dir()}
      className="max-w-7xl mx-auto space-y-6 rounded-3xl p-2 sm:p-4 text-slate-900 dark:text-slate-100 dark:bg-[#0f131d]"
      data-testid="admin-seasonal-events-page"
    >
      {/* Top Studio Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 via-indigo-600 to-amber-500 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
              {t('s3.seasonal.admin.title', {
                defaultValue: 'Seasonal Scratch Calendars Studio',
              })}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('s3.seasonal.admin.subtitle', {
                defaultValue:
                  'Configure Safe Hybrid seasonal calendars, cumulative symbol ladders, fixed prize decks, budgets, and audit payouts or gift codes.',
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingList}
            onClick={() => void loadSeasons(selectedId)}
            className="dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800"
          >
            <RefreshCw
              className={`w-4 h-4 me-1.5 ${loadingList ? 'animate-spin' : ''}`}
            />
            {t('s3.seasonal.admin.refreshBtn', { defaultValue: 'Refresh' })}
          </Button>
          <Button asChild size="sm" variant="secondary">
            <Link to={publicPreviewHref}>
              <ExternalLink className="w-4 h-4 me-1.5" />
              {t('s3.seasonal.admin.openPublicBtn', {
                defaultValue: 'Open Public Page',
              })}
            </Link>
          </Button>
        </div>
      </div>

      {/* Season Switcher & + New Season Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Calendar className="w-4 h-4 text-sky-500" />
            <span>
              {t('s3.seasonal.admin.seasonsListLabel', {
                defaultValue: 'Configured Seasons',
              })}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {t('s3.seasonal.admin.newSeasonLabel', { defaultValue: '+ New Season:' })}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleStartNewSeason('winter_advent')}
              className="h-8 text-xs font-bold border-sky-200 bg-sky-50/70 text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200 dark:hover:bg-sky-900/50"
            >
              <Snowflake className="w-3.5 h-3.5 me-1.5" />
              {t('s3.seasonal.admin.newWinterBtn', {
                defaultValue: 'Winter 24d Preset',
              })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleStartNewSeason('ramadan_lanterns')}
              className="h-8 text-xs font-bold border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50"
            >
              <Moon className="w-3.5 h-3.5 me-1.5" />
              {t('s3.seasonal.admin.newRamadanBtn', {
                defaultValue: 'Ramadan 30d Preset',
              })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleStartNewSeason('custom')}
              className="h-8 text-xs font-bold border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Sliders className="w-3.5 h-3.5 me-1.5" />
              {t('s3.seasonal.admin.newCustomBtn', { defaultValue: 'Custom Preset' })}
            </Button>
          </div>
        </div>

        {loadingList ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-6 h-6 animate-spin text-sky-500" />
          </div>
        ) : seasons.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('s3.seasonal.admin.noSeasonsFound', {
              defaultValue:
                'No seasonal calendars found yet. Create one using the starter presets above.',
            })}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {seasons.map((season) => {
              const isSelected = selectedId === season.id;
              const isRamadan = season.theme_preset === 'ramadan_lanterns';
              return (
                <button
                  key={season.id}
                  type="button"
                  onClick={() => selectSeason(season)}
                  className={`text-start rounded-xl border px-3.5 py-2.5 transition-all flex items-center gap-3 min-w-[220px] max-w-full ${
                    isSelected
                      ? 'border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/60 dark:bg-sky-950/40 dark:border-sky-400'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isRamadan
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                        : season.theme_preset === 'custom'
                          ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300'
                          : 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300'
                    }`}
                  >
                    {isRamadan ? (
                      <Moon className="w-4 h-4" />
                    ) : season.theme_preset === 'custom' ? (
                      <Sliders className="w-4 h-4" />
                    ) : (
                      <Snowflake className="w-4 h-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {formatSeasonTitle(season, isAr)}
                    </span>
                    <span className="mt-1 flex items-center gap-1.5 flex-wrap">
                      <StatusBadge status={season.status} />
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {t('s3.seasonal.admin.daysShort', {
                          count: season.days_count,
                          defaultValue: `${season.days_count}d`,
                        })}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Safe Hybrid Compliance Banner */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-[#08261d] p-4 flex items-start gap-3 shadow-sm">
        <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-black text-emerald-900 dark:text-emerald-100">
            {t('s3.seasonal.admin.complianceTitle', {
              defaultValue: 'Safe Hybrid Architecture Active',
            })}
          </div>
          <p className="text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
            {t('s3.seasonal.admin.complianceDesc', {
              defaultValue:
                'Paid & Gifted cards are purchased with Coins and award in-app Gift Coins + VIP Days only (never Gems). Free Loyalty cards cost 0 Coins and award Withdrawable Gems strictly capped by your Admin Gems budget.',
            })}
          </p>
        </div>
      </div>

      {/* Live Safe Hybrid Economics Overview KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          icon={Users}
          iconTone="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          title={t('s3.seasonal.admin.kpiLoyaltyCards', {
            defaultValue: 'Free Loyalty Cards',
          })}
          value={formatNum(stats.loyalty_cards || 0, locale)}
          sub={t('s3.seasonal.admin.kpiLoyaltyCardsHint', {
            defaultValue: '0 Coins entry track',
          })}
        />
        <KpiCard
          icon={Gift}
          iconTone="bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
          title={t('s3.seasonal.admin.kpiPremiumCards', {
            defaultValue: 'Premium / Gifted Cards',
          })}
          value={formatNum(stats.premium_cards || 0, locale)}
          sub={t('s3.seasonal.admin.kpiPremiumCardsHint', {
            defaultValue: 'Paid & gifted track',
          })}
        />
        <KpiCard
          icon={Coins}
          iconTone="bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
          title={t('s3.seasonal.admin.kpiCoinsFlow', {
            defaultValue: 'Coins Collected vs Paid',
          })}
          value={`${formatNum(stats.total_coins_collected || 0, locale)} / ${formatNum(
            premiumCoinsPaid,
            locale
          )}`}
          sub={t('s3.seasonal.admin.kpiCoinsFlowSub', {
            collected: formatNum(stats.total_coins_collected || 0, locale),
            paid: formatNum(premiumCoinsPaid, locale),
            defaultValue: `Collected: ${stats.total_coins_collected || 0} · Paid: ${premiumCoinsPaid}`,
          })}
          extra={t('s3.seasonal.admin.kpiCoinsReserved', {
            reserved: formatNum(premiumCoinsReserved, locale),
            budget: formatNum(premiumCoinsBudget, locale),
            defaultValue: `Reserved / Budget: ${premiumCoinsReserved} / ${premiumCoinsBudget}`,
          })}
        />
        <KpiCard
          icon={Gem}
          iconTone="bg-cyan-100 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300"
          title={t('s3.seasonal.admin.kpiLoyaltyGems', {
            defaultValue: 'Loyalty Gems Paid / Budget',
          })}
          value={`${formatNum(loyaltyPaidGems, locale)} / ${formatNum(
            loyaltyMaxGems,
            locale
          )}`}
          sub={t('s3.seasonal.admin.kpiUsdReserveEstimate', {
            usd: formatUsd(maxUsdCap),
            paidUsd: formatUsd(paidUsdEstimate),
            rate: usdRate,
            defaultValue: `Admin Reserve Cap: ${formatUsd(maxUsdCap)} @ $${usdRate}/gem (Paid: ${formatUsd(paidUsdEstimate)})`,
          })}
        />
        <KpiCard
          icon={Ticket}
          iconTone="bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
          title={t('s3.seasonal.admin.kpiGiftCodes', {
            defaultValue: 'Gift Codes (Active / Redeemed)',
          })}
          value={`${formatNum(stats.active_gift_codes || 0, locale)} / ${formatNum(
            stats.redeemed_gift_codes || 0,
            locale
          )}`}
          sub={t('s3.seasonal.admin.kpiGiftCodesSub', {
            active: formatNum(stats.active_gift_codes || 0, locale),
            redeemed: formatNum(stats.redeemed_gift_codes || 0, locale),
            defaultValue: `${stats.active_gift_codes || 0} active · ${stats.redeemed_gift_codes || 0} redeemed`,
          })}
        />
      </div>

      {/* Editable Season Configuration Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
      >
        {/* Form Header Bar */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
              {t('s3.seasonal.admin.configTitle', {
                defaultValue: 'Season Configuration',
              })}
            </h2>
            <StatusBadge status={form.status} />
            {form.id ? (
              <Badge
                variant="outline"
                className="text-[11px] font-mono dark:border-slate-700 dark:text-slate-300"
              >
                {t('s3.seasonal.admin.revisionBadge', {
                  rev: form.revision,
                  defaultValue: `Rev ${form.revision}`,
                })}
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-[11px] bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/50 dark:text-violet-200 dark:border-violet-700"
              >
                {t('s3.seasonal.admin.newDraftBadge', {
                  defaultValue: 'New Unsaved Draft',
                })}
              </Badge>
            )}
            {hasUnsavedChanges && form.id && (
              <Badge
                variant="outline"
                className="text-[11px] bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700"
              >
                {t('s3.seasonal.admin.unsavedBadge', {
                  defaultValue: 'Unsaved changes',
                })}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {form.id && (
              <Button
                type="button"
                size="sm"
                variant={form.status === 'active' ? 'outline' : 'secondary'}
                disabled={togglingStatus || saving}
                onClick={() => void handleToggleStatus()}
                className={
                  form.status === 'active'
                    ? 'border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }
              >
                {togglingStatus ? (
                  <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
                ) : form.status === 'active' ? (
                  <Pause className="w-4 h-4 me-1.5" />
                ) : (
                  <Play className="w-4 h-4 me-1.5" />
                )}
                {form.status === 'active'
                  ? t('s3.seasonal.admin.pauseBtn', { defaultValue: 'Pause Season' })
                  : t('s3.seasonal.admin.activateBtn', {
                      defaultValue: 'Activate Season',
                    })}
              </Button>
            )}

            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="bg-sky-600 hover:bg-sky-500 text-white font-bold"
              data-testid="admin-seasonal-save-btn"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
              ) : (
                <Save className="w-4 h-4 me-1.5" />
              )}
              {saving
                ? t('s3.seasonal.admin.savingBtn', { defaultValue: 'Saving...' })
                : t('s3.seasonal.admin.saveSeasonBtn', { defaultValue: 'Save Season' })}
            </Button>
          </div>
        </div>

        <div className="p-5 space-y-6">
          {/* Section A: Identity, Theme & Schedule */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
                {t('s3.seasonal.admin.identitySection', {
                  defaultValue: 'Identity, Theme & Schedule',
                })}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleLoadSymbolPreset('winter_advent')}
                  className="h-8 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <Snowflake className="w-3.5 h-3.5 me-1 text-sky-500" />
                  {t('s3.seasonal.admin.loadWinterSymbolsBtn', {
                    defaultValue: 'Load Winter 10 Symbols',
                  })}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleLoadSymbolPreset('ramadan_lanterns')}
                  className="h-8 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <Moon className="w-3.5 h-3.5 me-1 text-amber-500" />
                  {t('s3.seasonal.admin.loadRamadanSymbolsBtn', {
                    defaultValue: 'Load Ramadan 10 Symbols',
                  })}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.titleEnLabel', { defaultValue: 'Title (English)' })}
                </span>
                <Input
                  dir="ltr"
                  value={form.title_en}
                  onChange={(e) => patchForm({ title_en: e.target.value })}
                  className="dark:bg-slate-950 dark:border-slate-700"
                  required
                />
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.titleArLabel', { defaultValue: 'Title (Arabic)' })}
                </span>
                <Input
                  dir="rtl"
                  value={form.title_ar}
                  onChange={(e) => patchForm({ title_ar: e.target.value })}
                  className="dark:bg-slate-950 dark:border-slate-700"
                  required
                />
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.slugLabel', { defaultValue: 'URL Slug' })}
                </span>
                <Input
                  dir="ltr"
                  value={form.slug}
                  onChange={(e) => patchForm({ slug: e.target.value })}
                  onBlur={(e) => patchForm({ slug: sanitizeSlug(e.target.value) })}
                  className="font-mono text-xs dark:bg-slate-950 dark:border-slate-700"
                  required
                />
                <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {t('s3.seasonal.admin.slugHint', {
                    slug: sanitizeSlug(form.slug) || 'season',
                    defaultValue: `Public URL: /seasonal/${sanitizeSlug(form.slug) || 'season'}`,
                  })}
                </span>
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 md:col-span-2 lg:col-span-1">
                <span>
                  {t('s3.seasonal.admin.subtitleEnLabel', {
                    defaultValue: 'Subtitle (English)',
                  })}
                </span>
                <Input
                  dir="ltr"
                  value={form.subtitle_en}
                  onChange={(e) => patchForm({ subtitle_en: e.target.value })}
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 md:col-span-2 lg:col-span-2">
                <span>
                  {t('s3.seasonal.admin.subtitleArLabel', {
                    defaultValue: 'Subtitle (Arabic)',
                  })}
                </span>
                <Input
                  dir="rtl"
                  value={form.subtitle_ar}
                  onChange={(e) => patchForm({ subtitle_ar: e.target.value })}
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.themePresetLabel', {
                    defaultValue: 'Theme Preset',
                  })}
                </span>
                <select
                  value={form.theme_preset}
                  onChange={(e) => patchForm({ theme_preset: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-input bg-background dark:bg-slate-950 dark:border-slate-700 px-3 py-2 text-sm"
                >
                  {Object.keys(THEME_PRESETS).map((presetKey) => (
                    <option key={presetKey} value={presetKey}>
                      {t(THEME_LABEL_KEYS[presetKey] || THEME_LABEL_KEYS.custom, {
                        defaultValue: THEME_PRESETS[presetKey].labelEn,
                      })}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.statusLabel', { defaultValue: 'Status' })}
                </span>
                <select
                  value={form.status}
                  onChange={(e) => patchForm({ status: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-input bg-background dark:bg-slate-950 dark:border-slate-700 px-3 py-2 text-sm"
                >
                  {STATUS_OPTIONS.map((statusVal) => (
                    <option key={statusVal} value={statusVal}>
                      {t(STATUS_LABEL_KEYS[statusVal], { defaultValue: statusVal })}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.startsOnLabel', { defaultValue: 'Starts On' })}
                </span>
                <Input
                  type="date"
                  dir="ltr"
                  value={form.starts_on}
                  onChange={(e) => patchForm({ starts_on: e.target.value })}
                  className="dark:bg-slate-950 dark:border-slate-700"
                  required
                />
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.daysCountLabel', {
                    defaultValue: 'Calendar Days (1–31)',
                  })}
                </span>
                <Input
                  type="number"
                  min="1"
                  max="31"
                  value={form.days_count}
                  onChange={(e) =>
                    patchForm({ days_count: editableInt(e.target.value, 31) })
                  }
                  onBlur={(e) =>
                    patchForm({ days_count: clampInt(e.target.value, 1, 31) })
                  }
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
                <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {t('s3.seasonal.admin.daysCountHint', {
                    defaultValue:
                      'Use 24 for Winter Advent or 29/30 for Ramadan Lanterns.',
                  })}
                </span>
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.timezoneLabel', { defaultValue: 'Timezone' })}
                </span>
                <select
                  value={form.timezone}
                  onChange={(e) => patchForm({ timezone: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-input bg-background dark:bg-slate-950 dark:border-slate-700 px-3 py-2 text-sm"
                >
                  {!customTimezoneIncluded && (
                    <option value={form.timezone}>{form.timezone}</option>
                  )}
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.seasonal.admin.claimDeadlineDaysLabel', {
                    defaultValue: 'Claim Deadline (Days After End)',
                  })}
                </span>
                <Input
                  type="number"
                  min="1"
                  max="90"
                  value={form.claim_deadline_days}
                  onChange={(e) =>
                    patchForm({
                      claim_deadline_days: editableInt(e.target.value, 90),
                    })
                  }
                  onBlur={(e) =>
                    patchForm({
                      claim_deadline_days: clampInt(e.target.value, 1, 90),
                    })
                  }
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </label>
            </div>

            {/* Custom Season Cover Artwork Uploader */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-20 h-12 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-900 flex items-center justify-center shrink-0">
                  {form.cover_image_url ? (
                    <img
                      src={form.cover_image_url}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-slate-500 dark:text-slate-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    {t('s3.seasonal.admin.coverArtworkLabel', {
                      defaultValue: 'Custom Season Cover Artwork (Optional)',
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 mb-0">
                    {t('s3.seasonal.admin.coverArtworkHint', {
                      defaultValue:
                        'Optional 1200×420 PNG / WebP / GIF background layered smoothly behind the seasonal animations.',
                    })}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                  {uploadingCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  )}
                  <span>
                    {t('s3.seasonal.admin.uploadCoverBtn', {
                      defaultValue: 'Upload Cover Art',
                    })}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/gif"
                    className="sr-only"
                    disabled={uploadingCover}
                    onChange={(e) => void handleUploadCoverAsset(e)}
                  />
                </label>
                {form.cover_image_url && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => patchForm({ cover_image_url: '' })}
                    className="h-8 text-xs text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800 dark:bg-slate-900"
                  >
                    <Trash2 className="w-3.5 h-3.5 me-1" />
                    {t('s3.seasonal.admin.clearArtworkBtn', { defaultValue: 'Reset' })}
                  </Button>
                )}
              </div>
            </div>
          </section>

          {/* Section B: Dual-Track Budgets */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Paid Coins Track */}
            <div className="rounded-xl border border-amber-200 dark:border-amber-700/80 bg-amber-50/70 dark:bg-[#1e1708] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <h3 className="text-sm font-black text-amber-950 dark:text-amber-100">
                    {t('s3.seasonal.admin.paidTrackTitle', {
                      defaultValue: 'Paid Coins Track (Coins + VIP Only)',
                    })}
                  </h3>
                </div>
                <Badge
                  variant="outline"
                  className="text-[11px] border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-200"
                >
                  {t('s3.seasonal.admin.paidTrackBadge', {
                    defaultValue: 'Never awards Gems',
                  })}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>
                    {t('s3.seasonal.admin.premiumPriceLabel', {
                      defaultValue: 'Card Price (Coins)',
                    })}
                  </span>
                  <Input
                    type="number"
                    min="100"
                    step="100"
                    value={form.premium_price_coins}
                    onChange={(e) =>
                      patchForm({
                        premium_price_coins: editableInt(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      patchForm({
                        premium_price_coins: clampInt(e.target.value, 100),
                      })
                    }
                    className="bg-white dark:bg-slate-950 dark:border-slate-700"
                  />
                </label>

                <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>
                    {t('s3.seasonal.admin.maxPremiumCardsLabel', {
                      defaultValue: 'Max Premium Cards / User',
                    })}
                  </span>
                  <Input
                    type="number"
                    min="1"
                    max="100"
                    value={form.max_premium_cards_per_user}
                    onChange={(e) =>
                      patchForm({
                        max_premium_cards_per_user: editableInt(e.target.value, 100),
                      })
                    }
                    onBlur={(e) =>
                      patchForm({
                        max_premium_cards_per_user: clampInt(e.target.value, 1, 100),
                      })
                    }
                    className="bg-white dark:bg-slate-950 dark:border-slate-700"
                  />
                </label>

                <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>
                    {t('s3.seasonal.admin.premiumMaxBudgetLabel', {
                      defaultValue: 'Max Coins Prize Budget',
                    })}
                  </span>
                  <Input
                    type="number"
                    min="0"
                    step="1000"
                    value={form.premium_max_coins_budget}
                    onChange={(e) =>
                      patchForm({
                        premium_max_coins_budget: editableInt(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      patchForm({
                        premium_max_coins_budget: clampInt(e.target.value, 0),
                      })
                    }
                    className="bg-white dark:bg-slate-950 dark:border-slate-700"
                  />
                </label>
              </div>
            </div>

            {/* Free Loyalty Track */}
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-700/80 bg-emerald-50/70 dark:bg-[#07231b] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gem className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-sm font-black text-emerald-950 dark:text-emerald-100">
                    {t('s3.seasonal.admin.loyaltyTrackTitle', {
                      defaultValue: 'Free Loyalty Track (Withdrawable Gems)',
                    })}
                  </h3>
                </div>
                <Badge
                  variant="outline"
                  className="text-[11px] border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-200"
                >
                  {t('s3.seasonal.admin.loyaltyTrackBadge', {
                    defaultValue: '0 Coins · Budget Capped',
                  })}
                </Badge>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 bg-white dark:bg-slate-950 px-3 py-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('s3.seasonal.admin.loyaltyEnabledLabel', {
                    defaultValue: 'Enable Free Loyalty Card',
                  })}
                </span>
                <div dir="ltr">
                  <Switch
                    checked={Boolean(form.loyalty_enabled)}
                    onCheckedChange={(checked) =>
                      patchForm({ loyalty_enabled: Boolean(checked) })
                    }
                    aria-label={t('s3.seasonal.admin.loyaltyEnabledLabel', {
                      defaultValue: 'Enable Free Loyalty Card',
                    })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>
                    {t('s3.seasonal.admin.loyaltyMinActivityLabel', {
                      defaultValue: 'Min Account Age / Activity Days',
                    })}
                  </span>
                  <Input
                    type="number"
                    min="0"
                    value={form.loyalty_min_activity_days}
                    onChange={(e) =>
                      patchForm({
                        loyalty_min_activity_days: editableInt(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      patchForm({
                        loyalty_min_activity_days: clampInt(e.target.value, 0),
                      })
                    }
                    className="bg-white dark:bg-slate-950 dark:border-slate-700"
                  />
                </label>

                <label className="space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>
                    {t('s3.seasonal.admin.loyaltyMaxBudgetLabel', {
                      defaultValue: 'Max Gems Prize Budget',
                    })}
                  </span>
                  <Input
                    type="number"
                    min="0"
                    step="1000"
                    value={form.loyalty_max_gems_budget}
                    onChange={(e) =>
                      patchForm({
                        loyalty_max_gems_budget: editableInt(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      patchForm({
                        loyalty_max_gems_budget: clampInt(e.target.value, 0),
                      })
                    }
                    className="bg-white dark:bg-slate-950 dark:border-slate-700"
                  />
                  <span className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    {t('s3.seasonal.admin.loyaltyUsdPreview', {
                      usd: formatUsd(previewLoyaltyUsd),
                      rate: USD_PER_GEM_ESTIMATE,
                      defaultValue: `Internal Admin USD Reserve Estimate: ${formatUsd(previewLoyaltyUsd)} @ $${USD_PER_GEM_ESTIMATE}/gem`,
                    })}
                  </span>
                </label>
              </div>
            </div>
          </section>

          {/* Section C: Instant Win Amount Chips */}
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
                {t('s3.seasonal.admin.instantWinSectionTitle', {
                  defaultValue: 'Instant Win Corner Amounts',
                })}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('s3.seasonal.admin.instantWinSectionHint', {
                  defaultValue:
                    '3-of-4 matching corner amounts shown inside scratch windows.',
                })}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <InstantAmountEditor
                label={t('s3.seasonal.admin.premiumInstantChipsLabel', {
                  defaultValue: 'Premium / Gifted Instant Amounts (Coins)',
                })}
                amounts={form.instant_win_config?.premium_amounts || []}
                accentClass="border-amber-300 bg-amber-100/80 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                unitLabel={t('s3.seasonal.admin.coinsSuffix', {
                  defaultValue: 'Coins',
                })}
                onAdd={(val) => handleInstantChipChange('premium', 'add', val)}
                onRemove={(val) => handleInstantChipChange('premium', 'remove', val)}
                t={t}
                locale={locale}
              />

              <InstantAmountEditor
                label={t('s3.seasonal.admin.loyaltyInstantChipsLabel', {
                  defaultValue: 'Free Loyalty Instant Amounts (Gems)',
                })}
                amounts={form.instant_win_config?.loyalty_amounts || []}
                accentClass="border-emerald-300 bg-emerald-100/80 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                unitLabel={t('s3.seasonal.admin.gemsSuffix', {
                  defaultValue: 'Gems',
                })}
                onAdd={(val) => handleInstantChipChange('loyalty_free', 'add', val)}
                onRemove={(val) =>
                  handleInstantChipChange('loyalty_free', 'remove', val)
                }
                t={t}
                locale={locale}
              />
            </div>
          </section>

          {/* Section D: 10-Symbol Cumulative Ladder & Fixed Pool Deck Editor */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-500" />
                  <span>
                    {t('s3.seasonal.admin.ladderSectionTitle', {
                      defaultValue:
                        '10-Symbol Cumulative Ladder & Fixed Pool Deck',
                    })}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('s3.seasonal.admin.ladderSectionHint', {
                    defaultValue:
                      'Configure symbol labels, collection counts (3–12), track rewards, and fixed deck slot allocations.',
                  })}
                </p>
                <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 mt-1 mb-0">
                  {t('s3.seasonal.admin.symbolArtGuideHint', {
                    defaultValue:
                      'Recommended custom symbol artwork: transparent PNG, WebP, or SVG (256×256 to 512×512). Click Save Season after uploading.',
                  })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="text-[11px] border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {t('s3.seasonal.admin.premiumDeckSummary', {
                    allocated: formatNum(premiumDeckTotals.allocated, locale),
                    total: formatNum(premiumDeckTotals.total, locale),
                    defaultValue: `Premium Fixed Deck (${premiumDeckTotals.allocated} / ${premiumDeckTotals.total} allocated)`,
                  })}
                </Badge>
                <Badge
                  variant="outline"
                  className="text-[11px] border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  {t('s3.seasonal.admin.loyaltyDeckSummary', {
                    allocated: formatNum(loyaltyDeckTotals.allocated, locale),
                    total: formatNum(loyaltyDeckTotals.total, locale),
                    defaultValue: `Free Loyalty Fixed Deck (${loyaltyDeckTotals.allocated} / ${loyaltyDeckTotals.total} allocated)`,
                  })}
                </Badge>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[1120px] text-xs border-collapse">
                <thead className="bg-slate-100/90 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colSymbol', { defaultValue: 'Symbol' })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colArtworkUpload', { defaultValue: 'Custom Art' })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colLabelEn', {
                        defaultValue: 'Label (EN)',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colLabelAr', {
                        defaultValue: 'Label (AR)',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colCountRequired', {
                        defaultValue: 'Count (3–12)',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colPremiumCoins', {
                        defaultValue: 'Paid Coins',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colVipTier', {
                        defaultValue: 'VIP Tier (0–4)',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colVipDays', {
                        defaultValue: 'VIP Days',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colLoyaltyGems', {
                        defaultValue: 'Loyalty Gems',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colPremiumDeckSlots', {
                        defaultValue: 'Paid Deck Slots',
                      })}
                    </th>
                    <th className="p-2.5 text-start font-bold">
                      {t('s3.seasonal.admin.colLoyaltyDeckSlots', {
                        defaultValue: 'Loyalty Deck Slots',
                      })}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                  {form.symbols_config.map((sym, idx) => {
                    const premSlot = premiumDeckMap.get(sym.key) || {
                      total_slots: 0,
                      allocated_slots: 0,
                    };
                    const loySlot = loyaltyDeckMap.get(sym.key) || {
                      total_slots: 0,
                      allocated_slots: 0,
                    };

                    return (
                      <tr
                        key={sym.key}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="p-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <SeasonalSymbolIcon
                              symbolKey={sym.key}
                              imageUrl={sym.image_url}
                              size={36}
                            />
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {sym.key}
                            </span>
                          </div>
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <label className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                              {uploadingSymbolKey === sym.key ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Upload className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                              )}
                              <span>
                                {t('s3.seasonal.admin.symbolArtUploadBtn', {
                                  defaultValue: 'Upload',
                                })}
                              </span>
                              <input
                                type="file"
                                accept="image/png,image/webp,image/svg+xml,image/gif,image/jpeg"
                                className="sr-only"
                                disabled={uploadingSymbolKey === sym.key}
                                onChange={(e) => void handleUploadSymbolAsset(idx, sym.key, e)}
                              />
                            </label>
                            {sym.image_url && (
                              <button
                                type="button"
                                onClick={() => handleUpdateSymbol(idx, { image_url: '' })}
                                title={t('s3.seasonal.admin.symbolArtResetBtn', {
                                  defaultValue: 'Revert to default icon',
                                })}
                                aria-label={t('s3.seasonal.admin.symbolArtResetBtn', {
                                  defaultValue: 'Revert to default icon',
                                })}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-2">
                          <Input
                            dir="ltr"
                            value={sym.label_en}
                            onChange={(e) =>
                              handleUpdateSymbol(idx, { label_en: e.target.value })
                            }
                            className="h-8 min-w-[130px] text-xs dark:bg-slate-950 dark:border-slate-700"
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            dir="rtl"
                            value={sym.label_ar}
                            onChange={(e) =>
                              handleUpdateSymbol(idx, { label_ar: e.target.value })
                            }
                            className="h-8 min-w-[130px] text-xs dark:bg-slate-950 dark:border-slate-700"
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            type="number"
                            min="3"
                            max="12"
                            value={sym.count_required}
                            onChange={(e) =>
                              handleUpdateSymbol(idx, {
                                count_required: editableInt(e.target.value, 12),
                              })
                            }
                            onBlur={(e) =>
                              handleUpdateSymbol(idx, {
                                count_required: clampInt(e.target.value, 3, 12),
                              })
                            }
                            className="h-8 w-20 text-xs font-mono dark:bg-slate-950 dark:border-slate-700"
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            type="number"
                            min="0"
                            step="100"
                            value={sym.premium_coins}
                            onChange={(e) =>
                              handleUpdateSymbol(idx, {
                                premium_coins: editableInt(e.target.value),
                              })
                            }
                            onBlur={(e) =>
                              handleUpdateSymbol(idx, {
                                premium_coins: clampInt(e.target.value, 0),
                              })
                            }
                            className="h-8 w-28 text-xs font-mono dark:bg-slate-950 dark:border-slate-700"
                          />
                        </td>
                        <td className="p-2">
                          <select
                            value={sym.premium_vip_tier}
                            onChange={(e) =>
                              handleUpdateSymbol(idx, {
                                premium_vip_tier: clampInt(e.target.value, 0, 4),
                              })
                            }
                            className="h-8 w-24 rounded-md border border-input bg-background dark:bg-slate-950 dark:border-slate-700 px-2 text-xs"
                          >
                            {VIP_TIERS.map((tierNum) => (
                              <option key={tierNum} value={tierNum}>
                                {tierNum === 0
                                  ? t('s3.seasonal.admin.vipTierNone', {
                                      defaultValue: 'None (0)',
                                    })
                                  : t('s3.seasonal.admin.vipTierOption', {
                                      tier: tierNum,
                                      defaultValue: `VIP ${tierNum}`,
                                    })}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <Input
                            type="number"
                            min="0"
                            max="365"
                            value={sym.premium_vip_days}
                            onChange={(e) =>
                              handleUpdateSymbol(idx, {
                                premium_vip_days: editableInt(e.target.value, 365),
                              })
                            }
                            onBlur={(e) =>
                              handleUpdateSymbol(idx, {
                                premium_vip_days: clampInt(e.target.value, 0, 365),
                              })
                            }
                            className="h-8 w-20 text-xs font-mono dark:bg-slate-950 dark:border-slate-700"
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            type="number"
                            min="0"
                            step="50"
                            value={sym.loyalty_gems}
                            onChange={(e) =>
                              handleUpdateSymbol(idx, {
                                loyalty_gems: editableInt(e.target.value),
                              })
                            }
                            onBlur={(e) =>
                              handleUpdateSymbol(idx, {
                                loyalty_gems: clampInt(e.target.value, 0),
                              })
                            }
                            className="h-8 w-24 text-xs font-mono dark:bg-slate-950 dark:border-slate-700"
                          />
                        </td>
                        <DeckSlotInputCell
                          slot={premSlot}
                          onChange={(val) =>
                            handleUpdateSymbolDeckSlots(
                              'premium',
                              sym.key,
                              editableInt(val)
                            )
                          }
                          onBlur={(val) =>
                            handleUpdateSymbolDeckSlots(
                              'premium',
                              sym.key,
                              clampInt(val, 0)
                            )
                          }
                          t={t}
                          locale={locale}
                        />
                        <DeckSlotInputCell
                          slot={loySlot}
                          onChange={(val) =>
                            handleUpdateSymbolDeckSlots(
                              'loyalty_free',
                              sym.key,
                              editableInt(val)
                            )
                          }
                          onBlur={(val) =>
                            handleUpdateSymbolDeckSlots(
                              'loyalty_free',
                              sym.key,
                              clampInt(val, 0)
                            )
                          }
                          t={t}
                          locale={locale}
                        />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Instant & Non-Winning Deck Slots */}
            <div className="space-y-2.5 pt-2">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {t('s3.seasonal.admin.instantAndNoneDeckTitle', {
                  defaultValue: 'Instant & Standard Pool Deck Slots',
                })}
              </h4>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <DeckTrackPanel
                  title={t('s3.seasonal.admin.premiumDeckSummary', {
                    allocated: formatNum(premiumDeckTotals.allocated, locale),
                    total: formatNum(premiumDeckTotals.total, locale),
                    defaultValue: `Premium Fixed Deck (${premiumDeckTotals.allocated} / ${premiumDeckTotals.total} allocated)`,
                  })}
                  slots={form.prize_pool_deck?.premium || []}
                  totalDeckCards={premiumDeckTotals.total}
                  unitLabel={t('s3.seasonal.admin.coinsSuffix', {
                    defaultValue: 'Coins',
                  })}
                  badgeTone="border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-200"
                  onChangeSlotTotal={(kind, amt, val) =>
                    handleUpdateOtherDeckSlots('premium', kind, amt, val)
                  }
                  t={t}
                  locale={locale}
                />

                <DeckTrackPanel
                  title={t('s3.seasonal.admin.loyaltyDeckSummary', {
                    allocated: formatNum(loyaltyDeckTotals.allocated, locale),
                    total: formatNum(loyaltyDeckTotals.total, locale),
                    defaultValue: `Free Loyalty Fixed Deck (${loyaltyDeckTotals.allocated} / ${loyaltyDeckTotals.total} allocated)`,
                  })}
                  slots={form.prize_pool_deck?.loyalty_free || []}
                  totalDeckCards={loyaltyDeckTotals.total}
                  unitLabel={t('s3.seasonal.admin.gemsSuffix', {
                    defaultValue: 'Gems',
                  })}
                  badgeTone="border-emerald-300 text-emerald-800 dark:border-emerald-700 dark:text-emerald-200"
                  onChangeSlotTotal={(kind, amt, val) =>
                    handleUpdateOtherDeckSlots('loyalty_free', kind, amt, val)
                  }
                  t={t}
                  locale={locale}
                />
              </div>
            </div>
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {hasUnsavedChanges
              ? t('s3.seasonal.admin.unsavedBadge', {
                  defaultValue: 'Unsaved changes',
                })
              : t('s3.seasonal.admin.complianceTitle', {
                  defaultValue: 'Safe Hybrid Architecture Active',
                })}
          </div>
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="bg-sky-600 hover:bg-sky-500 text-white font-bold"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
            ) : (
              <Save className="w-4 h-4 me-1.5" />
            )}
            {saving
              ? t('s3.seasonal.admin.savingBtn', { defaultValue: 'Saving...' })
              : t('s3.seasonal.admin.saveSeasonBtn', { defaultValue: 'Save Season' })}
          </Button>
        </div>
      </form>

      {/* Audit Tables */}
      <div className="grid grid-cols-1 gap-6">
        {/* Recent Prize Payouts */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {t('s3.seasonal.admin.payoutsTitle', {
                  defaultValue: 'Recent Prize Payouts',
                })}
              </h3>
              <Badge variant="secondary" className="text-[11px]">
                {recentPayouts.length}
              </Badge>
            </div>
            {loadingDetail && (
              <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
            )}
          </div>

          {recentPayouts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('s3.seasonal.admin.payoutsEmpty', {
                defaultValue: 'No prize payouts recorded for this season yet.',
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colUser', { defaultValue: 'User' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colCardTier', { defaultValue: 'Track' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colWinKind', {
                        defaultValue: 'Win Kind',
                      })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colDay', { defaultValue: 'Day' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colSymbol', { defaultValue: 'Symbol' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colReward', { defaultValue: 'Reward' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colDate', { defaultValue: 'Date' })}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {recentPayouts.map((row) => {
                    const matchedSym = form.symbols_config.find(
                      (s) => s.key === row.symbol_key
                    );
                    const symLabel = row.symbol_key
                      ? formatSymbolLabel(matchedSym || row.symbol_key, isAr)
                      : '—';

                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">
                          <div>{row.user_name || '—'}</div>
                          {row.user_profile_id != null && (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              #{row.user_profile_id}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <Badge
                            variant="outline"
                            className={
                              row.card_tier === 'loyalty_free'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'
                                : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                            }
                          >
                            {t(
                              CARD_TIER_LABEL_KEYS[row.card_tier] ||
                                CARD_TIER_LABEL_KEYS.premium,
                              { defaultValue: row.card_tier }
                            )}
                          </Badge>
                        </td>
                        <td className="p-3 text-slate-700 dark:text-slate-300">
                          {t(
                            WIN_KIND_LABEL_KEYS[row.win_kind] ||
                              WIN_KIND_LABEL_KEYS.instant_corner,
                            { defaultValue: row.win_kind }
                          )}
                        </td>
                        <td className="p-3 font-semibold">
                          {t('s3.seasonal.admin.dayLabel', {
                            day: row.day_number,
                            defaultValue: `Day ${row.day_number}`,
                          })}
                        </td>
                        <td className="p-3">
                          {row.symbol_key ? (
                            <div className="flex items-center gap-2">
                              <SeasonalSymbolIcon symbolKey={row.symbol_key} size={22} />
                              <span>{symLabel}</span>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold">
                            {Number(row.coins_awarded || 0) > 0 && (
                              <span className="text-amber-700 dark:text-amber-300">
                                +{formatNum(row.coins_awarded, locale)}{' '}
                                {t('s3.seasonal.admin.coinsSuffix', {
                                  defaultValue: 'Coins',
                                })}
                              </span>
                            )}
                            {Number(row.gems_awarded || 0) > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-300">
                                +{formatNum(row.gems_awarded, locale)}{' '}
                                {t('s3.seasonal.admin.gemsSuffix', {
                                  defaultValue: 'Gems',
                                })}
                              </span>
                            )}
                            {Number(row.vip_days_awarded || 0) > 0 &&
                              Number(row.vip_tier_awarded || 0) > 0 && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-200"
                                >
                                  {t('s3.seasonal.admin.vipDaysSuffix', {
                                    tier: row.vip_tier_awarded,
                                    days: row.vip_days_awarded,
                                    defaultValue: `VIP ${row.vip_tier_awarded} · ${row.vip_days_awarded}d`,
                                  })}
                                </Badge>
                              )}
                          </div>
                        </td>
                        <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateTime(row.created_at, locale)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Issued Gift Codes */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ticket className="w-4 h-4 text-rose-500" />
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {t('s3.seasonal.admin.giftCodesTitle', {
                  defaultValue: 'Issued Gift Codes',
                })}
              </h3>
              <Badge variant="secondary" className="text-[11px]">
                {recentGiftCodes.length}
              </Badge>
            </div>
            {loadingDetail && (
              <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
            )}
          </div>

          {recentGiftCodes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('s3.seasonal.admin.giftCodesEmpty', {
                defaultValue: 'No gift codes issued for this season yet.',
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colCode', { defaultValue: 'Code' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colBuyer', { defaultValue: 'Buyer' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colDedication', {
                        defaultValue: 'Dedication',
                      })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colPrice', { defaultValue: 'Price' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colStatus', { defaultValue: 'Status' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colRedeemer', {
                        defaultValue: 'Redeemer',
                      })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.seasonal.admin.colActions', { defaultValue: 'Actions' })}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {recentGiftCodes.map((row) => {
                    const isRevoking = revokingCodeId === row.id;
                    const isConfirming = confirmRevokeId === row.id;
                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="p-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                              {row.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyCode(row.code)}
                              aria-label={t('s3.seasonal.admin.copyCodeAria', {
                                code: row.code,
                                defaultValue: `Copy gift code ${row.code}`,
                              })}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {row.buyer_name || '—'}
                          </div>
                          {row.buyer_profile_id != null && (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              #{row.buyer_profile_id}
                            </div>
                          )}
                        </td>
                        <td className="p-3 max-w-[220px]">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {row.dedication_to || '—'}
                          </div>
                          {row.gift_message && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {row.gift_message}
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-mono font-semibold whitespace-nowrap">
                          {formatNum(row.price_coins_paid, locale)}{' '}
                          {t('s3.seasonal.admin.coinsSuffix', {
                            defaultValue: 'Coins',
                          })}
                        </td>
                        <td className="p-3">
                          <Badge
                            variant="outline"
                            className={`text-[11px] ${
                              CODE_STATUS_STYLE_MAP[row.status] ||
                              CODE_STATUS_STYLE_MAP.expired
                            }`}
                          >
                            {t(
                              CODE_STATUS_LABEL_KEYS[row.status] ||
                                CODE_STATUS_LABEL_KEYS.expired,
                              { defaultValue: row.status }
                            )}
                          </Badge>
                        </td>
                        <td className="p-3">
                          {row.redeemer_name ? (
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {row.redeemer_name}
                              </div>
                              {row.redeemer_profile_id != null && (
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  #{row.redeemer_profile_id}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          {row.status === 'active' ? (
                            isConfirming ? (
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  disabled={isRevoking}
                                  onClick={() => void handleRevokeGiftCode(row.id)}
                                  className="h-7 px-2.5 text-[11px] font-bold"
                                >
                                  {isRevoking ? (
                                    <Loader2 className="w-3 h-3 me-1 animate-spin" />
                                  ) : (
                                    <Check className="w-3 h-3 me-1" />
                                  )}
                                  {t('s3.seasonal.admin.confirmRevokeBtn', {
                                    defaultValue: 'Confirm Refund',
                                  })}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={isRevoking}
                                  onClick={() => setConfirmRevokeId(null)}
                                  className="h-7 px-2 text-[11px]"
                                >
                                  {t('s3.seasonal.admin.cancelRevokeBtn', {
                                    defaultValue: 'Cancel',
                                  })}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setConfirmRevokeId(row.id)}
                                className="h-7 px-2.5 text-[11px] font-semibold border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
                              >
                                <RotateCcw className="w-3 h-3 me-1" />
                                {t('s3.seasonal.admin.revokeRefundBtn', {
                                  defaultValue: 'Revoke & Refund',
                                })}
                              </Button>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
