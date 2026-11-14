import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Film,
  Gem,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  Mic,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import {
  AI_VIDEO_COIN_PRICE,
  getVipAiQuotaInfo,
} from '@/utils/vip';
import {
  AI_ASPECT_RATIOS,
  AI_VIDEO_DURATIONS,
  AI_VIDEO_STYLES,
  generateAiVideo,
} from '@/lib/aiVideoRenderer';

export function VipDiamondAiBadge({ className = '', compact = false }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const info = getVipAiQuotaInfo(user);

  if (info.isUnlimited) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full border border-emerald-300/60 bg-gradient-to-r from-emerald-500 via-teal-600 to-cyan-600 font-extrabold text-white shadow-sm whitespace-nowrap',
          compact ? 'px-1.5 py-0.5 text-[9px] leading-none' : 'px-2 py-0.5 text-[10px] leading-tight',
          className
        )}
      >
        <InfinityIcon className={cn(compact ? 'h-2.5 w-2.5' : 'h-3 w-3', 'shrink-0')} aria-hidden="true" />
        <span>
          {info.isStaff
            ? t('studio_ai.ai.badge_staff_unlimited', { defaultValue: 'Staff ∞' })
            : t('studio_ai.ai.badge_vip5_unlimited', { defaultValue: 'VIP 5 ∞' })}
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-gradient-to-r from-amber-500 via-indigo-600 to-fuchsia-600 font-extrabold text-white shadow-sm whitespace-nowrap',
        compact ? 'px-1.5 py-0.5 text-[9px] leading-none' : 'px-2 py-0.5 text-[10px] leading-tight',
        className
      )}
    >
      <Coins className={cn(compact ? 'h-2.5 w-2.5' : 'h-3 w-3', 'shrink-0 text-amber-100')} aria-hidden="true" />
      <span>
        {compact
          ? `${AI_VIDEO_COIN_PRICE}🪙 / VIP`
          : t('studio_ai.ai.badge_coins_or_vip', {
              coins: AI_VIDEO_COIN_PRICE,
              defaultValue: `${AI_VIDEO_COIN_PRICE} Coins / VIP`,
            })}
      </span>
    </span>
  );
}

const PROMPT_CHIP_KEYS = [
  'studio_ai.ai.chip_1',
  'studio_ai.ai.chip_2',
  'studio_ai.ai.chip_3',
  'studio_ai.ai.chip_4',
];

export default function AiVideoGeneratorModal({
  open,
  onOpenChange,
  defaultAspectRatio = '9:16',
  lockAspectRatio = false,
  bypassVipGate = false,
  initialPrompt = '',
  onGenerated,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshUserProfile } = useAuth();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const localFallback = getVipAiQuotaInfo(user, { bypassVipGate });

  const [entitlement, setEntitlement] = useState(null);
  const [loadingEntitlement, setLoadingEntitlement] = useState(false);

  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [style, setStyle] = useState('cinematic');
  const [aspectRatio, setAspectRatio] = useState(lockAspectRatio ? '9:16' : defaultAspectRatio);
  const [durationSec, setDurationSec] = useState(9);
  const [includeVoiceover, setIncludeVoiceover] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [step, setStep] = useState('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const abortRef = useRef(null);

  const fetchEntitlement = useCallback(async () => {
    if (!user?.id) return;
    setLoadingEntitlement(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_ai_video_entitlement');
      if (!rpcErr && data?.success) {
        setEntitlement(data);
      }
    } catch {
      /* Fallback to localFallback */
    } finally {
      setLoadingEntitlement(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (open) {
      setAspectRatio(lockAspectRatio ? '9:16' : defaultAspectRatio);
      if (initialPrompt) setPrompt(initialPrompt);
      void fetchEntitlement();
    }
  }, [open, defaultAspectRatio, lockAspectRatio, initialPrompt, fetchEntitlement]);

  useEffect(() => {
    if (!result?.file) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(result.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    []
  );

  const isStaff = Boolean(bypassVipGate || entitlement?.is_staff || localFallback.isStaff);
  const vipTier = Number(entitlement?.vip_tier ?? localFallback.vipTier ?? 0);
  const isUnlimited = Boolean(isStaff || entitlement?.is_unlimited || localFallback.isUnlimited || vipTier >= 5);
  const monthlyLimit = isUnlimited
    ? -1
    : Number(entitlement?.monthly_limit ?? localFallback.monthlyLimit ?? 0);
  const usedThisMonth = Number(entitlement?.used_this_month ?? 0);
  const remainingFree = isUnlimited
    ? -1
    : entitlement
      ? Math.max(0, Number(entitlement.remaining_free ?? 0))
      : Math.max(0, monthlyLimit - usedThisMonth);
  const coinPrice = Number(entitlement?.coin_price || AI_VIDEO_COIN_PRICE);
  const walletCoins = Number(entitlement?.wallet_coins ?? localFallback.walletCoins ?? 0);

  const canGenerateFree = isUnlimited || remainingFree > 0;
  const canGenerateCoins = walletCoins >= coinPrice;
  const canGenerate = canGenerateFree || canGenerateCoins;

  const handleClose = (nextOpen) => {
    if (!nextOpen && generating) {
      abortRef.current?.abort();
      setGenerating(false);
    }
    onOpenChange?.(nextOpen);
  };

  const handleGenerate = async () => {
    if (generating || !prompt.trim()) return;
    if (!canGenerate) {
      setError(
        t('studio_ai.ai.err_insufficient_coins', {
          coins: coinPrice,
          balance: walletCoins,
          defaultValue: `رصيدك الحالي (${walletCoins} كوينز) غير كافٍ. يتطلب إنشاء الفيديو ${coinPrice} كوينز أو باقة VIP متاحة.`,
        })
      );
      return;
    }

    setError('');
    setResult(null);
    setGenerating(true);
    setStep('storyboard');
    setProgress(0.05);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const generated = await generateAiVideo({
        prompt: prompt.trim(),
        style,
        aspectRatio: lockAspectRatio ? '9:16' : aspectRatio,
        durationSec,
        language: i18n.language || 'en',
        includeVoiceover,
        adminContext: Boolean(bypassVipGate || isStaff),
        preferCoins: !canGenerateFree,
        onStep: setStep,
        onProgress: setProgress,
        signal: controller.signal,
      });
      setResult(generated);
      setStep('done');
      void fetchEntitlement();
      if (user?.id) {
        void refreshUserProfile?.(user.id);
      }
    } catch (err) {
      setError(err?.message || t('studio_ai.ai.err_generation_failed'));
      setStep('idle');
      void fetchEntitlement();
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const handleAccept = () => {
    if (!result) return;
    onGenerated?.(result);
    setResult(null);
    setStep('idle');
    setProgress(0);
    onOpenChange?.(false);
  };

  const stepLabel =
    step === 'storyboard'
      ? t('studio_ai.ai.step_storyboard')
      : step === 'scenes'
        ? t('studio_ai.ai.step_scenes')
        : step === 'render'
          ? t('studio_ai.ai.step_render')
          : t('studio_ai.ai.step_done');

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-[calc(100vw-1rem)] max-h-[90dvh] overflow-y-auto border-indigo-100 bg-white p-4 sm:p-5 text-gray-900 sm:max-w-xl rounded-2xl"
      >
        <DialogHeader className="text-start">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-base sm:text-lg font-bold text-gray-900 pr-7">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white shadow-sm shrink-0">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>{t('studio_ai.ai.modal_title')}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
              ✦ Gemini Veo
            </span>
            <VipDiamondAiBadge />
          </DialogTitle>
          <DialogDescription className="text-xs text-gray-500">
            {t('studio_ai.ai.modal_subtitle')}
          </DialogDescription>
        </DialogHeader>

        {/* Entitlement & 300-Coin / VIP Quota Status Banner */}
        <div
          className={cn(
            'mt-1 rounded-2xl border p-3.5 text-xs space-y-2',
            isUnlimited
              ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 text-emerald-950'
              : canGenerateFree
                ? 'border-indigo-200 bg-gradient-to-r from-indigo-50 via-purple-50 to-fuchsia-50 text-indigo-950'
                : canGenerateCoins
                  ? 'border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50 to-yellow-50 text-amber-950'
                  : 'border-rose-200 bg-gradient-to-r from-rose-50 via-orange-50 to-amber-50 text-rose-950'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              {isStaff ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>
                    {t('studio_ai.ai.entitlement_staff_unlimited', {
                      defaultValue: 'صلاحية الإدارة (Staff): إنشاء فيديوهات AI مجاناً بلا قيود ∞',
                    })}
                  </span>
                </>
              ) : isUnlimited ? (
                <>
                  <Gem className="h-4 w-4 text-teal-600 shrink-0" aria-hidden="true" />
                  <span>
                    {t('studio_ai.ai.entitlement_vip5_unlimited', {
                      defaultValue: 'باقة VIP 5 Diamond Elite: استخدام مجاني غير محدود ∞',
                    })}
                  </span>
                </>
              ) : canGenerateFree ? (
                <>
                  <Crown className="h-4 w-4 text-indigo-600 shrink-0" aria-hidden="true" />
                  <span>
                    {t('studio_ai.ai.entitlement_vip_quota', {
                      tier: vipTier,
                      remaining: remainingFree,
                      limit: monthlyLimit,
                      defaultValue: `باقة VIP ${vipTier}: متبقي لك ${remainingFree} من ${monthlyLimit} فيديو مجاني هذا الشهر`,
                    })}
                  </span>
                </>
              ) : (
                <>
                  <Coins className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                  <span>
                    {t('studio_ai.ai.entitlement_direct_coins', {
                      coins: coinPrice,
                      defaultValue: `الدفع المباشر: ${coinPrice} كوينز لكل فيديو ذكاء اصطناعي`,
                    })}
                  </span>
                </>
              )}
            </div>

            {!isStaff && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/90 border border-black/10 px-2.5 py-0.5 text-[11px] font-extrabold text-gray-800">
                <Coins className="h-3 w-3 text-amber-500" aria-hidden="true" />
                {loadingEntitlement ? '...' : `${walletCoins.toLocaleString()} 🪙`}
              </span>
            )}
          </div>

          {!isUnlimited && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-85 pt-0.5 border-t border-black/5">
              <span>
                {t('studio_ai.ai.vip_tiers_summary', {
                  defaultValue:
                    'حصص VIP الشهرية المجانية: VIP 1 (2) · VIP 2 (4) · VIP 3 (10) · VIP 4 (25) · VIP 5 (بلا حدود ∞)',
                })}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange?.(false);
                    navigate('/store');
                  }}
                  className="rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-white hover:bg-amber-600 transition cursor-pointer"
                >
                  {t('studio_ai.ai.topup_coins_btn', { defaultValue: 'شحن كوينز' })}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange?.(false);
                    navigate('/plans');
                  }}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 font-bold text-white hover:bg-indigo-700 transition cursor-pointer"
                >
                  {t('studio_ai.ai.upgrade_vip_short', { defaultValue: 'ترقية VIP' })}
                </button>
              </div>
            </div>
          )}
        </div>

        {!result ? (
          <div className="mt-2 space-y-4">
            {/* Prompt Input */}
            <div className="space-y-2">
              <label htmlFor="ai-video-prompt" className="block text-xs font-semibold text-gray-800">
                {t('studio_ai.ai.prompt_label')}
              </label>
              <textarea
                id="ai-video-prompt"
                dir="auto"
                rows={3}
                maxLength={600}
                disabled={generating}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  if (error) setError('');
                }}
                placeholder={t('studio_ai.ai.prompt_placeholder')}
                className="w-full resize-none rounded-2xl border border-gray-200 bg-gray-50/80 p-3.5 text-sm text-gray-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
              />
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-gray-500">
                  {t('studio_ai.ai.chips_heading')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PROMPT_CHIP_KEYS.map((chipKey) => {
                    const chipText = t(chipKey);
                    return (
                      <button
                        key={chipKey}
                        type="button"
                        disabled={generating}
                        onClick={() => {
                          setPrompt(chipText);
                          setError('');
                        }}
                        className="rounded-full border border-indigo-100 bg-indigo-50/70 px-3 py-1 text-start text-xs font-medium text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                      >
                        ✨ {chipText}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Visual Style Selector */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-gray-800">
                {t('studio_ai.ai.style_label')}
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {AI_VIDEO_STYLES.map((item) => {
                  const active = style === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={generating}
                      aria-pressed={active}
                      onClick={() => setStyle(item.id)}
                      className={cn(
                        'flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-xs font-semibold transition cursor-pointer',
                        active
                          ? `border-transparent bg-gradient-to-br ${item.accent} text-white shadow-sm`
                          : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                      )}
                    >
                      <span className="text-base" aria-hidden="true">
                        {item.icon}
                      </span>
                      <span className="truncate max-w-full">{t(item.labelKey)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aspect Ratio & Duration */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="flex items-center gap-1 text-xs font-semibold text-gray-800">
                  <Film className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                  {t('studio_ai.ai.ratio_label')}
                </span>
                {lockAspectRatio ? (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800">
                    <Lock className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                    <span>9:16 {t('studio_ai.ai.ratio_vertical')}</span>
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    {AI_ASPECT_RATIOS.map((ratio) => (
                      <button
                        key={ratio.id}
                        type="button"
                        disabled={generating}
                        aria-pressed={aspectRatio === ratio.id}
                        onClick={() => setAspectRatio(ratio.id)}
                        className={cn(
                          'flex-1 rounded-xl border px-2 py-2 text-xs font-semibold transition cursor-pointer',
                          aspectRatio === ratio.id
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                        )}
                      >
                        {t(ratio.labelKey)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="flex items-center gap-1 text-xs font-semibold text-gray-800">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                  {t('studio_ai.ai.duration_label')}
                </span>
                <div className="flex gap-1.5">
                  {AI_VIDEO_DURATIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={generating}
                      aria-pressed={durationSec === sec}
                      onClick={() => setDurationSec(sec)}
                      className={cn(
                        'flex-1 rounded-xl border px-2 py-2 text-xs font-semibold transition cursor-pointer',
                        durationSec === sec
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                      )}
                    >
                      {t('studio_ai.ai.duration_seconds', { seconds: sec })}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* AI Voiceover Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <label htmlFor="ai-voiceover-switch" className="block text-xs font-semibold text-gray-900">
                    {t('studio_ai.ai.voiceover_label')}
                  </label>
                  <p className="text-[11px] text-gray-500">{t('studio_ai.ai.voiceover_hint')}</p>
                </div>
              </div>
              <Switch
                id="ai-voiceover-switch"
                disabled={generating}
                checked={includeVoiceover}
                onCheckedChange={setIncludeVoiceover}
              />
            </div>

            {/* Progress Card */}
            {generating && (
              <div
                role="status"
                className="space-y-2.5 rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-fuchsia-50 p-4"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-indigo-900">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-hidden="true" />
                    {stepLabel}
                  </span>
                  <span>{Math.round(progress * 100)}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-100">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-600 to-fuchsia-600 transition-all duration-300"
                    style={{ width: `${Math.max(6, Math.round(progress * 100))}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-gray-500">
                  <span className={cn(step === 'storyboard' && 'font-bold text-indigo-700')}>
                    1. {t('studio_ai.ai.step_short_storyboard')}
                  </span>
                  <span className={cn(step === 'scenes' && 'font-bold text-indigo-700')}>
                    2. {t('studio_ai.ai.step_short_scenes')}
                  </span>
                  <span className={cn(step === 'render' && 'font-bold text-indigo-700')}>
                    3. {t('studio_ai.ai.step_short_render')}
                  </span>
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {error}
              </p>
            )}

            {/* Action Buttons */}
            <div className="flex gap-2 pt-1">
              {generating ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  {t('studio_ai.ai.cancel_btn')}
                </button>
              ) : canGenerate ? (
                <button
                  type="button"
                  disabled={!prompt.trim()}
                  onClick={handleGenerate}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 py-3 text-sm font-semibold text-white shadow-md transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Wand2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {canGenerateFree
                      ? t('studio_ai.ai.generate_free_btn', {
                          defaultValue: 'إنشاء فيديو الذكاء الاصطناعي (مجاناً)',
                        })
                      : t('studio_ai.ai.generate_coins_btn', {
                          coins: coinPrice,
                          defaultValue: `إنشاء فيديو الذكاء الاصطناعي (${coinPrice} 🪙)`,
                        })}
                  </span>
                </button>
              ) : (
                <div className="flex w-full gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange?.(false);
                      navigate('/store');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 py-3 px-3 text-xs sm:text-sm font-extrabold text-white shadow-md hover:opacity-95 cursor-pointer"
                  >
                    <Coins className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {t('studio_ai.ai.buy_coins_for_video', {
                        coins: coinPrice,
                        defaultValue: `شحن ${coinPrice} كوينز للإنشاء`,
                      })}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange?.(false);
                      navigate('/plans');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 py-3 px-3 text-xs sm:text-sm font-extrabold text-white shadow-md hover:opacity-95 cursor-pointer"
                  >
                    <Crown className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {t('studio_ai.ai.vip_upgrade_btn', {
                        defaultValue: 'ترقية VIP للحصص المجانية',
                      })}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Result Preview & Handoff to Studio Editor */
          <div className="mt-2 space-y-4">
            <div className="overflow-hidden rounded-2xl bg-gray-950">
              <video
                src={previewUrl || undefined}
                controls
                autoPlay
                playsInline
                className="mx-auto max-h-[58vh] w-full object-contain"
              />
            </div>

            {result.suggestedCaption && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-gray-800">
                <span className="mb-1 block font-semibold text-indigo-700">
                  {t('studio_ai.ai.generated_caption_label')}
                </span>
                <p dir="auto" className="whitespace-pre-wrap">
                  {result.suggestedCaption}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setStep('idle');
                }}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t('studio_ai.ai.regenerate_btn')}
              </button>
              <button
                type="button"
                onClick={handleAccept}
                className="inline-flex flex-[2] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-md hover:opacity-95 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {t('studio_ai.ai.use_video_btn')}
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
