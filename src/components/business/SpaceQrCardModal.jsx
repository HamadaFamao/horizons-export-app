import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Building2, Download, Printer, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { BusinessCategoryChip } from '@/components/business/BusinessBadges';

export default function SpaceQrCardModal({ open, onOpenChange, page, isAr = false }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const spaceUrl = page ? `https://getfamo.com/business/${page.slug || page.id}` : '';

  useEffect(() => {
    if (!open || !spaceUrl) return undefined;
    let active = true;
    QRCode.toDataURL(spaceUrl, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, spaceUrl]);

  if (!page) return null;

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${page.slug || 'famo-space'}-qr.png`;
    a.click();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isAr ? 'rtl' : 'ltr'}
        className="max-w-sm w-[95vw] bg-white border border-slate-200 text-slate-900 p-5 dark:bg-[#0f111a] dark:border-white/15 dark:text-white"
      >
        <DialogHeader className="rtl:ps-8 ltr:pe-8">
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <QrCode className="w-5 h-5 text-amber-500" />
            <span>{isAr ? 'بطاقة QR للطاولات والطباعة' : 'Printable Space QR Card'}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 dark:text-white/65">
            {isAr
              ? 'اطبع هذه البطاقة وضعها على الطاولات أو عند الكاشير ليصل العملاء لمساحتك فوراً.'
              : 'Print or download this QR card for tables and counters so guests reach your Space instantly.'}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-3xl border-2 border-amber-400/70 bg-gradient-to-b from-amber-50 via-white to-orange-50 p-5 text-center space-y-3 text-slate-900 shadow-sm">
          <div className="flex flex-col items-center gap-2">
            <div className="h-14 w-14 rounded-2xl border border-amber-300 bg-white overflow-hidden flex items-center justify-center shadow-xs">
              {page.logo_url ? (
                <img src={page.logo_url} alt={page.name} className="h-full w-full object-contain p-1" />
              ) : (
                <Building2 className="w-7 h-7 text-amber-500" />
              )}
            </div>
            <h4 className="font-black text-base text-slate-900">{page.name}</h4>
            <BusinessCategoryChip category={page.category} compact />
          </div>

          <div className="mx-auto w-48 h-48 rounded-2xl bg-white p-2 border border-slate-200 flex items-center justify-center shadow-inner">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR code for ${page.name}`} className="w-full h-full object-contain" />
            ) : (
              <div className="text-xs text-slate-400">{isAr ? 'جارٍ التوليد...' : 'Generating...'}</div>
            )}
          </div>

          <p className="text-xs font-extrabold text-amber-900">
            {isAr ? 'امسح الكود لفتح مساحتك على فامو' : 'Scan to open on Famo • Your Space'}
          </p>
          <div className="text-[10px] text-slate-500 truncate font-mono" dir="ltr">
            {spaceUrl}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <Button
            type="button"
            disabled={!qrDataUrl}
            onClick={handleDownload}
            className="flex-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
          >
            <Download className="w-4 h-4 me-1.5" />
            {isAr ? 'تحميل PNG' : 'Download PNG'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => window.print()}
            className="flex-1 border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white text-xs"
          >
            <Printer className="w-4 h-4 me-1.5" />
            {isAr ? 'طباعة' : 'Print'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
