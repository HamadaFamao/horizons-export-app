import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Printer, QrCode, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { BusinessCategoryChip } from '@/components/business/BusinessBadges';
import { DEFAULT_BUSINESS_LOGO_URL } from '@/lib/avatarPolicy';

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function loadImage(src, useCors = true) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function renderFullQrCardBlob({ page, qrDataUrl, spaceUrl, isAr }) {
  const width = 1080;
  const height = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unavailable');

  // Outer warm background
  const outerGrad = ctx.createLinearGradient(0, 0, 0, height);
  outerGrad.addColorStop(0, '#fffbeb');
  outerGrad.addColorStop(0.5, '#ffffff');
  outerGrad.addColorStop(1, '#fff7ed');
  ctx.fillStyle = outerGrad;
  ctx.fillRect(0, 0, width, height);

  // Outer rounded card border
  drawRoundedRect(ctx, 44, 44, width - 88, height - 88, 64);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  const cardGrad = ctx.createLinearGradient(0, 44, 0, height - 44);
  cardGrad.addColorStop(0, '#fffbeb');
  cardGrad.addColorStop(0.5, '#ffffff');
  cardGrad.addColorStop(1, '#ffedd5');
  ctx.fillStyle = cardGrad;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
  ctx.stroke();

  // Top brand pill
  drawRoundedRect(ctx, width / 2 - 190, 96, 380, 62, 31);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 28px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FAMO • YOUR SPACE', width / 2, 128);

  // Logo frame
  const logoSize = 200;
  const logoX = (width - logoSize) / 2;
  const logoY = 196;
  ctx.save();
  drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 42);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#fcd34d';
  ctx.stroke();
  ctx.clip();

  const logoSrc = page.logo_url || DEFAULT_BUSINESS_LOGO_URL;
  try {
    const logoImg = await loadImage(logoSrc, true);
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
  } catch {
    try {
      const fallbackImg = await loadImage(DEFAULT_BUSINESS_LOGO_URL, false);
      ctx.drawImage(fallbackImg, logoX, logoY, logoSize, logoSize);
    } catch {
      ctx.fillStyle = '#f59e0b';
      ctx.font = '800 72px system-ui, sans-serif';
      ctx.fillText((page.name || 'F').slice(0, 1).toUpperCase(), width / 2, logoY + logoSize / 2 + 4);
    }
  }
  ctx.restore();

  // Business name
  ctx.fillStyle = '#0f172a';
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.font = '900 56px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const rawName = String(page.name || '').trim();
  const displayName = rawName.length > 28 ? `${rawName.slice(0, 27)}…` : rawName;
  ctx.fillText(displayName, width / 2, 466);

  // Category pill
  const catText = String(page.category || 'business').replace(/_/g, ' ').toUpperCase();
  ctx.font = '700 26px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const catWidth = Math.min(720, Math.max(240, ctx.measureText(catText).width + 64));
  drawRoundedRect(ctx, (width - catWidth) / 2, 514, catWidth, 54, 27);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#92400e';
  ctx.fillText(catText, width / 2, 542);

  // QR container
  const qrBoxSize = 540;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = 612;
  ctx.save();
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 42);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();
  ctx.restore();

  const qrImg = await loadImage(qrDataUrl, false);
  ctx.drawImage(qrImg, qrBoxX + 34, qrBoxY + 34, qrBoxSize - 68, qrBoxSize - 68);

  // Scan prompt
  ctx.fillStyle = '#78350f';
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.font = '800 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    isAr ? 'امسح الكود لفتح مساحتك على فامو' : 'Scan to open this Space on Famo',
    width / 2,
    1220
  );

  // URL pill
  ctx.direction = 'ltr';
  ctx.font = '600 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const shortUrl = spaceUrl.length > 52 ? `${spaceUrl.slice(0, 51)}…` : spaceUrl;
  const urlW = Math.min(width - 140, Math.max(460, ctx.measureText(shortUrl).width + 64));
  drawRoundedRect(ctx, (width - urlW) / 2, 1272, urlW, 58, 29);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#334155';
  ctx.fillText(shortUrl, width / 2, 1302);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('png_export_failed'));
      },
      'image/png',
      1.0
    );
  });
}

export default function SpaceQrCardModal({ open, onOpenChange, page, isAr = false }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [exporting, setExporting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const spaceUrl = page ? `https://getfamo.com/business/${page.slug || page.id}` : '';
  const logoSrc = page?.logo_url || DEFAULT_BUSINESS_LOGO_URL;

  useEffect(() => {
    if (!open || !spaceUrl) return undefined;
    let active = true;
    QRCode.toDataURL(spaceUrl, {
      width: 640,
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

  const handleDownload = async () => {
    if (!qrDataUrl || exporting) return;
    setExporting(true);
    try {
      const blob = await renderFullQrCardBlob({ page, qrDataUrl, spaceUrl, isAr });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${page.slug || 'famo-space'}-qr-card.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast({
        title: isAr ? 'تم تحميل بطاقة QR كاملة' : 'Full QR card downloaded',
      });
    } catch (err) {
      console.error('[SpaceQrCardModal] export failed:', err);
      toast({
        title: isAr ? 'تعذر تصدير البطاقة كاملة' : 'Could not export full card',
        description: isAr ? 'حاول مرة أخرى.' : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(spaceUrl);
      toast({
        title: isAr ? 'تم نسخ رابط الصفحة' : 'Space link copied',
      });
    } catch {
      toast({
        title: isAr ? 'تعذر نسخ الرابط' : 'Could not copy link',
        variant: 'destructive',
      });
    }
  };

  const handleShare = async () => {
    if (!qrDataUrl || sharing) return;
    setSharing(true);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        let shared = false;
        try {
          const blob = await renderFullQrCardBlob({ page, qrDataUrl, spaceUrl, isAr });
          const file = new File([blob], `${page.slug || 'famo-space'}-qr-card.png`, {
            type: 'image/png',
          });
          if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: page.name,
              text: isAr ? `امسح كود QR لفتح صفحة ${page.name} على فامو` : `Scan QR to open ${page.name} on Famo`,
              url: spaceUrl,
              files: [file],
            });
            shared = true;
          }
        } catch (fileShareErr) {
          if (fileShareErr?.name === 'AbortError') return;
        }
        if (!shared) {
          await navigator.share({
            title: page.name,
            text: isAr ? `تصفح صفحة ${page.name} على فامو` : `Check out ${page.name} on Famo`,
            url: spaceUrl,
          });
        }
      } else {
        await handleCopyLink();
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        await handleCopyLink();
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-[92vw] max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl bg-white border border-slate-200 text-slate-900 p-4 sm:p-5 dark:bg-[#0f111a] dark:border-white/15 dark:text-white"
      >
        <DialogHeader className="rtl:ps-8 ltr:pe-8 space-y-1">
          <DialogTitle className="flex items-center gap-2 text-sm sm:text-base font-bold">
            <QrCode className="w-5 h-5 text-amber-500 shrink-0" />
            <span>{isAr ? 'بطاقة QR للمشاركة والطباعة' : 'Space QR Card'}</span>
          </DialogTitle>
          <DialogDescription className="text-[11px] sm:text-xs text-slate-500 dark:text-white/65 leading-relaxed">
            {isAr
              ? 'حمّل البطاقة كاملة شامل الشعار والرابط أو شاركها مباشرة مع الآخرين.'
              : 'Download the full branded card with logo and link, print it, or share it directly.'}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-3xl border-2 border-amber-400/70 bg-gradient-to-b from-amber-50 via-white to-orange-50 p-4 sm:p-5 text-center space-y-2.5 sm:space-y-3 text-slate-900 shadow-sm">
          <div className="inline-flex items-center rounded-full bg-amber-500 px-3 py-0.5 text-[10px] font-black tracking-wide text-slate-950">
            FAMO • YOUR SPACE
          </div>

          <div className="flex flex-col items-center gap-1.5 sm:gap-2">
            <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl border border-amber-300 bg-white overflow-hidden flex items-center justify-center shadow-xs">
              <img
                src={logoSrc}
                alt={page.name}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = DEFAULT_BUSINESS_LOGO_URL;
                }}
                className="h-full w-full object-cover"
              />
            </div>
            <h4 className="font-black text-sm sm:text-base text-slate-900 max-w-full truncate px-2">
              {page.name}
            </h4>
            <BusinessCategoryChip category={page.category} compact />
          </div>

          <div className="mx-auto w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-white p-2 border border-slate-200 flex items-center justify-center shadow-inner">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR code for ${page.name}`} className="w-full h-full object-contain" />
            ) : (
              <div className="text-xs text-slate-400">{isAr ? 'جارٍ التوليد...' : 'Generating...'}</div>
            )}
          </div>

          <p className="text-[11px] sm:text-xs font-extrabold text-amber-900">
            {isAr ? 'امسح الكود لفتح مساحتك على فامو' : 'Scan to open on Famo • Your Space'}
          </p>
          <div className="text-[10px] text-slate-600 truncate font-mono bg-slate-50 border border-slate-200 rounded-full px-3 py-1" dir="ltr">
            {spaceUrl}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button
            type="button"
            disabled={!qrDataUrl || exporting}
            onClick={handleDownload}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
          >
            <Download className="w-3.5 h-3.5 me-1.5" />
            {exporting ? (isAr ? 'جارٍ التجهيز...' : 'Exporting...') : isAr ? 'تحميل الكارت PNG' : 'Download Card'}
          </Button>
          <Button
            type="button"
            disabled={!qrDataUrl || sharing}
            onClick={handleShare}
            variant="outline"
            className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-bold text-xs dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
          >
            <Share2 className="w-3.5 h-3.5 me-1.5" />
            {isAr ? 'مشاركة الكارت' : 'Share Card'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleCopyLink}
            className="border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white text-xs"
          >
            <Copy className="w-3.5 h-3.5 me-1.5" />
            {isAr ? 'نسخ الرابط' : 'Copy Link'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => window.print()}
            className="border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white text-xs"
          >
            <Printer className="w-3.5 h-3.5 me-1.5" />
            {isAr ? 'طباعة' : 'Print'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
