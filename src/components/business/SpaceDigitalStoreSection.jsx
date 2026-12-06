import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  Check,
  Coins,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  Gem,
  Globe,
  Headphones,
  Image,
  Layers,
  Link2,
  Loader2,
  Lock,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { findHomePeople } from '@/lib/homeApi';
import {
  DIGITAL_PRODUCT_TYPES,
  GEMS_PER_USD_WITHDRAWAL,
  deleteBusinessPageDigitalProduct,
  getCreatorSalesTier,
  getSignedDigitalFileUrl,
  listBusinessPageDigitalProducts,
  purchaseBusinessPageDigitalProduct,
  uploadBusinessAsset,
  uploadSpaceDigitalFile,
  upsertBusinessPageDigitalProduct,
} from '@/lib/phase6Service';
import { CreatorTierBadge, CreatorTierEmblem } from '@/components/business/BusinessBadges';

const TYPE_ICONS = {
  design: Layers,
  video: Film,
  photo: Image,
  space_template: Sparkles,
  audio: Headphones,
  ebook: FileText,
  other: Package,
};

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

const EMPTY_FORM = {
  id: '',
  title: '',
  description: '',
  product_type: 'design',
  visibility: 'public',
  target_buyer_user_id: '',
  target_buyer_profile: null,
  price_coins: '0',
  desired_net_usd: '0',
  preview_url: '',
  file_storage_path: '',
  file_name: '',
  file_size_bytes: null,
  delivery_link: '',
  is_active: true,
};

export default function SpaceDigitalStoreSection({
  page,
  isOwner = false,
  canManage = false,
  isAr = false,
  onSalesUpdated,
}) {
  const { user, profile, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [salesCoinsTotal, setSalesCoinsTotal] = useState(Number(page?.digital_sales_coins_total || 0));
  const [products, setProducts] = useState([]);
  const [filterMode, setFilterMode] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingPreview, setUploadingPreview] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [buyerSearch, setBuyerSearch] = useState('');
  const [buyerResults, setBuyerResults] = useState([]);
  const [searchingBuyer, setSearchingBuyer] = useState(false);

  const [purchaseTarget, setPurchaseTarget] = useState(null);
  const [purchasing, setPurchasing] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  const tier = useMemo(() => getCreatorSalesTier(salesCoinsTotal), [salesCoinsTotal]);

  const load = useCallback(async () => {
    if (!page?.id) return;
    setLoading(true);
    try {
      const res = await listBusinessPageDigitalProducts(page.id);
      setSalesCoinsTotal(res.salesCoinsTotal);
      setProducts(res.products);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [page?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Recipient search when creating custom_client product
  useEffect(() => {
    if (!formOpen || form.visibility !== 'custom_client') return undefined;
    const term = buyerSearch.trim();
    if (term.length < 2) {
      setBuyerResults([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingBuyer(true);
      try {
        const rows = await findHomePeople(term);
        if (!cancelled) {
          setBuyerResults(
            (rows || []).filter((r) => r?.id && String(r.id) !== String(page?.owner_user_id || ''))
          );
        }
      } catch {
        if (!cancelled) setBuyerResults([]);
      } finally {
        if (!cancelled) setSearchingBuyer(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [buyerSearch, form.visibility, formOpen, page?.id]);

  const computeNetSummary = useCallback(
    (rawCoins) => {
      const coins = Math.max(0, Math.floor(Number(rawCoins || 0)));
      const feeCoins = coins === 0 ? 0 : Math.floor((coins * tier.commissionPct) / 100);
      const netGems = Math.max(0, coins - feeCoins);
      const netUsd = netGems / GEMS_PER_USD_WITHDRAWAL;
      return { coins, feeCoins, netGems, netUsd };
    },
    [tier.commissionPct]
  );

  const handleCoinsChange = (val) => {
    const clean = val.replace(/[^0-9]/g, '');
    const coins = clean ? Math.min(50000000, Number(clean)) : 0;
    const { netUsd } = computeNetSummary(coins);
    setForm((prev) => ({
      ...prev,
      price_coins: clean,
      desired_net_usd: netUsd > 0 ? netUsd.toFixed(2).replace(/\.00$/, '') : '0',
    }));
  };

  const handleUsdChange = (val) => {
    const clean = val.replace(/[^0-9.]/g, '');
    const usd = Number(clean);
    const keepRate = Math.max(0.1, 1 - tier.commissionPct / 100);
    const coins =
      Number.isFinite(usd) && usd > 0
        ? Math.min(50000000, Math.ceil((usd * GEMS_PER_USD_WITHDRAWAL) / keepRate))
        : 0;
    setForm((prev) => ({
      ...prev,
      desired_net_usd: clean,
      price_coins: String(coins),
    }));
  };

  const openCreateModal = () => {
    setForm({ ...EMPTY_FORM });
    setBuyerSearch('');
    setBuyerResults([]);
    setFormOpen(true);
  };

  const openEditModal = (item) => {
    const { netUsd } = computeNetSummary(item.price_coins);
    setForm({
      id: item.id,
      title: item.title || '',
      description: item.description || '',
      product_type: item.product_type || 'design',
      visibility: item.visibility || 'public',
      target_buyer_user_id: item.target_buyer_user_id || '',
      target_buyer_profile: item.target_buyer || null,
      price_coins: String(item.price_coins ?? 0),
      desired_net_usd: netUsd > 0 ? netUsd.toFixed(2).replace(/\.00$/, '') : '0',
      preview_url: item.preview_url || '',
      file_storage_path: item.file_storage_path || '',
      file_name: item.file_name || '',
      file_size_bytes: item.file_size_bytes || null,
      delivery_link: item.delivery_link || '',
      is_active: item.is_active !== false,
    });
    setBuyerSearch('');
    setBuyerResults([]);
    setFormOpen(true);
  };

  const handlePreviewUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingPreview(true);
    try {
      const uploaded = await uploadBusinessAsset(user.id, file, 'digital-previews');
      const url = typeof uploaded === 'string' ? uploaded : uploaded?.publicUrl || '';
      setForm((prev) => ({ ...prev, preview_url: url }));
      toast({ title: isAr ? 'تم رفع صورة المعاينة' : 'Preview image uploaded' });
    } catch (err) {
      toast({
        title: isAr ? 'فشل رفع صورة المعاينة' : 'Preview upload failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingPreview(false);
    }
  };

  const handleDigitalFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !page?.id) return;
    setUploadingFile(true);
    try {
      const uploaded = await uploadSpaceDigitalFile(page.id, file);
      setForm((prev) => ({
        ...prev,
        file_storage_path: uploaded.storagePath,
        file_name: uploaded.fileName,
        file_size_bytes: uploaded.fileSizeBytes,
      }));
      toast({
        title: isAr ? 'تم رفع الملف المحمي بنجاح' : 'Protected digital file uploaded',
        description: uploaded.fileName,
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر رفع الملف الرقمي' : 'File upload failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!canManage || saving) return;
    if (form.title.trim().length < 2) {
      toast({ title: isAr ? 'أدخل عنواناً واضحاً للمنتج' : 'Enter a product title', variant: 'destructive' });
      return;
    }
    if (form.visibility === 'custom_client' && !form.target_buyer_user_id) {
      toast({ title: isAr ? 'اختر العميل المستهدف أولاً' : 'Select target customer first', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      await upsertBusinessPageDigitalProduct(page.id, {
        id: form.id || null,
        title: form.title.trim(),
        description: form.description.trim() || null,
        product_type: form.product_type,
        visibility: form.visibility,
        target_buyer_user_id: form.visibility === 'custom_client' ? form.target_buyer_user_id : null,
        price_coins: Math.max(0, Math.floor(Number(form.price_coins || 0))),
        preview_url: form.preview_url || null,
        file_storage_path: form.file_storage_path || null,
        file_name: form.file_name || null,
        file_size_bytes: form.file_size_bytes || null,
        delivery_link: form.delivery_link.trim() || null,
        is_active: form.is_active,
      });
      toast({
        title: form.id
          ? isAr ? 'تم تحديث المنتج الرقمي' : 'Digital item updated'
          : form.visibility === 'custom_client'
          ? isAr ? 'تم إرسال الطلب المخصص للعميل وإشعاره' : 'Custom client item published & notified'
          : isAr ? 'تم نشر المنتج الرقمي في المتجر' : 'Digital item published to Store',
      });
      setFormOpen(false);
      await load();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حفظ المنتج' : 'Save failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (item) => {
    if (!canManage || !item?.id) return;
    try {
      const res = await deleteBusinessPageDigitalProduct(item.id);
      toast({
        title:
          res?.mode === 'archived'
            ? isAr ? 'تمت أرشفة المنتج (مع حفظ وصول المشترين)' : 'Item archived (buyer downloads preserved)'
            : isAr ? 'تم حذف المنتج الرقمي' : 'Item deleted',
      });
      await load();
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحذف' : 'Delete failed', description: err?.message, variant: 'destructive' });
    }
  };

  const handleDownloadFile = async (item) => {
    if (!item?.file_storage_path || downloadingId === item.id) return;
    setDownloadingId(item.id);
    try {
      const url = await getSignedDigitalFileUrl(item.file_storage_path, item.file_name || undefined);
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تجهيز رابط التحميل' : 'Download link failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmPurchase = async () => {
    if (!purchaseTarget || purchasing) return;
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    setPurchasing(true);
    try {
      const res = await purchaseBusinessPageDigitalProduct(purchaseTarget.id);
      toast({
        title: isAr ? 'تم الشراء وفتح التحميل بنجاح!' : 'Purchase complete — Download unlocked!',
        description:
          res?.order?.coins_paid > 0
            ? isAr
              ? `تم خصم ${Number(res.order.coins_paid).toLocaleString()} كوينز.`
              : `${Number(res.order.coins_paid).toLocaleString()} Coins deducted.`
            : undefined,
      });
      setPurchaseTarget(null);
      await load();
      await refreshProfile?.();
      onSalesUpdated?.();
    } catch (err) {
      const msg =
        err?.code === 'insufficient_coins'
          ? isAr
            ? `رصيد الكوينز غير كافٍ (المطلوب ${Number(err?.meta?.required_coins || 0).toLocaleString()} كوينز، المتاح ${Number(err?.meta?.current_coins || 0).toLocaleString()}).`
            : `Not enough Coins (need ${Number(err?.meta?.required_coins || 0).toLocaleString()}, have ${Number(err?.meta?.current_coins || 0).toLocaleString()}).`
          : err?.message;
      toast({
        title: isAr ? 'لم يكتمل الشراء' : 'Purchase failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setPurchasing(false);
    }
  };

  const visibleProducts = useMemo(() => {
    if (!canManage || filterMode === 'all') return products;
    return products.filter((p) => p.visibility === filterMode);
  }, [canManage, filterMode, products]);

  const previewSummary = computeNetSummary(form.price_coins);

  return (
    <section className="space-y-4">
      {/* Luxury Creator Tier & Progress Card */}
      <div className="rounded-3xl border border-amber-300/60 bg-gradient-to-br from-amber-50/80 via-white to-sky-50/50 p-4 sm:p-5 shadow-xs dark:border-amber-400/25 dark:from-[#17131a] dark:via-[#10131e] dark:to-[#0f172a] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-12 w-12 rounded-2xl border border-amber-300/60 bg-white/90 flex items-center justify-center shadow-xs shrink-0 dark:border-white/15 dark:bg-white/5">
              <CreatorTierEmblem tierId={tier.id} size={34} />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShoppingBag className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{isAr ? 'متجر المنتجات الرقمية' : 'Digital Products Store'}</span>
                </h3>
                <CreatorTierBadge
                  salesCoinsTotal={salesCoinsTotal}
                  showFee={canManage}
                  showPrivateDetails={canManage}
                />
              </div>
              <p className="text-[11px] text-slate-600 dark:text-white/65">
                {canManage
                  ? isAr
                    ? 'الدفع بفامو كوينز والاستلام جواهر قابلة للسحب (1 كوين = 1 جوهرة قبل خصم نسبة الترقية).'
                    : 'Buyers pay Famo Coins, creators receive withdrawable Gems (1 Coin = 1 Gem before tier fee).'
                  : isAr
                    ? 'منتجات رقمية أصلية جاهزة للتحميل الفوري والدفع الآمن بعملات فامو كوينز.'
                    : 'Original digital products with instant unlock & secure Famo Coins checkout.'}
              </p>
            </div>
          </div>

          {canManage && (
            <Button
              type="button"
              size="sm"
              onClick={openCreateModal}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold shadow-xs"
            >
              <Plus className="w-4 h-4 me-1.5" />
              <span>{isAr ? 'إضافة منتج رقمي' : 'Add Digital Item'}</span>
            </Button>
          )}
        </div>

        {/* Tier Progress & Schedule for Owner/Editors */}
        {canManage && (
          <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-3 space-y-2.5 dark:border-white/10 dark:bg-black/25">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800 dark:text-white">
                {isAr
                  ? `إجمالي مبيعات المتجر: $${tier.usdEquivalent.toFixed(2)} (${salesCoinsTotal.toLocaleString()} كوينز)`
                  : `Cumulative Store Sales: $${tier.usdEquivalent.toFixed(2)} (${salesCoinsTotal.toLocaleString()} Coins)`}
              </span>
              {tier.nextTierUsd ? (
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {isAr
                    ? `متبقي $${Math.max(0, tier.nextTierUsd - tier.usdEquivalent).toFixed(0)} لخفض العمولة إلى ${tier.nextCommissionPct}% (${tier.nextTierLabelAr})`
                    : `$${Math.max(0, tier.nextTierUsd - tier.usdEquivalent).toFixed(0)} away from ${tier.nextCommissionPct}% fee (${tier.nextTierLabelEn})`}
                </span>
              ) : (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  {isAr ? 'أعلى شارة شريك النخبة — أقل عمولة دائمة 10%' : 'Max Elite Studio Tier — Permanent 10% Fee'}
                </span>
              )}
            </div>

            <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-sky-500 to-amber-500 transition-all duration-500"
                style={{ width: `${Math.max(4, Math.min(100, tier.progressPct))}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              {[
                { id: 'rising', title: isAr ? 'صانع صاعد' : 'Rising', range: '< $1,000', fee: '20%' },
                { id: 'pro', title: isAr ? 'مصمم معتمد' : 'Pro Designer', range: '$1,000–$2,000', fee: '15%' },
                { id: 'elite', title: isAr ? 'شريك النخبة' : 'Elite Studio', range: '≥ $2,000', fee: '10%' },
              ].map((row) => {
                const active = tier.id === row.id;
                return (
                  <div
                    key={row.id}
                    className={`rounded-xl border px-2 py-1.5 flex items-center gap-1.5 ${
                      active
                        ? 'border-amber-400 bg-amber-50/90 dark:border-amber-400/50 dark:bg-amber-500/15'
                        : 'border-slate-200/80 bg-slate-50/60 opacity-75 dark:border-white/10 dark:bg-white/[0.03]'
                    }`}
                  >
                    <CreatorTierEmblem tierId={row.id} size={16} />
                    <div className="min-w-0 leading-tight">
                      <div className="font-bold truncate text-slate-900 dark:text-white">{row.title}</div>
                      <div className="text-[9px] text-slate-500 dark:text-white/60">
                        {row.range} · {row.fee}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Filter Pills for Managers */}
      {canManage && (
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: isAr ? `الكل (${products.length})` : `All (${products.length})` },
            { id: 'public', label: isAr ? 'نشر عام للجميع' : 'Public Store' },
            { id: 'custom_client', label: isAr ? 'طلبات مخصصة لعملاء' : 'Custom Client Orders' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                filterMode === f.id
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white/70'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Store Items List */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-2 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
          <ShoppingBag className="w-9 h-9 text-amber-500/80 mx-auto" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            {isAr ? 'لا توجد منتجات رقمية معروضة بعد' : 'No digital items published yet'}
          </h4>
          <p className="text-xs text-slate-500 dark:text-white/60 max-w-md mx-auto">
            {canManage
              ? isAr
                ? 'أضف تصميماتك، فيديوهاتك، قوالب المساحات الجاهزة أو اطرح تسليمات خاصة لعملائك.'
                : 'Publish videos, designs, ready Space templates, or private deliverables for a specific client.'
              : isAr
              ? 'ستظهر هنا المنتجات الرقمية الجاهزة للشراء أو أي تسليم مخصص لحسابك.'
              : 'Public digital products and any custom deliveries assigned to your account will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {visibleProducts.map((item) => {
            const Icon = TYPE_ICONS[item.product_type] || Package;
            const typeMeta = DIGITAL_PRODUCT_TYPES.find((t) => t.id === item.product_type);
            const priceCoins = Number(item.price_coins || 0);
            const priceUsd = (priceCoins / GEMS_PER_USD_WITHDRAWAL).toFixed(2);
            const unlocked = canManage || item.is_purchased || priceCoins === 0;
            const isCustom = item.visibility === 'custom_client';

            return (
              <article
                key={item.id}
                className={`rounded-3xl border overflow-hidden flex flex-col justify-between shadow-xs transition ${
                  isCustom
                    ? 'border-fuchsia-300/75 bg-gradient-to-b from-fuchsia-50/50 to-white dark:border-fuchsia-500/35 dark:from-fuchsia-950/20 dark:to-[#10131e]'
                    : 'border-slate-200 bg-white dark:border-white/10 dark:bg-[#10131e]'
                } ${item.is_active === false ? 'opacity-65' : ''}`}
              >
                <div>
                  {/* Cover Preview */}
                  <div className="relative h-36 bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 overflow-hidden">
                    {item.preview_url ? (
                      <img src={item.preview_url} alt={item.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center">
                        <Icon className="w-11 h-11 text-amber-400/75" />
                      </div>
                    )}
                    <div className="absolute top-2.5 start-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/65 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-bold text-white border border-white/15">
                        <Icon className="w-3 h-3 text-amber-400" />
                        {isAr ? typeMeta?.labelAr || 'رقمي' : typeMeta?.labelEn || 'Digital'}
                      </span>
                      {isCustom && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-600/90 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-bold text-white">
                          <Lock className="w-2.5 h-2.5" />
                          {isAr ? 'مخصص لعميل' : 'Custom Order'}
                        </span>
                      )}
                      {item.is_active === false && (
                        <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          {isAr ? 'مؤرشف' : 'Archived'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-extrabold text-sm text-slate-900 dark:text-white leading-snug">
                        {item.title}
                      </h4>
                      <div className="text-end shrink-0">
                        <span className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 border border-amber-400/40 px-2 py-0.5 text-xs font-extrabold text-amber-800 dark:text-amber-300">
                          <Coins className="w-3.5 h-3.5 text-amber-500" />
                          {priceCoins === 0 ? (isAr ? 'مجاني' : 'Free') : priceCoins.toLocaleString()}
                        </span>
                        {priceCoins > 0 && (
                          <div className="text-[10px] text-slate-400 dark:text-white/50 mt-0.5">
                            ≈ ${priceUsd}
                          </div>
                        )}
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-xs text-slate-600 dark:text-white/70 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    {canManage && isCustom && item.target_buyer && (
                      <div className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-100/80 border border-fuchsia-300/60 px-2 py-1 text-[10px] font-bold text-fuchsia-900 dark:bg-fuchsia-500/15 dark:border-fuchsia-500/30 dark:text-fuchsia-200">
                        <UserCheck className="w-3 h-3 shrink-0" />
                        <span>
                          {isAr ? 'العميل:' : 'For:'} {item.target_buyer.name}
                        </span>
                      </div>
                    )}

                    {canManage && (
                      <div className="text-[10px] text-slate-400 dark:text-white/50 flex items-center gap-2">
                        <span>
                          {isAr ? `المبيعات: ${Number(item.sales_count || 0)}` : `Sales: ${Number(item.sales_count || 0)}`}
                        </span>
                        {item.has_file && (
                          <span>• {item.file_name || (isAr ? 'ملف مرفق' : 'File attached')}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="px-4 pb-4 pt-1 flex flex-wrap items-center justify-between gap-2">
                  {unlocked ? (
                    <div className="flex flex-wrap items-center gap-1.5 flex-1">
                      {item.file_storage_path && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={downloadingId === item.id}
                          onClick={() => handleDownloadFile(item)}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                        >
                          {downloadingId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                          ) : (
                            <Download className="w-3.5 h-3.5 me-1.5" />
                          )}
                          <span>
                            {item.is_purchased && !canManage
                              ? isAr ? 'تم الشراء · تحميل' : 'Purchased · Download'
                              : isAr ? 'تحميل الملف' : 'Download File'}
                          </span>
                        </Button>
                      )}
                      {item.delivery_link && (
                        <Button
                          type="button"
                          size="sm"
                          variant={item.file_storage_path ? 'outline' : 'default'}
                          onClick={() => window.open(item.delivery_link, '_blank', 'noopener,noreferrer')}
                          className={
                            item.file_storage_path
                              ? 'border-emerald-300 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300 text-xs'
                              : 'flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs'
                          }
                        >
                          <ExternalLink className="w-3.5 h-3.5 me-1.5" />
                          <span>{isAr ? 'رابط التسليم' : 'Open Delivery'}</span>
                        </Button>
                      )}
                      {!item.file_storage_path && !item.delivery_link && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          <Check className="w-3.5 h-3.5" />
                          {canManage
                            ? isAr ? 'بدون ملف مرفق بعد' : 'No file attached yet'
                            : isAr ? 'مُفعّل لحسابك' : 'Unlocked'}
                        </span>
                      )}
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        if (!user?.id) {
                          navigate('/auth');
                          return;
                        }
                        setPurchaseTarget(item);
                      }}
                      className="flex-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs"
                    >
                      <Coins className="w-3.5 h-3.5 me-1.5" />
                      <span>
                        {isAr
                          ? `شراء الآن (${priceCoins.toLocaleString()} كوينز)`
                          : `Buy Now (${priceCoins.toLocaleString()} Coins)`}
                      </span>
                    </Button>
                  )}

                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        onClick={() => openEditModal(item)}
                        aria-label={isAr ? 'تعديل' : 'Edit'}
                        className="h-8 w-8 border-slate-200 dark:border-white/15"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        onClick={() => handleDeleteProduct(item)}
                        aria-label={isAr ? 'حذف' : 'Delete'}
                        className="h-8 w-8 border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Digital Product Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-lg w-[95vw] max-h-[88dvh] overflow-y-auto border border-slate-200 bg-white text-slate-900 p-4 sm:p-6 dark:border-white/15 dark:bg-[#0f111a] dark:text-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <ShoppingBag className="w-4 h-4 text-amber-500" />
              <span>
                {form.id
                  ? isAr ? 'تعديل المنتج الرقمي' : 'Edit Digital Product'
                  : isAr ? 'إضافة منتج رقمي جديد' : 'Publish Digital Product'}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-white/60">
              {isAr
                ? 'اختر النشر العام للجميع أو طلب مخصص لعميل محدد مع حاسبة السعر وصافي الجواهر.'
                : 'Choose Public Store or a Private Custom Client delivery with transparent Coin-to-Gem payout.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveProduct} className="space-y-3.5 text-xs">
            {/* Visibility Mode Selector */}
            <div className="grid grid-cols-2 gap-2">
              {[
                {
                  id: 'public',
                  Icon: Globe,
                  title: isAr ? 'نشر عام للجميع' : 'Public Store',
                  sub: isAr ? 'متاح لشراء كل الزوار' : 'Visible to all visitors',
                },
                {
                  id: 'custom_client',
                  Icon: Lock,
                  title: isAr ? 'طلب مخصص لعميل' : 'Custom Client',
                  sub: isAr ? 'يظهر للعميل المحدد فقط' : 'Private to 1 customer',
                },
              ].map((opt) => {
                const active = form.visibility === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, visibility: opt.id }))}
                    className={`rounded-2xl border p-2.5 text-start transition ${
                      active
                        ? 'border-amber-500 bg-amber-50/90 text-slate-900 dark:border-amber-400 dark:bg-amber-500/15 dark:text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/65'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      <opt.Icon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{opt.title}</span>
                    </div>
                    <div className="text-[10px] opacity-75 mt-0.5">{opt.sub}</div>
                  </button>
                );
              })}
            </div>

            {/* Target Client Search when custom_client */}
            {form.visibility === 'custom_client' && (
              <div className="rounded-2xl border border-fuchsia-300/70 bg-fuchsia-50/50 p-3 space-y-2 dark:border-fuchsia-500/30 dark:bg-fuchsia-950/15">
                <label className="font-bold text-fuchsia-900 dark:text-fuchsia-200 block">
                  {isAr ? 'اختر العميل المستهدف *' : 'Target Customer *'}
                </label>
                {form.target_buyer_profile ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-fuchsia-400/50 bg-white px-2.5 py-2 dark:bg-black/30">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={form.target_buyer_profile.avatar_url || '/default-avatar.png'}
                        alt=""
                        className="h-7 w-7 rounded-full object-cover shrink-0"
                      />
                      <span className="font-bold truncate">{form.target_buyer_profile.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, target_buyer_user_id: '', target_buyer_profile: null }))
                      }
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                      <Input
                        value={buyerSearch}
                        onChange={(e) => setBuyerSearch(e.target.value)}
                        placeholder={isAr ? 'ابحث باسم العميل أو ID...' : 'Search customer name or ID...'}
                        className="ps-8 h-8 text-xs bg-white dark:bg-white/5"
                      />
                    </div>
                    {searchingBuyer && <Loader2 className="w-4 h-4 animate-spin text-fuchsia-500" />}
                    {buyerResults.length > 0 && (
                      <div className="max-h-32 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y dark:border-white/10 dark:bg-[#141724]">
                        {buyerResults.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({
                                ...prev,
                                target_buyer_user_id: u.id,
                                target_buyer_profile: u,
                              }));
                              setBuyerResults([]);
                            }}
                            className="w-full px-2.5 py-1.5 flex items-center gap-2 text-start hover:bg-fuchsia-50 dark:hover:bg-white/5"
                          >
                            <img
                              src={u.avatar_url || '/default-avatar.png'}
                              alt=""
                              className="h-6 w-6 rounded-full object-cover shrink-0"
                            />
                            <span className="font-semibold truncate">{u.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold mb-1 block">{isAr ? 'نوع المنتج الرقمي' : 'Product Type'}</label>
                <select
                  value={form.product_type}
                  onChange={(e) => setForm((prev) => ({ ...prev, product_type: e.target.value }))}
                  className="w-full h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-white/15 dark:bg-[#181b28] dark:text-white"
                >
                  {DIGITAL_PRODUCT_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {isAr ? t.labelAr : t.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold mb-1 block">{isAr ? 'العنوان *' : 'Title *'}</label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder={isAr ? 'مثال: فيديو إعلاني / قالب مساحة احترافي' : 'e.g. Brand Video / Pro Space Pack'}
                  maxLength={120}
                  className="h-9 text-xs"
                  required
                />
              </div>
            </div>

            <div>
              <label className="font-semibold mb-1 block">{isAr ? 'الوصف وما يحصل عليه المشتري' : 'Description'}</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                maxLength={1000}
                placeholder={isAr ? 'الصيغة، المقاسات، أو تفاصيل التصميم...' : 'Format, specs, and included assets...'}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>

            {/* Dual Price & Net Payout ($ USD) Calculator */}
            <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50/40 p-3 space-y-2 dark:border-emerald-500/30 dark:bg-emerald-950/15">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Gem className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isAr ? 'حاسبة التسعير وصافي السحب' : 'Pricing & Net Payout Calculator'}</span>
                </span>
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  {isAr ? `عمولة فئتك: ${tier.commissionPct}%` : `Tier Fee: ${tier.commissionPct}%`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-600 dark:text-white/65 block mb-1">
                    {isAr ? 'السعر للعميل (فامو كوينز)' : 'Customer Price (Coins)'}
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={form.price_coins}
                    onChange={(e) => handleCoinsChange(e.target.value)}
                    placeholder="0"
                    className="h-9 text-xs bg-white dark:bg-white/5 font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-600 dark:text-white/65 block mb-1">
                    {isAr ? 'أو حدد صافي ربحك المطلوب ($ USD)' : 'Or target net payout ($ USD)'}
                  </label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={form.desired_net_usd}
                    onChange={(e) => handleUsdChange(e.target.value)}
                    placeholder="100"
                    className="h-9 text-xs bg-white dark:bg-white/5 font-bold"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-white/90 border border-slate-200/80 px-2.5 py-2 text-[11px] text-slate-700 dark:bg-black/25 dark:border-white/10 dark:text-white/85">
                {previewSummary.coins === 0 ? (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {isAr ? 'تسليم مجاني (0 كوينز — تحميل فوري مباشر)' : 'Free Delivery (0 Coins — instant access)'}
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span>
                      {isAr
                        ? `يدفع العميل ${previewSummary.coins.toLocaleString()} كوينز · عمولة ${tier.commissionPct}% (${previewSummary.feeCoins.toLocaleString()})`
                        : `Client pays ${previewSummary.coins.toLocaleString()} Coins · ${tier.commissionPct}% fee (${previewSummary.feeCoins.toLocaleString()})`}
                    </span>
                    <strong className="text-emerald-700 dark:text-emerald-300">
                      {isAr
                        ? `← يصلك ${previewSummary.netGems.toLocaleString()} جوهرة (≈ $${previewSummary.netUsd.toFixed(2)})`
                        : `→ Net ${previewSummary.netGems.toLocaleString()} Gems (≈ $${previewSummary.netUsd.toFixed(2)})`}
                    </strong>
                  </div>
                )}
              </div>
            </div>

            {/* Preview Cover + Protected File / Link */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-slate-200 p-2.5 space-y-1.5 dark:border-white/10">
                <span className="font-bold text-[11px] block">{isAr ? 'صورة غلاف / معاينة' : 'Cover Preview Image'}</span>
                {form.preview_url && (
                  <img src={form.preview_url} alt="" className="h-16 w-full object-cover rounded-lg" />
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-dashed border-amber-400/70 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200">
                  {uploadingPreview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'رفع صورة المعاينة' : 'Upload Preview'}</span>
                  <input type="file" accept="image/*" onChange={handlePreviewUpload} className="sr-only" />
                </label>
              </div>

              <div className="rounded-2xl border border-slate-200 p-2.5 space-y-1.5 dark:border-white/10">
                <span className="font-bold text-[11px] block">
                  {isAr ? 'ملف المنتج المحمي (حتى 200MB)' : 'Protected Deliverable File'}
                </span>
                {form.file_name && (
                  <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                    ✓ {form.file_name} {form.file_size_bytes ? `(${formatBytes(form.file_size_bytes)})` : ''}
                  </div>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-dashed border-emerald-400/70 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-200">
                  {uploadingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'رفع ملف محمي' : 'Upload File'}</span>
                  <input
                    type="file"
                    accept="image/*,video/*,audio/*,.pdf,.zip"
                    onChange={handleDigitalFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="font-semibold mb-1 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5 text-sky-500" />
                <span>{isAr ? 'أو رابط تسليم خارجي محمي (اختياري)' : 'Or Protected External Delivery Link (Optional)'}</span>
              </label>
              <Input
                type="url"
                value={form.delivery_link}
                onChange={(e) => setForm((prev) => ({ ...prev, delivery_link: e.target.value }))}
                placeholder="https://..."
                dir="ltr"
                className="h-9 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                disabled={saving || uploadingPreview || uploadingFile}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                {form.id ? (isAr ? 'حفظ التعديلات' : 'Save Changes') : isAr ? 'نشر المنتج الآن' : 'Publish Item'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Purchase Dialog */}
      <Dialog open={Boolean(purchaseTarget)} onOpenChange={(v) => !v && setPurchaseTarget(null)}>
        <DialogContent className="max-w-sm w-[92vw] border border-slate-200 bg-white text-slate-900 p-5 dark:border-white/15 dark:bg-[#0f111a] dark:text-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Coins className="w-5 h-5 text-amber-500" />
              <span>{isAr ? 'تأكيد شراء المنتج الرقمي' : 'Confirm Digital Purchase'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-white/65">
              {isAr
                ? 'سيُفتح لك التحميل ورابط التسليم فوراً بعد إتمام الدفع بالكوينز.'
                : 'File download and delivery access unlock immediately after Coin payment.'}
            </DialogDescription>
          </DialogHeader>

          {purchaseTarget && (
            <div className="space-y-3 text-xs pt-1">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-1 dark:border-white/10 dark:bg-white/[0.04]">
                <div className="font-extrabold text-sm text-slate-900 dark:text-white">{purchaseTarget.title}</div>
                <div className="text-slate-500 dark:text-white/60">{page?.name}</div>
                <div className="pt-1 flex items-center justify-between font-bold">
                  <span>{isAr ? 'السعر المطلوب:' : 'Total Price:'}</span>
                  <span className="text-amber-600 dark:text-amber-300">
                    {Number(purchaseTarget.price_coins || 0).toLocaleString()} {isAr ? 'كوينز' : 'Coins'}
                  </span>
                </div>
                {typeof profile?.coins === 'number' && (
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-white/55">
                    <span>{isAr ? 'رصيدك الحالي:' : 'Your balance:'}</span>
                    <span>{Number(profile.coins || 0).toLocaleString()} {isAr ? 'كوينز' : 'Coins'}</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setPurchaseTarget(null)}>
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  disabled={purchasing}
                  onClick={handleConfirmPurchase}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold"
                >
                  {purchasing && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                  {isAr ? 'تأكيد الدفع والتحميل' : 'Pay & Unlock'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
