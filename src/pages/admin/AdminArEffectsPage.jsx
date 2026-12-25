import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  adminDeleteStudioArEffect,
  adminListStudioArEffects,
  adminUploadArEffectAsset,
  adminUpsertStudioArEffect,
  clearActiveStudioArEffectsCache,
} from '@/lib/arEffectsClient';

const CATEGORY_OPTIONS = [
  { id: 'all', icon: '✨', label: 'All', labelAr: 'الكل' },
  { id: 'hats', icon: '⛑️', label: 'Hats & Crowns', labelAr: 'قبعات وتيجان' },
  { id: 'glasses', icon: '🕶️', label: 'Glasses', labelAr: 'نظارات' },
  { id: 'jewelry', icon: '💎', label: 'Earrings & Piercings', labelAr: 'حلق وبيرسينج' },
  { id: 'masks', icon: '🎭', label: 'Masks', labelAr: 'أقنعة' },
  { id: 'cartoon', icon: '🐨', label: '3D Cartoon', labelAr: 'كرتون 3D' },
  { id: 'scenes', icon: '🌌', label: '3D FX & Scenes', labelAr: 'مؤثرات ومشاهد' },
  { id: 'realistic', icon: '🌟', label: 'Realistic', labelAr: 'واقعي' },
  { id: 'other', icon: '📦', label: 'Other', labelAr: 'أخرى' },
];

const SWATCH_PRESETS = [
  'linear-gradient(135deg, #6366f1, #ec4899)',
  'linear-gradient(135deg, #0f172a, #ca8a04)',
  'linear-gradient(135deg, #ec4899, #fde68a)',
  'linear-gradient(135deg, #0ea5e9, #6366f1)',
  'linear-gradient(135deg, #b91c1c, #f97316)',
  'linear-gradient(135deg, #10b981, #06b6d4)',
  'linear-gradient(135deg, #475569, #94a3b8)',
  'linear-gradient(135deg, #7c3aed, #ec4899)',
];

const DEEPAR_RESOURCES = [
  {
    title: 'DeepAR Asset Store',
    titleAr: 'متجر مؤثرات DeepAR',
    desc: 'Browse free & premium hats, glasses, earrings, piercings & 3D masks.',
    descAr: 'تصفح قبعات ونظارات وحلق وبيرسينج وأقنعة 3D جاهزة (مجانية ومدفوعة).',
    url: 'https://www.store.deepar.ai',
  },
  {
    title: 'DeepAR Free Filter Pack & Studio',
    titleAr: 'حزمة الفلاتر المجانية وبرنامج DeepAR Studio',
    desc: 'Download the free filter pack and DeepAR Studio to export .deepar files.',
    descAr: 'حمّل الحزمة المجانية وبرنامج DeepAR Studio لتصدير ملفات ‎.deepar.',
    url: 'https://developer.deepar.ai/downloads',
  },
  {
    title: 'DeepAR Filters Docs',
    titleAr: 'دليل مؤثرات DeepAR الرسمي',
    desc: 'Learn how to customize 3D accessories and import GLB/FBX models.',
    descAr: 'تعرف على طريقة تخصيص الإكسسوارات 3D وتحويل ملفات GLB/FBX.',
    url: 'https://docs.deepar.ai/deepar-sdk/filters',
  },
];

const DEFAULT_FORM = {
  id: null,
  name: '',
  name_ar: '',
  category: 'hats',
  provider: 'deepar',
  slot: 'famo_accessory',
  effect_url: '',
  preview_image_url: '',
  icon: '✨',
  swatch: SWATCH_PRESETS[0],
  sort_order: 100,
  is_active: true,
  notes: '',
};

function categoryLabel(id, isAr) {
  const found = CATEGORY_OPTIONS.find((c) => c.id === id);
  if (!found) return id;
  return isAr ? found.labelAr : found.label;
}

export default function AdminArEffectsPage() {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.resolvedLanguage || i18n?.language || 'en').startsWith('ar');

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [busyId, setBusyId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingEffect, setUploadingEffect] = useState(false);
  const [uploadingPreview, setUploadingPreview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const effectInputRef = useRef(null);
  const previewInputRef = useRef(null);

  const loadEffects = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminListStudioArEffects({
        search,
        category: categoryFilter,
        includeInactive: true,
      });
      setItems(list);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل مؤثرات AR' : 'Failed to load AR effects',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, isAr]);

  useEffect(() => {
    void loadEffects();
  }, [loadEffects]);

  const openCreateModal = () => {
    setForm(DEFAULT_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setForm({
      id: item.id,
      name: item.name || '',
      name_ar: item.name_ar || '',
      category: item.category || 'hats',
      provider: item.provider || 'deepar',
      slot: item.slot || 'famo_accessory',
      effect_url: item.effect_url || '',
      preview_image_url: item.preview_image_url || '',
      icon: item.icon || '✨',
      swatch: item.swatch || SWATCH_PRESETS[0],
      sort_order: Number(item.sort_order ?? 100),
      is_active: Boolean(item.is_active),
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleUploadEffectFile = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setUploadingEffect(true);
    try {
      const res = await adminUploadArEffectAsset(file, 'effect');
      setForm((prev) => ({
        ...prev,
        effect_url: res.publicUrl,
        name:
          prev.name ||
          file.name
            .replace(/\.deepar$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim(),
      }));
      toast({
        title: isAr ? 'تم رفع ملف المؤثر بنجاح' : 'Effect file uploaded',
      });
    } catch (err) {
      const msg =
        err?.message === 'effect_must_be_deepar'
          ? isAr
            ? 'يجب أن يكون الملف بصيغة .deepar'
            : 'File must end with .deepar'
          : err?.message === 'effect_file_too_large'
            ? isAr
              ? 'الحد الأقصى لحجم الملف 50 ميجابايت'
              : 'Maximum file size is 50 MB'
            : err?.message;
      toast({
        title: isAr ? 'فشل رفع ملف .deepar' : 'Failed to upload .deepar file',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setUploadingEffect(false);
    }
  };

  const handleUploadPreviewFile = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setUploadingPreview(true);
    try {
      const res = await adminUploadArEffectAsset(file, 'preview');
      setForm((prev) => ({ ...prev, preview_image_url: res.publicUrl }));
      toast({
        title: isAr ? 'تم رفع صورة المعاينة' : 'Preview image uploaded',
      });
    } catch (err) {
      toast({
        title: isAr ? 'فشل رفع صورة المعاينة' : 'Failed to upload preview image',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingPreview(false);
    }
  };

  const handleSave = async (ev) => {
    ev.preventDefault();
    if (saving) return;
    if (!form.name.trim()) {
      toast({
        title: isAr ? 'أدخل اسم المؤثر بالإنجليزية' : 'Enter an effect name',
        variant: 'destructive',
      });
      return;
    }
    if (!/^https?:\/\//i.test(form.effect_url.trim())) {
      toast({
        title: isAr ? 'ارفع ملف .deepar أو أدخل رابط HTTPS صحيح' : 'Upload a .deepar file or paste a valid HTTPS URL',
        variant: 'destructive',
      });
      return;
    }
    setSaving(true);
    try {
      await adminUpsertStudioArEffect({
        id: form.id || undefined,
        name: form.name.trim(),
        name_ar: form.name_ar.trim() || null,
        category: form.category,
        provider: form.provider,
        slot: form.slot,
        effect_url: form.effect_url.trim(),
        preview_image_url: form.preview_image_url.trim() || null,
        icon: form.icon.trim() || '✨',
        swatch: form.swatch,
        sort_order: Number(form.sort_order) || 100,
        is_active: Boolean(form.is_active),
        notes: form.notes.trim() || null,
      });
      clearActiveStudioArEffectsCache();
      toast({
        title: form.id
          ? isAr ? 'تم تحديث المؤثر بنجاح' : 'AR effect updated'
          : isAr ? 'تمت إضافة المؤثر بنجاح' : 'AR effect added',
      });
      setModalOpen(false);
      await loadEffects();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حفظ المؤثر' : 'Failed to save AR effect',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item) => {
    setBusyId(item.id);
    try {
      await adminUpsertStudioArEffect({
        id: item.id,
        name: item.name,
        name_ar: item.name_ar,
        category: item.category,
        provider: item.provider,
        slot: item.slot,
        effect_url: item.effect_url,
        preview_image_url: item.preview_image_url,
        icon: item.icon,
        swatch: item.swatch,
        sort_order: item.sort_order,
        is_active: !item.is_active,
        notes: item.notes,
      });
      clearActiveStudioArEffectsCache();
      await loadEffects();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تغيير الحالة' : 'Failed to toggle status',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await adminDeleteStudioArEffect(confirmDelete.id);
      clearActiveStudioArEffectsCache();
      toast({
        title: isAr ? 'تم حذف المؤثر' : 'AR effect deleted',
      });
      setConfirmDelete(null);
      await loadEffects();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حذف المؤثر' : 'Failed to delete AR effect',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = items.filter((x) => x.is_active).length;

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-white">
            <Sparkles className="h-6 w-6 text-fuchsia-600" aria-hidden="true" />
            <span>{isAr ? 'مؤثرات الاستوديو 3D (AR Effects)' : 'Studio 3D AR Effects'}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAr
              ? `إدارة الإكسسوارات ثلاثية الأبعاد (.deepar) التي تظهر داخل استوديو التصوير. (${activeCount} مفعّل من أصل ${items.length})`
              : `Manage 3D DeepAR accessories (.deepar) shown inside the Recording Studio. (${activeCount} active of ${items.length})`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadEffects()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="ms-1.5">{isAr ? 'تحديث' : 'Refresh'}</span>
          </Button>
          <Button size="sm" onClick={openCreateModal} className="bg-fuchsia-600 hover:bg-fuchsia-700 text-white">
            <Plus className="h-4 w-4" />
            <span className="ms-1.5">{isAr ? 'إضافة مؤثر 3D' : 'Add 3D Effect'}</span>
          </Button>
        </div>
      </div>

      {/* DeepAR Official Resources Guide */}
      <div className="rounded-2xl border border-fuchsia-200 bg-gradient-to-br from-fuchsia-50/80 via-white to-indigo-50/80 p-4 dark:border-fuchsia-900/40 dark:from-fuchsia-950/30 dark:via-slate-900 dark:to-indigo-950/30">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Box className="h-4 w-4 text-fuchsia-600" aria-hidden="true" />
          <span>{isAr ? 'مصادر DeepAR الرسمية لإضافة قبعات وحلق وبيرسينج جديدة' : 'Official DeepAR Sources for Hats, Earrings & Piercings'}</span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {DEEPAR_RESOURCES.map((res) => (
            <a
              key={res.url}
              href={res.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-3 transition hover:border-fuchsia-400 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900/70"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-sm font-bold text-slate-900 group-hover:text-fuchsia-600 dark:text-white">
                  <span>{isAr ? res.titleAr : res.title}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-60" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {isAr ? res.descAr : res.desc}
                </p>
              </div>
              <span dir="ltr" className="mt-2 truncate text-[11px] font-medium text-fuchsia-600 dark:text-fuchsia-400">
                {res.url}
              </span>
            </a>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? 'ابحث باسم المؤثر...' : 'Search effect name...'}
            className="ps-9"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_OPTIONS.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'border-fuchsia-600 bg-fuchsia-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{isAr ? cat.labelAr : cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="me-2 h-5 w-5 animate-spin" />
          <span>{isAr ? 'جاري التحميل...' : 'Loading...'}</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-700">
          <Box className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
            {isAr ? 'لا توجد مؤثرات مطابقة حالياً.' : 'No AR effects match your filter.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <div
              key={item.id}
              className={`flex flex-col justify-between rounded-2xl border bg-white p-3.5 shadow-sm transition dark:bg-slate-900 ${
                item.is_active
                  ? 'border-slate-200 dark:border-slate-800'
                  : 'border-slate-200/70 opacity-65 dark:border-slate-800/60'
              }`}
            >
              <div>
                <div className="relative mb-3 flex h-24 items-center justify-center overflow-hidden rounded-xl" style={{ background: item.swatch }}>
                  {item.preview_image_url ? (
                    <img
                      src={item.preview_image_url}
                      alt={isAr ? item.name_ar || item.name : item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-4xl drop-shadow">{item.icon}</span>
                  )}
                  <div className="absolute start-2 top-2 flex items-center gap-1">
                    <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                      #{item.sort_order}
                    </span>
                    {item.is_builtin && (
                      <span className="rounded-full bg-indigo-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
                        {isAr ? 'أساسي' : 'Built-in'}
                      </span>
                    )}
                  </div>
                  <span
                    className={`absolute end-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${
                      item.is_active ? 'bg-emerald-600/90' : 'bg-slate-600/90'
                    }`}
                  >
                    {item.is_active ? (isAr ? 'مفعّل' : 'Active') : (isAr ? 'معطّل' : 'Hidden')}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {isAr ? item.name_ar || item.name : item.name}
                    </h3>
                    {item.name_ar && (
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {isAr ? item.name : item.name_ar}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {categoryLabel(item.category, isAr)}
                  </span>
                </div>

                <p dir="ltr" className="mt-2 truncate rounded bg-slate-50 px-2 py-1 text-[10px] text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                  {item.effect_url}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyId === item.id}
                  onClick={() => void handleToggleActive(item)}
                  className="h-8 flex-1 text-xs"
                >
                  {item.is_active ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  <span className="ms-1">
                    {item.is_active ? (isAr ? 'إخفاء' : 'Hide') : (isAr ? 'تفعيل' : 'Enable')}
                  </span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditModal(item)}
                  className="h-8 px-2.5"
                  aria-label={isAr ? 'تعديل' : 'Edit'}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyId === item.id}
                  onClick={() => setConfirmDelete(item)}
                  className="h-8 px-2.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  aria-label={isAr ? 'حذف' : 'Delete'}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {form.id
                  ? isAr ? 'تعديل مؤثر 3D' : 'Edit 3D Effect'
                  : isAr ? 'إضافة مؤثر 3D جديد' : 'Add New 3D Effect'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* Upload .deepar file or paste URL */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? 'ملف المؤثر (.deepar) أو رابط HTTPS' : 'Effect File (.deepar) or HTTPS URL'}
                </label>
                <div className="flex gap-2">
                  <Input
                    dir="ltr"
                    value={form.effect_url}
                    onChange={(e) => setForm((f) => ({ ...f, effect_url: e.target.value }))}
                    placeholder="https://.../my_hat.deepar"
                    className="flex-1 text-xs"
                  />
                  <input
                    ref={effectInputRef}
                    type="file"
                    accept=".deepar"
                    className="hidden"
                    onChange={handleUploadEffectFile}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={uploadingEffect}
                    onClick={() => effectInputRef.current?.click()}
                  >
                    {uploadingEffect ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    <span className="ms-1.5 text-xs">{isAr ? 'رفع' : 'Upload'}</span>
                  </Button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'الاسم (إنجليزي) *' : 'Name (English) *'}
                  </label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Diamond Earrings"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'الاسم (عربي - اختياري)' : 'Name (Arabic - optional)'}
                  </label>
                  <Input
                    dir="rtl"
                    value={form.name_ar}
                    onChange={(e) => setForm((f) => ({ ...f, name_ar: e.target.value }))}
                    placeholder="حلق ألماس"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'الفئة' : 'Category'}
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    {CATEGORY_OPTIONS.filter((c) => c.id !== 'all').map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.icon} {isAr ? cat.labelAr : cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'الطبقة (Slot)' : 'Slot'}
                  </label>
                  <select
                    value={form.slot}
                    onChange={(e) => setForm((f) => ({ ...f, slot: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="famo_accessory">{isAr ? 'إكسسوار وجه/رأس' : 'Accessory'}</option>
                    <option value="famo_env">{isAr ? 'مشهد/خلفية 3D' : '3D Scene / Env'}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'الترتيب' : 'Sort Order'}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={99999}
                    value={form.sort_order}
                    onChange={(e) => setForm((f) => ({ ...f, sort_order: Number(e.target.value) || 0 }))}
                  />
                </div>
              </div>

              {/* Preview Image OR Icon + Swatch */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'إيموجي الأيقونة' : 'Emoji Icon'}
                  </label>
                  <Input
                    value={form.icon}
                    onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))}
                    maxLength={8}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'صورة المعاينة (اختياري)' : 'Preview Image (optional)'}
                  </label>
                  <div className="flex gap-1.5">
                    <Input
                      dir="ltr"
                      value={form.preview_image_url}
                      onChange={(e) => setForm((f) => ({ ...f, preview_image_url: e.target.value }))}
                      placeholder="https://..."
                      className="flex-1 text-xs"
                    />
                    <input
                      ref={previewInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleUploadPreviewFile}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={uploadingPreview}
                      onClick={() => previewInputRef.current?.click()}
                    >
                      {uploadingPreview ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImageIcon className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? 'لون البطاقة' : 'Card Swatch'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {SWATCH_PRESETS.map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, swatch: sw }))}
                      className={`flex h-7 w-10 items-center justify-center rounded-lg border-2 cursor-pointer ${
                        form.swatch === sw ? 'border-slate-900 dark:border-white scale-105' : 'border-transparent'
                      }`}
                      style={{ background: sw }}
                    >
                      {form.swatch === sw && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? 'ملاحظات داخلية (اختياري)' : 'Notes (optional)'}
                </label>
                <Input
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder={isAr ? 'مثال: من متجر DeepAR' : 'e.g. Downloaded from DeepAR Store'}
                />
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  className="h-4 w-4 accent-fuchsia-600"
                />
                <span>{isAr ? 'تفعيل المؤثر فوراً داخل الاستوديو' : 'Active immediately inside the Studio'}</span>
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button type="submit" disabled={saving || uploadingEffect || uploadingPreview} className="bg-fuchsia-600 hover:bg-fuchsia-700 text-white">
                  {saving && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
                  {isAr ? 'حفظ' : 'Save'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isAr ? 'تأكيد حذف المؤثر' : 'Confirm Delete'}
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {isAr
                ? `هل تريد حذف "${confirmDelete.name_ar || confirmDelete.name}"؟`
                : `Delete "${confirmDelete.name}"?`}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                size="sm"
                disabled={busyId === confirmDelete.id}
                onClick={() => void handleConfirmDelete()}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                {busyId === confirmDelete.id && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" />}
                {isAr ? 'حذف' : 'Delete'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
