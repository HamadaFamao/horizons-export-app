import PremiumIdAuction from '@/components/PremiumIdAuction';
const auctionEnabled=import.meta.env.VITE_PREMIUM_AUCTION_ENABLED==='true';
const auctionRpc=(method,params)=>supabase.rpc(method,params);
import PremiumIdDialog from '@/components/PremiumIdDialog';
import React,{useCallback,useEffect,useMemo,useState,useRef} from 'react';
import {useTranslation} from 'react-i18next';
import {useAuth} from '@/contexts/AuthContext';
import {useAdminPermissions} from '@/contexts/AdminPermissionsContext';
import {supabase} from '@/lib/supabaseClient';
import {createPremiumIdClient} from '@/lib/premiumIdClient';
import {premiumIdEnabled} from '@/lib/premiumIdFeature';
import {
  adminGrantOrRevokeStoreCosmetic,
  adminListStoreCosmeticGrants,
  adminSearchUsersLookup,
  adminUpsertStoreCatalogItem,
  fetchStoreCatalogItems,
} from '@/lib/economyService';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';
import VehicleEntranceOverlay from '@/components/cosmetics/VehicleEntranceOverlay';
import { GIFT_SOUND_PRESETS, playGiftSound } from '@/lib/giftSoundEngine';
import { detectSuggestedAlphaLayout } from '@/lib/adminGiftPayload';
import {
  buildStandardDurationOptions,
  computeDurationSavingsPct,
  getSeasonalBadgeLabel,
  isSeasonalItemActiveNow,
  resolveStoreDurationOptions,
} from '@/lib/seasonalCatalog';
import {
  Calendar,
  Clock,
  Coins,
  Crown,
  Gem,
  Gift,
  Hash,
  Infinity as InfinityIcon,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Trophy,
  Upload,
  Volume2,
} from 'lucide-react';
import '../premium-id.css';

const SUBTYPES = [
  { id: 'all', icon: '✨', key: 'phase8.admin_store.filter_all' },
  { id: 'avatar_frame', icon: '⭕', key: 's4.store.filters.avatar_frame' },
  { id: 'badge', icon: '🎖️', key: 's4.store.filters.badge' },
  { id: 'chat_bubble', icon: '💬', key: 's4.store.filters.chat_bubble' },
  { id: 'vehicle', icon: '🏎️', key: 's4.store.subtypes.vehicle' },
];

const TONES = ['gold', 'silver', 'bronze', 'rose', 'teal', 'violet', 'emerald', 'sapphire', 'neon', 'obsidian', 'pearl'];
const MOTION_PRESETS = ['hyper_drift', 'cyber_warp', 'ocean_wave', 'sky_descent', 'royal_glide', 'celestial_flight'];

function toDatetimeLocalValue(isoVal) {
  if (!isoVal) return '';
  const d = new Date(isoVal);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalValue(localVal) {
  const clean = String(localVal || '').trim();
  if (!clean) return null;
  const d = new Date(clean);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function emptyCosmeticForm() {
  return {
    item_code: '',
    subtype: 'avatar_frame',
    name_en: '',
    name_ar: '',
    image_url: '',
    video_url: '',
    blend_mode: 'screen',
    alpha_layout: 'none',
    sound_key: '',
    accent: '#f59e0b',
    acquisition_mode: 'coins',
    price_coins: 2000,
    price_usd: 2.0,
    min_vip_tier: 3,
    tone: 'gold',
    motion: 'hyper_drift',
    bubble_bg: 'linear-gradient(130deg,#fffbeb,#fde68a)',
    bubble_border: '#d97706',
    bubble_text: '#78350f',
    is_active: true,
    sort_order: 30,
    default_duration_days: '',
    duration_options: [],
    is_seasonal: false,
    season_label_en: '',
    season_label_ar: '',
    season_starts_at: '',
    season_ends_at: '',
    season_manual_active: false,
    pin_priority: 0,
    existingStyleMeta: {},
  };
}

export default function AdminPremiumIds(){
 const {t, i18n}=useTranslation();
 const {user}=useAuth();
 const {permissions,staffRole,loading:permLoading}=useAdminPermissions()||{};
 const [topTab,setTopTab]=useState('cosmetics'); // 'cosmetics' | 'grants' | 'premium_ids'
 const isTopManager=user?.isadmin===true||['manager','super_admin'].includes(staffRole);
 const canManageStore=isTopManager||permissions?.can_manage_store===true;
 if(!user?.id)return null;
 if(permLoading)return <p className="p-6 text-sm text-gray-500">{t('phase6.admin.loading_permissions',{defaultValue:'Loading permissions...'})}</p>;
 if(!canManageStore)return <p className="p-6 text-sm font-medium text-red-600">{t('phase6.admin.store_no_permission',{defaultValue:'You do not have permission to access Store Administration.'})}</p>;

 return (
  <div className="space-y-6" dir={i18n.dir()}>
   <div className="bg-white rounded-2xl border shadow-sm p-2 flex flex-wrap gap-2">
    <button
     type="button"
     onClick={()=>setTopTab('cosmetics')}
     className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${topTab==='cosmetics'?'bg-slate-900 text-white shadow':'text-slate-600 hover:bg-slate-100'}`}
    >
     <Gem className="w-4 h-4"/>
     {t('phase8.admin_store.tab_cosmetics')}
    </button>
    <button
     type="button"
     onClick={()=>setTopTab('grants')}
     className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${topTab==='grants'?'bg-slate-900 text-white shadow':'text-slate-600 hover:bg-slate-100'}`}
    >
     <Gift className="w-4 h-4"/>
     {t('phase8.admin_store.tab_grants')}
    </button>
    {premiumIdEnabled && (
     <button
      type="button"
      onClick={()=>setTopTab('premium_ids')}
      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${topTab==='premium_ids'?'bg-slate-900 text-white shadow':'text-slate-600 hover:bg-slate-100'}`}
     >
      <Hash className="w-4 h-4"/>
      {t('phase8.admin_store.tab_premium_ids')}
     </button>
    )}
   </div>

   {topTab==='cosmetics' ? (
    <StoreCosmeticsStudio />
   ) : topTab==='grants' ? (
    <StoreManualGrantsTab />
   ) : premiumIdEnabled ? (
    <Panel key={user.id} accountId={user.id}/>
   ) : (
    <p>{t('phase6.admin.store_unavailable',{defaultValue:'Premium ID management is not available yet.'})}</p>
   )}
  </div>
 );
}

function StoreCosmeticsStudio() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [subtypeFilter, setSubtypeFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState(null);
  const [form, setForm] = useState(emptyCosmeticForm);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingSound, setUploadingSound] = useState(false);
  const [previewVehicle, setPreviewVehicle] = useState(null);
  const testSoundRef = useRef(null);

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

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchStoreCatalogItems(true);
      setItems(rows);
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast, t]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const openCreate = () => {
    setEditingCode(null);
    setForm(emptyCosmeticForm());
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingCode(item.item_code);
    const meta = item.style_meta || {};
    const existingOpts = Array.isArray(item.duration_options)
      ? item.duration_options.map((opt) => ({
          days:
            opt?.days !== null && opt?.days !== undefined && Number(opt.days) > 0
              ? String(opt.days)
              : '',
          price_coins: opt?.price_coins ?? '',
          price_usd: opt?.price_usd ?? '',
          label_en: opt?.label_en || '',
          label_ar: opt?.label_ar || '',
        }))
      : [];
    setForm({
      item_code: item.item_code,
      subtype: item.subtype || 'avatar_frame',
      name_en: item.name_en || '',
      name_ar: item.name_ar || '',
      image_url: item.image_url || '',
      video_url: meta.video_url || '',
      blend_mode: meta.blend_mode === 'normal' ? 'normal' : 'screen',
      alpha_layout: meta.alpha_layout === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none',
      sound_key: meta.sound_key || meta.sound_url || '',
      accent: meta.accent || '#f59e0b',
      acquisition_mode: item.acquisition_mode || 'coins',
      price_coins: item.price_coins ?? 2000,
      price_usd: item.price_usd ?? 2.0,
      min_vip_tier: item.min_vip_tier ?? 3,
      tone: item.tone || 'gold',
      motion: meta.motion || 'hyper_drift',
      bubble_bg: meta.bg || 'linear-gradient(130deg,#fffbeb,#fde68a)',
      bubble_border: meta.border || '#d97706',
      bubble_text: meta.text || '#78350f',
      is_active: item.is_active !== false,
      sort_order: item.sort_order ?? 30,
      default_duration_days:
        item.default_duration_days != null && Number(item.default_duration_days) > 0
          ? String(item.default_duration_days)
          : '',
      duration_options: existingOpts,
      is_seasonal: Boolean(item.is_seasonal),
      season_label_en: item.season_label_en || '',
      season_label_ar: item.season_label_ar || '',
      season_starts_at: toDatetimeLocalValue(item.season_starts_at),
      season_ends_at: toDatetimeLocalValue(item.season_ends_at),
      season_manual_active: Boolean(item.season_manual_active),
      pin_priority: Number(item.pin_priority || 0),
      existingStyleMeta: meta,
    });
    setModalOpen(true);
  };

  const addDurationTier = () => {
    const baseCoins = Math.max(100, Number(form.price_coins || 2000));
    setForm((prev) => ({
      ...prev,
      duration_options: [
        ...(prev.duration_options || []),
        {
          days: '30',
          price_coins: baseCoins,
          price_usd: (baseCoins / 1000).toFixed(2),
        },
      ],
    }));
  };

  const addStandardDurationTiers = () => {
    const tiers = buildStandardDurationOptions(form.price_coins || 2000).map((tier) => ({
      days: String(tier.days),
      price_coins: tier.price_coins,
      price_usd: Number(tier.price_usd).toFixed(2),
    }));
    setForm((prev) => ({
      ...prev,
      default_duration_days: '30',
      duration_options: tiers,
    }));
  };

  const updateDurationTier = (index, field, value) => {
    setForm((prev) => {
      const next = [...(prev.duration_options || [])];
      const current = { ...(next[index] || {}) };
      current[field] = value;
      if (field === 'price_coins') {
        const c = Number(value || 0);
        if (Number.isFinite(c) && c > 0) {
          current.price_usd = (c / 1000).toFixed(2);
        }
      }
      next[index] = current;
      return { ...prev, duration_options: next };
    });
  };

  const removeDurationTier = (index) => {
    setForm((prev) => ({
      ...prev,
      duration_options: (prev.duration_options || []).filter((_, i) => i !== index),
    }));
  };

  const handleUploadAsset = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const safeSlug = (form.item_code || 'cosmetic').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
      const filePath = `store-cosmetics/${safeSlug}-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('Gifts')
        .upload(filePath, file, { upsert: true });
      if (uploadErr) throw uploadErr;
      const { data: pub } = supabase.storage.from('Gifts').getPublicUrl(filePath);
      setForm((prev) => ({ ...prev, image_url: pub.publicUrl }));
      toast({
        title: t('phase8.admin_store.upload_success'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const handleUploadVehicleVideo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const suggestedAlpha = detectSuggestedAlphaLayout(file.name);
    setUploadingVideo(true);
    try {
      const ext = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
      const safeSlug = (form.item_code || 'vehicle').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
      const suffixTag = suggestedAlpha === 'sbs_rgb_alpha' ? 'rgb-alpha' : 'video';
      const filePath = `store-cosmetics/${safeSlug}-${suffixTag}-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('Gifts')
        .upload(filePath, file, { upsert: true });
      if (uploadErr) throw uploadErr;
      const { data: pub } = supabase.storage.from('Gifts').getPublicUrl(filePath);
      setForm((prev) => ({
        ...prev,
        video_url: pub.publicUrl,
        ...(suggestedAlpha === 'sbs_rgb_alpha'
          ? { alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' }
          : {}),
      }));
      toast({
        title: t('phase8.admin_store.upload_success'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleUploadVehicleSound = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSound(true);
    try {
      const ext = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
      const safeSlug = (form.item_code || 'vehicle')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .slice(0, 60);
      const filePath = `gift-sounds/vehicle-${safeSlug}-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('room-songs')
        .upload(filePath, file, { upsert: true });
      if (uploadErr) throw uploadErr;
      const { data: pub } = supabase.storage.from('room-songs').getPublicUrl(filePath);
      setForm((prev) => ({ ...prev, sound_key: pub.publicUrl }));
      toast({
        title: t('phase8.admin_store.upload_success'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setUploadingSound(false);
    }
  };

  const buildVehicleStyleMeta = () => {
    const nextMeta = {
      ...(form.existingStyleMeta || {}),
      motion: form.motion || 'hyper_drift',
      accent: form.accent || form.existingStyleMeta?.accent || '#f59e0b',
      blend_mode: form.blend_mode === 'normal' ? 'normal' : 'screen',
    };
    if (form.alpha_layout === 'sbs_rgb_alpha') {
      nextMeta.alpha_layout = 'sbs_rgb_alpha';
    } else {
      delete nextMeta.alpha_layout;
    }
    if (form.video_url?.trim()) {
      nextMeta.video_url = form.video_url.trim();
    } else {
      delete nextMeta.video_url;
    }
    if (form.sound_key?.trim()) {
      nextMeta.sound_key = form.sound_key.trim();
    } else {
      delete nextMeta.sound_key;
      delete nextMeta.sound_url;
    }
    return nextMeta;
  };

  const handleSave = async () => {
    const code = (form.item_code || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    if (!code || !form.name_en.trim()) {
      toast({ title: t('common.error'), description: t('phase8.admin_store.required_fields'), variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const styleMeta =
        form.subtype === 'vehicle'
          ? buildVehicleStyleMeta()
          : form.subtype === 'chat_bubble'
            ? { ...(form.existingStyleMeta || {}), bg: form.bubble_bg, border: form.bubble_border, text: form.bubble_text }
            : form.subtype === 'avatar_frame'
              ? { ...(form.existingStyleMeta || {}), frame_style: form.existingStyleMeta?.frame_style || 'classic_minimal' }
              : { ...(form.existingStyleMeta || {}) };

      const isPurchasable = form.acquisition_mode === 'coins';
      const defaultDurationDays =
        isPurchasable &&
        form.default_duration_days !== '' &&
        Number(form.default_duration_days) > 0
          ? Math.min(3650, Math.trunc(Number(form.default_duration_days)))
          : null;

      const normalizedTiers =
        isPurchasable &&
        Array.isArray(form.duration_options) &&
        form.duration_options.length > 0
          ? resolveStoreDurationOptions({
              acquisition: 'coins',
              duration_options: form.duration_options,
            })
          : [];

      const isSeasonal = Boolean(form.is_seasonal);

      await adminUpsertStoreCatalogItem({
        item_code: code,
        subtype: form.subtype,
        name_en: form.name_en.trim(),
        name_ar: form.name_ar.trim() || form.name_en.trim(),
        image_url: form.image_url.trim() || null,
        acquisition_mode: form.acquisition_mode,
        price_coins: isPurchasable ? Number(form.price_coins) : null,
        price_usd: isPurchasable ? Number(form.price_usd) : null,
        min_vip_tier: Number(form.min_vip_tier),
        tone: form.tone,
        style_meta: styleMeta,
        is_active: form.is_active,
        sort_order: Number(form.sort_order || 0),
        default_duration_days: defaultDurationDays,
        duration_options: normalizedTiers,
        is_seasonal: isSeasonal,
        season_label_en: isSeasonal ? form.season_label_en.trim() || null : null,
        season_label_ar: isSeasonal ? form.season_label_ar.trim() || null : null,
        season_starts_at: isSeasonal ? fromDatetimeLocalValue(form.season_starts_at) : null,
        season_ends_at: isSeasonal ? fromDatetimeLocalValue(form.season_ends_at) : null,
        season_manual_active: isSeasonal ? Boolean(form.season_manual_active) : false,
        pin_priority: Number(form.pin_priority || 0),
      });
      toast({
        title: t('phase8.admin_store.saved_success'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setModalOpen(false);
      await loadCatalog();
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item) => {
    try {
      await adminUpsertStoreCatalogItem({
        ...item,
        is_active: item.is_active === false,
      });
      await loadCatalog();
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    }
  };

  const toggleSeasonManual = async (item) => {
    try {
      await adminUpsertStoreCatalogItem({
        ...item,
        is_seasonal: true,
        season_manual_active: !item.season_manual_active,
      });
      await loadCatalog();
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    }
  };

  const filtered = items.filter((x) => subtypeFilter === 'all' || x.subtype === subtypeFilter);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border shadow-sm p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {t('phase8.admin_store.title')}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t('phase8.admin_store.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" onClick={openCreate} className="bg-rose-600 hover:bg-rose-700 text-white">
            <Plus className="w-4 h-4 me-1.5" />
            {t('phase8.admin_store.add_item')}
          </Button>
          <Button type="button" variant="outline" onClick={loadCatalog} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {SUBTYPES.map((st) => {
          const cnt = st.id === 'all' ? items.length : items.filter((x) => x.subtype === st.id).length;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setSubtypeFilter(st.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition ${
                subtypeFilter === st.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{st.icon}</span>
              <span>{t(st.key)}</span>
              <span className="opacity-75" dir="ltr">({cnt})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-16 text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-rose-500" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <div
              key={item.item_code}
              className={`rounded-2xl border bg-white p-4 shadow-sm flex flex-col justify-between gap-3 ${
                item.is_active === false ? 'opacity-60' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-16 h-16 rounded-xl bg-slate-50 border flex items-center justify-center shrink-0 p-1.5">
                  <img
                    src={item.image_url || '/default-avatar.svg'}
                    alt={item.name_en}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 truncate">
                      {isAr ? item.name_ar || item.name_en : item.name_en}
                    </h3>
                    <Badge className={item.is_active !== false ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}>
                      {item.is_active !== false ? t('phase8.common.active') : t('phase8.common.hidden')}
                    </Badge>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">{item.item_code}</p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <Badge variant="outline" className="text-[10px]">
                      {item.subtype}
                    </Badge>
                    {item.subtype === 'vehicle' &&
                    (/\.(mp4|webm)([?#]|$)/i.test(item.style_meta?.video_url || item.image_url || '')) ? (
                      <>
                        <Badge className="bg-fuchsia-100 text-fuchsia-800 text-[10px]">
                          {t('phase8.admin_store.vehicle_badge_video', {
                            defaultValue: isAr ? '🎬 فيديو' : '🎬 Video',
                          })}
                        </Badge>
                        {item.style_meta?.alpha_layout === 'sbs_rgb_alpha' && (
                          <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">
                            ✨ RGB + Alpha
                          </Badge>
                        )}
                      </>
                    ) : item.subtype === 'vehicle' &&
                      (item.style_meta?.video_url ||
                        /\.(gif|json|lottie)([?#]|$)/i.test(item.image_url || '')) ? (
                      <Badge className="bg-indigo-100 text-indigo-800 text-[10px]">
                        {t('phase8.admin_store.vehicle_badge_animated', {
                          defaultValue: isAr ? '✨ متحرك' : '✨ Animated',
                        })}
                      </Badge>
                    ) : null}
                    {item.acquisition_mode === 'coins' ? (() => {
                      const resolvedOpts = resolveStoreDurationOptions(item);
                      const minCoins = resolvedOpts.length > 0 ? Math.min(...resolvedOpts.map((o) => Number(o.price_coins || 0))) : Number(item.price_coins || 0);
                      const maxCoins = resolvedOpts.length > 0 ? Math.max(...resolvedOpts.map((o) => Number(o.price_coins || 0))) : Number(item.price_coins || 0);
                      const minUsd = resolvedOpts.length > 0 ? Math.min(...resolvedOpts.map((o) => Number(o.price_usd || 0))) : Number(item.price_usd || 0);
                      const maxUsd = resolvedOpts.length > 0 ? Math.max(...resolvedOpts.map((o) => Number(o.price_usd || 0))) : Number(item.price_usd || 0);
                      return (
                        <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 text-[10px] inline-flex items-center gap-1" dir="ltr">
                          <Coins className="w-3 h-3" />
                          {minCoins !== maxCoins
                            ? `${minCoins.toLocaleString()}–${maxCoins.toLocaleString()} · $${minUsd.toFixed(2)}–$${maxUsd.toFixed(2)}`
                            : `${minCoins.toLocaleString()} · $${minUsd.toFixed(2)}`}
                        </Badge>
                      );
                    })() : item.acquisition_mode === 'vip' ? (
                      <Badge className="bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-200 text-[10px] inline-flex items-center gap-1">
                        <Crown className="w-3 h-3" />
                        VIP {item.min_vip_tier || 2}+
                      </Badge>
                    ) : (
                      <Badge className="bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200 text-[10px] inline-flex items-center gap-1">
                        <Trophy className="w-3 h-3" />
                        {t('phase21.admin_store.reward_only_badge', {
                          defaultValue: isAr ? 'جائزة بطولات (بدون سعر)' : 'Prize Only (Cycle)',
                        })}
                      </Badge>
                    )}
                    {item.acquisition_mode === 'coins' && (
                      Array.isArray(item.duration_options) && item.duration_options.length > 0 ? (
                        <Badge className="bg-sky-100 text-sky-800 text-[10px] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {t('phase19.admin_store.tiers_count_badge', {
                            count: item.duration_options.length,
                          })}
                        </Badge>
                      ) : item.default_duration_days != null && Number(item.default_duration_days) > 0 ? (
                        <Badge className="bg-sky-100 text-sky-800 text-[10px] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {t('phase19.admin_store.duration_days_badge', {
                            days: item.default_duration_days,
                          })}
                        </Badge>
                      ) : (
                        <Badge className="bg-slate-100 text-slate-700 text-[10px] inline-flex items-center gap-1">
                          <InfinityIcon className="w-3 h-3" />
                          {t('phase19.admin_store.duration_permanent_badge')}
                        </Badge>
                      )
                    )}
                    {item.is_seasonal && (
                      <Badge
                        className={
                          isSeasonalItemActiveNow(item)
                            ? 'bg-emerald-100 text-emerald-800 text-[10px] inline-flex items-center gap-1'
                            : 'bg-amber-100 text-amber-800 text-[10px] inline-flex items-center gap-1'
                        }
                      >
                        <Sparkles className="w-3 h-3" />
                        {getSeasonalBadgeLabel(item, isAr) || t('phase19.admin_store.seasonal_badge')}
                        {' · '}
                        {isSeasonalItemActiveNow(item)
                          ? t('phase19.admin_store.seasonal_active_badge')
                          : t('phase19.admin_store.seasonal_off_badge')}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t">
                {item.subtype === 'vehicle' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPreviewVehicle({
                        ...item,
                        user_name: t('phase8.vehicle.preview_rider'),
                      })
                    }
                    className="text-xs text-amber-700 border-amber-200 bg-amber-50 hover:bg-amber-100"
                  >
                    <Play className="w-3.5 h-3.5 me-1" />
                    {t('phase8.vehicle.preview_entrance')}
                  </Button>
                )}
                {item.is_seasonal && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => toggleSeasonManual(item)}
                    className={
                      item.season_manual_active
                        ? 'text-xs border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'text-xs border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    }
                  >
                    {item.season_manual_active ? (
                      <ToggleRight className="w-3.5 h-3.5 me-1" />
                    ) : (
                      <ToggleLeft className="w-3.5 h-3.5 me-1" />
                    )}
                    {item.season_manual_active
                      ? t('phase19.admin_store.toggle_season_off')
                      : t('phase19.admin_store.toggle_season_on')}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => toggleActive(item)}
                  className="text-xs"
                >
                  {item.is_active !== false ? t('phase8.common.hide') : t('phase8.common.activate')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openEdit(item)}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs"
                >
                  <Pencil className="w-3.5 h-3.5 me-1" />
                  {t('common.edit')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>
              {editingCode ? t('phase8.admin_store.edit_item') : t('phase8.admin_store.add_item')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t('phase8.admin_store.item_code')}</Label>
                <Input
                  value={form.item_code}
                  disabled={Boolean(editingCode)}
                  onChange={(e) => setForm({ ...form, item_code: e.target.value })}
                  placeholder="famo-royal-crown-v1"
                />
              </div>
              <div>
                <Label>{t('phase8.admin_store.subtype')}</Label>
                <select
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
                  value={form.subtype}
                  disabled={Boolean(editingCode)}
                  onChange={(e) => setForm({ ...form, subtype: e.target.value })}
                >
                  <option value="avatar_frame">{t('s4.store.filters.avatar_frame')}</option>
                  <option value="badge">{t('s4.store.filters.badge')}</option>
                  <option value="chat_bubble">{t('s4.store.filters.chat_bubble')}</option>
                  <option value="vehicle">{t('s4.store.subtypes.vehicle')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t('phase8.admin_store.name_en')}</Label>
                <Input
                  value={form.name_en}
                  onChange={(e) => setForm({ ...form, name_en: e.target.value })}
                />
              </div>
              <div>
                <Label>{t('phase8.admin_store.name_ar')}</Label>
                <Input
                  value={form.name_ar}
                  onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
                />
              </div>
            </div>

            <div>
              <Label>{t('phase8.admin_store.artwork_url')}</Label>
              <div className="flex gap-2 items-center mt-1">
                <Input
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  placeholder="https://... or /accessories/..."
                  className="flex-1"
                />
                <label className="cursor-pointer shrink-0">
                  <input
                    type="file"
                    accept="image/*,.svg,.webp,.png"
                    className="hidden"
                    onChange={handleUploadAsset}
                  />
                  <Button type="button" variant="outline" size="sm" disabled={uploading} asChild>
                    <span>
                      {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Upload className="w-4 h-4 me-1" />{t('phase8.common.upload')}</>}
                    </span>
                  </Button>
                </label>
              </div>
              {form.image_url && (
                <div className="mt-2 p-2 rounded-xl border bg-slate-50 inline-flex items-center gap-3">
                  <img src={form.image_url} alt="" className="w-14 h-14 object-contain" />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t('phase8.admin_store.acquisition')}</Label>
                <select
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 dark:border-slate-700"
                  value={form.acquisition_mode}
                  onChange={(e) => setForm({ ...form, acquisition_mode: e.target.value })}
                >
                  <option value="coins">{t('phase8.admin_store.acq_coins')}</option>
                  <option value="vip">{t('phase8.admin_store.acq_vip')}</option>
                  <option value="reward">{t('phase8.admin_store.acq_reward')}</option>
                </select>
              </div>
              <div>
                <Label>{t('phase8.admin_store.tone')}</Label>
                <select
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 dark:border-slate-700"
                  value={form.tone}
                  onChange={(e) => setForm({ ...form, tone: e.target.value })}
                >
                  {TONES.map((tn) => (
                    <option key={tn} value={tn}>{tn}</option>
                  ))}
                </select>
              </div>
            </div>

            {form.acquisition_mode === 'reward' && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-100">
                <div className="flex items-center gap-2 font-bold mb-1">
                  <Trophy className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {t('phase21.admin_store.reward_only_title', {
                      defaultValue: isAr
                        ? 'عنصر مخصص لجوائز المسابقات والفعاليات (بدون سعر)'
                        : 'Event & Championship Prize-Only Item (Unpriced)',
                    })}
                  </span>
                </div>
                <p>
                  {t('phase21.admin_store.reward_only_desc', {
                    defaultValue: isAr
                      ? 'لا يُحدَّد له سعر ولا يمكن شراؤه بالعملات أو نقداً، ويظل مفعّلاً لحامل اللقب طوال مدة الدورة وحتى إعلان الفائز الجديد في البطولة التالية.'
                      : 'This item has no purchase price and cannot be bought. It stays equipped for the titleholder until the next competition winner is announced.',
                  })}
                </p>
              </div>
            )}

            {form.acquisition_mode === 'coins' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>{t('phase8.admin_store.price_coins')}</Label>
                    <Input
                      type="number"
                      min="1"
                      value={form.price_coins}
                      onChange={(e) => {
                        const c = Number(e.target.value || 0);
                        setForm({ ...form, price_coins: e.target.value, price_usd: (c / 1000).toFixed(2) });
                      }}
                    />
                  </div>
                  <div>
                    <Label>{t('phase8.admin_store.price_usd')}</Label>
                    <Input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={form.price_usd}
                      onChange={(e) => setForm({ ...form, price_usd: e.target.value })}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/50 dark:bg-slate-900/90 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-900 dark:text-sky-200">
                      <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      {t('phase19.admin_store.duration_section_title')}
                    </span>
                  </div>

                  <div>
                    <Label className="text-xs text-slate-700 dark:text-slate-200">{t('phase19.admin_store.default_duration_label')}</Label>
                    <Input
                      type="number"
                      min="1"
                      max="3650"
                      value={form.default_duration_days}
                      onChange={(e) =>
                        setForm({ ...form, default_duration_days: e.target.value })
                      }
                      placeholder={t('phase19.admin_store.default_duration_placeholder')}
                      className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 mt-1"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {t('phase19.admin_store.default_duration_hint')}
                    </p>
                  </div>

                  <div className="space-y-2 pt-1 border-t border-sky-200/80 dark:border-slate-700">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        {t('phase19.admin_store.tiers_title')}
                      </Label>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={addStandardDurationTiers}
                          className="h-7 text-[11px] bg-white dark:bg-slate-800 border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50"
                        >
                          <Sparkles className="w-3 h-3 me-1" />
                          {t('phase19.admin_store.add_standard_tiers_btn')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={addDurationTier}
                          className="h-7 text-[11px] bg-white dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700"
                        >
                          <Plus className="w-3 h-3 me-1" />
                          {t('phase19.admin_store.add_tier_btn')}
                        </Button>
                      </div>
                    </div>

                    {(!form.duration_options || form.duration_options.length === 0) ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t('phase19.admin_store.no_tiers_hint')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {form.duration_options.map((tier, idx) => {
                          const tierSavings = computeDurationSavingsPct(tier, form.duration_options);
                          return (
                            <div
                              key={idx}
                              className="grid grid-cols-12 gap-2 items-end bg-white dark:bg-slate-950/70 p-2 rounded-lg border border-sky-100 dark:border-slate-700"
                            >
                              <div className="col-span-4">
                                <Label className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {t('phase19.admin_store.tier_days_label')}
                                  {tierSavings > 0 && (
                                    <span className="ms-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                                      -{tierSavings}%
                                    </span>
                                  )}
                                </Label>
                                <Input
                                  type="number"
                                  min="1"
                                  max="3650"
                                  value={tier.days}
                                  onChange={(e) => updateDurationTier(idx, 'days', e.target.value)}
                                  placeholder={t('phase19.admin_store.tier_permanent_placeholder')}
                                  className="h-8 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                                />
                              </div>
                              <div className="col-span-4">
                                <Label className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {t('phase19.admin_store.tier_coins_label')}
                                </Label>
                                <Input
                                  type="number"
                                  min="1"
                                  value={tier.price_coins}
                                  onChange={(e) =>
                                    updateDurationTier(idx, 'price_coins', e.target.value)
                                  }
                                  className="h-8 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                                />
                              </div>
                              <div className="col-span-3">
                                <Label className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {t('phase19.admin_store.tier_usd_label')}
                                </Label>
                                <Input
                                  type="number"
                                  min="0.1"
                                  step="0.1"
                                  value={tier.price_usd}
                                  onChange={(e) =>
                                    updateDurationTier(idx, 'price_usd', e.target.value)
                                  }
                                  className="h-8 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                                />
                              </div>
                              <div className="col-span-1 flex justify-end">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={t('phase19.admin_store.tier_remove_aria')}
                                  onClick={() => removeDurationTier(idx)}
                                  className="h-8 w-8 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {form.acquisition_mode === 'vip' && (
              <div>
                <Label>{t('phase8.admin_store.min_vip_tier')}</Label>
                <select
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
                  value={form.min_vip_tier}
                  onChange={(e) => setForm({ ...form, min_vip_tier: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5].map((tier) => (
                    <option key={tier} value={tier}>VIP {tier}</option>
                  ))}
                </select>
              </div>
            )}

            {form.subtype === 'vehicle' && (
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label>{t('phase8.admin_store.vehicle_motion')}</Label>
                    <select
                      className="w-full border rounded-lg px-3 py-2 text-sm bg-white mt-1"
                      value={form.motion}
                      onChange={(e) => setForm({ ...form, motion: e.target.value })}
                    >
                      {MOTION_PRESETS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label>
                      {t('phase8.admin_store.blend_mode', {
                        defaultValue: isAr ? 'وضع شفافية خلفية الفيديو' : 'Video Transparency Blend Mode',
                      })}
                    </Label>
                    <select
                      className="w-full border rounded-lg px-3 py-2 text-sm bg-white mt-1"
                      value={form.blend_mode || 'screen'}
                      onChange={(e) => setForm({ ...form, blend_mode: e.target.value })}
                    >
                      <option value="screen">
                        {t('phase8.admin_store.blend_screen', {
                          defaultValue: isAr
                            ? 'دمج Screen — إزالة الخلفية السوداء تلقائياً'
                            : 'Screen — Transparent Black Studio (#000000)',
                        })}
                      </option>
                      <option value="normal">
                        {t('phase8.admin_store.blend_normal', {
                          defaultValue: isAr ? 'عادي Normal — فيديو بدون دمج' : 'Normal — Standard Video',
                        })}
                      </option>
                    </select>
                  </div>
                  <div>
                    <Label>
                      {t('phase8.admin_store.alpha_layout', {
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
                        {t('phase8.admin_store.alpha_none', {
                          defaultValue: isAr ? 'قياسي / Screen' : 'Standard / Screen',
                        })}
                      </option>
                      <option value="sbs_rgb_alpha">
                        {t('phase8.admin_store.alpha_sbs', {
                          defaultValue: isAr
                            ? 'RGB + Alpha جنباً إلى جنب 16:9'
                            : 'RGB + Alpha Side-by-Side 16:9',
                        })}
                      </option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>
                    {t('phase8.admin_store.vehicle_video_url', {
                      defaultValue: isAr
                        ? 'فيديو أو حركة دخول المركبة (.mp4, .webm, .gif, .json, .lottie)'
                        : 'Vehicle Entrance Video / Animation (.mp4, .webm, .gif, .json, .lottie)',
                    })}
                  </Label>
                  <div className="flex gap-2 items-center mt-1">
                    <Input
                      value={form.video_url || ''}
                      onChange={(e) => {
                        const nextUrl = e.target.value;
                        const suggestedAlpha = detectSuggestedAlphaLayout(nextUrl);
                        setForm((prev) => ({
                          ...prev,
                          video_url: nextUrl,
                          ...(suggestedAlpha === 'sbs_rgb_alpha'
                            ? { alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' }
                            : {}),
                        }));
                      }}
                      placeholder="https://...mp4 or /gifts/..."
                      className="flex-1 bg-white"
                    />
                    <label className="cursor-pointer shrink-0">
                      <input
                        type="file"
                        accept=".mp4,.webm,.gif,.json,.lottie,video/mp4,video/webm,image/gif,application/json"
                        className="hidden"
                        onChange={handleUploadVehicleVideo}
                      />
                      <Button type="button" variant="outline" size="sm" disabled={uploadingVideo} asChild>
                        <span>
                          {uploadingVideo ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Upload className="w-4 h-4 me-1" />
                              {t('phase8.common.upload')}
                            </>
                          )}
                        </span>
                      </Button>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {t('phase8.admin_store.vehicle_video_hint', {
                      defaultValue: isAr
                        ? 'تبقى صورة البطاقة في رابط الصورة أعلاه، بينما يعمل هذا الفيديو/الحركة عند الدخول.'
                        : 'Card thumbnail stays in Artwork URL above; entrance animation plays this video/Lottie.',
                    })}
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>
                    {t('phase8.admin_store.vehicle_sound_url', {
                      defaultValue: isAr
                        ? 'صوت دخول المركبة (مؤثر جاهز أو .mp3/.wav)'
                        : 'Vehicle Sound Effect (Preset or .mp3/.wav)',
                    })}
                  </Label>
                  <div className="flex gap-2 items-center">
                    <select
                      className="flex-1 border rounded-lg px-3 py-2 text-sm bg-white"
                      value={
                        GIFT_SOUND_PRESETS.includes(form.sound_key)
                          ? form.sound_key
                          : form.sound_key
                            ? '__custom__'
                            : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== '__custom__') {
                          setForm({ ...form, sound_key: val });
                        }
                      }}
                    >
                      <option value="">
                        {t('phase8.admin_store.sound_none', {
                          defaultValue: isAr
                            ? 'بدون صوت إضافي (أو صوت الفيديو الأصلي)'
                            : 'None / Video Native Audio',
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
                    >
                      <Volume2 className="w-4 h-4" />
                    </Button>
                  </div>
                  <div className="flex gap-2 items-center">
                    <Input
                      value={form.sound_key || ''}
                      onChange={(e) => setForm({ ...form, sound_key: e.target.value })}
                      placeholder="engine_rev or https://.../sound.mp3"
                      className="flex-1 bg-white"
                    />
                    <label className="cursor-pointer shrink-0">
                      <input
                        type="file"
                        accept=".mp3,.wav,audio/*"
                        className="hidden"
                        onChange={handleUploadVehicleSound}
                      />
                      <Button type="button" variant="outline" size="sm" disabled={uploadingSound} asChild>
                        <span>
                          {uploadingSound ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Upload className="w-4 h-4 me-1" />
                              {t('phase8.common.upload')}
                            </>
                          )}
                        </span>
                      </Button>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {form.subtype === 'chat_bubble' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-xs">{t('phase8.admin_store.bubble_bg')}</Label>
                  <Input value={form.bubble_bg} onChange={(e) => setForm({ ...form, bubble_bg: e.target.value })} />
                </div>
                <div>
                  <Label className="text-xs">{t('phase8.admin_store.bubble_border')}</Label>
                  <Input value={form.bubble_border} onChange={(e) => setForm({ ...form, bubble_border: e.target.value })} />
                </div>
                <div>
                  <Label className="text-xs">{t('phase8.admin_store.bubble_text')}</Label>
                  <Input value={form.bubble_text} onChange={(e) => setForm({ ...form, bubble_text: e.target.value })} />
                </div>
              </div>
            )}

            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-slate-900/90 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  {t('phase19.admin_store.seasonal_section_title')}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.is_seasonal)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      is_seasonal: e.target.checked,
                      season_manual_active: e.target.checked ? form.season_manual_active : false,
                    })
                  }
                />
                {t('phase19.admin_store.is_seasonal_label')}
              </label>

              {form.is_seasonal && (
                <div className="space-y-3 pt-2 border-t border-emerald-200/70 dark:border-slate-700">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs text-slate-700 dark:text-slate-200">{t('phase19.admin_store.season_label_en')}</Label>
                      <Input
                        value={form.season_label_en}
                        onChange={(e) => setForm({ ...form, season_label_en: e.target.value })}
                        placeholder="Ramadan Special"
                        className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-slate-700 dark:text-slate-200">{t('phase19.admin_store.season_label_ar')}</Label>
                      <Input
                        value={form.season_label_ar}
                        onChange={(e) => setForm({ ...form, season_label_ar: e.target.value })}
                        placeholder="إصدار رمضان"
                        className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs text-slate-700 dark:text-slate-200">{t('phase19.admin_store.season_starts_at')}</Label>
                      <Input
                        type="datetime-local"
                        value={form.season_starts_at}
                        onChange={(e) => setForm({ ...form, season_starts_at: e.target.value })}
                        className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-slate-700 dark:text-slate-200">{t('phase19.admin_store.season_ends_at')}</Label>
                      <Input
                        type="datetime-local"
                        value={form.season_ends_at}
                        onChange={(e) => setForm({ ...form, season_ends_at: e.target.value })}
                        className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 mt-1"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <label className="flex items-start gap-2 text-xs font-medium text-emerald-900 dark:text-emerald-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.season_manual_active)}
                        onChange={(e) =>
                          setForm({ ...form, season_manual_active: e.target.checked })
                        }
                        className="mt-0.5"
                      />
                      <span>{t('phase19.admin_store.season_manual_active_label')}</span>
                    </label>
                    <div>
                      <Label className="text-xs text-slate-700 dark:text-slate-200">{t('phase19.admin_store.pin_priority_label')}</Label>
                      <Input
                        type="number"
                        value={form.pin_priority}
                        onChange={(e) =>
                          setForm({ ...form, pin_priority: Number(e.target.value || 0) })
                        }
                        className="bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700 mt-1"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <Label>{t('phase8.admin_store.sort_order')}</Label>
                <Input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value || 0) })}
                />
              </div>
              <label className="flex items-center gap-2 text-sm font-medium mt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                {t('phase8.common.active_in_store')}
              </label>
            </div>
          </div>
          <DialogFooter className="flex flex-wrap gap-2 sm:justify-between">
            {form.subtype === 'vehicle' && (form.video_url || form.image_url) ? (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setPreviewVehicle({
                    item_code: form.item_code || 'preview-vehicle',
                    subtype: 'vehicle',
                    name_en: form.name_en,
                    name_ar: form.name_ar,
                    image_url: form.image_url,
                    tone: form.tone,
                    style_meta: buildVehicleStyleMeta(),
                    user_name: t('phase8.vehicle.preview_rider'),
                  })
                }
                className="text-amber-700 border-amber-200 bg-amber-50 hover:bg-amber-100"
              >
                <Play className="w-4 h-4 me-1.5" />
                {t('phase8.vehicle.preview_entrance')}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                {t('common.cancel')}
              </Button>
              <Button type="button" onClick={handleSave} disabled={saving} className="bg-rose-600 hover:bg-rose-700 text-white">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t('common.save')}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <VehicleEntranceOverlay
        entrance={previewVehicle}
        muted={false}
        onComplete={() => setPreviewVehicle(null)}
      />
    </div>
  );
}

function StoreManualGrantsTab() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const [items, setItems] = useState([]);
  const [grants, setGrants] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [targetUser, setTargetUser] = useState(null);
  const [selectedCode, setSelectedCode] = useState('');
  const [permanent, setPermanent] = useState(false);
  const [days, setDays] = useState(30);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const [cat, gr] = await Promise.all([
        fetchStoreCatalogItems(true),
        adminListStoreCosmeticGrants(q, 80),
      ]);
      setItems(cat);
      setSelectedCode((prev) => prev || (cat.length > 0 ? cat[0].item_code : ''));
      setGrants(gr);
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast, t]);

  useEffect(() => {
    loadAll('');
  }, [loadAll]);

  const handleGrant = async () => {
    if (!targetUser?.id || !selectedCode) {
      toast({ title: t('common.error'), description: t('phase8.admin_store.select_user_item'), variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      await adminGrantOrRevokeStoreCosmetic({
        targetUserId: targetUser.id,
        itemCode: selectedCode,
        action: 'grant',
        days: permanent ? null : Number(days || 30),
        reason: reason.trim() || 'Admin manual grant',
      });
      toast({
        title: t('phase8.admin_store.grant_success'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setReason('');
      await loadAll(search);
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (row) => {
    setBusy(true);
    try {
      await adminGrantOrRevokeStoreCosmetic({
        targetUserId: row.user_id,
        itemCode: row.item_code,
        action: 'revoke',
      });
      toast({ title: t('phase8.admin_store.revoke_success') });
      await loadAll(search);
    } catch (e) {
      toast({ title: t('common.error'), description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border shadow-sm p-5 space-y-4">
        <h2 className="text-xl font-bold text-slate-900">
          {t('phase8.admin_store.manual_grant_title')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AdminUserLookupField
            label={t('phase7.user_lookup.label')}
            valueUser={targetUser}
            disabled={busy}
            onSelect={setTargetUser}
          />
          <div className="space-y-2">
            <Label>{t('phase8.admin_store.choose_cosmetic')}</Label>
            <select
              className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
              value={selectedCode}
              onChange={(e) => setSelectedCode(e.target.value)}
              disabled={busy}
            >
              {items.map((it) => (
                <option key={it.item_code} value={it.item_code}>
                  [{it.subtype}] {isAr ? it.name_ar || it.name_en : it.name_en}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer mb-2">
              <input
                type="checkbox"
                checked={permanent}
                onChange={(e) => setPermanent(e.target.checked)}
              />
              {t('phase8.admin_store.permanent_grant')}
            </label>
            {!permanent && (
              <div>
                <Label>{t('phase8.admin_store.duration_days')}</Label>
                <Input
                  type="number"
                  min="1"
                  max="3650"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />
              </div>
            )}
          </div>
          <div>
            <Label>{t('phase8.admin_store.grant_reason')}</Label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('phase8.admin_store.reason_placeholder')}
            />
          </div>
          <Button
            type="button"
            onClick={handleGrant}
            disabled={busy || !targetUser?.id || !selectedCode}
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Gift className="w-4 h-4 me-1.5" />{t('phase8.admin_store.confirm_grant')}</>}
          </Button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-slate-900">
            {t('phase8.admin_store.active_grants_list')}
          </h3>
          <div className="flex items-center gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('phase8.admin_store.search_grants')}
              className="w-64"
            />
            <Button type="button" variant="outline" size="sm" onClick={() => loadAll(search)} disabled={loading}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-slate-400" /></div>
        ) : grants.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-6">{t('phase8.admin_store.no_grants')}</p>
        ) : (
          <div className="divide-y">
            {grants.map((g) => (
              <div key={g.award_id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={g.image_url || '/default-avatar.svg'}
                    alt=""
                    className="w-11 h-11 rounded-xl border bg-slate-50 object-contain p-1"
                  />
                  <div>
                    <p className="font-bold text-sm text-slate-900">
                      {isAr ? g.item_name_ar || g.item_name_en : g.item_name_en}
                    </p>
                    <p className="text-xs text-slate-500">
                      {g.user_name} (<span dir="ltr">#{g.profile_id}</span>) · {g.mode} ·{' '}
                      {g.expires_at ? new Date(g.expires_at).toLocaleDateString() : t('phase8.admin_store.permanent_badge')}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => handleRevoke(g)}
                >
                  <Trash2 className="w-3.5 h-3.5 me-1" />
                  {t('phase8.admin_store.revoke_btn')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Panel({accountId}){
 const lookupSequence=useRef(0), sending=useRef(false);
 const [mode,setMode]=useState('award'),[permanent,setPermanent]=useState(false),[modalError,setModalError]=useState(''),[offers,setOffers]=useState([]),[offersError,setOffersError]=useState(''),[success,setSuccess]=useState(null);
 const expiry=value=>value==='infinity'?'Permanent · no expiry':new Date(value).toLocaleString();
 const [recipientId,setRecipientId]=useState(''),[recipient,setRecipient]=useState(null),[recipientMatches,setRecipientMatches]=useState([]),[lookupBusy,setLookupBusy]=useState(false),[lookupMessage,setLookupMessage]=useState('');
 async function selectMatchedUser(match){
  const request=++lookupSequence.current;
  setRecipient(null);setQuote(null);setForm(f=>({...f,userId:''}));setRecipientMatches([]);
  setRecipientId(String(match.profile_id));
  setLookupBusy(true);setLookupMessage('Loading account…');
  try{
   const {data,error}=await supabase.rpc('admin_store_find_recipient',{p_profile_id:Number(match.profile_id)});
   if(request!==lookupSequence.current)return;
   if(error)throw new Error('Account lookup is unavailable. Please retry.');
   const rows=Array.isArray(data)?data:[];
   if(rows.length!==1){setLookupMessage('No unique account found. Check the original ID.');return;}
   setRecipient(rows[0]);setForm(f=>({...f,userId:rows[0].user_uuid}));setLookupMessage('Account found. Check the name before reviewing.');
  }catch(e){if(request===lookupSequence.current)setLookupMessage(e.message);}
  finally{if(request===lookupSequence.current)setLookupBusy(false);}
 }
 async function findRecipient(){
  const request=++lookupSequence.current;
  const raw=recipientId.trim();
  const digits=raw.replace(/^#/,'');
  setRecipient(null);setQuote(null);setForm(f=>({...f,userId:''}));setRecipientMatches([]);
  if(!raw){setLookupMessage('Enter a Name or original numeric Profile ID.');return;}
  setLookupBusy(true);setLookupMessage('Finding account…');
  try{
   if(/^[1-9][0-9]{0,14}$/.test(digits)){
    const {data,error}=await supabase.rpc('admin_store_find_recipient',{p_profile_id:Number(digits)});
    if(request!==lookupSequence.current)return;
    if(error)throw new Error('Account lookup is unavailable. Please retry.');
    const rows=Array.isArray(data)?data:[];
    if(rows.length===1){
     setRecipient(rows[0]);setForm(f=>({...f,userId:rows[0].user_uuid}));setLookupMessage('Account found. Check the name before reviewing.');
     return;
    }
   }
   const matches=await adminSearchUsersLookup(raw);
   if(request!==lookupSequence.current)return;
   if(matches.length===0){setLookupMessage('No matching account found.');return;}
   if(matches.length===1){
    await selectMatchedUser(matches[0]);
    return;
   }
   setRecipientMatches(matches);
   setLookupMessage('Select the account below:');
  }catch(e){if(request===lookupSequence.current)setLookupMessage(e.message);}
  finally{if(request===lookupSequence.current)setLookupBusy(false);}
 }
 const client=useMemo(()=>createPremiumIdClient({accountId,rpc:async(method,params)=>{if(method==='premium_id_write')params={...params,p_data:{...params.p_data,expectedActor:accountId}};const r=await supabase.rpc(method,params);if(r.error)r.error={...r.error,definitive:r.error.definitive||['P0001','42501'].includes(r.error.code)};return r;}}),[accountId]);
 const [ownership,setOwnership]=useState(null),[filter,setFilter]=useState('active'),[search,setSearch]=useState('');
 const [catalog,setCatalog]=useState(null),[message,setMessage]=useState('Loading permissions…'),[busy,setBusy]=useState(false),[quote,setQuote]=useState(null),[pending,setPending]=useState(()=>client.pending());
 const [form,setForm]=useState({number:'',listed:false,exclusive:true,userId:'',days:30,coins:'',reference:'',offerId:''});
 const change=(key,value)=>{setQuote(null);setForm(f=>({...f,[key]:value}));};
 useEffect(()=>{let alive=true;client.read('admin').then(rows=>{if(alive){setCatalog(rows);setMessage('');client.read('offers').then(setOffers).catch(()=>setOffersError('Pending offers could not be loaded. Reload to retry.'));client.read('ownership').then(setOwnership).catch(e=>setMessage(e.message));}}).catch(e=>{if(alive)setMessage(e.message)});return()=>{alive=false}},[client]);
 function discardInvalid(){try{client.discardInvalidPending();setPending(client.pending());setQuote(null);setMessage('The invalid saved cancellation was cleared from this device. No offer, ID or balance was changed.');}catch(e){setMessage(e.message);}}
 async function send(retry=false){
  if(sending.current)return;sending.current=true;setBusy(true);setModalError('');
  try{
   const result=retry?await client.retry():await client.write(quote.action,quote.data);
   setQuote(null);setSuccess(result);setMessage(result.offerId?'Private offer created. The recipient must accept it in My ID before any Coins are charged.':'Change saved successfully.');
   const refresh=await Promise.allSettled([client.read('admin'),client.read('ownership'),client.read('offers')]);
   if(refresh[0].status==='fulfilled')setCatalog(refresh[0].value);
   if(refresh[1].status==='fulfilled')setOwnership(refresh[1].value);
   if(refresh[2].status==='fulfilled')setOffers(refresh[2].value);
   if(refresh.some(r=>r.status==='rejected'))setMessage('Change saved. Some lists could not refresh. Reload the page; do not repeat the change.');
  }catch(e){if(e.definitive)client.clearRejected();const msg=({'existing_premium_id':'This account already has a reserved ID. Suspension keeps the reservation. Withdraw the old ID first if you intend to replace it.','number_unavailable':'This number is unavailable. Refresh the catalog and choose another.','staff_reward_ineligible':'This server has not enabled manual Staff ID grants yet. No grant was made.','offer_unavailable':'This offer has already ended or is no longer available.'})[e.message]||e.message;setMessage(msg);setModalError(msg);}
  finally{setPending(client.pending());setBusy(false);sending.current=false;}
 }

 function review(action){
  setModalError('');
  if(!/^[1-9][0-9]{3,5}$/.test(form.number)){setMessage('Select a 4–6 digit Premium ID.');return;}
  if(['offer','award'].includes(action)){
   if(!catalog.some(c=>c.number===form.number)){setMessage('Save this number in the catalog first.');return;}
   if(!recipient||!form.userId){setMessage('Find the recipient using their original ID first.');return;}
   if(!form.reference.trim()){setMessage('Enter a reason or agreement reference.');return;}
   if(!(action==='award'&&permanent)&&(!Number.isInteger(Number(form.days))||Number(form.days)<1||Number(form.days)>365||(action==='offer'&&![30,365].includes(Number(form.days))))){setMessage('Choose a valid duration. Offers are 30 or 365 days.');return;}
   if(action==='offer'&&(!Number.isSafeInteger(Number(form.coins))||Number(form.coins)<1)){setMessage('Enter a positive whole number of Coins.');return;}
  }
  const data=action==='catalog'?{number:form.number,listed:form.listed,exclusive:form.exclusive}:{number:form.number,userId:form.userId,...(action==='award'&&permanent?{permanent:true}:{days:Number(form.days)}),reference:form.reference.trim(),...(action==='offer'?{coins:Number(form.coins)}:{})};
  setQuote({action,data,owner:recipient?.name,originalId:recipient?.profile_id});
 }

 function manage(action,lease){setModalError('');if(!form.reference.trim()){setMessage('Enter an action reason below before continuing.');return;}setQuote({action,data:{number:lease.number,leaseId:lease.id,userId:lease.userId,reference:form.reference},owner:lease.name,originalId:lease.originalId});}
 const rows=(ownership?.leases||[]).filter(l=>(filter==='all'||(filter==='active'?['active','suspended'].includes(l.status):filter==='history'?['expired','released','revoked'].includes(l.status):l.status===filter))&&[l.number,l.name,String(l.originalId)].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
 return <main className="premium-shop premium-admin"><h1>Store administration</h1><h2>Premium IDs</h2><p>Original IDs and balances remain unchanged by catalog edits. Offers require the recipient’s confirmation. Manual Premium ID grants may include Staff. Staff remain excluded from competition rewards.</p><p role="status" className="premium-feedback">{message}</p>{catalog&&<>
 {auctionEnabled&&<PremiumIdAuction accountId={accountId} rpc={auctionRpc} admin/>}
 {pending&&<section className="premium-feedback" role="status"><strong>Previous request needs attention</strong><p>Action: {pending.action} · Number: {pending.data?.number||'Not selected'}</p>{client.invalidPending()?<><p>This saved cancellation has no valid offer selected. It cannot run. Clear it to enable new changes; no offer, ID or balance will change.</p><button disabled={busy} onClick={discardInvalid}>Clear invalid saved cancellation</button></>:<><p>A previous result is unresolved. New changes are paused to prevent duplicates. Retrying sends the original saved request, not the form below.</p><p>Request reference: {pending.requestId}</p><button disabled={busy} onClick={()=>{if(window.confirm('Retry the ORIGINAL saved request? This may execute that previous change. It does not submit the current form.'))send(true);}}>Retry original saved request</button></>}</section>}
 <details><summary>Manage assigned IDs &amp; renewal grace</summary><section><h2>Assigned IDs &amp; renewal grace</h2><p>Suspension hides the ID but keeps its reservation and expiry. Withdrawal restores the original ID and releases the number. No automatic refund or balance change.</p>
 <div className="premium-grid" role="group" aria-label="Ownership status">{[['active','Active / suspended'],['grace','Renewal grace'],['history','History'],['all','All assignments']].map(([value,label])=><button key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label}</button>)}</div>
 <label>Find owner or number<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name, original ID or Premium ID"/></label>
 <label>Action reason<input value={form.reference} onChange={e=>change('reference',e.target.value)} placeholder="Required for suspension, withdrawal or ending grace"/></label>
 <button disabled={busy} onClick={()=>client.read('ownership').then(setOwnership).catch(e=>setMessage(e.message))}>Refresh assignments</button>
 {!ownership?<p>Loading assignments…</p>:rows.length===0?<p>No assignments in this category.</p>:<div className="premium-grid">{rows.map(l=><article key={l.id}><h3 className="premium-number">{l.number}</h3><p>{l.name||'Unnamed account'} · Original ID: {l.originalId}</p><p>{l.source==='award'?'Award':'Purchased'} · {l.status}{l.exclusive?' · Exclusive':''}</p><p>Expires: {expiry(l.expiresAt)}</p>{l.status==='grace'&&<p>Renewal priority until: {expiry(l.reservedUntil)}</p>}
 {['active','suspended'].includes(l.status)&&<><button disabled={busy||!!pending} onClick={()=>manage(l.status==='suspended'?'resume':'suspend',l)}>{l.status==='suspended'?'Resume ID':'Suspend ID'}</button><button disabled={busy||!!pending} onClick={()=>manage('revoke',l)}>Withdraw &amp; release</button></>}
 {l.status==='grace'&&<button disabled={busy||!!pending} onClick={()=>manage('end_grace',l)}>End grace &amp; release</button>}</article>)}</div>}</section></details>
 <section><h2>1. Choose a Premium ID</h2><p>Select an existing number below. Exclusive numbers stay hidden from the public store.</p><details><summary>Add or edit a catalog number</summary><label>Number<input inputMode="numeric" value={form.number} onChange={e=>change('number',e.target.value)}/></label><label><input type="checkbox" checked={form.exclusive} onChange={e=>change('exclusive',e.target.checked)}/> Exclusive — hidden from store</label><label><input type="checkbox" checked={form.listed} onChange={e=>change('listed',e.target.checked)}/> Listed when eligible</label><button disabled={busy||!!pending} onClick={()=>review('catalog')}>Review catalog change</button><p>Four-digit full repetitions remain exclusive. Catalog changes cancel pending quotes for that number; active leases remain.</p></details><div className="premium-grid">{catalog.map(c=><button key={c.number} aria-pressed={form.number===c.number} onClick={()=>{setForm(f=>({...f,number:c.number,exclusive:c.exclusive,listed:c.listed}));setQuote(null)}}>{c.number} · {c.exclusive?'Exclusive':c.listed?'Listed':'Hidden'}</button>)}</div></section>
 <section><h2>2. Assign the selected ID</h2><p>Selected Premium ID: <strong className="premium-number">{form.number||'Choose a number above'}</strong></p>
 <div className="premium-grid" role="group" aria-label="Assignment type">{[['award','🎁 Manual ID grant'],['offer','✉ Private paid offer']].map(([value,label])=><button key={value} aria-pressed={mode===value} onClick={()=>{setMode(value);setQuote(null);setModalError('');if(value==='offer')setForm(f=>({...f,days:30}));}}>{label}</button>)}</div>
 <p>{mode==='award'?'Grant a Premium ID manually without charging Coins, including to Staff. This does not enable competition participation or rewards.':'Send a private price offer. The recipient must accept and pay before the ID activates.'}</p>
 <label>Recipient Name or Original #ID<input value={recipientId} onChange={e=>{lookupSequence.current++;setLookupBusy(false);setRecipientId(e.target.value);setRecipient(null);setRecipientMatches([]);setLookupMessage('');change('userId','');}} placeholder="Name or Profile #ID"/></label>
 <button disabled={lookupBusy||busy} onClick={findRecipient}>{lookupBusy?'Finding…':'🔎 Find account'}</button><p role="status">{lookupMessage}</p>
 {recipientMatches.length>0&&<div className="premium-grid">{recipientMatches.map(m=><button key={m.id} type="button" onClick={()=>selectMatchedUser(m)}>{m.name} (#{m.profile_id})</button>)}</div>}
 {recipient&&<article><strong>{recipient.name||'Unnamed account'}</strong><p>Original ID: {recipient.profile_id}</p></article>}
 {mode==='award'&&<div className="premium-grid" role="group" aria-label="Award duration"><button aria-pressed={!permanent} onClick={()=>{setPermanent(false);setQuote(null)}}>Limited duration</button><button aria-pressed={permanent} onClick={()=>{setPermanent(true);setQuote(null)}}>∞ Permanent</button></div>}
 {mode==='award'&&permanent?<p>No expiry date. An administrator can still suspend or withdraw this ID.</p>:mode==='offer'?<label>Duration<select value={form.days} onChange={e=>change('days',e.target.value)}><option value="30">30 days</option><option value="365">365 days</option></select></label>:<label>Duration in days<input type="number" min="1" max="365" value={form.days} onChange={e=>change('days',e.target.value)}/></label>}
 {mode==='offer'&&<label>Offer price · Coins<input type="number" min="1" step="1" value={form.coins} onChange={e=>change('coins',e.target.value)}/></label>}
 <label>{mode==='award'?'Administrative grant reason':'Agreement reference'}<input value={form.reference} onChange={e=>change('reference',e.target.value)} placeholder="Required for the administration record"/></label>
 <button className="premium-pay" disabled={busy||!!pending||!recipient||!form.number} onClick={()=>review(mode)}>{mode==='award'?'🎁 Review ID grant':'✉ Review private offer'}</button>
 {pending&&<p role="status">Review is paused by the saved request above. Resolve that request first.</p>}{message&&<p role="status" className="premium-feedback">{message}</p>}{(!recipient||!form.number)&&<p>Choose a catalog number and find the recipient to continue.</p>}</section>
 <details><summary>Pending private offers · cancellation</summary><section><p>Cancelling an offer does not withdraw an activated ID.</p>{offersError?<p role="alert">{offersError}</p>:offers.length===0?<p>No pending private offers.</p>:offers.map(o=><article key={o.id}><h3 className="premium-number">{o.number}</h3><p>{o.name} · Original ID: {o.originalId}</p><p>{o.coins.toLocaleString()} Coins · {o.days} days</p><button disabled={busy||!!pending} onClick={()=>{setModalError('');setQuote({action:'release_offer',data:{offerId:o.id,number:o.number},owner:o.name,originalId:o.originalId});}}>Review cancellation of {o.number}</button></article>)}</section></details>

 {success&&<PremiumIdDialog title="Change saved" onClose={()=>setSuccess(null)}>{success.number&&<p className="premium-number">{success.number}</p>}<p>{success.offerId?"Private offer sent. The recipient must accept it in My ID before activation and payment.":"Your change was saved successfully."}</p>{success.expiresAt&&<p>{expiry(success.expiresAt)}</p>}<button className="premium-pay" onClick={()=>setSuccess(null)}>Done</button></PremiumIdDialog>}{quote&&<PremiumIdDialog title={({revoke:"Withdraw Premium ID",end_grace:"End renewal priority",suspend:"Suspend Premium ID",resume:"Resume Premium ID",award:"Confirm manual ID grant",offer:"Confirm private offer",catalog:"Confirm catalog change",release_offer:"Cancel private offer"})[quote.action]} busy={busy} onClose={()=>setQuote(null)}>{quote.owner&&<p>Account: {quote.owner} · Original ID: {quote.originalId}.</p>}{quote.data.number&&<p>Premium ID: <strong className="premium-number">{quote.data.number}</strong></p>}{quote.data.permanent&&<p><strong>Permanent · no expiry</strong></p>}{quote.data.days&&<p>Duration: {quote.data.days} days</p>}{quote.data.coins!==undefined&&<p>Offer: {quote.data.coins.toLocaleString()} Coins · recipient confirmation required</p>}{quote.action==='award'&&<p>Grant this ID without charging Coins.</p>}{quote.data.reference&&<p>Reason / reference: {quote.data.reference}</p>}{quote.action==='catalog'&&<p>{quote.data.exclusive?'Exclusive — hidden from store':quote.data.listed?'Listed when available':'Hidden from store'}</p>}{quote.action==='release_offer'&&<p>Cancel the selected offer. Existing assignments are preserved.</p>}{quote.action==='revoke'&&<p>Withdraw this ID from the displayed account. Their original ID returns. Public numbers become available again; exclusive numbers stay hidden. No Coins are refunded.</p>}{modalError&&<p role="alert" className="premium-feedback">{modalError}</p>}{busy&&<p role="status">Saving… Please wait.</p>}<button disabled={busy} onClick={()=>setQuote(null)}>Cancel</button>{pending?<section className="premium-feedback" role="status"><strong>Previous request needs attention</strong><p>Action: {pending.action} · Number: {pending.data?.number||'Not selected'}</p>{client.invalidPending()?<><p>This saved cancellation has no valid offer selected. It cannot run. Clear it to enable new changes; no offer, ID or balance will change.</p><button disabled={busy} onClick={discardInvalid}>Clear invalid saved cancellation</button></>:<><p>A previous result is unresolved. New changes are paused to prevent duplicates. Retrying sends the original saved request, not the form below.</p><p>Request reference: {pending.requestId}</p><button disabled={busy} onClick={()=>{if(window.confirm('Retry the ORIGINAL saved request? This may execute that previous change. It does not submit the current form.'))send(true);}}>Retry original saved request</button></>}</section>:<button className="premium-pay" disabled={busy} onClick={()=>send()}>{busy?'Saving…':quote.action==='award'?'Confirm manual ID grant':quote.action==='offer'?'Send private offer':'Confirm change'}</button>}</PremiumIdDialog>}
 </>}</main>;
}
