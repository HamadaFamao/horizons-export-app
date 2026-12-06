import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Coins, Download, ExternalLink, Loader2, Lock, ShoppingBag } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { getSignedDigitalFileUrl, listMyDigitalPurchases } from '@/lib/phase6Service';

export default function SpaceDigitalOffersBanner({ isAr = false }) {
  const { user } = useAuth();
  const [purchases, setPurchases] = useState([]);
  const [customOffers, setCustomOffers] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  const load = useCallback(async () => {
    if (!user?.id) {
      setPurchases([]);
      setCustomOffers([]);
      return;
    }
    try {
      const res = await listMyDigitalPurchases();
      setPurchases(res.purchases);
      setCustomOffers(res.customOffers);
    } catch {
      setPurchases([]);
      setCustomOffers([]);
    }
  }, [user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user?.id || (purchases.length === 0 && customOffers.length === 0)) {
    return null;
  }

  const handleDownload = async (item) => {
    if (!item?.file_storage_path || downloadingId === item.product_id) return;
    setDownloadingId(item.product_id);
    try {
      const url = await getSignedDigitalFileUrl(item.file_storage_path, item.file_name || undefined);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast({
        title: isAr ? 'تعذر التحميل' : 'Download failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <>
      <div className="space-y-2.5">
        {customOffers.map((offer) => (
          <div
            key={offer.product_id}
            className="rounded-2xl border border-fuchsia-300/75 bg-gradient-to-r from-fuchsia-50 via-white to-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs dark:border-fuchsia-500/35 dark:from-fuchsia-950/25 dark:via-[#121421] dark:to-amber-950/15"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-fuchsia-600/15 text-fuchsia-700 dark:text-fuchsia-300 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {isAr ? `طلب رقمي مخصص لك: ${offer.title}` : `Custom Digital Delivery: ${offer.title}`}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-white/65 truncate">
                  {offer.page?.name} ·{' '}
                  {Number(offer.price_coins || 0) > 0
                    ? `${Number(offer.price_coins).toLocaleString()} ${isAr ? 'كوينز' : 'Coins'}`
                    : isAr ? 'مجاني' : 'Free'}
                </div>
              </div>
            </div>
            <Link
              to={`/business/${offer.page?.slug}?tab=digital_store`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 px-3.5 py-2 text-xs font-extrabold text-white transition"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{isAr ? 'مراجعة واستلام' : 'View & Claim'}</span>
            </Link>
          </div>
        ))}

        {purchases.length > 0 && (
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setModalOpen(true)}
              className="border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 font-bold text-xs dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <ShoppingBag className="w-3.5 h-3.5 me-1.5" />
              <span>
                {isAr ? `مشترياتي الرقمية (${purchases.length})` : `My Digital Purchases (${purchases.length})`}
              </span>
            </Button>
          </div>
        )}
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg w-[95vw] max-h-[82dvh] overflow-y-auto border border-slate-200 bg-white text-slate-900 p-5 dark:border-white/15 dark:bg-[#0f111a] dark:text-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <ShoppingBag className="w-5 h-5 text-emerald-500" />
              <span>{isAr ? 'مشترياتي والملفات الرقمية' : 'My Digital Library'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-white/60">
              {isAr
                ? 'حمّل ملفاتك الرقمية المشتراة في أي وقت عبر روابط محمية.'
                : 'Re-download your purchased digital files anytime via protected signed links.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 text-xs">
            {purchases.map((item) => (
              <div
                key={item.order_id}
                className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 flex flex-wrap items-center justify-between gap-2 dark:border-white/10 dark:bg-white/[0.04]"
              >
                <div className="min-w-0">
                  <div className="font-extrabold text-slate-900 dark:text-white truncate">{item.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-white/60 flex items-center gap-1.5">
                    <span>{item.page?.name}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Coins className="w-3 h-3 text-amber-500" />
                      {Number(item.coins_paid || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {item.file_storage_path && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={downloadingId === item.product_id}
                      onClick={() => handleDownload(item)}
                      className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                    >
                      {downloadingId === item.product_id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                      ) : (
                        <Download className="w-3.5 h-3.5 me-1" />
                      )}
                      {isAr ? 'تحميل' : 'Download'}
                    </Button>
                  )}
                  {item.delivery_link && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(item.delivery_link, '_blank', 'noopener,noreferrer')}
                      className="h-8 text-[11px]"
                    >
                      <ExternalLink className="w-3.5 h-3.5 me-1" />
                      {isAr ? 'الرابط' : 'Open'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
