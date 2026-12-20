import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Play, RotateCcw, Save, Sparkles, Upload, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import {
  COIN_DROP_TIER_ORDER,
  DEFAULT_COIN_DROP_TIERS,
  adminSaveCoinDropTierConfig,
  buildCoinDropGiftPresentation,
  fetchCoinDropTierConfigs,
  getCoinDropTierMeta,
} from '@/lib/coinDropService';
import {
  detectAnimationAssetType,
  detectSuggestedAlphaLayout,
} from '@/lib/adminGiftPayload';
import { GIFT_SOUND_PRESETS, playGiftSound } from '@/lib/giftSoundEngine';

const TIER_RANGE_LABELS = {
  chest: { ar: '1,000 – 4,999 عملة', en: '1,000 – 4,999 coins' },
  plane: { ar: '5,000 – 24,999 عملة', en: '5,000 – 24,999 coins' },
  eagle: { ar: '25,000+ عملة', en: '25,000+ coins' },
};

export default function AdminCoinDropTiersPanel({ isAr = true, handleUploadFile, onPreview }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState(DEFAULT_COIN_DROP_TIERS);
  const [savingTier, setSavingTier] = useState(null);
  const [uploadingKey, setUploadingKey] = useState(null);
  const testSoundRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const map = await fetchCoinDropTierConfigs({ force: true });
      setDrafts(map);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل إعدادات مطر العملات' : 'Failed to load Coin Drop tiers',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [isAr, toast]);

  useEffect(() => {
    void load();
    return () => {
      testSoundRef.current?.stop?.();
      testSoundRef.current = null;
    };
  }, [load]);

  const updateField = (tier, patch) => {
    setDrafts((prev) => ({
      ...prev,
      [tier]: {
        ...prev[tier],
        ...patch,
      },
    }));
  };

  const notifyGlobalUpdate = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('famo:coin-drop-tiers-updated'));
    }
  };

  const handleSave = async (tier) => {
    const draft = drafts[tier];
    if (!draft) return;
    setSavingTier(tier);
    try {
      const updated = await adminSaveCoinDropTierConfig(tier, {
        name_en: draft.name_en,
        name_ar: draft.name_ar,
        badge_en: draft.badge_en || '',
        badge_ar: draft.badge_ar || '',
        icon_url: draft.icon_url || '',
        coin_icon_url: draft.coin_icon_url || '',
        animation_asset_url: draft.animation_asset_url || '',
        animation_asset_type: draft.animation_asset_type || '',
        animation_duration_ms: Number(draft.animation_duration_ms) || 5500,
        blend_mode: draft.blend_mode === 'normal' ? 'normal' : 'screen',
        alpha_layout: draft.alpha_layout === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none',
        sound_key: draft.sound_key || '',
        coin_count: Number(draft.coin_count) || 16,
        is_active: draft.is_active !== false,
      });
      if (updated) {
        updateField(tier, updated);
      }
      notifyGlobalUpdate();
      toast({
        title: isAr ? 'تم حفظ تصميم مطر العملات بنجاح' : 'Coin Drop tier saved',
        className: 'bg-green-50 border-green-200 text-green-800',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر الحفظ' : 'Save failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingTier(null);
    }
  };

  const handleReset = async (tier) => {
    const def = DEFAULT_COIN_DROP_TIERS[tier];
    if (!def) return;
    setSavingTier(tier);
    try {
      const updated = await adminSaveCoinDropTierConfig(tier, {
        name_en: def.name_en,
        name_ar: def.name_ar,
        badge_en: def.badge_en,
        badge_ar: def.badge_ar,
        icon_url: def.icon_url,
        coin_icon_url: def.coin_icon_url,
        animation_asset_url: '',
        animation_asset_type: '',
        animation_duration_ms: def.animation_duration_ms,
        blend_mode: 'screen',
        alpha_layout: 'none',
        sound_key: '',
        coin_count: def.coin_count,
        is_active: true,
      });
      if (updated) {
        updateField(tier, updated);
      } else {
        updateField(tier, def);
      }
      notifyGlobalUpdate();
      toast({
        title: isAr ? 'تمت استعادة التصميم الافتراضي' : 'Restored default design',
        className: 'bg-green-50 border-green-200 text-green-800',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذرت الاستعادة' : 'Reset failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingTier(null);
    }
  };

  const playSound = (soundKey) => {
    if (!soundKey) return;
    testSoundRef.current?.stop?.();
    testSoundRef.current = playGiftSound(soundKey, { muted: false });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-7 w-7 animate-spin text-amber-500" />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="admin-coin-drop-tiers-panel">
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
        {isAr
          ? 'يمكنك من هنا تغيير أيقونة كل مستوى لمطر العملات، وشكل العملة المتساقطة، ورفع أنيميشن خاص (فيديو MP4/WebM، أو RGB+Alpha، أو Lottie JSON/.lottie، أو GIF/PNG/SVG) ليظهر لحظة الإرسال في الغرف الصوتية والبث المباشر تماماً مثل أنيميشن الهدايا.'
          : 'Customize each Coin Drop tier icon, falling coin artwork, and launch animation (MP4/WebM, RGB+Alpha, Lottie JSON/.lottie, GIF/PNG/SVG) played in Voice Rooms and Live Broadcasts just like regular gifts.'}
      </div>

      <div className="grid grid-cols-1 gap-4">
        {COIN_DROP_TIER_ORDER.map((tier) => {
          const draft = drafts[tier] || DEFAULT_COIN_DROP_TIERS[tier];
          const meta = getCoinDropTierMeta(tier, isAr, { [tier]: draft });
          const isSaving = savingTier === tier;
          const rangeLabel = isAr ? TIER_RANGE_LABELS[tier].ar : TIER_RANGE_LABELS[tier].en;

          return (
            <div
              key={tier}
              data-testid={`admin-coin-drop-tier-${tier}`}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4"
            >
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-14 w-14 rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 flex items-center justify-center p-1.5 shrink-0">
                    <img
                      src={meta.assetUrl}
                      alt={meta.label}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-black text-slate-900 truncate">{meta.label}</h3>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        {rangeLabel}
                      </span>
                      {meta.hasCustomAnimation && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <Sparkles className="w-2.5 h-2.5" />
                          {isAr ? 'أنيميشن مخصص' : 'Custom Animation'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5" dir="ltr">
                      tier: {tier}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onPreview?.(buildCoinDropGiftPresentation(meta))}
                    className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  >
                    <Play className="w-3.5 h-3.5 me-1" />
                    {isAr ? 'معاينة' : 'Preview'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSaving}
                    onClick={() => handleReset(tier)}
                    className="text-slate-600"
                  >
                    <RotateCcw className="w-3.5 h-3.5 me-1" />
                    {isAr ? 'افتراضي' : 'Reset'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSaving}
                    onClick={() => handleSave(tier)}
                    className="bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                    ) : (
                      <Save className="w-3.5 h-3.5 me-1" />
                    )}
                    {isAr ? 'حفظ' : 'Save'}
                  </Button>
                </div>
              </div>

              {/* Names */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">{isAr ? 'الاسم بالعربية' : 'Arabic Name'}</Label>
                  <Input
                    value={draft.name_ar || ''}
                    onChange={(e) => updateField(tier, { name_ar: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">{isAr ? 'الاسم بالإنجليزية' : 'English Name'}</Label>
                  <Input
                    value={draft.name_en || ''}
                    onChange={(e) => updateField(tier, { name_en: e.target.value })}
                    className="mt-1"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Icon & Falling Coin Icon */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">{isAr ? 'أيقونة المستوى (Icon URL)' : 'Tier Icon URL'}</Label>
                  <div className="flex gap-2 items-center">
                    <Input
                      value={draft.icon_url || ''}
                      onChange={(e) => updateField(tier, { icon_url: e.target.value })}
                      placeholder="/gifts/coin-drop/..."
                      className="flex-1 text-xs"
                      dir="ltr"
                    />
                    <label className="cursor-pointer shrink-0">
                      <input
                        type="file"
                        accept="image/*,.svg,.gif"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            handleUploadFile(
                              file,
                              'Gifts',
                              'coin-drop/icons',
                              (url) => updateField(tier, { icon_url: url }),
                              (busy) => setUploadingKey(busy ? `${tier}:icon` : null)
                            );
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingKey === `${tier}:icon`}
                        asChild
                      >
                        <span>
                          {uploadingKey === `${tier}:icon` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <>
                              <Upload className="w-3.5 h-3.5 me-1" />
                              {isAr ? 'رفع' : 'Upload'}
                            </>
                          )}
                        </span>
                      </Button>
                    </label>
                  </div>
                  {draft.icon_url && (
                    <img
                      src={draft.icon_url}
                      alt=""
                      className="w-12 h-12 object-contain rounded-lg border bg-slate-50 p-1"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {isAr ? 'أيقونة العملة المتساقطة (Falling Coin)' : 'Falling Coin Icon URL'}
                  </Label>
                  <div className="flex gap-2 items-center">
                    <Input
                      value={draft.coin_icon_url || ''}
                      onChange={(e) => updateField(tier, { coin_icon_url: e.target.value })}
                      placeholder="/gifts/coin-drop/famo-coin.svg"
                      className="flex-1 text-xs"
                      dir="ltr"
                    />
                    <label className="cursor-pointer shrink-0">
                      <input
                        type="file"
                        accept="image/*,.svg,.gif"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            handleUploadFile(
                              file,
                              'Gifts',
                              'coin-drop/coins',
                              (url) => updateField(tier, { coin_icon_url: url }),
                              (busy) => setUploadingKey(busy ? `${tier}:coin` : null)
                            );
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingKey === `${tier}:coin`}
                        asChild
                      >
                        <span>
                          {uploadingKey === `${tier}:coin` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <>
                              <Upload className="w-3.5 h-3.5 me-1" />
                              {isAr ? 'رفع' : 'Upload'}
                            </>
                          )}
                        </span>
                      </Button>
                    </label>
                  </div>
                  {draft.coin_icon_url && (
                    <img
                      src={draft.coin_icon_url}
                      alt=""
                      className="w-12 h-12 object-contain rounded-lg border bg-slate-50 p-1"
                    />
                  )}
                </div>
              </div>

              {/* Custom Animation Asset */}
              <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <Label className="text-xs font-bold">
                  {isAr
                    ? 'ملف أنيميشن الإرسال (فيديو MP4/WebM، Lottie .json/.lottie، GIF، PNG، SVG)'
                    : 'Launch Animation Asset (MP4/WebM, Lottie .json/.lottie, GIF, PNG, SVG)'}
                </Label>
                <div className="flex gap-2 items-center">
                  <Input
                    value={draft.animation_asset_url || ''}
                    onChange={(e) => {
                      const nextUrl = e.target.value;
                      const detected = detectAnimationAssetType(nextUrl);
                      const suggestedAlpha = detectSuggestedAlphaLayout(nextUrl);
                      updateField(tier, {
                        animation_asset_url: nextUrl,
                        ...(detected ? { animation_asset_type: detected } : {}),
                        ...(suggestedAlpha === 'sbs_rgb_alpha'
                          ? { alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' }
                          : {}),
                      });
                    }}
                    placeholder={isAr ? 'اتركه فارغاً لاستخدام حركة SVG الافتراضية' : 'Leave empty to use default SVG animation'}
                    className="flex-1 text-xs bg-white"
                    dir="ltr"
                  />
                  <label className="cursor-pointer shrink-0">
                    <input
                      type="file"
                      accept=".mp4,.webm,.gif,.json,.lottie,image/*,video/mp4,video/webm,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          const detected = detectAnimationAssetType(file.name, file.type);
                          const suggestedAlpha = detectSuggestedAlphaLayout(file.name);
                          handleUploadFile(
                            file,
                            'Gifts',
                            'coin-drop/animations',
                            (url) =>
                              updateField(tier, {
                                animation_asset_url: url,
                                animation_asset_type: detected || detectAnimationAssetType(url) || '',
                                ...(suggestedAlpha === 'sbs_rgb_alpha'
                                  ? { alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' }
                                  : {}),
                              }),
                            (busy) => setUploadingKey(busy ? `${tier}:anim` : null)
                          );
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingKey === `${tier}:anim`}
                      asChild
                    >
                      <span>
                        {uploadingKey === `${tier}:anim` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5 me-1" />
                            {isAr ? 'رفع أنيميشن' : 'Upload Animation'}
                          </>
                        )}
                      </span>
                    </Button>
                  </label>
                </div>

                {draft.animation_asset_type ? (
                  <p className="text-[10px] font-mono text-slate-600" dir="ltr">
                    type: {draft.animation_asset_type}
                  </p>
                ) : null}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div>
                    <Label className="text-[11px]">{isAr ? 'وضع الدمج' : 'Blend Mode'}</Label>
                    <select
                      className="w-full border rounded-lg px-2 py-1.5 text-xs bg-white mt-1"
                      value={draft.blend_mode || 'screen'}
                      onChange={(e) => updateField(tier, { blend_mode: e.target.value })}
                    >
                      <option value="screen">Screen (#000)</option>
                      <option value="normal">Normal</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-[11px]">{isAr ? 'تنسيق الشفافية' : 'Alpha Layout'}</Label>
                    <select
                      className="w-full border rounded-lg px-2 py-1.5 text-xs bg-white mt-1"
                      value={draft.alpha_layout === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none'}
                      onChange={(e) => {
                        const next = e.target.value === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none';
                        updateField(tier, {
                          alpha_layout: next,
                          ...(next === 'sbs_rgb_alpha' ? { blend_mode: 'normal' } : {}),
                        });
                      }}
                    >
                      <option value="none">{isAr ? 'قياسي' : 'Standard'}</option>
                      <option value="sbs_rgb_alpha">RGB + Alpha 16:9</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-[11px]">{isAr ? 'مدة الأنيميشن (ms)' : 'Duration (ms)'}</Label>
                    <Input
                      type="number"
                      min="1500"
                      max="15000"
                      step="500"
                      value={draft.animation_duration_ms ?? 5500}
                      onChange={(e) =>
                        updateField(tier, {
                          animation_duration_ms: parseInt(e.target.value, 10) || 5500,
                        })
                      }
                      className="mt-1 text-xs bg-white h-8"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px]">{isAr ? 'عدد العملات المتساقطة' : 'Falling Coins'}</Label>
                    <Input
                      type="number"
                      min="6"
                      max="40"
                      value={draft.coin_count ?? 16}
                      onChange={(e) =>
                        updateField(tier, {
                          coin_count: parseInt(e.target.value, 10) || 16,
                        })
                      }
                      className="mt-1 text-xs bg-white h-8"
                    />
                  </div>
                </div>
              </div>

              {/* Sound */}
              <div className="space-y-1.5">
                <Label className="text-xs">{isAr ? 'المؤثر الصوتي (اختياري)' : 'Sound Effect (optional)'}</Label>
                <div className="flex flex-wrap gap-2 items-center">
                  <select
                    className="border rounded-lg px-2.5 py-1.5 text-xs bg-white min-w-[160px]"
                    value={
                      GIFT_SOUND_PRESETS.includes(draft.sound_key)
                        ? draft.sound_key
                        : draft.sound_key
                          ? '__custom__'
                          : ''
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        updateField(tier, { sound_key: e.target.value });
                      }
                    }}
                  >
                    <option value="">{isAr ? 'بدون صوت إضافي' : 'None'}</option>
                    {GIFT_SOUND_PRESETS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                    {draft.sound_key && !GIFT_SOUND_PRESETS.includes(draft.sound_key) && (
                      <option value="__custom__">{draft.sound_key}</option>
                    )}
                  </select>
                  <Input
                    value={draft.sound_key || ''}
                    onChange={(e) => updateField(tier, { sound_key: e.target.value })}
                    placeholder="https://.../sound.mp3"
                    className="flex-1 text-xs min-w-[180px]"
                    dir="ltr"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!draft.sound_key}
                    onClick={() => playSound(draft.sound_key)}
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </Button>
                  <label className="cursor-pointer shrink-0">
                    <input
                      type="file"
                      accept=".mp3,.wav,audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          handleUploadFile(
                            file,
                            'room-songs',
                            'gift-sounds',
                            (url) => updateField(tier, { sound_key: url }),
                            (busy) => setUploadingKey(busy ? `${tier}:sound` : null)
                          );
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingKey === `${tier}:sound`}
                      asChild
                    >
                      <span>
                        {uploadingKey === `${tier}:sound` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5 me-1" />
                            {isAr ? 'رفع صوت' : 'Upload Audio'}
                          </>
                        )}
                      </span>
                    </Button>
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
