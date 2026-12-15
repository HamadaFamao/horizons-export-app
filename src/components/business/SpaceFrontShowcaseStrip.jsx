import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Coins,
  Eye,
  Image as ImageIcon,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import {
  listBusinessPageCatalogItems,
  listBusinessPageDigitalProducts,
} from '@/lib/phase6Service';
import {
  isApprovedDigitalSeller,
  resolveSpaceModuleLabel,
} from '@/lib/businessSpaceHelpers';

/**
 * Displays published Digital Store products and Catalog items/gallery photos
 * automatically on the main Space front view (`detailTab === 'posts'`) so
 * visitors see real offerings immediately without clicking into inner tabs first.
 */
export default function SpaceFrontShowcaseStrip({
  page,
  isAr = false,
  onOpenTab,
  onOpenDigitalProduct,
}) {
  const [digitalProducts, setDigitalProducts] = useState([]);
  const [catalogItems, setCatalogItems] = useState([]);

  const showDigital = Boolean(
    page?.id &&
      page?.enabled_modules?.digital_store &&
      isApprovedDigitalSeller(page)
  );
  const showCatalog = Boolean(page?.id && page?.enabled_modules?.catalog);

  useEffect(() => {
    if (!page?.id) return undefined;
    let cancelled = false;

    const loadAll = async () => {
      try {
        const [digRes, catRes] = await Promise.all([
          showDigital
            ? listBusinessPageDigitalProducts(page.id).catch(() => ({ products: [] }))
            : Promise.resolve({ products: [] }),
          showCatalog
            ? listBusinessPageCatalogItems(page.id).catch(() => [])
            : Promise.resolve([]),
        ]);
        if (cancelled) return;
        const activeDig = (digRes?.products || []).filter((p) => p?.is_active !== false);
        setDigitalProducts(activeDig.slice(0, 4));
        const activeCat = (Array.isArray(catRes) ? catRes : []).filter(
          (c) => c?.is_active !== false
        );
        setCatalogItems(activeCat.slice(0, 4));
      } catch {
        if (!cancelled) {
          setDigitalProducts([]);
          setCatalogItems([]);
        }
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [page?.id, showDigital, showCatalog]);

  const galleryPhotos = showCatalog && Array.isArray(page?.catalog_gallery)
    ? page.catalog_gallery.filter(Boolean).slice(0, 4)
    : [];

  const hasDigital = showDigital && digitalProducts.length > 0;
  const hasCatalog = showCatalog && (catalogItems.length > 0 || galleryPhotos.length > 0);

  if (!hasDigital && !hasCatalog) return null;

  const digitalTitle = resolveSpaceModuleLabel(page, 'digital_store', isAr);
  const catalogTitle = resolveSpaceModuleLabel(page, 'catalog', isAr);
  const ViewAllArrow = isAr ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-3 mb-4" data-testid="space-front-showcase-strip">
      {hasDigital && (
        <div
          data-testid="front-digital-products-strip"
          className="rounded-3xl border border-amber-200/90 bg-white p-4 shadow-xs space-y-3 dark:border-amber-500/25 dark:bg-white/[0.03]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>{digitalTitle}</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab?.('digital_store')}
              className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-200"
            >
              <span>{isAr ? 'عرض الكل' : 'View All'}</span>
              <ViewAllArrow className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {digitalProducts.map((item) => {
              const cover =
                item.preview_url ||
                (Array.isArray(item.preview_gallery) ? item.preview_gallery[0] : '') ||
                item.showcase_page?.cover_url ||
                item.showcase_page?.logo_url ||
                '';
              const priceCoins = Math.max(0, Number(item.price_coins || 0));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (onOpenDigitalProduct) {
                      onOpenDigitalProduct(item);
                    } else {
                      onOpenTab?.('digital_store');
                    }
                  }}
                  className="text-start flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 hover:border-amber-400 hover:bg-amber-50/40 transition dark:border-white/10 dark:bg-black/25 dark:hover:border-amber-500/45"
                >
                  {cover ? (
                    <img
                      src={cover}
                      alt={item.title}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-white/10"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-amber-100/80 dark:bg-amber-500/15 flex items-center justify-center shrink-0">
                      <ShoppingBag className="w-6 h-6 text-amber-600 dark:text-amber-300" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    {item.showcase_page?.name && (
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 truncate max-w-full">
                        <Building2 className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{item.showcase_page.name}</span>
                      </div>
                    )}
                    {item.description && (
                      <p className="text-[11px] text-slate-500 dark:text-white/60 line-clamp-1">
                        {item.description}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                        <Coins className="w-3 h-3" />
                        {priceCoins > 0
                          ? `${priceCoins.toLocaleString()} ${isAr ? 'كوينز' : 'Coins'}`
                          : isAr
                          ? 'مجاني'
                          : 'Free'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                        <Eye className="w-3 h-3" />
                        {isAr ? 'معاينة وشراء' : 'Preview & Buy'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {hasCatalog && (
        <div
          data-testid="front-catalog-strip"
          className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 dark:border-white/10 dark:bg-white/[0.03]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <ImageIcon className="w-4 h-4 text-emerald-500" />
              <span>{catalogTitle}</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab?.('catalog')}
              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 dark:text-emerald-300 dark:hover:text-emerald-200"
            >
              <span>{isAr ? 'عرض الكل' : 'View All'}</span>
              <ViewAllArrow className="w-3.5 h-3.5" />
            </button>
          </div>

          {galleryPhotos.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {galleryPhotos.map((photoUrl, idx) => (
                <button
                  key={`${photoUrl}-${idx}`}
                  type="button"
                  onClick={() => onOpenTab?.('catalog')}
                  className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 hover:opacity-90 transition dark:border-white/10 dark:bg-black/30"
                >
                  <img
                    src={photoUrl}
                    alt={`${catalogTitle} ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {catalogItems.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {catalogItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenTab?.('catalog')}
                  className="text-start flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 hover:border-emerald-400 transition dark:border-white/10 dark:bg-black/25 dark:hover:border-emerald-500/45"
                >
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.title}
                      className="w-14 h-14 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-white/10"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-emerald-100/80 dark:bg-emerald-500/15 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-300" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    {item.showcase_page?.name && (
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 truncate max-w-full">
                        <Building2 className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{item.showcase_page.name}</span>
                      </div>
                    )}
                    {item.category_label && (
                      <div className="text-[10px] text-slate-500 dark:text-white/55 truncate">
                        {item.category_label}
                      </div>
                    )}
                    {item.price_text && (
                      <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                        {item.price_text}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
