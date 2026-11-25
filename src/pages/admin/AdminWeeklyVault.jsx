import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Crown,
  ExternalLink,
  Gem,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Star,
  Ticket,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/customSupabaseClient';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import {
  DEFAULT_VAULT_TIERS,
  FORBIDDEN_TERMS_RE,
  WEEKDAY_KEYS,
  estimateVaultUsdReserve,
  formatVaultCountdown,
} from '@/features/vault/model';
import { mapVaultErrorKey, vaultAdmin } from '@/features/vault/vault-api';

const VIP_TIERS = [0, 1, 2, 3, 4, 5];

const WEEKDAY_LABEL_KEYS = {
  sun: 's3.vault.weekdays.sun',
  mon: 's3.vault.weekdays.mon',
  tue: 's3.vault.weekdays.tue',
  wed: 's3.vault.weekdays.wed',
  thu: 's3.vault.weekdays.thu',
  fri: 's3.vault.weekdays.fri',
  sat: 's3.vault.weekdays.sat',
};

const WEEKDAY_FALLBACKS = {
  sun: 'Sunday',
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
};

const ROUND_STATUS_LABEL_KEYS = {
  open: 's3.vault.admin.roundStatusOpen',
  locked: 's3.vault.admin.roundStatusLocked',
  drawn: 's3.vault.admin.roundStatusDrawn',
  cancelled: 's3.vault.admin.roundStatusCancelled',
};

const ROUND_STATUS_STYLES = {
  open:
    'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-[#08261d] dark:text-emerald-200 dark:border-emerald-700/80',
  locked:
    'bg-amber-50 text-amber-800 border-amber-300 dark:bg-[#1e1708] dark:text-amber-200 dark:border-amber-700/80',
  drawn:
    'bg-violet-50 text-violet-800 border-violet-300 dark:bg-[#181129] dark:text-violet-200 dark:border-violet-700/80',
  cancelled:
    'bg-rose-50 text-rose-800 border-rose-300 dark:bg-[#2a0f17] dark:text-rose-200 dark:border-rose-700/80',
};

const COUPON_STATUS_LABEL_KEYS = {
  unclaimed: 's3.vault.coupons.statusUnclaimed',
  claimed: 's3.vault.coupons.statusClaimed',
  revoked: 's3.vault.coupons.statusRevoked',
  expired: 's3.vault.coupons.statusExpired',
};

const COUPON_STATUS_STYLES = {
  unclaimed:
    'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-[#08261d] dark:text-emerald-200 dark:border-emerald-700/80',
  claimed:
    'bg-violet-50 text-violet-800 border-violet-300 dark:bg-[#181129] dark:text-violet-200 dark:border-violet-700/80',
  revoked:
    'bg-rose-50 text-rose-800 border-rose-300 dark:bg-[#2a0f17] dark:text-rose-200 dark:border-rose-700/80',
  expired:
    'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700/80',
};

const DEFAULT_RULES_EN =
  'Two compliant reward tracks: (1) Free Loyalty Entry (0 Coins, 1 per round, 18+, eligible active accounts, staff excluded) unlocks Gems backed by the official weekly reserve (cash-out subject to FAMO KYC policy). (2) Premium Coins Entry & Prepaid External Gift Coupons award in-app Coins + VIP Days only, never Gems or cash value.';

const DEFAULT_RULES_AR =
  'مساران متوافقان نظامياً: (1) دخول الولاء المجاني (0 كوينز، تذكرة أسبوعية، 18+ للحسابات المؤهلة مع استبعاد فريق العمل) يمنح جواهر مدعومة بميزانية الأسبوع الرسمية (السحب يخضع لسياسة التحقق KYC). (2) التذكرة المميزة وكوبونات الهدايا مسبقة الدفع تمنح كوينز وأيام VIP داخل المنصة فقط دون جواهر أو مقابل نقدي.';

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

function clampDecimal(val, min = 0.000001, max = 10, fallback = 0.0007) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  return Number(clamped.toFixed(6));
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

function pad2(val) {
  return String(Math.max(0, Number(val) || 0)).padStart(2, '0');
}

function truncateMiddle(value, head = 10, tail = 8) {
  const str = String(value || '');
  if (!str) return '—';
  if (str.length <= head + tail + 3) return str;
  return `${str.slice(0, head)}...${str.slice(-tail)}`;
}

function generateCoverFileId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTiers(rawTiers) {
  const incomingMap = new Map();
  if (Array.isArray(rawTiers)) {
    for (const item of rawTiers) {
      if (item?.key) {
        incomingMap.set(item.key, item);
      }
    }
  }

  return DEFAULT_VAULT_TIERS.map((base) => {
    const found = incomingMap.get(base.key) || {};
    return {
      key: base.key,
      main_matches: clampInt(found.main_matches ?? base.main_matches, 0, 5),
      star_match: Boolean(found.star_match ?? base.star_match),
      label_en: String(found.label_en ?? base.label_en),
      label_ar: String(found.label_ar ?? base.label_ar),
      loyalty_gems: clampInt(found.loyalty_gems ?? base.loyalty_gems, 0),
      premium_coins: clampInt(found.premium_coins ?? base.premium_coins, 0),
      premium_vip_tier: clampInt(found.premium_vip_tier ?? base.premium_vip_tier, 0, 5),
      premium_vip_days: clampInt(found.premium_vip_days ?? base.premium_vip_days, 0, 365),
    };
  });
}

function configToForm(cfg) {
  const source = cfg || {};
  return {
    title_en: String(source.title_en || 'FAMO Weekly Vault'),
    title_ar: String(source.title_ar || 'خزنة الأسبوع'),
    subtitle_en: String(
      source.subtitle_en || 'Weekly 5+1 Community Draw — Safe Hybrid Rewards'
    ),
    subtitle_ar: String(
      source.subtitle_ar || 'سحب الأسبوع 5+1 — جوائز مجانية وهجينة آمنة'
    ),
    cover_image_url: String(source.cover_image_url || ''),
    is_active: source.is_active !== false,
    draw_weekday: clampInt(source.draw_weekday ?? 5, 0, 6),
    draw_hour_utc: clampInt(source.draw_hour_utc ?? 19, 0, 23),
    draw_minute_utc: clampInt(source.draw_minute_utc ?? 0, 0, 59),
    main_max_number: clampInt(source.main_max_number ?? 36, 20, 60),
    star_max_number: clampInt(source.star_max_number ?? 8, 4, 20),
    premium_ticket_price_coins: clampInt(
      source.premium_ticket_price_coins ?? 1000,
      50,
      1000000
    ),
    max_premium_tickets_per_round: clampInt(
      source.max_premium_tickets_per_round ?? 5,
      1,
      50
    ),
    loyalty_enabled: source.loyalty_enabled !== false,
    loyalty_min_activity_days: clampInt(source.loyalty_min_activity_days ?? 7, 0, 365),
    loyalty_require_kyc: Boolean(source.loyalty_require_kyc),
    weekly_gems_budget: clampInt(source.weekly_gems_budget ?? 2500000, 0),
    usd_per_gem_estimate: String(
      clampDecimal(source.usd_per_gem_estimate ?? 0.0007, 0.000001, 10, 0.0007)
    ),
    rules_en: String(source.rules_en || DEFAULT_RULES_EN),
    rules_ar: String(source.rules_ar || DEFAULT_RULES_AR),
    tiers_config: normalizeTiers(source.tiers_config),
  };
}

function KpiCard({ icon: Icon, iconTone, title, value, sub, extra }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] p-4 shadow-sm flex flex-col justify-between min-w-0">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-snug">
          {title}
        </span>
        <span
          className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${iconTone}`}
        >
          <Icon className="w-4 h-4" />
        </span>
      </div>
      <div className="mt-2.5 text-xl font-black text-slate-900 dark:text-slate-100 truncate">
        {value}
      </div>
      {sub && (
        <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300 break-words">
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

/**
 * Admin Studio for managing FAMO Weekly Vault configuration, Safe Hybrid
 * loyalty/KYC guardrails, 6-tier prizes, round draws, and prepaid coupons.
 */
export default function AdminWeeklyVault() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [dashboard, setDashboard] = useState(null);
  const [form, setForm] = useState(() => configToForm(null));
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [confirmDrawOpen, setConfirmDrawOpen] = useState(false);
  const [runningDraw, setRunningDraw] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [revokingCodeId, setRevokingCodeId] = useState(null);
  const [lastSettledRound, setLastSettledRound] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showErrorToast = useCallback(
    (titleKey, fallbackTitle, err) => {
      toast({
        title: t(titleKey, { defaultValue: fallbackTitle }),
        description: t(mapVaultErrorKey(err), {
          defaultValue: err?.message || '',
        }),
        variant: 'destructive',
      });
    },
    [t, toast]
  );

  const applyDashboardData = useCallback((data) => {
    const safeData = data || {};
    setDashboard(safeData);
    setForm(configToForm(safeData.config));
    setHasUnsavedChanges(false);
    setConfirmRevokeId(null);
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await vaultAdmin.getDashboard();
      applyDashboardData(res);
    } catch (err) {
      showErrorToast(
        's3.vault.admin.actionErrorTitle',
        'Could not load Weekly Vault studio',
        err
      );
    } finally {
      setLoading(false);
    }
  }, [applyDashboardData, showErrorToast]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const activeRound = dashboard?.active_round || null;
  const rounds = useMemo(
    () => (Array.isArray(dashboard?.rounds) ? dashboard.rounds : []),
    [dashboard]
  );
  const giftCodes = useMemo(
    () => (Array.isArray(dashboard?.gift_codes) ? dashboard.gift_codes : []),
    [dashboard]
  );
  const kpis = dashboard?.kpis || {};

  useEffect(() => {
    if (!activeRound?.draw_at) return undefined;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeRound?.draw_at]);

  const countdown = useMemo(() => {
    if (!activeRound?.draw_at) return null;
    return formatVaultCountdown(activeRound.draw_at, nowMs);
  }, [activeRound?.draw_at, nowMs]);

  const activeEntriesTotal =
    Number(activeRound?.loyalty_entries_count || 0) +
    Number(activeRound?.premium_entries_count || 0);
  const isGeometryLocked = Boolean(activeRound && activeEntriesTotal > 0);

  const usdRateNumber = clampDecimal(
    form.usd_per_gem_estimate,
    0.000001,
    10,
    Number(dashboard?.config?.usd_per_gem_estimate || 0.0007)
  );
  const formReserveUsd = useMemo(
    () => estimateVaultUsdReserve(Number(form.weekly_gems_budget || 0), usdRateNumber),
    [form.weekly_gems_budget, usdRateNumber]
  );
  const paidGemsUsd = useMemo(
    () =>
      estimateVaultUsdReserve(
        Number(kpis.total_gems_paid || 0),
        Number(dashboard?.config?.usd_per_gem_estimate || usdRateNumber)
      ),
    [kpis.total_gems_paid, dashboard?.config?.usd_per_gem_estimate, usdRateNumber]
  );

  const patchForm = useCallback((patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setHasUnsavedChanges(true);
  }, []);

  const handleUpdateTier = useCallback((tierKey, patch) => {
    setForm((prev) => ({
      ...prev,
      tiers_config: prev.tiers_config.map((tier) =>
        tier.key === tierKey ? { ...tier, ...patch } : tier
      ),
    }));
    setHasUnsavedChanges(true);
  }, []);

  const handleUploadCover = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type || !file.type.startsWith('image/')) {
      toast({
        title: t('s3.vault.admin.actionErrorTitle', { defaultValue: 'Action failed' }),
        description: t('s3.vault.admin.invalidImageType', {
          defaultValue: 'Please choose a valid PNG, WebP, JPEG, or GIF image.',
        }),
        variant: 'destructive',
      });
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      toast({
        title: t('s3.vault.admin.actionErrorTitle', { defaultValue: 'Action failed' }),
        description: t('s3.vault.admin.imageTooLarge', {
          defaultValue: 'Cover artwork must be 8 MB or smaller.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setUploadingCover(true);
    try {
      const ext =
        file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const filePath = `weekly-vault/covers/${generateCoverFileId()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('Gifts')
        .upload(filePath, file, {
          upsert: true,
          contentType: file.type,
        });
      if (uploadErr) throw uploadErr;

      const { data: pub } = supabase.storage.from('Gifts').getPublicUrl(filePath);
      const publicUrl = pub?.publicUrl || '';
      if (publicUrl) {
        patchForm({ cover_image_url: publicUrl });
        toast({
          title: t('s3.vault.admin.coverUploadedTitle', {
            defaultValue: 'Cover image uploaded',
          }),
          description: t('s3.vault.admin.coverUploadedDesc', {
            defaultValue: 'Click Save Config to publish the cover image live.',
          }),
        });
      }
    } catch (err) {
      showErrorToast('s3.vault.admin.actionErrorTitle', 'Upload failed', err);
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveConfig = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (saving) return;

    const titleEn = String(form.title_en || '').trim();
    const titleAr = String(form.title_ar || '').trim();
    if (!titleEn || !titleAr) {
      toast({
        title: t('s3.vault.admin.actionErrorTitle', { defaultValue: 'Action failed' }),
        description: t('s3.vault.admin.missingTitlesError', {
          defaultValue: 'Both English and Arabic vault titles are required.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const normalizedTiers = normalizeTiers(form.tiers_config).map((tier) => ({
      ...tier,
      label_en: String(tier.label_en || '').trim() || tier.key,
      label_ar: String(tier.label_ar || '').trim() || String(tier.label_en || '').trim() || tier.key,
    }));

    const inspectText = [
      titleEn,
      titleAr,
      form.subtitle_en,
      form.subtitle_ar,
      form.rules_en,
      form.rules_ar,
      ...normalizedTiers.flatMap((tier) => [tier.label_en, tier.label_ar]),
    ].join(' ');

    if (FORBIDDEN_TERMS_RE.test(inspectText)) {
      toast({
        title: t('s3.vault.admin.actionErrorTitle', { defaultValue: 'Action failed' }),
        description: t('s3.vault.admin.forbiddenTermsError', {
          defaultValue: 'Please remove prohibited terms from titles, rules, or tier labels.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const safeMainMax = isGeometryLocked
      ? clampInt(activeRound.main_max_number, 20, 60)
      : clampInt(form.main_max_number, 20, 60);
    const safeStarMax = isGeometryLocked
      ? clampInt(activeRound.star_max_number, 4, 20)
      : clampInt(form.star_max_number, 4, 20);

    const payload = {
      title_en: titleEn,
      title_ar: titleAr,
      subtitle_en: String(form.subtitle_en || '').trim(),
      subtitle_ar: String(form.subtitle_ar || '').trim(),
      cover_image_url: String(form.cover_image_url || '').trim(),
      is_active: Boolean(form.is_active),
      draw_weekday: clampInt(form.draw_weekday, 0, 6),
      draw_hour_utc: clampInt(form.draw_hour_utc, 0, 23),
      draw_minute_utc: clampInt(form.draw_minute_utc, 0, 59),
      main_max_number: safeMainMax,
      star_max_number: safeStarMax,
      premium_ticket_price_coins: clampInt(form.premium_ticket_price_coins, 50, 1000000),
      max_premium_tickets_per_round: clampInt(form.max_premium_tickets_per_round, 1, 50),
      loyalty_enabled: Boolean(form.loyalty_enabled),
      loyalty_min_activity_days: clampInt(form.loyalty_min_activity_days, 0, 365),
      loyalty_require_kyc: Boolean(form.loyalty_require_kyc),
      weekly_gems_budget: clampInt(form.weekly_gems_budget, 0),
      usd_per_gem_estimate: clampDecimal(form.usd_per_gem_estimate, 0.000001, 10, 0.0007),
      rules_en: String(form.rules_en || '').trim() || DEFAULT_RULES_EN,
      rules_ar: String(form.rules_ar || '').trim() || DEFAULT_RULES_AR,
      tiers_config: normalizedTiers,
    };

    setSaving(true);
    try {
      const updated = await vaultAdmin.saveConfig(payload);
      if (updated?.config) {
        applyDashboardData(updated);
      } else {
        await loadDashboard();
      }
      toast({
        title: t('s3.vault.admin.savedSuccess', {
          defaultValue: 'Weekly Vault configuration saved',
        }),
        description: t('s3.vault.admin.savedSuccessDesc', {
          title: isAr ? titleAr : titleEn,
          defaultValue: `${titleEn} settings and 6-tier rewards updated.`,
        }),
      });
    } catch (err) {
      showErrorToast('s3.vault.admin.actionErrorTitle', 'Could not save config', err);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRunDraw = async () => {
    if (!activeRound?.id || runningDraw) return;
    setRunningDraw(true);
    try {
      const res = await vaultAdmin.runDrawNow(activeRound.id);
      const settled = res?.settled_round || res;
      setConfirmDrawOpen(false);
      setLastSettledRound(settled || null);

      const mainText = Array.isArray(settled?.winning_main)
        ? settled.winning_main.join(' · ')
        : '—';
      const starText = settled?.winning_star ?? '—';
      const winnersCount = Number(settled?.winners_count || 0);
      const gemsPaid = Number(settled?.gems_paid || 0);
      const coinsPaid = Number(settled?.coins_paid || 0);
      const vipDaysPaid = Number(settled?.vip_days_paid || 0);

      toast({
        title: t('s3.vault.admin.drawTriggeredSuccess', {
          round: settled?.round_number || activeRound.round_number,
          defaultValue: `Round #${settled?.round_number || activeRound.round_number} settled!`,
        }),
        description: t('s3.vault.admin.drawSummaryToast', {
          main: mainText,
          star: starText,
          winners: formatNum(winnersCount, locale),
          gems: formatNum(gemsPaid, locale),
          coins: formatNum(coinsPaid, locale),
          vipDays: formatNum(vipDaysPaid, locale),
          defaultValue: `Winning 5+1: [${mainText}] + Star ${starText} · ${winnersCount} winners · ${formatNum(gemsPaid, locale)} Gems · ${formatNum(coinsPaid, locale)} Coins · ${formatNum(vipDaysPaid, locale)} VIP days`,
        }),
      });

      await loadDashboard();
    } catch (err) {
      showErrorToast('s3.vault.admin.actionErrorTitle', 'Draw settlement failed', err);
    } finally {
      setRunningDraw(false);
    }
  };

  const handleRevokeGiftCode = async (codeId) => {
    if (!codeId || revokingCodeId) return;
    setRevokingCodeId(codeId);
    try {
      await vaultAdmin.revokeGiftCode(codeId, true);
      setConfirmRevokeId(null);
      toast({
        title: t('s3.vault.admin.revokedSuccess', {
          defaultValue: 'Prepaid coupon revoked & refunded',
        }),
        description: t('s3.vault.admin.revokedSuccessDesc', {
          defaultValue: 'Coins have been returned to the sender wallet.',
        }),
      });
      await loadDashboard();
    } catch (err) {
      showErrorToast('s3.vault.admin.actionErrorTitle', 'Revoke failed', err);
    } finally {
      setRevokingCodeId(null);
    }
  };

  const handleCopyText = async (textVal) => {
    if (!textVal) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(textVal));
      }
      toast({
        title: t('s3.vault.admin.copiedTitle', { defaultValue: 'Copied' }),
        description: truncateMiddle(textVal, 14, 10),
      });
    } catch {
      // Clipboard access may be restricted by browser permissions
    }
  };

  return (
    <div
      dir={i18n.dir()}
      className="w-full max-w-7xl mx-auto overflow-x-hidden space-y-6 rounded-3xl p-3 sm:p-5 bg-slate-50 dark:bg-[#0f131d] border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 shadow-sm"
      data-testid="admin-weekly-vault-page"
    >
      {/* 1. Studio Header */}
      <header className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-600 to-amber-500 text-white flex items-center justify-center shadow-sm shrink-0">
            <KeyRound className="w-6 h-6" />
          </div>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
                {t('s3.vault.admin.title', {
                  defaultValue: 'FAMO Weekly Vault Studio',
                })}
              </h1>
              {activeRound ? (
                <Badge
                  variant="outline"
                  className="text-xs font-extrabold border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700/80 dark:bg-[#08261d] dark:text-emerald-200"
                >
                  {t('s3.vault.admin.activeRoundBadge', {
                    round: activeRound.round_number,
                    defaultValue: `Round #${activeRound.round_number}`,
                  })}
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="text-xs font-bold border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/80 dark:bg-[#1e1708] dark:text-amber-200"
                >
                  {t('s3.vault.admin.noActiveRound', {
                    defaultValue: 'No Active Round',
                  })}
                </Badge>
              )}
              {countdown && (
                <span
                  dir="ltr"
                  className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 dark:border-violet-700/80 bg-violet-50 dark:bg-[#181129] px-3 py-0.5 text-xs font-mono font-bold text-violet-900 dark:text-violet-200"
                >
                  <Clock className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
                  {countdown.expired
                    ? t('s3.vault.admin.drawReadyNow', { defaultValue: '00:00:00 (Due)' })
                    : `${countdown.days}d ${pad2(countdown.hours)}:${pad2(
                        countdown.minutes
                      )}:${pad2(countdown.seconds)}`}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t('s3.vault.admin.subtitle', {
                defaultValue:
                  'Configure Safe Hybrid 5+1 weekly draws, pool geometry, loyalty & KYC guardrails, 6-tier prizes, and audit prepaid coupons.',
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto max-w-full min-w-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void loadDashboard()}
            className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-4 h-4 me-1.5 ${loading ? 'animate-spin' : ''}`} />
            {t('s3.vault.admin.refresh', { defaultValue: 'Refresh' })}
          </Button>

          <Button
            asChild
            size="sm"
            variant="outline"
            className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Link to="/weekly-vault" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-4 h-4 me-1.5" />
              {t('s3.vault.admin.openPublicBtn', { defaultValue: 'Open /weekly-vault' })}
            </Link>
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={!activeRound?.id || loading || runningDraw}
            onClick={() => setConfirmDrawOpen(true)}
            data-testid="admin-vault-run-draw-btn"
            className="bg-amber-600 hover:bg-amber-500 text-white font-bold shadow-sm"
          >
            <Play className="w-4 h-4 me-1.5" />
            {t('s3.vault.admin.runDrawNow', { defaultValue: 'Run Draw Now' })}
          </Button>
        </div>
      </header>

      {/* Safe Hybrid Compliance Banner */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-700/80 bg-emerald-50 dark:bg-[#08261d] p-4 flex items-start gap-3 shadow-sm">
        <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-black text-emerald-950 dark:text-emerald-100">
            {t('s3.vault.admin.complianceTitle', {
              defaultValue: 'Safe Hybrid 5+1 Vault Architecture',
            })}
          </div>
          <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
            {t('s3.vault.admin.complianceDesc', {
              defaultValue:
                'Free Loyalty entries cost 0 Coins (18+, staff excluded, optional KYC gate) and unlock Gems capped by your Weekly Gems Budget. Premium entries & Prepaid External Coupons award in-app Coins + VIP Days only, never Gems.',
            })}
          </p>
        </div>
      </div>

      {/* Last Settled Round Highlight (shown immediately after Run Draw Now) */}
      {lastSettledRound && (
        <div className="rounded-2xl border border-violet-300 dark:border-violet-700/80 bg-violet-50 dark:bg-[#181129] p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-violet-700 dark:text-violet-300 shrink-0 mt-0.5" />
            <div className="space-y-1.5 min-w-0">
              <div className="text-sm font-black text-violet-950 dark:text-violet-100">
                {t('s3.vault.admin.drawTriggeredSuccess', {
                  round: lastSettledRound.round_number,
                  defaultValue: `Round #${lastSettledRound.round_number} settled!`,
                })}
              </div>
              <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                {(lastSettledRound.winning_main || []).map((num) => (
                  <span
                    key={num}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-600 text-xs font-black text-slate-900 dark:text-slate-100"
                  >
                    {num}
                  </span>
                ))}
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 px-0.5">
                  +
                </span>
                <span className="inline-flex items-center justify-center gap-0.5 px-2.5 h-7 rounded-full bg-amber-100 dark:bg-[#1e1708] border border-amber-400 dark:border-amber-600 text-xs font-black text-amber-900 dark:text-amber-200">
                  <Star className="w-3 h-3" />
                  {lastSettledRound.winning_star}
                </span>
              </div>
              <div className="text-xs font-medium text-violet-900 dark:text-violet-200">
                {t('s3.vault.admin.drawResultBreakdown', {
                  winners: formatNum(lastSettledRound.winners_count, locale),
                  gems: formatNum(lastSettledRound.gems_paid, locale),
                  coins: formatNum(lastSettledRound.coins_paid, locale),
                  vipDays: formatNum(lastSettledRound.vip_days_paid, locale),
                  defaultValue: `Winners: ${lastSettledRound.winners_count || 0} · Gems Paid: ${formatNum(
                    lastSettledRound.gems_paid,
                    locale
                  )} · Coins Paid: ${formatNum(
                    lastSettledRound.coins_paid,
                    locale
                  )} · VIP Days: ${formatNum(lastSettledRound.vip_days_paid, locale)}`,
                })}
              </div>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setLastSettledRound(null)}
            className="text-violet-900 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* 2. 5 Opaque KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          icon={Users}
          iconTone="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-[#08261d] dark:text-emerald-300 dark:border-emerald-700/80"
          title={t('s3.vault.admin.kpiActiveEntries', {
            defaultValue: 'Active Round Entries',
          })}
          value={formatNum(activeEntriesTotal, locale)}
          sub={t('s3.vault.admin.kpiActiveEntriesSub', {
            loyalty: formatNum(activeRound?.loyalty_entries_count || 0, locale),
            premium: formatNum(activeRound?.premium_entries_count || 0, locale),
            defaultValue: `Loyalty: ${activeRound?.loyalty_entries_count || 0} · Premium: ${
              activeRound?.premium_entries_count || 0
            }`,
          })}
          extra={t('s3.vault.admin.kpiAllTimeEntries', {
            total: formatNum(
              Number(kpis.total_loyalty_entries || 0) +
                Number(kpis.total_premium_entries || 0),
              locale
            ),
            defaultValue: `All-time total: ${formatNum(
              Number(kpis.total_loyalty_entries || 0) +
                Number(kpis.total_premium_entries || 0),
              locale
            )}`,
          })}
        />

        <KpiCard
          icon={Coins}
          iconTone="bg-amber-50 text-amber-700 border-amber-200 dark:bg-[#1e1708] dark:text-amber-300 dark:border-amber-700/80"
          title={t('s3.vault.admin.kpiCoinsFlow', {
            defaultValue: 'Total Coins In / Paid',
          })}
          value={`${formatNum(kpis.total_coins_collected || 0, locale)} / ${formatNum(
            kpis.total_coins_paid || 0,
            locale
          )}`}
          sub={t('s3.vault.admin.kpiCoinsFlowSub', {
            collected: formatNum(kpis.total_coins_collected || 0, locale),
            paid: formatNum(kpis.total_coins_paid || 0, locale),
            defaultValue: `Collected: ${formatNum(
              kpis.total_coins_collected || 0,
              locale
            )} · Paid: ${formatNum(kpis.total_coins_paid || 0, locale)}`,
          })}
          extra={
            activeRound
              ? t('s3.vault.admin.kpiActiveRoundCoins', {
                  coins: formatNum(activeRound.coins_collected || 0, locale),
                  defaultValue: `Active round in: ${formatNum(
                    activeRound.coins_collected || 0,
                    locale
                  )}`,
                })
              : undefined
          }
        />

        <KpiCard
          icon={Gem}
          iconTone="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-[#08261d] dark:text-emerald-300 dark:border-emerald-700/80"
          title={t('s3.vault.admin.kpiGemsPaid', {
            defaultValue: 'Total Loyalty Gems Paid',
          })}
          value={formatNum(kpis.total_gems_paid || 0, locale)}
          sub={t('s3.vault.admin.kpiGemsPaidUsd', {
            usd: formatUsd(paidGemsUsd),
            defaultValue: `~${formatUsd(paidGemsUsd)} USD reserve value`,
          })}
          extra={t('s3.vault.admin.kpiWeeklyBudgetLabel', {
            gems: formatNum(form.weekly_gems_budget || 0, locale),
            usd: formatUsd(formReserveUsd),
            defaultValue: `Weekly budget: ${formatNum(
              form.weekly_gems_budget || 0,
              locale
            )} (~${formatUsd(formReserveUsd)})`,
          })}
        />

        <KpiCard
          icon={Crown}
          iconTone="bg-violet-50 text-violet-700 border-violet-200 dark:bg-[#181129] dark:text-violet-300 dark:border-violet-700/80"
          title={t('s3.vault.admin.kpiVipDays', {
            defaultValue: 'Total VIP Days Awarded',
          })}
          value={formatNum(kpis.total_vip_days_paid || 0, locale)}
          sub={t('s3.vault.admin.kpiVipDaysSub', {
            winners: formatNum(kpis.total_winners || 0, locale),
            rounds: formatNum(kpis.total_rounds || 0, locale),
            defaultValue: `${formatNum(
              kpis.total_winners || 0,
              locale
            )} winners across ${formatNum(kpis.total_rounds || 0, locale)} rounds`,
          })}
        />

        <KpiCard
          icon={Ticket}
          iconTone="bg-amber-50 text-amber-700 border-amber-200 dark:bg-[#1e1708] dark:text-amber-300 dark:border-amber-700/80"
          title={t('s3.vault.admin.kpiOpenCoupons', {
            defaultValue: 'Open Prepaid Coupons',
          })}
          value={formatNum(kpis.unclaimed_gift_codes || 0, locale)}
          sub={t('s3.vault.admin.kpiOpenCouponsSub', {
            total: formatNum(giftCodes.length, locale),
            defaultValue: `${formatNum(giftCodes.length, locale)} recent coupons listed`,
          })}
        />
      </section>

      {/* 3. Configuration & Safe Hybrid Studio Form */}
      <form
        onSubmit={handleSaveConfig}
        className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] shadow-sm"
      >
        {/* Sticky Top Save Bar */}
        <div className="sticky top-0 z-20 rounded-t-2xl p-4 sm:p-5 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Sliders className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
              {t('s3.vault.admin.configFormTitle', {
                defaultValue: 'Vault Configuration & Safe Hybrid Studio',
              })}
            </h2>
            <Badge
              variant="outline"
              className={
                form.is_active
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700/80 dark:bg-[#08261d] dark:text-emerald-200'
                  : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700/80 dark:bg-slate-950 dark:text-slate-300'
              }
            >
              {form.is_active
                ? t('s3.vault.admin.vaultActiveBadge', { defaultValue: 'Active' })
                : t('s3.vault.admin.vaultPausedBadge', { defaultValue: 'Paused' })}
            </Badge>
            {hasUnsavedChanges && (
              <Badge
                variant="outline"
                className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/80 dark:bg-[#1e1708] dark:text-amber-200"
              >
                {t('s3.vault.admin.unsavedChangesBadge', {
                  defaultValue: 'Unsaved changes',
                })}
              </Badge>
            )}
          </div>

          <Button
            type="submit"
            size="sm"
            disabled={saving || loading}
            data-testid="admin-vault-save-btn"
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-sm"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
            ) : (
              <Save className="w-4 h-4 me-1.5" />
            )}
            {saving
              ? t('s3.vault.admin.saving', { defaultValue: 'Saving...' })
              : t('s3.vault.admin.saveConfig', { defaultValue: 'Save Configuration' })}
          </Button>
        </div>

        <div className="p-5 space-y-6">
          {/* Identity & Custom Cover */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {t('s3.vault.admin.sectionIdentity', {
                  defaultValue: 'Identity & Custom Cover Artwork',
                })}
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.titleEnLabel', { defaultValue: 'Title (English)' })}
                </span>
                <Input
                  dir="ltr"
                  value={form.title_en}
                  onChange={(e) => patchForm({ title_en: e.target.value })}
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                  required
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.titleArLabel', { defaultValue: 'Title (Arabic)' })}
                </span>
                <Input
                  dir="rtl"
                  value={form.title_ar}
                  onChange={(e) => patchForm({ title_ar: e.target.value })}
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                  required
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.subtitleEnLabel', {
                    defaultValue: 'Subtitle (English)',
                  })}
                </span>
                <Input
                  dir="ltr"
                  value={form.subtitle_en}
                  onChange={(e) => patchForm({ subtitle_en: e.target.value })}
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.subtitleArLabel', {
                    defaultValue: 'Subtitle (Arabic)',
                  })}
                </span>
                <Input
                  dir="rtl"
                  value={form.subtitle_ar}
                  onChange={(e) => patchForm({ subtitle_ar: e.target.value })}
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.rulesEnLabel', {
                    defaultValue: 'Official Rules (English)',
                  })}
                </span>
                <Textarea
                  dir="ltr"
                  rows={3}
                  value={form.rules_en}
                  onChange={(e) => patchForm({ rules_en: e.target.value })}
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.rulesArLabel', {
                    defaultValue: 'Official Rules (Arabic)',
                  })}
                </span>
                <Textarea
                  dir="rtl"
                  rows={3}
                  value={form.rules_ar}
                  onChange={(e) => patchForm({ rules_ar: e.target.value })}
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>
            </div>

            {/* Cover Upload + Preview + Clear + Direct URL */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-24 h-14 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] flex items-center justify-center shrink-0">
                    {form.cover_image_url ? (
                      <img
                        src={form.cover_image_url}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-400 dark:text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-slate-100">
                      {t('s3.vault.admin.coverArtworkTitle', {
                        defaultValue: 'Hero Cover Artwork (Optional)',
                      })}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 mb-0">
                      {t('s3.vault.admin.coverArtworkHint', {
                        defaultValue:
                          'Upload a custom banner (PNG / WebP / JPEG / GIF) to the Gifts bucket or paste a direct image URL.',
                      })}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto max-w-full min-w-0">
                  <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-slate-300 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                    {uploadingCover ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span>
                      {uploadingCover
                        ? t('s3.vault.admin.coverUploading', {
                            defaultValue: 'Uploading...',
                          })
                        : t('s3.vault.admin.coverUpload', {
                            defaultValue: 'Upload Cover',
                          })}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/webp,image/jpeg,image/gif"
                      className="sr-only"
                      disabled={uploadingCover}
                      onChange={(e) => void handleUploadCover(e)}
                    />
                  </label>

                  {form.cover_image_url && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => patchForm({ cover_image_url: '' })}
                      className="h-8 text-xs font-bold border-rose-300 dark:border-rose-700/80 bg-white dark:bg-[#0f131d] text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-[#2a0f17]"
                    >
                      <Trash2 className="w-3.5 h-3.5 me-1" />
                      {t('s3.vault.admin.coverClear', { defaultValue: 'Clear' })}
                    </Button>
                  )}
                </div>
              </div>

              <label className="block space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.coverUrlLabel', {
                    defaultValue: 'Cover Image URL',
                  })}
                </span>
                <Input
                  type="url"
                  dir="ltr"
                  placeholder="https://..."
                  value={form.cover_image_url}
                  onChange={(e) => patchForm({ cover_image_url: e.target.value })}
                  className="bg-white dark:bg-[#0f131d] border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 font-mono text-xs"
                />
              </label>
            </div>
          </section>

          {/* Schedule & Pool Geometry */}
          <section className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {t('s3.vault.admin.sectionSchedule', {
                    defaultValue: 'Schedule & 5+1 Pool Geometry',
                  })}
                </h3>
              </div>

              {isGeometryLocked && (
                <Badge
                  variant="outline"
                  className="inline-flex items-center gap-1.5 text-xs font-bold border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/80 dark:bg-[#1e1708] dark:text-amber-200"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {t('s3.vault.admin.lockGeometryHint', {
                    count: activeEntriesTotal,
                    defaultValue: `Pool geometry locked while Round #${activeRound?.round_number} has ${activeEntriesTotal} active entries`,
                  })}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {t('s3.vault.admin.isActiveToggle', {
                      defaultValue: 'Vault Active',
                    })}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('s3.vault.admin.isActiveHint', {
                      defaultValue: 'Auto-open rounds',
                    })}
                  </div>
                </div>
                <div dir="ltr">
                  <Switch
                    checked={Boolean(form.is_active)}
                    onCheckedChange={(checked) => patchForm({ is_active: Boolean(checked) })}
                    className="dark:data-[state=unchecked]:bg-slate-700"
                    aria-label={t('s3.vault.admin.isActiveToggle', {
                      defaultValue: 'Vault Active',
                    })}
                  />
                </div>
              </div>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.drawWeekdayLabel', {
                    defaultValue: 'Draw Weekday (UTC)',
                  })}
                </span>
                <select
                  value={form.draw_weekday}
                  onChange={(e) =>
                    patchForm({ draw_weekday: clampInt(e.target.value, 0, 6) })
                  }
                  className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {WEEKDAY_KEYS.map((dayKey, idx) => (
                    <option key={dayKey} value={idx}>
                      {t(WEEKDAY_LABEL_KEYS[dayKey] || 's3.vault.weekdays.fri', {
                        defaultValue: WEEKDAY_FALLBACKS[dayKey] || dayKey,
                      })}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.drawHourUtcLabel', {
                    defaultValue: 'Draw Hour (UTC 0–23)',
                  })}
                </span>
                <Input
                  type="number"
                  min="0"
                  max="23"
                  value={form.draw_hour_utc}
                  onChange={(e) =>
                    patchForm({ draw_hour_utc: editableInt(e.target.value, 23) })
                  }
                  onBlur={(e) =>
                    patchForm({ draw_hour_utc: clampInt(e.target.value, 0, 23) })
                  }
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>
                  {t('s3.vault.admin.drawMinuteUtcLabel', {
                    defaultValue: 'Draw Minute (UTC 0–59)',
                  })}
                </span>
                <Input
                  type="number"
                  min="0"
                  max="59"
                  value={form.draw_minute_utc}
                  onChange={(e) =>
                    patchForm({ draw_minute_utc: editableInt(e.target.value, 59) })
                  }
                  onBlur={(e) =>
                    patchForm({ draw_minute_utc: clampInt(e.target.value, 0, 59) })
                  }
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span className="flex items-center gap-1">
                  {isGeometryLocked && <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />}
                  {t('s3.vault.admin.mainMaxLabel', {
                    defaultValue: 'Main Pool Max (20–60)',
                  })}
                </span>
                <Input
                  type="number"
                  min="20"
                  max="60"
                  disabled={isGeometryLocked}
                  value={isGeometryLocked ? activeRound.main_max_number : form.main_max_number}
                  onChange={(e) =>
                    patchForm({ main_max_number: editableInt(e.target.value, 60) })
                  }
                  onBlur={(e) =>
                    patchForm({ main_max_number: clampInt(e.target.value, 20, 60) })
                  }
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span className="flex items-center gap-1">
                  {isGeometryLocked && <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />}
                  {t('s3.vault.admin.starMaxLabel', {
                    defaultValue: 'Star Pool Max (4–20)',
                  })}
                </span>
                <Input
                  type="number"
                  min="4"
                  max="20"
                  disabled={isGeometryLocked}
                  value={isGeometryLocked ? activeRound.star_max_number : form.star_max_number}
                  onChange={(e) =>
                    patchForm({ star_max_number: editableInt(e.target.value, 20) })
                  }
                  onBlur={(e) =>
                    patchForm({ star_max_number: clampInt(e.target.value, 4, 20) })
                  }
                  className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </label>
            </div>
          </section>

          {/* Pricing & Safe Hybrid Guardrails */}
          <section className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700/80">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {t('s3.vault.admin.sectionSafeHybrid', {
                  defaultValue: 'Pricing & Safe Hybrid Guardrails',
                })}
              </h3>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Premium Coins & Prepaid Coupons Card */}
              <div className="rounded-xl border border-amber-200 dark:border-amber-700/80 bg-amber-50 dark:bg-[#1e1708] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                    <h4 className="text-sm font-black text-amber-950 dark:text-amber-100">
                      {t('s3.vault.admin.premiumTrackCardTitle', {
                        defaultValue: 'Premium & Prepaid Coupons Track',
                      })}
                    </h4>
                  </div>
                  <Badge
                    variant="outline"
                    className="text-[11px] font-bold border-amber-300 bg-white text-amber-900 dark:border-amber-700/80 dark:bg-slate-900 dark:text-amber-200"
                  >
                    {t('s3.vault.admin.coinsVipOnlyBadge', {
                      defaultValue: 'Coins + VIP Days Only',
                    })}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <span>
                      {t('s3.vault.admin.premiumPriceLabel', {
                        defaultValue: 'Ticket Price (Coins)',
                      })}
                    </span>
                    <Input
                      type="number"
                      min="50"
                      max="1000000"
                      step="50"
                      value={form.premium_ticket_price_coins}
                      onChange={(e) =>
                        patchForm({
                          premium_ticket_price_coins: editableInt(e.target.value, 1000000),
                        })
                      }
                      onBlur={(e) =>
                        patchForm({
                          premium_ticket_price_coins: clampInt(e.target.value, 50, 1000000),
                        })
                      }
                      className="bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-700/80 text-slate-900 dark:text-slate-100"
                    />
                  </label>

                  <label className="space-y-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <span>
                      {t('s3.vault.admin.maxPremiumTicketsLabel', {
                        defaultValue: 'Max Premium Tickets / Round (1–50)',
                      })}
                    </span>
                    <Input
                      type="number"
                      min="1"
                      max="50"
                      value={form.max_premium_tickets_per_round}
                      onChange={(e) =>
                        patchForm({
                          max_premium_tickets_per_round: editableInt(e.target.value, 50),
                        })
                      }
                      onBlur={(e) =>
                        patchForm({
                          max_premium_tickets_per_round: clampInt(e.target.value, 1, 50),
                        })
                      }
                      className="bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-700/80 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>
              </div>

              {/* Free Loyalty & KYC Guardrails Card */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-700/80 bg-emerald-50 dark:bg-[#08261d] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gem className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                    <h4 className="text-sm font-black text-emerald-950 dark:text-emerald-100">
                      {t('s3.vault.admin.loyaltyTrackCardTitle', {
                        defaultValue: 'Free Loyalty Track (Withdrawable Gems)',
                      })}
                    </h4>
                  </div>
                  <Badge
                    variant="outline"
                    className="text-[11px] font-bold border-emerald-300 bg-white text-emerald-900 dark:border-emerald-700/80 dark:bg-slate-900 dark:text-emerald-200"
                  >
                    {t('s3.vault.admin.loyaltyBudgetCappedBadge', {
                      defaultValue: '0 Coins · Reserve Capped',
                    })}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 dark:border-emerald-700/80 bg-white dark:bg-slate-900 px-3 py-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {t('s3.vault.admin.loyaltyEnabledToggle', {
                        defaultValue: 'Enable Loyalty Track',
                      })}
                    </span>
                    <div dir="ltr">
                      <Switch
                        checked={Boolean(form.loyalty_enabled)}
                        onCheckedChange={(checked) =>
                          patchForm({ loyalty_enabled: Boolean(checked) })
                        }
                        className="dark:data-[state=unchecked]:bg-slate-700"
                        aria-label={t('s3.vault.admin.loyaltyEnabledToggle', {
                          defaultValue: 'Enable Loyalty Track',
                        })}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 dark:border-emerald-700/80 bg-white dark:bg-slate-900 px-3 py-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {t('s3.vault.admin.requireKycToggle', {
                        defaultValue: 'Require KYC to Enter Loyalty',
                      })}
                    </span>
                    <div dir="ltr">
                      <Switch
                        checked={Boolean(form.loyalty_require_kyc)}
                        onCheckedChange={(checked) =>
                          patchForm({ loyalty_require_kyc: Boolean(checked) })
                        }
                        className="dark:data-[state=unchecked]:bg-slate-700"
                        aria-label={t('s3.vault.admin.requireKycToggle', {
                          defaultValue: 'Require KYC to Enter Loyalty',
                        })}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <span>
                      {t('s3.vault.admin.minActivityDaysLabel', {
                        defaultValue: 'Min Activity Days (0–365)',
                      })}
                    </span>
                    <Input
                      type="number"
                      min="0"
                      max="365"
                      value={form.loyalty_min_activity_days}
                      onChange={(e) =>
                        patchForm({
                          loyalty_min_activity_days: editableInt(e.target.value, 365),
                        })
                      }
                      onBlur={(e) =>
                        patchForm({
                          loyalty_min_activity_days: clampInt(e.target.value, 0, 365),
                        })
                      }
                      className="bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-700/80 text-slate-900 dark:text-slate-100"
                    />
                  </label>

                  <label className="space-y-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <span>
                      {t('s3.vault.admin.weeklyGemsBudgetLabel', {
                        defaultValue: 'Weekly Gems Budget',
                      })}
                    </span>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min="0"
                        step="1000"
                        value={form.weekly_gems_budget}
                        onChange={(e) =>
                          patchForm({ weekly_gems_budget: editableInt(e.target.value) })
                        }
                        onBlur={(e) =>
                          patchForm({ weekly_gems_budget: clampInt(e.target.value, 0) })
                        }
                        className="bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-700/80 text-slate-900 dark:text-slate-100"
                      />
                      <span
                        dir="ltr"
                        className="shrink-0 rounded-md border border-emerald-300 dark:border-emerald-700/80 bg-white dark:bg-slate-900 px-2 py-1.5 text-[11px] font-mono font-bold text-emerald-800 dark:text-emerald-200"
                      >
                        ~{formatUsd(formReserveUsd)} USD
                      </span>
                    </div>
                  </label>

                  <label className="space-y-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <span>
                      {t('s3.vault.admin.usdPerGemLabel', {
                        defaultValue: 'USD / Gem Estimate',
                      })}
                    </span>
                    <Input
                      type="number"
                      step="0.0001"
                      min="0.000001"
                      max="10"
                      dir="ltr"
                      value={form.usd_per_gem_estimate}
                      onChange={(e) =>
                        patchForm({ usd_per_gem_estimate: e.target.value })
                      }
                      onBlur={(e) =>
                        patchForm({
                          usd_per_gem_estimate: String(
                            clampDecimal(e.target.value, 0.000001, 10, 0.0007)
                          ),
                        })
                      }
                      className="bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-700/80 text-slate-900 dark:text-slate-100 font-mono"
                    />
                  </label>
                </div>
              </div>
            </div>
          </section>

          {/* 6-Tier Prize Table */}
          <section className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {t('s3.vault.admin.sectionTiers', {
                    defaultValue: '6-Tier Prize Table (Loyalty Gems vs Premium Coins + VIP)',
                  })}
                </h3>
              </div>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('s3.vault.admin.tiersHint', {
                  defaultValue: '5+1 down to 2+1 match tiers',
                })}
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/80">
              <table className="w-full min-w-[920px] text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700/80">
                  <tr>
                    <th className="p-3 text-start font-bold">
                      {t('s3.vault.admin.colTierMatch', { defaultValue: 'Tier / Match' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.vault.admin.colLabelEn', { defaultValue: 'Label (EN)' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.vault.admin.colLabelAr', { defaultValue: 'Label (AR)' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.vault.admin.colLoyaltyGems', {
                        defaultValue: 'Loyalty Gems',
                      })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.vault.admin.colPremiumCoins', {
                        defaultValue: 'Premium Coins',
                      })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.vault.admin.colVipTier', { defaultValue: 'VIP Tier (0–5)' })}
                    </th>
                    <th className="p-3 text-start font-bold">
                      {t('s3.vault.admin.colVipDays', { defaultValue: 'VIP Days' })}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80 bg-white dark:bg-[#0f131d]">
                  {form.tiers_config.map((tier) => {
                    const tierUsd = estimateVaultUsdReserve(
                      Number(tier.loyalty_gems || 0),
                      usdRateNumber
                    );
                    return (
                      <tr
                        key={tier.key}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <td className="p-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="outline"
                              className="font-mono text-[11px] font-bold border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-700/80 dark:bg-[#181129] dark:text-violet-200"
                            >
                              {tier.main_matches}+{tier.star_match ? 1 : 0}
                            </Badge>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {tier.key}
                            </span>
                          </div>
                        </td>

                        <td className="p-2.5 min-w-[160px]">
                          <Input
                            dir="ltr"
                            value={tier.label_en}
                            onChange={(e) =>
                              handleUpdateTier(tier.key, { label_en: e.target.value })
                            }
                            className="h-8 text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                          />
                        </td>

                        <td className="p-2.5 min-w-[160px]">
                          <Input
                            dir="rtl"
                            value={tier.label_ar}
                            onChange={(e) =>
                              handleUpdateTier(tier.key, { label_ar: e.target.value })
                            }
                            className="h-8 text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                          />
                        </td>

                        <td className="p-2.5 min-w-[140px]">
                          <Input
                            type="number"
                            min="0"
                            step="1000"
                            value={tier.loyalty_gems}
                            onChange={(e) =>
                              handleUpdateTier(tier.key, {
                                loyalty_gems: editableInt(e.target.value),
                              })
                            }
                            onBlur={(e) =>
                              handleUpdateTier(tier.key, {
                                loyalty_gems: clampInt(e.target.value, 0),
                              })
                            }
                            className="h-8 text-xs font-mono bg-emerald-50 dark:bg-[#08261d] border-emerald-300 dark:border-emerald-700/80 text-emerald-950 dark:text-emerald-100"
                          />
                          <div className="mt-0.5 text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                            ~{formatUsd(tierUsd)} USD
                          </div>
                        </td>

                        <td className="p-2.5 min-w-[140px]">
                          <Input
                            type="number"
                            min="0"
                            step="500"
                            value={tier.premium_coins}
                            onChange={(e) =>
                              handleUpdateTier(tier.key, {
                                premium_coins: editableInt(e.target.value),
                              })
                            }
                            onBlur={(e) =>
                              handleUpdateTier(tier.key, {
                                premium_coins: clampInt(e.target.value, 0),
                              })
                            }
                            className="h-8 text-xs font-mono bg-amber-50 dark:bg-[#1e1708] border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-100"
                          />
                        </td>

                        <td className="p-2.5 min-w-[115px]">
                          <select
                            value={tier.premium_vip_tier}
                            onChange={(e) =>
                              handleUpdateTier(tier.key, {
                                premium_vip_tier: clampInt(e.target.value, 0, 5),
                              })
                            }
                            className="flex h-8 w-full rounded-md border border-slate-300 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-2 text-xs text-slate-900 dark:text-slate-100"
                          >
                            {VIP_TIERS.map((vipVal) => (
                              <option key={vipVal} value={vipVal}>
                                {vipVal === 0
                                  ? t('s3.vault.admin.vipNoneOption', {
                                      defaultValue: '0 (None)',
                                    })
                                  : `VIP ${vipVal}`}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="p-2.5 min-w-[100px]">
                          <Input
                            type="number"
                            min="0"
                            max="365"
                            value={tier.premium_vip_days}
                            onChange={(e) =>
                              handleUpdateTier(tier.key, {
                                premium_vip_days: editableInt(e.target.value, 365),
                              })
                            }
                            onBlur={(e) =>
                              handleUpdateTier(tier.key, {
                                premium_vip_days: clampInt(e.target.value, 0, 365),
                              })
                            }
                            className="h-8 text-xs font-mono bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-900 dark:text-slate-100"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 rounded-b-2xl flex items-center justify-end gap-3">
          <Button
            type="submit"
            size="sm"
            disabled={saving || loading}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-sm"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
            ) : (
              <Save className="w-4 h-4 me-1.5" />
            )}
            {saving
              ? t('s3.vault.admin.saving', { defaultValue: 'Saving...' })
              : t('s3.vault.admin.saveConfig', { defaultValue: 'Save Configuration' })}
          </Button>
        </div>
      </form>

      {/* 4. Rounds Ledger & Provably-Fair Audit Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              {t('s3.vault.admin.sectionRounds', {
                defaultValue: 'Rounds Ledger & Provably-Fair Audit (Recent 20)',
              })}
            </h3>
            <Badge
              variant="outline"
              className="text-[11px] border-slate-300 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] text-slate-700 dark:text-slate-200"
            >
              {rounds.length}
            </Badge>
          </div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />}
        </div>

        {rounds.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-300">
            {t('s3.vault.admin.roundsEmpty', {
              defaultValue: 'No Weekly Vault rounds recorded yet.',
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700/80">
                <tr>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colRoundNum', { defaultValue: 'Round #' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colStatus', { defaultValue: 'Status' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colDrawAt', { defaultValue: 'Draw At' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colWinning51', { defaultValue: 'Winning 5+1' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colEntriesSplit', {
                      defaultValue: 'Entries (Loyalty / Premium)',
                    })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colCoinsInOut', { defaultValue: 'Coins In / Out' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colGemsPaid', { defaultValue: 'Gems Paid' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colVipDaysPaid', { defaultValue: 'VIP Days' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colWinners', { defaultValue: 'Winners' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colProvablyFair', {
                      defaultValue: 'Commit Hash / Revealed Seed',
                    })}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80 bg-white dark:bg-[#0f131d]">
                {rounds.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <td className="p-3 font-mono font-black text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      #{r.round_number}
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        1–{r.main_max_number} + 1–{r.star_max_number}
                      </div>
                    </td>

                    <td className="p-3 whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className={`text-[11px] font-bold capitalize ${
                          ROUND_STATUS_STYLES[r.status] || COUPON_STATUS_STYLES.expired
                        }`}
                      >
                        {t(
                          ROUND_STATUS_LABEL_KEYS[r.status] ||
                            ROUND_STATUS_LABEL_KEYS.open,
                          { defaultValue: r.status }
                        )}
                      </Badge>
                    </td>

                    <td className="p-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {formatDateTime(r.drawn_at || r.draw_at, locale)}
                    </td>

                    <td className="p-3 whitespace-nowrap">
                      {Array.isArray(r.winning_main) && r.winning_main.length > 0 ? (
                        <div className="flex items-center gap-1" dir="ltr">
                          {r.winning_main.map((n) => (
                            <span
                              key={n}
                              className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 text-[11px] font-black text-slate-900 dark:text-slate-100"
                            >
                              {n}
                            </span>
                          ))}
                          <span className="inline-flex items-center justify-center gap-0.5 px-2 h-6 rounded-full bg-amber-50 dark:bg-[#1e1708] border border-amber-300 dark:border-amber-700/80 text-[11px] font-black text-amber-900 dark:text-amber-200">
                            <Star className="w-2.5 h-2.5" />
                            {r.winning_star}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {t('s3.vault.admin.pendingDrawLabel', {
                            defaultValue: 'Pending draw',
                          })}
                        </span>
                      )}
                    </td>

                    <td className="p-3 font-mono whitespace-nowrap">
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        {formatNum(r.loyalty_entries_count || 0, locale)}
                      </span>
                      <span className="text-slate-400 mx-1">/</span>
                      <span className="font-bold text-amber-700 dark:text-amber-300">
                        {formatNum(r.premium_entries_count || 0, locale)}
                      </span>
                    </td>

                    <td className="p-3 font-mono whitespace-nowrap">
                      <span className="text-slate-800 dark:text-slate-200">
                        {formatNum(r.coins_collected || 0, locale)}
                      </span>
                      <span className="text-slate-400 mx-1">/</span>
                      <span className="font-bold text-amber-700 dark:text-amber-300">
                        {formatNum(r.coins_paid || 0, locale)}
                      </span>
                    </td>

                    <td className="p-3 font-mono font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                      {formatNum(r.gems_paid || 0, locale)}
                    </td>

                    <td className="p-3 font-mono font-bold text-violet-700 dark:text-violet-300 whitespace-nowrap">
                      {formatNum(r.vip_days_paid || 0, locale)}
                    </td>

                    <td className="p-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatNum(r.winners_count || 0, locale)}
                    </td>

                    <td className="p-3 min-w-[230px]">
                      <div className="space-y-1 font-mono text-[11px]" dir="ltr">
                        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                            SHA
                          </span>
                          <span>{truncateMiddle(r.commit_hash, 8, 6)}</span>
                          {r.commit_hash && (
                            <button
                              type="button"
                              onClick={() => void handleCopyText(r.commit_hash)}
                              aria-label={t('s3.vault.admin.copyHashAria', {
                                defaultValue: 'Copy commit hash',
                              })}
                              className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {r.revealed_seed ? (
                          <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                            <span className="text-[10px] font-bold uppercase">SEED</span>
                            <span>{truncateMiddle(r.revealed_seed, 8, 6)}</span>
                            <button
                              type="button"
                              onClick={() => void handleCopyText(r.revealed_seed)}
                              aria-label={t('s3.vault.admin.copySeedAria', {
                                defaultValue: 'Copy revealed seed',
                              })}
                              className="p-0.5 rounded hover:bg-emerald-100 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400">
                            <Lock className="w-3 h-3" />
                            {t('s3.vault.admin.seedSealedLabel', {
                              defaultValue: 'Sealed until draw',
                            })}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. Prepaid Gift Coupons Audit Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ticket className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              {t('s3.vault.admin.sectionCoupons', {
                defaultValue: 'Prepaid External Gift Coupons Audit',
              })}
            </h3>
            <Badge
              variant="outline"
              className="text-[11px] border-slate-300 dark:border-slate-700/80 bg-white dark:bg-[#0f131d] text-slate-700 dark:text-slate-200"
            >
              {giftCodes.length}
            </Badge>
          </div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />}
        </div>

        {giftCodes.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-300">
            {t('s3.vault.admin.couponsEmpty', {
              defaultValue: 'No prepaid gift coupons have been issued yet.',
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700/80">
                <tr>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colCouponCode', { defaultValue: 'Code' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colSender', { defaultValue: 'Sender' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colClaimer', { defaultValue: 'Claimer' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colDedication', { defaultValue: 'Dedication' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colCoinsPaid', { defaultValue: 'Coins Paid' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colStatus', { defaultValue: 'Status' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colDates', { defaultValue: 'Created / Expires' })}
                  </th>
                  <th className="p-3 text-start font-bold">
                    {t('s3.vault.admin.colActions', { defaultValue: 'Actions' })}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80 bg-white dark:bg-[#0f131d]">
                {giftCodes.map((row) => {
                  const isRevoking = revokingCodeId === row.id;
                  const isConfirming = confirmRevokeId === row.id;
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <td className="p-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5" dir="ltr">
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                            {row.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(row.code)}
                            aria-label={t('s3.vault.admin.copyCodeAria', {
                              code: row.code,
                              defaultValue: `Copy ${row.code}`,
                            })}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="p-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.sender_name || '—'}
                        </div>
                        {row.sender_profile_id != null && (
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            #{row.sender_profile_id}
                          </div>
                        )}
                      </td>

                      <td className="p-3">
                        {row.claimed_by_name || row.claimed_by_profile_id != null ? (
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {row.claimed_by_name || '—'}
                            </div>
                            {row.claimed_by_profile_id != null && (
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                #{row.claimed_by_profile_id}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">—</span>
                        )}
                      </td>

                      <td className="p-3 max-w-[200px]">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {row.dedication_to || '—'}
                        </div>
                      </td>

                      <td className="p-3 font-mono font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                        {formatNum(row.price_coins_paid || 0, locale)}
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={`text-[11px] font-bold ${
                            COUPON_STATUS_STYLES[row.status] ||
                            COUPON_STATUS_STYLES.expired
                          }`}
                        >
                          {t(
                            COUPON_STATUS_LABEL_KEYS[row.status] ||
                              COUPON_STATUS_LABEL_KEYS.expired,
                            { defaultValue: row.status }
                          )}
                        </Badge>
                      </td>

                      <td className="p-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <div>{formatDateTime(row.created_at, locale)}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('s3.vault.admin.expiresShortPrefix', { defaultValue: 'Exp:' })}{' '}
                          {formatDateTime(row.expires_at, locale)}
                        </div>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        {row.status === 'unclaimed' ? (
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
                                {t('s3.vault.admin.confirmRevokeBtn', {
                                  defaultValue: 'Confirm Refund',
                                })}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isRevoking}
                                onClick={() => setConfirmRevokeId(null)}
                                className="h-7 px-2 text-[11px] bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-700 dark:text-slate-200"
                              >
                                {t('s3.vault.admin.cancelBtn', {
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
                              className="h-7 px-2.5 text-[11px] font-bold border-rose-300 dark:border-rose-700/80 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-[#2a0f17]"
                            >
                              <RotateCcw className="w-3 h-3 me-1" />
                              {t('s3.vault.admin.revokeRefund', {
                                defaultValue: 'Revoke & Refund',
                              })}
                            </Button>
                          )
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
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

      {/* Run Draw Now Confirmation Dialog */}
      <Dialog open={confirmDrawOpen} onOpenChange={setConfirmDrawOpen}>
        <DialogContent
          dir={i18n.dir()}
          className="bg-white dark:bg-[#0f131d] border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <span>
                {t('s3.vault.admin.confirmDrawTitle', {
                  round: activeRound?.round_number || '',
                  defaultValue: `Run Draw Now for Round #${activeRound?.round_number || ''}?`,
                })}
              </span>
            </DialogTitle>
            <DialogDescription className="text-slate-600 dark:text-slate-300 pt-1">
              {t('s3.vault.admin.confirmDrawBody', {
                round: activeRound?.round_number || '',
                entries: formatNum(activeEntriesTotal, locale),
                defaultValue:
                  'This will immediately reveal the committed seed, derive the winning 5+1 numbers, settle all tickets, credit winners, and open the next weekly round.',
              })}
            </DialogDescription>
          </DialogHeader>

          {activeRound && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-700/80 bg-amber-50 dark:bg-[#1e1708] p-3.5 space-y-1.5 text-xs text-amber-950 dark:text-amber-100">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">
                  {t('s3.vault.admin.activeRoundBadge', {
                    round: activeRound.round_number,
                    defaultValue: `Round #${activeRound.round_number}`,
                  })}
                </span>
                <span className="font-mono font-bold">
                  1–{activeRound.main_max_number} + 1–{activeRound.star_max_number}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>
                  {t('s3.vault.admin.kpiActiveEntries', {
                    defaultValue: 'Active Round Entries',
                  })}
                </span>
                <span className="font-mono font-bold">
                  {formatNum(activeRound.loyalty_entries_count || 0, locale)} /{' '}
                  {formatNum(activeRound.premium_entries_count || 0, locale)}
                </span>
              </div>
              <div className="text-[11px] font-mono text-amber-800 dark:text-amber-200 truncate" dir="ltr">
                SHA: {truncateMiddle(activeRound.commit_hash, 12, 10)}
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={runningDraw}
              onClick={() => setConfirmDrawOpen(false)}
              className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700/80 text-slate-800 dark:text-slate-100"
            >
              {t('s3.vault.admin.cancelBtn', { defaultValue: 'Cancel' })}
            </Button>
            <Button
              type="button"
              disabled={runningDraw || !activeRound?.id}
              onClick={() => void handleConfirmRunDraw()}
              data-testid="admin-vault-confirm-draw-btn"
              className="bg-amber-600 hover:bg-amber-500 text-white font-bold"
            >
              {runningDraw ? (
                <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
              ) : (
                <Play className="w-4 h-4 me-1.5" />
              )}
              {t('s3.vault.admin.runDrawNow', { defaultValue: 'Run Draw Now' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
