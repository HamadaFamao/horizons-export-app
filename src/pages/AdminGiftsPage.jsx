import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import { adminGrantGiftToUserBag } from '@/lib/economyService';
import { AR_ACCESSORY_PRESETS } from '@/lib/faceArEngine';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';
import AdminCoinDropTiersPanel from '@/components/admin/AdminCoinDropTiersPanel';
import GiftPresentation from '@/components/gifts/GiftPresentation';
import { resolveVideoAlphaLayout } from '@/lib/giftPresentation';
import {
  calculateRewardLevel,
  isBagGiftRecord,
  detectAnimationAssetType,
  detectSuggestedAlphaLayout,
  giftToFormState,
  buildGiftCreatePayload,
  buildGiftUpdatePatch,
  toDateTimeLocalValue,
  fromDateTimeLocalValue,
} from '@/lib/adminGiftPayload';
import {
  isSeasonalItemActiveNow,
  getSeasonalBadgeLabel,
  formatRemainingValidity,
} from '@/lib/seasonalCatalog';
import { GIFT_SOUND_PRESETS, playGiftSound } from '@/lib/giftSoundEngine';
import { Pencil, Trash2, Plus, Loader2, Upload, Gift, Sparkles, ArrowUpRight, Play, Volume2, Calendar, Clock, Gem, Power } from 'lucide-react';

const TAB_RULES = {
  small: {
    category: 'general',
    is_lucky: false,
    is_vip_only: false,
    is_exclusive: false,
    bag_only: false,
    gems_formula: (cost) => cost,
    animation_type: 'floating',
    effect_level: 'small',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: false,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: true,
  },
  medium: {
    category: 'general',
    is_lucky: false,
    is_vip_only: false,
    is_exclusive: false,
    bag_only: false,
    gems_formula: (cost) => cost,
    animation_type: 'sparkle',
    effect_level: 'medium',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: false,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: true,
  },
  grand: {
    category: 'general',
    is_lucky: false,
    is_vip_only: false,
    is_exclusive: false,
    bag_only: false,
    gems_formula: (cost) => cost,
    animation_type: 'fullscreen',
    effect_level: 'global',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: true,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: true,
  },
  live_ar: {
    category: 'general',
    is_lucky: false,
    is_vip_only: false,
    is_exclusive: false,
    bag_only: false,
    gems_formula: (cost) => cost,
    animation_type: 'sparkle',
    effect_level: 'large',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: false,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: false,
    live_ar_enabled: true,
  },
  vip: {
    category: 'general',
    is_lucky: false,
    is_vip_only: true,
    is_exclusive: false,
    bag_only: false,
    gems_formula: (cost) => cost,
    animation_type: 'burst',
    effect_level: 'large',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: true,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: true,
  },
  lucky: {
    category: 'general',
    is_lucky: true,
    is_vip_only: false,
    is_exclusive: false,
    bag_only: false,
    gems_formula: (cost) => Math.round(cost * 0.10),
    animation_type: 'sparkle',
    effect_level: 'medium',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: false,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: true,
  },
  exclusive: {
    category: 'general',
    is_lucky: false,
    is_vip_only: false,
    is_exclusive: true,
    bag_only: false,
    gems_formula: (cost) => cost,
    animation_type: 'fullscreen',
    effect_level: 'global',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: true,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: true,
  },
  bag: {
    category: 'slot',
    is_lucky: false,
    is_vip_only: false,
    is_exclusive: false,
    bag_only: true,
    gems_formula: (cost) => cost,
    animation_type: 'burst',
    effect_level: 'medium',
    show_in_room_overlay: true,
    show_in_room_chat: true,
    show_in_global_ticker: false,
    is_room_gift_enabled: false,
    is_profile_gift_enabled: false,
  },
  all: null,
};

const AR_GIFT_PRESETS = AR_ACCESSORY_PRESETS.filter((p) => p.id !== 'none');

export default function AdminGiftsPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { permissions, staffRole, loading: permLoading } = useAdminPermissions() || {};
  const isTopManager =
    user?.isadmin === true || staffRole === 'manager' || staffRole === 'super_admin';
  const canManageGifts = isTopManager || permissions?.can_manage_gifts === true;

  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const [gifts, setGifts] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [uploadingAnimation, setUploadingAnimation] = useState(false);
  const [uploadingSound, setUploadingSound] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [giftToDelete, setGiftToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedGift, setSelectedGift] = useState(null);
  const [previewGift, setPreviewGift] = useState(null);
  const [previewSeq, setPreviewSeq] = useState(0);
  const [form, setForm] = useState(getEmptyFormData);
  const [exclusiveTargetUser, setExclusiveTargetUser] = useState(null);
  const exclusiveLookupSeqRef = React.useRef(0);
  const [quickTogglingId, setQuickTogglingId] = useState(null);
  const testSoundRef = React.useRef(null);

  const playTestSound = (soundKey) => {
    testSoundRef.current?.stop?.();
    testSoundRef.current = playGiftSound(soundKey, { muted: false });
  };

  useEffect(() => {
    return () => {
      testSoundRef.current?.stop?.();
      testSoundRef.current = null;
    };
  }, []);

  const openGiftPreview = (giftObj) => {
    setPreviewSeq((n) => n + 1);
    setPreviewGift(giftObj);
  };

  // Grant Gift to User Bag Dialog state
  const [bagGrantOpen, setBagGrantOpen] = useState(false);
  const [bagTargetUser, setBagTargetUser] = useState(null);
  const [bagGiftId, setBagGiftId] = useState('');
  const [bagQty, setBagQty] = useState(1);
  const [bagReason, setBagReason] = useState('');
  const [bagDurationPreset, setBagDurationPreset] = useState('permanent');
  const [bagCustomDays, setBagCustomDays] = useState('');
  const [bagGrantBusy, setBagGrantBusy] = useState(false);

  const { toast } = useToast();

  function getEmptyFormData() {
    return {
      code: '',
      name_en: '',
      name_ar: '',
      category: 'general',
      is_vip_only: false,
      is_lucky: false,
      is_exclusive: false,
      exclusive_user_id: null,
      exclusive_valid_until: null,
      bag_only: false,
      cost: 50,
      gems_awarded: 50,
      reward_level: 5,
      icon_url: '',
      animation_asset_url: '',
      animation_type: 'floating',
      animation_asset_type: 'image/svg+xml',
      animation_duration_ms: 3000,
      effect_level: 'small',
      show_in_room_overlay: true,
      show_in_room_chat: true,
      show_in_global_ticker: false,
      overlay_image_url: '',
      ticker_image_url: '',
      sound_key: '',
      repeat_sound: false,
      blend_mode: 'screen',
      alpha_layout: 'none',
      is_room_gift_enabled: true,
      is_profile_gift_enabled: true,
      is_active: true,
      sort_order: 0,
      chat_unlock_hours: 0,
      is_seasonal: false,
      season_label_en: '',
      season_label_ar: '',
      season_starts_at: null,
      season_ends_at: null,
      season_manual_active: false,
      pin_priority: 0,
      live_ar_enabled: false,
      live_ar_preset: 'royal_crown',
      live_ar_duration_ms: 8000,
      existingMetadata: {},
    };
  }

  const TABS = [
    { key: 'all', label: t('phase8.admin_gifts.tab_all'), desc: t('phase8.admin_gifts.desc_all'), filter: () => true },
    {
      key: 'small',
      label: t('phase8.admin_gifts.tab_small'),
      desc: t('phase8.admin_gifts.desc_small'),
      filter: (g) => g.category === 'general' && !g.is_lucky && !g.is_vip_only && !g.is_exclusive && !g.metadata?.live_ar?.enabled && Number(g.cost || 0) < 100,
    },
    {
      key: 'medium',
      label: t('phase8.admin_gifts.tab_medium'),
      desc: t('phase8.admin_gifts.desc_medium'),
      filter: (g) => g.category === 'general' && !g.is_lucky && !g.is_vip_only && !g.is_exclusive && !g.metadata?.live_ar?.enabled && Number(g.cost || 0) >= 100 && Number(g.cost || 0) < 1000,
    },
    {
      key: 'grand',
      label: t('phase8.admin_gifts.tab_grand'),
      desc: t('phase8.admin_gifts.desc_grand'),
      filter: (g) => g.category === 'general' && !g.is_lucky && !g.is_vip_only && !g.is_exclusive && !g.metadata?.live_ar?.enabled && Number(g.cost || 0) >= 1000,
    },
    {
      key: 'live_ar',
      label: t('phase8.admin_gifts.tab_live_ar'),
      desc: t('phase8.admin_gifts.desc_live_ar'),
      filter: (g) => g.metadata?.live_ar?.enabled === true,
    },
    { key: 'vip', label: t('phase8.admin_gifts.tab_vip'), desc: t('phase8.admin_gifts.desc_vip'), filter: (g) => g.is_vip_only === true },
    { key: 'lucky', label: t('phase8.admin_gifts.tab_lucky'), desc: t('phase8.admin_gifts.desc_lucky'), filter: (g) => g.is_lucky === true },
    { key: 'bag', label: t('phase8.admin_gifts.tab_bag'), desc: t('phase8.admin_gifts.desc_bag'), filter: (g) => g.category === 'slot' || g.bag_only === true },
    { key: 'exclusive', label: t('phase8.admin_gifts.tab_exclusive'), desc: t('phase8.admin_gifts.desc_exclusive'), filter: (g) => g.is_exclusive === true },
    {
      key: 'coin_drop',
      label: isAr ? 'مطر العملات 🪙' : 'Coin Drop 🪙',
      desc: isAr
        ? 'تخصيص أيقونات وأنيميشن (فيديو / Lottie / صور) المستويات الثلاثة لمطر العملات التفاعلي'
        : 'Customize icons, falling coin art, and launch animations (Video / Lottie / Image) for the 3 Coin Drop tiers',
      filter: () => false,
    },
  ];

  const activeTabConfig = TABS.find((tb) => tb.key === activeTab) || TABS[0];
  const filteredGifts = gifts.filter(activeTabConfig.filter);

  const bagEligibleGifts = useMemo(
    () => gifts.filter((g) => isBagGiftRecord(g) && g.is_active !== false),
    [gifts]
  );

  const getBagGiftReceivedValue = (g) => Number(g?.gems_awarded ?? g?.cost ?? 0);

  const selectedBagGift = useMemo(
    () => bagEligibleGifts.find((g) => String(g.id) === String(bagGiftId)) || null,
    [bagEligibleGifts, bagGiftId]
  );

  const fetchGifts = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('gift_catalog')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      const list = data || [];
      setGifts(list);
      const validBag = list.filter((g) => isBagGiftRecord(g) && g.is_active !== false);
      if (validBag.length && (!bagGiftId || !validBag.some((g) => String(g.id) === String(bagGiftId)))) {
        setBagGiftId(String(validBag[0].id));
      } else if (!validBag.length) {
        setBagGiftId('');
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast, t, bagGiftId]);

  useEffect(() => {
    if (canManageGifts) fetchGifts();
  }, [canManageGifts, fetchGifts]);

  if (permLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
      </div>
    );
  }

  if (!canManageGifts) {
    return (
      <div className="p-6 text-sm font-medium text-red-600">
        {t('phase8.admin.access_denied_desc')}
      </div>
    );
  }

  const handleOpenCreate = () => {
    exclusiveLookupSeqRef.current += 1;
    setExclusiveTargetUser(null);
    const rules = TAB_RULES[activeTab];
    const defaultCost =
      activeTab === 'bag' ? 0 : activeTab === 'small' ? 50 : activeTab === 'medium' ? 350 : activeTab === 'grand' ? 2500 : activeTab === 'live_ar' ? 350 : 50;
    setForm({
      ...getEmptyFormData(),
      cost: defaultCost,
      gems_awarded: rules?.gems_formula ? rules.gems_formula(defaultCost) : defaultCost,
      reward_level: activeTab === 'bag' && defaultCost === 0 ? 0 : calculateRewardLevel(defaultCost),
      category: rules?.category || 'general',
      is_lucky: rules?.is_lucky || false,
      is_vip_only: rules?.is_vip_only || false,
      is_exclusive: rules?.is_exclusive || false,
      bag_only: rules?.bag_only || false,
      animation_type: rules?.animation_type || 'floating',
      effect_level: rules?.effect_level || 'small',
      animation_duration_ms: rules?.live_ar_enabled ? 8000 : 3000,
      show_in_room_overlay: rules?.show_in_room_overlay !== false,
      show_in_room_chat: rules?.show_in_room_chat !== false,
      show_in_global_ticker: rules?.show_in_global_ticker || false,
      is_room_gift_enabled: rules?.is_room_gift_enabled !== false,
      is_profile_gift_enabled: rules?.is_profile_gift_enabled !== false,
      live_ar_enabled: Boolean(rules?.live_ar_enabled),
    });
    setSelectedGift(null);
    setIsCreateModalOpen(true);
  };

  const buildPreviewGift = () => {
    const created = buildGiftCreatePayload(form);
    const base = selectedGift
      ? { ...selectedGift, ...created, ...buildGiftUpdatePatch(selectedGift, form) }
      : created;
    const alphaLayout = form.alpha_layout === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none';
    const nextPresentation = {
      ...(base.metadata?.presentation || {}),
      blend_mode: form.blend_mode === 'normal' ? 'normal' : 'screen',
    };
    if (alphaLayout === 'sbs_rgb_alpha') {
      nextPresentation.alpha_layout = 'sbs_rgb_alpha';
    } else {
      delete nextPresentation.alpha_layout;
    }
    return {
      ...base,
      video_alpha_layout: alphaLayout,
      metadata: {
        ...(base.metadata || {}),
        presentation: nextPresentation,
      },
    };
  };

  const handleCreateGift = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.from('gift_catalog').insert([buildGiftCreatePayload(form)]);
      if (error) throw error;
      toast({ title: t('phase8.admin_gifts.created_success'), className: 'bg-green-50 border-green-200 text-green-800' });
      setIsCreateModalOpen(false);
      setExclusiveTargetUser(null);
      setForm(getEmptyFormData());
      await fetchGifts();
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleEditGift = async () => {
    if (!selectedGift) return;
    setSaving(true);
    try {
      const patch = buildGiftUpdatePatch(selectedGift, form);
      if (Object.keys(patch).length > 0) {
        const { error } = await supabase
          .from('gift_catalog')
          .update(patch)
          .eq('id', selectedGift.id);
        if (error) throw error;
      }
      toast({ title: t('phase8.admin_gifts.updated_success'), className: 'bg-green-50 border-green-200 text-green-800' });
      setIsEditModalOpen(false);
      setSelectedGift(null);
      setExclusiveTargetUser(null);
      setForm(getEmptyFormData());
      await fetchGifts();
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (gift) => {
    setSelectedGift(gift);
    setForm(giftToFormState(gift));
    setIsEditModalOpen(true);

    const lookupSeq = ++exclusiveLookupSeqRef.current;
    setExclusiveTargetUser(null);
    if (gift?.exclusive_user_id) {
      supabase
        .from('profiles')
        .select('id, name, avatar_url, verified, profile_id')
        .eq('id', gift.exclusive_user_id)
        .maybeSingle()
        .then(({ data: profileRow }) => {
          if (lookupSeq !== exclusiveLookupSeqRef.current) return;
          setExclusiveTargetUser(
            profileRow || {
              id: gift.exclusive_user_id,
              name: gift.exclusive_user_id,
              profile_id: null,
              avatar_url: null,
              verified: false,
            }
          );
        })
        .catch(() => {
          if (lookupSeq !== exclusiveLookupSeqRef.current) return;
          setExclusiveTargetUser({
            id: gift.exclusive_user_id,
            name: gift.exclusive_user_id,
            profile_id: null,
            avatar_url: null,
            verified: false,
          });
        });
    }
  };

  const handleToggleQuickSeason = async (gift) => {
    if (!gift?.id || quickTogglingId) return;
    setQuickTogglingId(gift.id);
    try {
      const nextManualActive = !gift.season_manual_active;
      const { error } = await supabase
        .from('gift_catalog')
        .update({ season_manual_active: nextManualActive })
        .eq('id', gift.id);
      if (error) throw error;
      setGifts((prev) =>
        prev.map((item) =>
          item.id === gift.id ? { ...item, season_manual_active: nextManualActive } : item
        )
      );
      toast({
        title: nextManualActive
          ? t('phase19.gifts.season_manual_enabled_toast')
          : t('phase19.gifts.season_manual_disabled_toast'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setQuickTogglingId(null);
    }
  };

  const handleUploadFile = async (file, bucket, folder, onSuccess, setLoadingState) => {
    if (!file) return;
    setLoadingState(true);
    try {
      const ext = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const fileName = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(fileName, file, { upsert: true });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(fileName);
      onSuccess(urlData.publicUrl);
      toast({ title: t('phase8.admin_store.upload_success'), className: 'bg-green-50 border-green-200 text-green-800' });
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setLoadingState(false);
    }
  };

  const handleDeleteGift = async () => {
    if (!giftToDelete) return;
    setDeleting(true);
    try {
      const { error } = await supabase
        .from('gift_catalog')
        .update({ is_active: false, is_room_gift_enabled: false })
        .eq('id', giftToDelete.id);
      if (error) throw error;
      toast({ title: t('phase8.admin_gifts.deactivated'), className: 'bg-green-50 border-green-200 text-green-800' });
      setDeleteDialogOpen(false);
      setGiftToDelete(null);
      await fetchGifts();
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  };

  const resolvedBagDurationDays = (() => {
    if (bagDurationPreset === 'permanent') return null;
    if (bagDurationPreset === 'custom') {
      const parsed = parseInt(bagCustomDays, 10);
      return Number.isFinite(parsed) && parsed > 0 ? Math.min(3650, parsed) : null;
    }
    const presetDays = Number(bagDurationPreset);
    return Number.isFinite(presetDays) && presetDays > 0 ? presetDays : null;
  })();

  const handleGrantBagGift = async () => {
    if (!bagTargetUser?.id || !bagGiftId) {
      toast({ title: t('common.error'), description: t('phase8.admin_store.select_user_item'), variant: 'destructive' });
      return;
    }
    if (!bagEligibleGifts.some((g) => String(g.id) === String(bagGiftId))) {
      toast({
        title: t('common.error'),
        description: isAr ? 'يجب اختيار هدية مخصصة للحقيبة فقط' : 'Please select a bag-eligible gift only',
        variant: 'destructive',
      });
      return;
    }
    if (bagDurationPreset === 'custom') {
      const parsed = parseInt(bagCustomDays, 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 3650) {
        toast({
          title: t('common.error'),
          description: t('phase19.gifts.bag_validity_custom_invalid'),
          variant: 'destructive',
        });
        return;
      }
    }
    setBagGrantBusy(true);
    try {
      await adminGrantGiftToUserBag({
        targetUserId: bagTargetUser.id,
        giftId: Number(bagGiftId),
        quantity: Number(bagQty || 1),
        reason: bagReason.trim() || 'admin_bag_grant',
        durationDays: resolvedBagDurationDays,
      });
      toast({
        title: t('phase8.admin_gifts.bag_grant_success'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setBagGrantOpen(false);
      setBagReason('');
      setBagQty(1);
      setBagDurationPreset('permanent');
      setBagCustomDays('');
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setBagGrantBusy(false);
    }
  };

  const applyExclusiveDurationPreset = (days) => {
    if (!days) {
      setForm((f) => ({ ...f, exclusive_valid_until: null }));
      return;
    }
    const targetIso = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    setForm((f) => ({ ...f, exclusive_valid_until: targetIso }));
  };

  const formatValidityBadgeText = (expiresAt) => {
    const status = formatRemainingValidity(expiresAt);
    if (status.isPermanent) return t('phase19.validity.unlimited');
    if (status.expired) return t('phase19.validity.expired');
    if (status.days >= 1) return t('phase19.validity.days_left', { days: status.days });
    return t('phase19.validity.hours_left', { hours: Math.max(1, status.hours) });
  };

  const isBagGift = isBagGiftRecord(form) || isBagGiftRecord(selectedGift);

  const renderGiftForm = () => (
    <div className="grid gap-4 max-h-[68vh] overflow-y-auto px-1">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="code">{t('phase8.admin_store.item_code')} *</Label>
          <Input
            id="code"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            placeholder="FAMO_ROYAL_ROSE"
          />
        </div>
        <div>
          <Label htmlFor="sort_order">{t('phase8.admin_store.sort_order')}</Label>
          <Input
            id="sort_order"
            type="number"
            value={form.sort_order}
            onChange={(e) => setForm({ ...form, sort_order: parseInt(e.target.value) || 0 })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="name_en">{t('phase8.admin_store.name_en')} *</Label>
          <Input
            id="name_en"
            value={form.name_en}
            onChange={(e) => setForm({ ...form, name_en: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="name_ar">{t('phase8.admin_store.name_ar')}</Label>
          <Input
            id="name_ar"
            value={form.name_ar}
            onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="flex items-center gap-2 text-sm cursor-pointer p-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800">
          <input
            type="checkbox"
            checked={!!form.is_vip_only}
            onChange={(e) => setForm({ ...form, is_vip_only: e.target.checked, is_lucky: false, is_exclusive: false })}
          />
          {t('phase8.admin_gifts.flag_vip')}
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer p-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800">
          <input
            type="checkbox"
            checked={!!form.is_lucky}
            onChange={(e) => setForm({ ...form, is_lucky: e.target.checked, is_vip_only: false, is_exclusive: false })}
          />
          {t('phase8.admin_gifts.flag_lucky')}
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer p-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800">
          <input
            type="checkbox"
            checked={!!form.is_exclusive}
            onChange={(e) => setForm({ ...form, is_exclusive: e.target.checked, is_vip_only: false, is_lucky: false })}
          />
          {t('phase8.admin_gifts.flag_exclusive')}
        </label>
      </div>

      {/* Custom / Exclusive Gift Validity & Recipient */}
      {form.is_exclusive && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/35 text-slate-900 dark:text-slate-100 p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-950 dark:text-amber-200">
            <Gem className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t('phase19.gifts.exclusive_panel_title')}</span>
          </div>

          <div className="space-y-1.5">
            <AdminUserLookupField
              label={t('phase19.gifts.exclusive_recipient_label')}
              valueUser={exclusiveTargetUser}
              disabled={saving}
              onSelect={(selectedUser) => {
                setExclusiveTargetUser(selectedUser);
                setForm((prev) => ({ ...prev, exclusive_user_id: selectedUser?.id || null }));
              }}
            />
            <p className="text-[11px] text-amber-900/75 dark:text-amber-200/80">
              {t('phase19.gifts.exclusive_recipient_hint')}
            </p>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              {t('phase19.gifts.exclusive_validity_label')}
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {[7, 15, 30, 90].map((days) => (
                <Button
                  key={days}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyExclusiveDurationPreset(days)}
                  className="h-7 px-2.5 text-xs bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-100"
                >
                  {t('phase19.gifts.exclusive_preset_days', { days })}
                </Button>
              ))}
              <Button
                key="unlimited"
                type="button"
                size="sm"
                variant={!form.exclusive_valid_until ? 'default' : 'outline'}
                onClick={() => applyExclusiveDurationPreset(null)}
                className={cn(
                  'h-7 px-2.5 text-xs',
                  !form.exclusive_valid_until
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-100'
                )}
              >
                {t('phase19.gifts.exclusive_unlimited')}
              </Button>
            </div>
            <div>
              <Label htmlFor="exclusive_valid_until" className="text-xs text-amber-950 dark:text-amber-200">
                {t('phase19.gifts.exclusive_valid_until')}
              </Label>
              <Input
                id="exclusive_valid_until"
                type="datetime-local"
                value={toDateTimeLocalValue(form.exclusive_valid_until)}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    exclusive_valid_until: fromDateTimeLocalValue(e.target.value),
                  }))
                }
                className="mt-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>
        </div>
      )}

      {/* Seasonal Gift Display & Schedule */}
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 text-slate-900 dark:text-slate-100 p-3.5 space-y-3">
        <label className="flex items-center gap-2 text-sm font-bold text-emerald-950 dark:text-emerald-200 cursor-pointer">
          <input
            type="checkbox"
            checked={!!form.is_seasonal}
            onChange={(e) => setForm({ ...form, is_seasonal: e.target.checked })}
          />
          <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{t('phase19.gifts.seasonal_panel_title')}</span>
        </label>
        <p className="text-[11px] text-emerald-900/75 dark:text-emerald-200/80">
          {t('phase19.gifts.seasonal_enable')}
        </p>

        {form.is_seasonal && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="season_label_en" className="text-xs text-slate-700 dark:text-slate-200">
                  {t('phase19.gifts.season_label_en')}
                </Label>
                <Input
                  id="season_label_en"
                  value={form.season_label_en || ''}
                  onChange={(e) => setForm({ ...form, season_label_en: e.target.value })}
                  placeholder="Ramadan"
                  className="mt-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <Label htmlFor="season_label_ar" className="text-xs text-slate-700 dark:text-slate-200">
                  {t('phase19.gifts.season_label_ar')}
                </Label>
                <Input
                  id="season_label_ar"
                  value={form.season_label_ar || ''}
                  onChange={(e) => setForm({ ...form, season_label_ar: e.target.value })}
                  placeholder="رمضان"
                  className="mt-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="season_starts_at" className="text-xs text-slate-700 dark:text-slate-200">
                    {t('phase19.gifts.season_starts_at')}
                  </Label>
                  {form.season_starts_at && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, season_starts_at: null }))}
                      className="text-[11px] text-emerald-700 dark:text-emerald-300 hover:underline"
                    >
                      {t('phase19.gifts.clear_date')}
                    </button>
                  )}
                </div>
                <Input
                  id="season_starts_at"
                  type="datetime-local"
                  value={toDateTimeLocalValue(form.season_starts_at)}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      season_starts_at: fromDateTimeLocalValue(e.target.value),
                    }))
                  }
                  className="mt-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="season_ends_at" className="text-xs text-slate-700 dark:text-slate-200">
                    {t('phase19.gifts.season_ends_at')}
                  </Label>
                  {form.season_ends_at && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, season_ends_at: null }))}
                      className="text-[11px] text-emerald-700 dark:text-emerald-300 hover:underline"
                    >
                      {t('phase19.gifts.clear_date')}
                    </button>
                  )}
                </div>
                <Input
                  id="season_ends_at"
                  type="datetime-local"
                  value={toDateTimeLocalValue(form.season_ends_at)}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      season_ends_at: fromDateTimeLocalValue(e.target.value),
                    }))
                  }
                  className="mt-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
              <div className="sm:col-span-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-2.5 space-y-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-200 cursor-pointer">
                  <Checkbox
                    checked={Boolean(form.season_manual_active)}
                    onCheckedChange={(checked) =>
                      setForm((prev) => ({ ...prev, season_manual_active: Boolean(checked) }))
                    }
                  />
                  <span>{t('phase19.gifts.season_manual_active')}</span>
                </label>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  {t('phase19.gifts.season_manual_hint')}
                </p>
              </div>
              <div>
                <Label htmlFor="pin_priority" className="text-xs text-slate-700 dark:text-slate-200">
                  {t('phase19.gifts.pin_priority')}
                </Label>
                <Input
                  id="pin_priority"
                  type="number"
                  value={form.pin_priority ?? 0}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      pin_priority: parseInt(e.target.value, 10) || 0,
                    }))
                  }
                  className="mt-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  {t('phase19.gifts.pin_priority_hint')}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Live AR Face/Person Effect Settings */}
      <div className="rounded-xl border border-fuchsia-200 dark:border-fuchsia-800/60 bg-fuchsia-50/60 dark:bg-fuchsia-950/30 p-3.5 space-y-3">
        <label className="flex items-center gap-2 text-sm font-bold text-fuchsia-950 dark:text-fuchsia-200 cursor-pointer">
          <input
            type="checkbox"
            checked={!!form.live_ar_enabled}
            onChange={(e) => setForm({ ...form, live_ar_enabled: e.target.checked })}
          />
          <Sparkles className="w-4 h-4 text-fuchsia-600" />
          {t('phase8.admin_gifts.live_ar_enable')}
        </label>
        {form.live_ar_enabled && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">{t('phase8.admin_gifts.live_ar_preset')}</Label>
              <select
                className="w-full border rounded-lg px-3 py-2 text-sm bg-white mt-1"
                value={form.live_ar_preset}
                onChange={(e) => setForm({ ...form, live_ar_preset: e.target.value })}
              >
                {AR_GIFT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.icon} {t(p.labelKey, { defaultValue: p.defaultLabel })}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">{t('phase8.admin_gifts.live_ar_duration')}</Label>
              <Input
                type="number"
                min="4000"
                max="15000"
                step="500"
                value={form.live_ar_duration_ms}
                onChange={(e) => setForm({ ...form, live_ar_duration_ms: parseInt(e.target.value) || 8000 })}
                className="mt-1 bg-white"
              />
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div>
          <Label htmlFor="cost">{t('phase8.admin_gifts.col_cost')} *</Label>
          <Input
            id="cost"
            type="number"
            min={isBagGift ? 0 : 1}
            value={form.cost}
            onChange={(e) => {
              if (selectedGift) {
                setForm({ ...form, cost: e.target.value });
                return;
              }
              const cost = Math.max(0, Number(e.target.value) || 0);
              const gems = form.is_lucky ? Math.round(cost * 0.1) : cost;
              setForm({
                ...form,
                cost: e.target.value,
                gems_awarded: gems,
                reward_level: isBagGift && cost === 0 ? 0 : calculateRewardLevel(cost),
              });
            }}
          />
        </div>
        <div>
          <Label htmlFor="gems_awarded">{t('phase8.admin_gifts.col_gems')} *</Label>
          <Input
            id="gems_awarded"
            type="number"
            value={form.gems_awarded}
            onChange={(e) => setForm({ ...form, gems_awarded: parseInt(e.target.value) || 0 })}
          />
        </div>
        <div>
          <Label htmlFor="reward_level">{t('phase8.admin_gifts.col_level')}</Label>
          <Input
            id="reward_level"
            type="number"
            value={form.reward_level}
            onChange={(e) => setForm({ ...form, reward_level: parseInt(e.target.value) || 0 })}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label>{t('phase8.admin_gifts.icon_url')}</Label>
        <div className="flex gap-2 items-center">
          <Input
            value={form.icon_url || ''}
            onChange={(e) => setForm({ ...form, icon_url: e.target.value })}
            placeholder="https://... or /gifts/..."
            className="flex-1"
          />
          <label className="cursor-pointer">
            <input
              type="file"
              accept="image/*,.svg,.gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  handleUploadFile(
                    file,
                    'Gifts',
                    'icons',
                    (url) => setForm((f) => ({ ...f, icon_url: url })),
                    setUploadingIcon
                  );
              }}
            />
            <Button type="button" variant="outline" size="sm" disabled={uploadingIcon} asChild>
              <span>
                {uploadingIcon ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Upload className="w-4 h-4 me-1" /> {t('phase8.common.upload')}</>}
              </span>
            </Button>
          </label>
        </div>
        {form.icon_url && (
          <img src={form.icon_url} alt="" className="w-16 h-16 object-contain rounded-lg border mt-1 bg-gray-50" />
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label>{t('phase8.admin_gifts.animation_type')}</Label>
          <select
            className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
            value={form.animation_type || 'floating'}
            onChange={(e) => setForm({ ...form, animation_type: e.target.value })}
          >
            <option value="floating">Floating</option>
            <option value="sparkle">Sparkle</option>
            <option value="burst">Burst</option>
            <option value="fullscreen">Fullscreen</option>
          </select>
        </div>
        <div>
          <Label>{t('phase8.admin_gifts.effect_level')}</Label>
          <select
            className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
            value={form.effect_level || 'small'}
            onChange={(e) => setForm({ ...form, effect_level: e.target.value })}
          >
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="large">Large</option>
            <option value="global">Global</option>
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t('phase8.admin_gifts.animation_url')}</Label>
        <div className="flex gap-2 items-center">
          <Input
            value={form.animation_asset_url || ''}
            onChange={(e) => {
              const nextUrl = e.target.value;
              const detected = detectAnimationAssetType(nextUrl);
              const suggestedAlpha = detectSuggestedAlphaLayout(nextUrl);
              setForm({
                ...form,
                animation_asset_url: nextUrl,
                ...(detected ? { animation_asset_type: detected } : {}),
                ...(suggestedAlpha === 'sbs_rgb_alpha'
                  ? { alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' }
                  : {}),
              });
            }}
            placeholder="https://... or /gifts/..."
            className="flex-1"
          />
          <label className="cursor-pointer">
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
                  const isVideoUpload = detected === 'video/mp4' || detected === 'video/webm';
                  const autoCinematic =
                    isVideoUpload &&
                    suggestedAlpha !== 'sbs_rgb_alpha' &&
                    Number(form.cost || 0) >= 500;
                  handleUploadFile(
                    file,
                    'Gifts',
                    'animations',
                    (url) =>
                      setForm((f) => ({
                        ...f,
                        animation_asset_url: url,
                        animation_asset_type: detected || detectAnimationAssetType(url) || f.animation_asset_type,
                        ...(suggestedAlpha === 'sbs_rgb_alpha'
                          ? { stage_mode: 'standard', alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' }
                          : autoCinematic
                            ? { stage_mode: 'cinematic_stage', alpha_layout: 'none', blend_mode: 'normal' }
                            : {}),
                      })),
                    setUploadingAnimation
                  );
                }
              }}
            />
            <Button type="button" variant="outline" size="sm" disabled={uploadingAnimation} asChild>
              <span>
                {uploadingAnimation ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Upload className="w-4 h-4 me-1" /> {t('phase8.common.upload')}</>}
              </span>
            </Button>
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            {t('phase8.admin_gifts.animation_hint', {
              defaultValue: isAr
                ? 'يدعم صيغ .mp4 و.webm و.gif و.json (Lottie) و.lottie و.svg و.png'
                : 'Supports .mp4, .webm, .gif, .json (Lottie), .lottie, .svg, .png',
            })}
          </span>
          {form.animation_asset_type ? (
            <span className="font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded" dir="ltr">
              {t('phase8.admin_gifts.asset_type', { defaultValue: isAr ? 'النوع' : 'Type' })}: {form.animation_asset_type}
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-1.5 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/25 p-3">
        <Label className="text-xs font-bold text-amber-950 dark:text-amber-200">
          {isAr ? 'وضع عرض فيديو الهدية (موصى به للهدايا الكبرى)' : 'Video Presentation Mode'}
        </Label>
        <select
          data-testid="admin-gift-stage-mode-select"
          className="w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900"
          value={
            form.stage_mode === 'cinematic_stage'
              ? 'cinematic_stage'
              : form.alpha_layout === 'sbs_rgb_alpha'
                ? 'alpha_cutout'
                : 'screen_glow'
          }
          onChange={(e) => {
            const preset = e.target.value;
            if (preset === 'cinematic_stage') {
              setForm((prev) => ({
                ...prev,
                stage_mode: 'cinematic_stage',
                alpha_layout: 'none',
                blend_mode: 'normal',
              }));
            } else if (preset === 'alpha_cutout') {
              setForm((prev) => ({
                ...prev,
                stage_mode: 'standard',
                alpha_layout: 'sbs_rgb_alpha',
                blend_mode: 'normal',
              }));
            } else {
              setForm((prev) => ({
                ...prev,
                stage_mode: 'standard',
                alpha_layout: 'none',
                blend_mode: 'screen',
              }));
            }
          }}
        >
          <option value="cinematic_stage">
            {isAr
              ? 'مسرح سينمائي كامل (خلفية المشهد + صوت كامل — للهدايا الكبرى والملكية)'
              : 'Cinematic Stage (Full scene + background + audio — Royal/Large gifts)'}
          </option>
          <option value="alpha_cutout">
            {isAr
              ? 'تفريغ شفاف 16:9 (بدون خلفية — للهدايا الصغيرة والسريعة)'
              : 'Alpha Cutout 16:9 (Transparent — Small/fast gifts)'}
          </option>
          <option value="screen_glow">
            {isAr
              ? 'دمج إضاءة Screen (إزالة الخلفية السوداء تلقائياً)'
              : 'Screen Glow (Auto-remove pure black background)'}
          </option>
        </select>
        <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80">
          {isAr
            ? 'للهدايا الكبيرة (>= 1,000 كوينز) استخدم وضع «مسرح سينمائي كامل» لعرض مشهد مبهر بخلفية وإضاءة وصوت كامل داخل الغرفة.'
            : 'For Grand/Royal gifts (>= 1,000 coins), use Cinematic Stage to show a full atmospheric scene with audio.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label>
            {t('phase8.admin_gifts.blend_mode', {
              defaultValue: isAr ? 'وضع شفافية خلفية الفيديو' : 'Video Transparency Blend Mode',
            })}
          </Label>
          <select
            className="w-full border rounded-lg px-3 py-2 text-sm bg-white mt-1"
            value={form.blend_mode || 'screen'}
            onChange={(e) => setForm({ ...form, blend_mode: e.target.value })}
          >
            <option value="screen">
              {t('phase8.admin_gifts.blend_screen', {
                defaultValue: isAr
                  ? 'دمج Screen — إزالة الخلفية السوداء تلقائياً'
                  : 'Screen — Transparent Black Studio (#000000)',
              })}
            </option>
            <option value="normal">
              {t('phase8.admin_gifts.blend_normal', {
                defaultValue: isAr ? 'عادي Normal — فيديو بدون دمج' : 'Normal — Standard Video',
              })}
            </option>
          </select>
        </div>
        <div>
          <Label>
            {t('phase8.admin_gifts.alpha_layout', {
              defaultValue: isAr ? 'تنسيق شفافية الفيديو (Alpha)' : 'Video Alpha Format',
            })}
          </Label>
          <select
            className="w-full border rounded-lg px-3 py-2 text-sm bg-white mt-1"
            value={form.alpha_layout === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none'}
            onChange={(e) => {
              const nextLayout = e.target.value === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none';
              setForm((prev) => ({
                ...prev,
                alpha_layout: nextLayout,
                ...(nextLayout === 'sbs_rgb_alpha' ? { blend_mode: 'normal' } : {}),
              }));
            }}
          >
            <option value="none">
              {t('phase8.admin_gifts.alpha_none', {
                defaultValue: isAr ? 'قياسي / Screen' : 'Standard / Screen',
              })}
            </option>
            <option value="sbs_rgb_alpha">
              {t('phase8.admin_gifts.alpha_sbs', {
                defaultValue: isAr
                  ? 'RGB + Alpha جنباً إلى جنب 16:9'
                  : 'RGB + Alpha Side-by-Side 16:9',
              })}
            </option>
          </select>
        </div>
        {!form.live_ar_enabled && (
          <div>
            <Label>
              {t('phase8.admin_gifts.animation_duration', {
                defaultValue: isAr ? 'مدة العرض (مللي ثانية)' : 'Display Duration (ms)',
              })}
            </Label>
            <Input
              type="number"
              min="1000"
              max="20000"
              step="500"
              value={form.animation_duration_ms}
              onChange={(e) =>
                setForm({
                  ...form,
                  animation_duration_ms: Math.min(20000, Math.max(1000, parseInt(e.target.value, 10) || 3000)),
                })
              }
              className="mt-1"
            />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label>
          {t('phase8.admin_gifts.sound_preset', {
            defaultValue: isAr ? 'مؤثر صوتي جاهز أو ملف صوت مخصص' : 'Sound Effect Preset or Custom Audio',
          })}
        </Label>
        <div className="flex gap-2 items-center">
          <select
            className="flex-1 border rounded-lg px-3 py-2 text-sm bg-white"
            value={GIFT_SOUND_PRESETS.includes(form.sound_key) ? form.sound_key : form.sound_key ? '__custom__' : ''}
            onChange={(e) => {
              const val = e.target.value;
              if (val !== '__custom__') {
                setForm({ ...form, sound_key: val });
              }
            }}
          >
            <option value="">
              {t('phase8.admin_gifts.sound_none', {
                defaultValue: isAr ? 'بدون صوت إضافي (أو صوت الفيديو الأصلي)' : 'None / Video Native Audio',
              })}
            </option>
            {GIFT_SOUND_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {preset}
              </option>
            ))}
            {form.sound_key && !GIFT_SOUND_PRESETS.includes(form.sound_key) && (
              <option value="__custom__">{form.sound_key}</option>
            )}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!form.sound_key}
            onClick={() => playTestSound(form.sound_key)}
            title={t('phase8.admin_gifts.sound_url')}
          >
            <Volume2 className="w-4 h-4" />
          </Button>
        </div>
        <div className="flex gap-2 items-center">
          <Input
            value={form.sound_key || ''}
            onChange={(e) => setForm({ ...form, sound_key: e.target.value })}
            placeholder="chime_soft or https://.../sound.mp3"
            className="flex-1"
          />
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".mp3,.wav,audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file)
                  handleUploadFile(
                    file,
                    'room-songs',
                    'gift-sounds',
                    (url) => setForm((f) => ({ ...f, sound_key: url })),
                    setUploadingSound
                  );
              }}
            />
            <Button type="button" variant="outline" size="sm" disabled={uploadingSound} asChild>
              <span>
                {uploadingSound ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Upload className="w-4 h-4 me-1" /> {t('phase8.common.upload')}</>}
              </span>
            </Button>
          </label>
        </div>
        <div className="pt-1">
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs cursor-pointer">
            <Checkbox
              data-testid="admin-gift-repeat-sound"
              checked={Boolean(form.repeat_sound)}
              onCheckedChange={(checked) => setForm({ ...form, repeat_sound: Boolean(checked) })}
              className="mt-0.5"
            />
            <span className="leading-snug">
              <span className="block font-semibold text-slate-800">
                {t('phase8.admin_gifts.repeat_sound', {
                  defaultValue: isAr ? 'تشغيل الصوت مع تكرار الهدية' : 'Play sound when repeating gift',
                })}
              </span>
              <span className="block text-[11px] text-slate-500">
                {t('phase8.admin_gifts.repeat_sound_hint', {
                  defaultValue: isAr
                    ? 'مفعّل افتراضياً للشبشب والحذاء، واختياري لباقي الهدايا.'
                    : 'Enabled by default for Slipper & Sneaker; optional for other gifts.',
                })}
              </span>
            </span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-sm">
        <label className="flex items-center gap-2 cursor-pointer">
          <Checkbox
            checked={form.is_active}
            onCheckedChange={(checked) => setForm({ ...form, is_active: Boolean(checked) })}
          />
          {t('phase8.common.active')}
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <Checkbox
            checked={form.is_room_gift_enabled}
            onCheckedChange={(checked) => setForm({ ...form, is_room_gift_enabled: Boolean(checked) })}
          />
          {t('phase8.admin_gifts.flag_room')}
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <Checkbox
            checked={form.is_profile_gift_enabled}
            onCheckedChange={(checked) => setForm({ ...form, is_profile_gift_enabled: Boolean(checked) })}
          />
          {t('phase8.admin_gifts.flag_profile')}
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <Checkbox
            checked={form.show_in_global_ticker}
            onCheckedChange={(checked) => setForm({ ...form, show_in_global_ticker: Boolean(checked) })}
          />
          {t('phase8.admin_gifts.flag_ticker')}
        </label>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-6 space-y-5" dir={i18n.dir()}>
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>{t('phase8.admin_gifts.title')}</CardTitle>
            <p className="text-xs text-slate-500 mt-1">{t('phase8.admin_gifts.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/premium-ids"
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {t('phase8.admin_gifts.open_store_studio')}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <Button
              type="button"
              variant="outline"
              onClick={() => setBagGrantOpen(true)}
              className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-bold"
            >
              <Gift className="h-4 w-4 me-1.5" />
              {t('phase8.admin_gifts.grant_to_bag')}
            </Button>
            <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
              <DialogTrigger asChild>
                <Button onClick={handleOpenCreate} className="bg-rose-600 hover:bg-rose-700 text-white">
                  <Plus className="h-4 w-4 me-1.5" />
                  {t('phase8.admin_gifts.create_gift')}
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl" dir={i18n.dir()}>
                <DialogHeader>
                  <DialogTitle>{t('phase8.admin_gifts.create_gift')}</DialogTitle>
                </DialogHeader>
                {renderGiftForm()}
                <DialogFooter className="flex flex-wrap gap-2 sm:justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!form.icon_url && !form.animation_asset_url && !form.overlay_image_url}
                    onClick={() => openGiftPreview(buildPreviewGift())}
                    className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  >
                    <Play className="w-4 h-4 me-1.5" />
                    {t('phase8.admin_gifts.preview_gift', { defaultValue: isAr ? 'معاينة الهدية' : 'Preview Gift' })}
                  </Button>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setIsCreateModalOpen(false)} disabled={saving}>
                      {t('common.cancel')}
                    </Button>
                    <Button onClick={handleCreateGift} disabled={saving} className="bg-rose-600 hover:bg-rose-700 text-white">
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t('common.save')}
                    </Button>
                  </div>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>

        <CardContent>
          <div className="mb-5 bg-white rounded-2xl border shadow-sm overflow-hidden">
            <div className="flex overflow-x-auto">
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'flex-shrink-0 px-4 py-3 text-xs sm:text-sm font-bold border-b-2 transition-all',
                    activeTab === tab.key
                      ? 'border-rose-500 text-rose-600 bg-rose-50'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                  )}
                >
                  {tab.label}
                  <span className="ms-1.5 text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded-full" dir="ltr">
                    {tab.key === 'coin_drop' ? 3 : gifts.filter(tab.filter).length}
                  </span>
                </button>
              ))}
            </div>
            <div className="px-4 py-2 bg-gray-50 border-t">
              <p className="text-xs text-gray-500">{activeTabConfig.desc}</p>
            </div>
          </div>

          {activeTab === 'coin_drop' ? (
            <AdminCoinDropTiersPanel
              isAr={isAr}
              handleUploadFile={handleUploadFile}
              onPreview={openGiftPreview}
            />
          ) : (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('phase8.admin_gifts.col_art')}</TableHead>
                  <TableHead>{t('phase8.admin_store.item_code')}</TableHead>
                  <TableHead>{t('phase8.admin_gifts.col_name')}</TableHead>
                  <TableHead>{t('phase8.admin_gifts.col_cost')}</TableHead>
                  <TableHead>{t('phase8.admin_gifts.col_gems')}</TableHead>
                  <TableHead>{t('phase8.admin_gifts.col_type')}</TableHead>
                  <TableHead>{t('phase8.common.active')}</TableHead>
                  <TableHead className="text-end">{t('phase8.admin_gifts.col_actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredGifts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                      {t('phase8.admin_gifts.empty')}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredGifts.map((gift) => (
                    <TableRow key={gift.id}>
                      <TableCell>
                        {!gift.icon_url &&
                        /\.(mp4|webm)([?#]|$)/i.test(gift.animation_asset_url || '') &&
                        resolveVideoAlphaLayout(gift) !== 'sbs_rgb_alpha' ? (
                          <video
                            src={gift.animation_asset_url}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-10 h-10 object-contain rounded-lg bg-slate-900 border p-0.5"
                          />
                        ) : !gift.icon_url &&
                          (/\.(json|lottie)([?#]|$)/i.test(gift.animation_asset_url || '') ||
                            resolveVideoAlphaLayout(gift) === 'sbs_rgb_alpha') ? (
                          <div
                            title={resolveVideoAlphaLayout(gift) === 'sbs_rgb_alpha' ? 'RGB + Alpha 16:9' : undefined}
                            className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center"
                          >
                            <Sparkles className="w-5 h-5 text-amber-600" />
                          </div>
                        ) : (
                          <img
                            src={gift.icon_url || gift.animation_asset_url || '/default-avatar.svg'}
                            alt=""
                            className="w-10 h-10 object-contain rounded-lg bg-slate-50 border p-0.5"
                          />
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{gift.code}</TableCell>
                      <TableCell className="font-medium">
                        {isAr ? gift.name_ar || gift.name_en : gift.name_en}
                      </TableCell>
                      <TableCell dir="ltr">{gift.cost}</TableCell>
                      <TableCell dir="ltr">
                        <span>{gift.gems_awarded}</span>
                        <span className="block text-[10px] text-slate-400">Lv.{gift.reward_level ?? 0}</span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {gift.metadata?.live_ar?.enabled ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-100 text-fuchsia-800">
                              🎭 AR
                            </span>
                          ) : gift.is_vip_only ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                              👑 VIP
                            </span>
                          ) : gift.is_lucky ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              🍀 Lucky
                            </span>
                          ) : gift.is_exclusive ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              <Gem className="w-2.5 h-2.5" />
                              {t('phase19.gifts.exclusive_badge')}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                              {gift.effect_level}
                            </span>
                          )}

                          {resolveVideoAlphaLayout(gift) === 'sbs_rgb_alpha' && (
                            <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full text-[10px] font-bold">
                              ✨ RGB + Alpha
                            </span>
                          )}

                          {gift.is_exclusive && gift.exclusive_valid_until && (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold',
                                formatRemainingValidity(gift.exclusive_valid_until).expired
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              )}
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {formatValidityBadgeText(gift.exclusive_valid_until)}
                            </span>
                          )}

                          {gift.is_seasonal && (
                            <>
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold',
                                  isSeasonalItemActiveNow(gift)
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                )}
                              >
                                <Calendar className="w-2.5 h-2.5" />
                                {getSeasonalBadgeLabel(gift, isAr) || t('phase19.seasonal.badge_default')}
                                {' · '}
                                {isSeasonalItemActiveNow(gift)
                                  ? t('phase19.seasonal.active_pill')
                                  : t('phase19.seasonal.off_season_pill')}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={quickTogglingId === gift.id}
                                onClick={() => handleToggleQuickSeason(gift)}
                                className={cn(
                                  'h-6 px-2 text-[10px] font-bold',
                                  gift.season_manual_active
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                )}
                              >
                                {quickTogglingId === gift.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <>
                                    <Power className="w-2.5 h-2.5 me-1" />
                                    {gift.season_manual_active
                                      ? t('phase19.gifts.quick_season_disable')
                                      : t('phase19.gifts.quick_season_enable')}
                                  </>
                                )}
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2 py-1 rounded-full text-xs ${
                            gift.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {gift.is_active ? t('phase8.common.active') : t('phase8.common.hidden')}
                        </span>
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openGiftPreview(gift)}
                            className="text-amber-700 border-amber-200 bg-amber-50 hover:bg-amber-100"
                            title={t('phase8.admin_gifts.preview_gift', { defaultValue: isAr ? 'معاينة الهدية' : 'Preview Gift' })}
                          >
                            <Play className="h-4 w-4" />
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => openEditModal(gift)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              setGiftToDelete(gift);
                              setDeleteDialogOpen(true);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Modal */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="max-w-2xl" dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>{t('phase8.admin_gifts.edit_gift')}</DialogTitle>
          </DialogHeader>
          {renderGiftForm()}
          <DialogFooter className="flex flex-wrap gap-2 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={!form.icon_url && !form.animation_asset_url && !form.overlay_image_url}
              onClick={() => openGiftPreview(buildPreviewGift())}
              className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
            >
              <Play className="w-4 h-4 me-1.5" />
              {t('phase8.admin_gifts.preview_gift', { defaultValue: isAr ? 'معاينة الهدية' : 'Preview Gift' })}
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setIsEditModalOpen(false)} disabled={saving}>
                {t('common.cancel')}
              </Button>
              <Button onClick={handleEditGift} disabled={saving} className="bg-rose-600 hover:bg-rose-700 text-white">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t('common.save')}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Grant Gift to User Bag Modal */}
      <Dialog open={bagGrantOpen} onOpenChange={setBagGrantOpen}>
        <DialogContent className="max-w-md" dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>{t('phase8.admin_gifts.grant_to_bag')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <AdminUserLookupField
              label={t('phase7.user_lookup.label')}
              valueUser={bagTargetUser}
              disabled={bagGrantBusy}
              onSelect={setBagTargetUser}
            />
            <div>
              <Label>{t('phase8.admin_gifts.select_gift')}</Label>
              {bagEligibleGifts.length === 0 ? (
                <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {isAr
                    ? 'لا توجد هدايا مخصصة للحقيبة مفعّلة حالياً.'
                    : 'No active bag-only gifts are available right now.'}
                </div>
              ) : (
                <select
                  data-testid="admin-bag-grant-gift-select"
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 mt-1"
                  value={bagGiftId}
                  onChange={(e) => setBagGiftId(e.target.value)}
                  disabled={bagGrantBusy}
                >
                  {bagEligibleGifts.map((g) => {
                    const receivedVal = getBagGiftReceivedValue(g);
                    return (
                      <option key={g.id} value={g.id}>
                        {isAr ? g.name_ar || g.name_en : g.name_en} —{' '}
                        {isAr
                          ? `القيمة المستلمة: ${receivedVal.toLocaleString()} 💎`
                          : `Received value: ${receivedVal.toLocaleString()} 💎`}
                      </option>
                    );
                  })}
                </select>
              )}

              {selectedBagGift && (
                <div
                  data-testid="admin-bag-grant-gift-preview"
                  className="mt-2.5 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 dark:border-emerald-800/60 dark:bg-emerald-950/30"
                >
                  <div className="h-11 w-11 shrink-0 rounded-lg bg-white border border-emerald-200 p-1 flex items-center justify-center dark:bg-slate-900 dark:border-emerald-800/50">
                    {selectedBagGift.icon_url ? (
                      <img
                        src={selectedBagGift.icon_url}
                        alt={selectedBagGift.name_ar || selectedBagGift.name_en}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Gift className="h-5 w-5 text-emerald-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-xs space-y-0.5">
                    <p className="font-bold text-slate-900 dark:text-white truncate">
                      {isAr ? selectedBagGift.name_ar || selectedBagGift.name_en : selectedBagGift.name_en}
                    </p>
                    <p className="text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-1">
                      <Gem className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {isAr
                          ? `القيمة المستلمة للواحدة: ${getBagGiftReceivedValue(selectedBagGift).toLocaleString()} جوهرة`
                          : `Received per gift: ${getBagGiftReceivedValue(selectedBagGift).toLocaleString()} gems`}
                      </span>
                    </p>
                    {Number(bagQty || 1) > 1 && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {isAr
                          ? `إجمالي القيمة (${bagQty}): ${(getBagGiftReceivedValue(selectedBagGift) * Number(bagQty || 1)).toLocaleString()} جوهرة`
                          : `Total received (${bagQty}): ${(getBagGiftReceivedValue(selectedBagGift) * Number(bagQty || 1)).toLocaleString()} gems`}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div>
              <Label>{t('phase8.admin_gifts.quantity')}</Label>
              <Input
                type="number"
                min="1"
                max="500"
                value={bagQty}
                onChange={(e) => setBagQty(parseInt(e.target.value) || 1)}
                disabled={bagGrantBusy}
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {t('phase19.gifts.bag_validity_label')}
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'permanent', label: t('phase19.gifts.bag_validity_permanent') },
                  { key: '1', label: t('phase19.validity.duration_days', { days: 1 }) },
                  { key: '7', label: t('phase19.validity.duration_days', { days: 7 }) },
                  { key: '15', label: t('phase19.validity.duration_days', { days: 15 }) },
                  { key: '30', label: t('phase19.validity.duration_days', { days: 30 }) },
                  { key: '90', label: t('phase19.validity.duration_days', { days: 90 }) },
                  { key: 'custom', label: t('phase19.gifts.bag_validity_custom') },
                ].map((opt) => (
                  <Button
                    key={opt.key}
                    type="button"
                    size="sm"
                    variant={bagDurationPreset === opt.key ? 'default' : 'outline'}
                    disabled={bagGrantBusy}
                    onClick={() => setBagDurationPreset(opt.key)}
                    className={cn(
                      'h-7 px-2.5 text-xs',
                      bagDurationPreset === opt.key
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    )}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
              {bagDurationPreset === 'custom' && (
                <div>
                  <Label htmlFor="bag_custom_days" className="text-xs text-slate-600 dark:text-slate-300">
                    {t('phase19.gifts.bag_validity_custom_days')}
                  </Label>
                  <Input
                    id="bag_custom_days"
                    type="number"
                    min="1"
                    max="3650"
                    value={bagCustomDays}
                    disabled={bagGrantBusy}
                    onChange={(e) => setBagCustomDays(e.target.value)}
                    placeholder="14"
                    className="mt-1"
                  />
                </div>
              )}
            </div>
            <div>
              <Label>{t('phase8.admin_store.grant_reason')}</Label>
              <Input
                value={bagReason}
                onChange={(e) => setBagReason(e.target.value)}
                placeholder={t('phase8.admin_store.reason_placeholder')}
                disabled={bagGrantBusy}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBagGrantOpen(false)} disabled={bagGrantBusy}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={handleGrantBagGift}
              disabled={bagGrantBusy || !bagTargetUser?.id || !bagGiftId}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {bagGrantBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : t('phase8.admin_store.confirm_grant')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent dir={i18n.dir()}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('phase8.admin_gifts.deactivate_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('phase8.admin_gifts.deactivate_confirm', { name: giftToDelete?.name_en || '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteGift}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700"
            >
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {previewGift && (
        <GiftPresentation
          key={`admin-preview-${previewSeq}`}
          gift={previewGift}
          surface="room"
          muted={false}
          onComplete={() => setPreviewGift(null)}
        />
      )}
    </div>
  );
}
