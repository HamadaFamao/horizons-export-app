import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera, Check, Edit3, ExternalLink, ImagePlus, Loader2, Maximize2, Package, Plus, Sparkles, Tag, Trash2, Utensils, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import {
  deleteBusinessPageCatalogItem,
  listBusinessPageCatalogItems,
  updateBusinessPageModules,
  uploadBusinessAsset,
  upsertBusinessPageCatalogItem,
} from '@/lib/phase6Service';
import { resolveSpaceModuleLabel } from '@/lib/businessSpaceHelpers';

export function getCatalogTabLabel(categoryOrPage, isAr = false) {
  if (categoryOrPage && typeof categoryOrPage === 'object') {
    return resolveSpaceModuleLabel(categoryOrPage, 'catalog', isAr);
  }
  return resolveSpaceModuleLabel({ category: categoryOrPage }, 'catalog', isAr);
}

const EMPTY_ITEM = {
  id: '',
  section_name: '',
  name: '',
  description: '',
  price: '',
  currency: 'USD',
  image_url: '',
  badge: '',
  is_available: true,
};

export default function SpaceCatalogSection({ page, canManage = false, isAr = false, onPageUpdated }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState('__all__');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_ITEM);
  const [uploading, setUploading] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [gallery, setGallery] = useState(() =>
    Array.isArray(page?.catalog_gallery) ? page.catalog_gallery : []
  );

  useEffect(() => {
    setGallery(Array.isArray(page?.catalog_gallery) ? page.catalog_gallery : []);
  }, [page?.catalog_gallery]);

  const load = useCallback(async () => {
    if (!page?.id) return;
    setLoading(true);
    try {
      const rows = await listBusinessPageCatalogItems(page.id);
      setItems(rows);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [page?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const sections = useMemo(() => {
    const set = new Set();
    for (const it of items) {
      set.add(it.section_name || (isAr ? 'عام' : 'General'));
    }
    return [...set];
  }, [items, isAr]);

  const filteredItems = useMemo(() => {
    if (activeSection === '__all__') return items;
    return items.filter((it) => (it.section_name || (isAr ? 'عام' : 'General')) === activeSection);
  }, [items, activeSection, isAr]);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploading(true);
    try {
      const { publicUrl } = await uploadBusinessAsset(user.id, file, 'catalog');
      setForm((p) => ({ ...p, image_url: publicUrl }));
    } catch (err) {
      toast({ title: isAr ? 'فشل رفع الصورة' : 'Upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!page?.id || form.name.trim().length < 2) return;
    setSaving(true);
    try {
      await upsertBusinessPageCatalogItem(page.id, {
        id: form.id || undefined,
        section_name: form.section_name.trim() || (isAr ? 'عام' : 'General'),
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: form.price === '' ? null : Number(form.price),
        currency: form.currency.trim() || 'USD',
        image_url: form.image_url || null,
        badge: form.badge.trim() || null,
        is_available: Boolean(form.is_available),
      });
      toast({
        title: form.id
          ? isAr ? 'تم تحديث الصنف' : 'Item updated'
          : isAr ? 'تمت إضافة الصنف' : 'Item added',
      });
      setFormOpen(false);
      setForm(EMPTY_ITEM);
      await load();
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحفظ' : 'Save failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!id || busyId) return;
    setBusyId(id);
    try {
      await deleteBusinessPageCatalogItem(id);
      toast({ title: isAr ? 'تم حذف الصنف' : 'Item removed' });
      await load();
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحذف' : 'Delete failed', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const handleGalleryUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !user?.id || !page?.id) return;
    setUploadingGallery(true);
    try {
      const nextEntries = [];
      for (const file of files.slice(0, 8)) {
        const uploaded = await uploadBusinessAsset(user.id, file, 'catalog-gallery');
        const url = typeof uploaded === 'string' ? uploaded : uploaded?.publicUrl;
        if (url) {
          nextEntries.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url,
            title: file.name.replace(/\.[^.]+$/, '').slice(0, 60),
          });
        }
      }
      if (!nextEntries.length) return;
      const mergedGallery = [...gallery, ...nextEntries].slice(0, 24);
      await updateBusinessPageModules(page.id, {
        enabledModules: page.enabled_modules || {},
        catalogGallery: mergedGallery,
      });
      setGallery(mergedGallery);
      toast({ title: isAr ? 'تم رفع صور الكتالوج بنجاح' : 'Catalog photos uploaded' });
      onPageUpdated?.();
    } catch (err) {
      toast({
        title: isAr ? 'فشل رفع صور الكتالوج' : 'Gallery upload failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingGallery(false);
    }
  };

  const handleRemoveGalleryImage = async (imgId) => {
    if (!canManage || !page?.id) return;
    const nextGallery = gallery.filter((g) => g.id !== imgId);
    try {
      await updateBusinessPageModules(page.id, {
        enabledModules: page.enabled_modules || {},
        catalogGallery: nextGallery,
      });
      setGallery(nextGallery);
      toast({ title: isAr ? 'تمت إزالة الصورة' : 'Photo removed' });
      onPageUpdated?.();
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحذف' : 'Remove failed', description: err?.message, variant: 'destructive' });
    }
  };

  const title = resolveSpaceModuleLabel(page, 'catalog', isAr);
  const externalMenuUrl = page?.menu_url
    ? /^https?:\/\//i.test(String(page.menu_url).trim())
      ? String(page.menu_url).trim()
      : `https://${String(page.menu_url).trim()}`
    : null;
  const HeaderIcon = page?.category === 'restaurant_cafe' ? Utensils : Package;

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HeaderIcon className="w-4 h-4 text-amber-500" />
            <span>{title}</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-white/55">
            {isAr
              ? 'استعرض الأصناف أو صور الكتالوج والمنيو وروابط القوائم مباشرة.'
              : 'Browse items, uploaded catalog photos, services, and prices directly.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {externalMenuUrl && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.open(externalMenuUrl, '_blank', 'noopener,noreferrer')}
              className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-bold text-xs dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
            >
              <ExternalLink className="w-3.5 h-3.5 me-1.5" />
              <span>{resolveSpaceModuleLabel(page, 'external_menu', isAr)}</span>
            </Button>
          )}
          {canManage && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setForm(EMPTY_ITEM);
                setFormOpen((v) => !v);
              }}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
            >
              <Plus className="w-3.5 h-3.5 me-1" />
              {isAr ? 'إضافة صنف / خدمة' : 'Add Item'}
            </Button>
          )}
        </div>
      </div>

      {/* Catalog Photos / Brochure Uploader & Gallery */}
      {(canManage || gallery.length > 0) && (
        <div
          data-testid="catalog-gallery-section"
          className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2.5 dark:border-white/10 dark:bg-white/[0.03]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
              <ImagePlus className="w-4 h-4 text-amber-500" />
              <span>
                {isAr
                  ? `صور الكتالوج / المنيو (${gallery.length})`
                  : `Catalog / Brochure Photos (${gallery.length})`}
              </span>
            </span>
            {canManage && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-amber-400 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleGalleryUpload}
                />
                {uploadingGallery ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'رفع صور للكتالوج (مع/بديل الرابط)' : 'Upload Catalog Photos'}</span>
              </label>
            )}
          </div>

          {gallery.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {gallery.map((g, idx) => (
                <div
                  key={g.id || idx}
                  className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-white/10"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxImage({ url: g.url, title: g.title || title })}
                    className="h-full w-full block text-start"
                  >
                    <img
                      src={g.url}
                      alt={g.title || title}
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                    <span className="absolute bottom-1.5 end-1.5 rounded-full bg-black/60 p-1 text-white opacity-85">
                      <Maximize2 className="w-3 h-3" />
                    </span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveGalleryImage(g.id)}
                      aria-label={isAr ? 'حذف الصورة' : 'Remove photo'}
                      className="absolute top-1.5 end-1.5 rounded-full bg-rose-600/90 p-1 text-white hover:bg-rose-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {canManage && formOpen && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-amber-300/70 bg-amber-50/40 p-3.5 space-y-2.5 text-xs dark:border-amber-400/30 dark:bg-amber-950/15"
        >
          <div className="font-bold text-slate-900 dark:text-white">
            {form.id ? (isAr ? 'تعديل الصنف' : 'Edit Item') : isAr ? 'صنف / خدمة جديدة' : 'New Catalog Item'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              required
              minLength={2}
              maxLength={100}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder={isAr ? 'اسم الصنف أو الخدمة *' : 'Item or service name *'}
              className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
            />
            <Input
              maxLength={60}
              value={form.section_name}
              onChange={(e) => setForm((p) => ({ ...p, section_name: e.target.value }))}
              placeholder={isAr ? 'القسم (مثال: مشروبات / باقات التصميم)' : 'Section (e.g. Drinks / Packages)'}
              className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Input
              type="number"
              step="0.01"
              min="0"
              value={form.price}
              onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
              dir="ltr"
              placeholder={isAr ? 'السعر' : 'Price'}
              className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
            />
            <Input
              maxLength={6}
              value={form.currency}
              onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value.toUpperCase() }))}
              dir="ltr"
              placeholder="USD / NOK / SAR"
              className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
            />
            <select
              value={form.badge}
              onChange={(e) => setForm((p) => ({ ...p, badge: e.target.value }))}
              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#171a26] dark:text-white"
            >
              <option value="">{isAr ? 'بدون شارة' : 'No badge'}</option>
              <option value="popular">{isAr ? 'الأكثر طلباً' : 'Popular'}</option>
              <option value="new">{isAr ? 'جديد' : 'New'}</option>
              <option value="special">{isAr ? 'عرض خاص' : 'Special'}</option>
            </select>
            <label className="inline-flex items-center gap-1.5 px-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_available}
                onChange={(e) => setForm((p) => ({ ...p, is_available: e.target.checked }))}
                className="accent-amber-500"
              />
              <span>{isAr ? 'متاح حالياً' : 'Available'}</span>
            </label>
          </div>

          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder={isAr ? 'وصف مختصر أو مكونات...' : 'Short description...'}
            className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {form.image_url && (
                <div className="relative h-11 w-11 rounded-lg overflow-hidden border border-slate-200 shrink-0">
                  <img src={form.image_url} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, image_url: '' }))}
                    className="absolute top-0.5 end-0.5 rounded-full bg-rose-600 p-0.5 text-white"
                    aria-label={isAr ? 'حذف الصورة' : 'Remove image'}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50 dark:border-white/20 dark:bg-white/5">
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5 text-amber-500" />}
                <span>{form.image_url ? (isAr ? 'تغيير الصورة' : 'Change Image') : (isAr ? 'رفع صورة (اختياري)' : 'Upload Image')}</span>
                {form.image_url && <Check className="w-3.5 h-3.5 text-emerald-500" />}
              </label>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFormOpen(false)}
                className="border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" size="sm" disabled={saving || uploading} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />}
                {form.id ? (isAr ? 'حفظ' : 'Save') : isAr ? 'إضافة' : 'Add'}
              </Button>
            </div>
          </div>
        </form>
      )}

      {sections.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveSection('__all__')}
            className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
              activeSection === '__all__'
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-white/75'
            }`}
          >
            {isAr ? 'الكل' : 'All'}
          </button>
          {sections.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => setActiveSection(sec)}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                activeSection === sec
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-white/75'
              }`}
            >
              {sec}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/55">
          {isAr ? 'لا توجد أصناف مضافة في هذا القسم بعد.' : 'No catalog items added yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredItems.map((it) => (
            <article
              key={it.id}
              className={`rounded-2xl border p-3 flex gap-3 transition ${
                it.is_available
                  ? 'border-slate-200 bg-slate-50/60 dark:border-white/10 dark:bg-[#141724]'
                  : 'border-slate-200/70 bg-slate-100/70 opacity-65 dark:border-white/5 dark:bg-white/[0.02]'
              }`}
            >
              {it.image_url && (
                <button
                  type="button"
                  onClick={() => setLightboxImage({ url: it.image_url, title: it.name })}
                  className="shrink-0"
                >
                  <img
                    src={it.image_url}
                    alt={it.name}
                    className="w-20 h-20 rounded-xl object-cover border border-slate-200 hover:opacity-90 transition dark:border-white/10"
                  />
                </button>
              )}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">{it.name}</h4>
                      {it.badge && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          <Sparkles className="w-2.5 h-2.5" />
                          {it.badge === 'popular'
                            ? isAr ? 'الأكثر طلباً' : 'Popular'
                            : it.badge === 'new'
                              ? isAr ? 'جديد' : 'New'
                              : isAr ? 'عرض خاص' : 'Special'}
                        </span>
                      )}
                      {!it.is_available && (
                        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                          {isAr ? 'غير متاح' : 'Unavailable'}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Tag className="w-2.5 h-2.5" />
                      <span>{it.section_name}</span>
                    </div>
                  </div>
                  {it.price !== null && it.price !== undefined && (
                    <strong className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums" dir="ltr">
                      {Number(it.price).toLocaleString()} {it.currency || 'USD'}
                    </strong>
                  )}
                </div>

                {it.description && (
                  <p className="text-[11px] text-slate-600 dark:text-white/70 line-clamp-2 leading-relaxed">
                    {it.description}
                  </p>
                )}

                {canManage && (
                  <div className="flex items-center justify-end gap-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setForm({
                          id: it.id,
                          section_name: it.section_name || '',
                          name: it.name || '',
                          description: it.description || '',
                          price: it.price ?? '',
                          currency: it.currency || 'USD',
                          image_url: it.image_url || '',
                          badge: it.badge || '',
                          is_available: it.is_available !== false,
                        });
                        setFormOpen(true);
                      }}
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:text-white/65 dark:hover:bg-white/10"
                      title={isAr ? 'تعديل' : 'Edit'}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === it.id}
                      onClick={() => handleDelete(it.id)}
                      className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/35"
                      title={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={Boolean(lightboxImage)} onOpenChange={(v) => !v && setLightboxImage(null)}>
        <DialogContent className="max-w-2xl w-[95vw] border border-slate-200 bg-white text-slate-900 p-3 dark:border-white/15 dark:bg-[#0f111a] dark:text-white">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold truncate">{lightboxImage?.title || title}</DialogTitle>
          </DialogHeader>
          {lightboxImage?.url && (
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title || ''}
              className="w-full max-h-[75dvh] object-contain rounded-xl bg-slate-950"
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
