import React, { useState, useEffect, useCallback } from 'react';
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
import GiftPresentation from '@/components/gifts/GiftPresentation';
import { GIFT_SOUND_PRESETS, playGiftSound } from '@/lib/giftSoundEngine';
import { Pencil, Trash2, Plus, Loader2, Upload, Gift, Sparkles, ArrowUpRight, Play, Volume2 } from 'lucide-react';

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

const calculateRewardLevel = (cost) => {
  if (cost < 10) return 1;
  if (cost < 50) return Math.ceil(cost / 10);
  if (cost < 100) return Math.ceil(cost / 20) + 2;
  return Math.ceil(cost / 50) + 4;
};

const AR_GIFT_PRESETS = AR_ACCESSORY_PRESETS.filter((p) => p.id !== 'none');

function detectAnimationAssetType(fileOrUrl = '', explicitMime = '') {
  const mime = String(explicitMime || '').toLowerCase().trim();
  const target = String(fileOrUrl || '').toLowerCase();
  if (mime === 'video/mp4' || /\.mp4([?#]|$)/i.test(target)) return 'video/mp4';
  if (mime === 'video/webm' || /\.webm([?#]|$)/i.test(target)) return 'video/webm';
  if (mime === 'image/gif' || /\.gif([?#]|$)/i.test(target)) return 'image/gif';
  if (mime === 'application/json' || /\.json([?#]|$)/i.test(target)) return 'application/json';
  if (/lottie/.test(mime) || /\.lottie([?#]|$)/i.test(target)) return 'application/lottie+json';
  if (mime === 'image/webp' || /\.webp([?#]|$)/i.test(target)) return 'image/webp';
  if (mime === 'image/png' || /\.png([?#]|$)/i.test(target)) return 'image/png';
  if (mime === 'image/jpeg' || /\.(jpe?g)([?#]|$)/i.test(target)) return 'image/jpeg';
  if (mime === 'image/svg+xml' || /\.svg([?#]|$)/i.test(target)) return 'image/svg+xml';
  return mime || '';
}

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
      blend_mode: 'screen',
      is_room_gift_enabled: true,
      is_profile_gift_enabled: true,
      is_active: true,
      sort_order: 0,
      chat_unlock_hours: 0,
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
  ];

  const activeTabConfig = TABS.find((tb) => tb.key === activeTab) || TABS[0];
  const filteredGifts = gifts.filter(activeTabConfig.filter);

  const fetchGifts = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('gift_catalog')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      setGifts(data || []);
      if (!bagGiftId && data?.length) {
        setBagGiftId(String(data[0].id));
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
    const rules = TAB_RULES[activeTab];
    const defaultCost =
      activeTab === 'small' ? 50 : activeTab === 'medium' ? 350 : activeTab === 'grand' ? 2500 : activeTab === 'live_ar' ? 350 : 50;
    setForm({
      ...getEmptyFormData(),
      cost: defaultCost,
      gems_awarded: rules?.gems_formula ? rules.gems_formula(defaultCost) : defaultCost,
      reward_level: calculateRewardLevel(defaultCost),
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

  const buildPayloadFromForm = () => {
    const rules = TAB_RULES[activeTab];
    const cost = Math.max(1, Number(form.cost) || 1);
    const gems_awarded = rules?.gems_formula
      ? rules.gems_formula(cost)
      : Math.max(0, Number(form.gems_awarded) || 0);
    const baseMeta = { ...(form.existingMetadata || {}) };
    baseMeta.presentation = {
      ...(baseMeta.presentation || {}),
      blend_mode: form.blend_mode === 'normal' ? 'normal' : 'screen',
    };
    if (form.live_ar_enabled) {
      baseMeta.live_ar = {
        enabled: true,
        preset: form.live_ar_preset || 'royal_crown',
        durationMs: Number(form.live_ar_duration_ms) || 8000,
      };
      baseMeta.tier_group = 'live_ar';
    } else {
      delete baseMeta.live_ar;
      baseMeta.tier_group = cost < 100 ? 'small' : cost < 1000 ? 'medium' : 'grand';
    }

    return {
      code: form.code?.trim(),
      name_en: form.name_en?.trim(),
      name_ar: form.name_ar?.trim() || null,
      cost,
      gems_awarded,
      sort_order: Number(form.sort_order) || 0,
      reward_level: calculateRewardLevel(cost),
      is_active: form.is_active !== false,
      is_room_gift_enabled: form.is_room_gift_enabled !== false,
      is_profile_gift_enabled: form.is_profile_gift_enabled !== false,
      icon_url: form.icon_url || null,
      animation_type: form.animation_type || 'floating',
      animation_asset_url: form.animation_asset_url || null,
      animation_asset_type: form.animation_asset_type || null,
      animation_duration_ms: Number(form.live_ar_enabled ? form.live_ar_duration_ms : form.animation_duration_ms) || 3000,
      effect_level: form.effect_level || 'small',
      overlay_image_url: form.overlay_image_url || null,
      ticker_image_url: form.ticker_image_url || null,
      sound_key: form.sound_key || null,
      show_in_room_chat: form.show_in_room_chat !== false,
      show_in_room_overlay: form.show_in_room_overlay !== false,
      show_in_global_ticker: !!form.show_in_global_ticker,
      category: form.category || 'general',
      is_vip_only: !!form.is_vip_only,
      is_lucky: !!form.is_lucky,
      is_exclusive: !!form.is_exclusive,
      bag_only: !!form.bag_only,
      chat_unlock_hours: Number(form.chat_unlock_hours) || 0,
      metadata: baseMeta,
    };
  };

  const handleCreateGift = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.from('gift_catalog').insert([buildPayloadFromForm()]);
      if (error) throw error;
      toast({ title: t('phase8.admin_gifts.created_success'), className: 'bg-green-50 border-green-200 text-green-800' });
      setIsCreateModalOpen(false);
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
      const { error } = await supabase
        .from('gift_catalog')
        .update(buildPayloadFromForm())
        .eq('id', selectedGift.id);
      if (error) throw error;
      toast({ title: t('phase8.admin_gifts.updated_success'), className: 'bg-green-50 border-green-200 text-green-800' });
      setIsEditModalOpen(false);
      setSelectedGift(null);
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
    const liveAr = gift.metadata?.live_ar || {};
    setForm({
      code: gift.code || '',
      name_en: gift.name_en || '',
      name_ar: gift.name_ar || '',
      category: gift.category || 'general',
      is_vip_only: gift.is_vip_only || false,
      is_lucky: gift.is_lucky || false,
      is_exclusive: gift.is_exclusive || false,
      bag_only: gift.bag_only || false,
      cost: gift.cost || 0,
      gems_awarded: gift.gems_awarded || 0,
      reward_level: gift.reward_level || 0,
      icon_url: gift.icon_url || '',
      animation_asset_url: gift.animation_asset_url || '',
      animation_type: gift.animation_type || 'floating',
      animation_asset_type: gift.animation_asset_type || '',
      animation_duration_ms: gift.animation_duration_ms || 3000,
      effect_level: gift.effect_level || 'small',
      show_in_room_overlay: gift.show_in_room_overlay !== false,
      show_in_room_chat: gift.show_in_room_chat !== false,
      show_in_global_ticker: gift.show_in_global_ticker || false,
      overlay_image_url: gift.overlay_image_url || '',
      ticker_image_url: gift.ticker_image_url || '',
      sound_key: gift.sound_key || '',
      blend_mode: gift.metadata?.presentation?.blend_mode === 'normal' ? 'normal' : 'screen',
      is_room_gift_enabled: gift.is_room_gift_enabled !== false,
      is_profile_gift_enabled: gift.is_profile_gift_enabled !== false,
      is_active: gift.is_active !== false,
      sort_order: gift.sort_order || 0,
      chat_unlock_hours: gift.chat_unlock_hours || 0,
      live_ar_enabled: Boolean(liveAr.enabled),
      live_ar_preset: liveAr.preset || 'royal_crown',
      live_ar_duration_ms: liveAr.durationMs || gift.animation_duration_ms || 8000,
      existingMetadata: gift.metadata || {},
    });
    setIsEditModalOpen(true);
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

  const handleGrantBagGift = async () => {
    if (!bagTargetUser?.id || !bagGiftId) {
      toast({ title: t('common.error'), description: t('phase8.admin_store.select_user_item'), variant: 'destructive' });
      return;
    }
    setBagGrantBusy(true);
    try {
      await adminGrantGiftToUserBag({
        targetUserId: bagTargetUser.id,
        giftId: Number(bagGiftId),
        quantity: Number(bagQty || 1),
        reason: bagReason.trim() || 'admin_bag_grant',
      });
      toast({
        title: t('phase8.admin_gifts.bag_grant_success'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setBagGrantOpen(false);
      setBagReason('');
      setBagQty(1);
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setBagGrantBusy(false);
    }
  };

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
        <label className="flex items-center gap-2 text-sm cursor-pointer p-2 border rounded-lg hover:bg-gray-50">
          <input
            type="checkbox"
            checked={!!form.is_vip_only}
            onChange={(e) => setForm({ ...form, is_vip_only: e.target.checked, is_lucky: false, is_exclusive: false })}
          />
          👑 {t('phase8.admin_gifts.flag_vip')}
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer p-2 border rounded-lg hover:bg-gray-50">
          <input
            type="checkbox"
            checked={!!form.is_lucky}
            onChange={(e) => setForm({ ...form, is_lucky: e.target.checked, is_vip_only: false, is_exclusive: false })}
          />
          🍀 {t('phase8.admin_gifts.flag_lucky')}
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer p-2 border rounded-lg hover:bg-gray-50">
          <input
            type="checkbox"
            checked={!!form.is_exclusive}
            onChange={(e) => setForm({ ...form, is_exclusive: e.target.checked, is_vip_only: false, is_lucky: false })}
          />
          💎 {t('phase8.admin_gifts.flag_exclusive')}
        </label>
      </div>

      {/* Interactive Live AR Face/Person Effect Settings */}
      <div className="rounded-xl border border-fuchsia-200 bg-fuchsia-50/60 p-3.5 space-y-3">
        <label className="flex items-center gap-2 text-sm font-bold text-fuchsia-950 cursor-pointer">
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
            min="1"
            value={form.cost}
            onChange={(e) => {
              const cost = Number(e.target.value) || 0;
              const gems = form.is_lucky ? Math.round(cost * 0.1) : cost;
              setForm({
                ...form,
                cost: e.target.value,
                gems_awarded: gems,
                reward_level: calculateRewardLevel(cost),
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
              setForm({
                ...form,
                animation_asset_url: nextUrl,
                ...(detected ? { animation_asset_type: detected } : {}),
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
                  handleUploadFile(
                    file,
                    'Gifts',
                    'animations',
                    (url) =>
                      setForm((f) => ({
                        ...f,
                        animation_asset_url: url,
                        animation_asset_type: detected || detectAnimationAssetType(url) || f.animation_asset_type,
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
              max="10000"
              step="500"
              value={form.animation_duration_ms}
              onChange={(e) =>
                setForm({
                  ...form,
                  animation_duration_ms: Math.min(10000, Math.max(1000, parseInt(e.target.value, 10) || 3000)),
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
                    onClick={() => openGiftPreview(buildPayloadFromForm())}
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
                    {gifts.filter(tab.filter).length}
                  </span>
                </button>
              ))}
            </div>
            <div className="px-4 py-2 bg-gray-50 border-t">
              <p className="text-xs text-gray-500">{activeTabConfig.desc}</p>
            </div>
          </div>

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
                        {!gift.icon_url && /\.(mp4|webm)([?#]|$)/i.test(gift.animation_asset_url || '') ? (
                          <video
                            src={gift.animation_asset_url}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-10 h-10 object-contain rounded-lg bg-slate-900 border p-0.5"
                          />
                        ) : !gift.icon_url && /\.(json|lottie)([?#]|$)/i.test(gift.animation_asset_url || '') ? (
                          <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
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
                      <TableCell dir="ltr">{gift.gems_awarded}</TableCell>
                      <TableCell>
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
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                            {gift.effect_level}
                          </span>
                        )}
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
              onClick={() => openGiftPreview(buildPayloadFromForm())}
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
              <select
                className="w-full border rounded-lg px-3 py-2 text-sm bg-white mt-1"
                value={bagGiftId}
                onChange={(e) => setBagGiftId(e.target.value)}
                disabled={bagGrantBusy}
              >
                {gifts.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.name_ar || g.name_en : g.name_en} ({g.cost} 🪙)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>{t('phase8.admin_gifts.quantity')}</Label>
              <Input
                type="number"
                min="1"
                max="500"
                value={bagQty}
                onChange={(e) => setBagQty(parseInt(e.target.value) || 1)}
              />
            </div>
            <div>
              <Label>{t('phase8.admin_store.grant_reason')}</Label>
              <Input
                value={bagReason}
                onChange={(e) => setBagReason(e.target.value)}
                placeholder={t('phase8.admin_store.reason_placeholder')}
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
