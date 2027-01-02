import React, { useState } from 'react';
import { ExternalLink, Eye, Image as ImageIcon, Layers, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import EventArtworkSurface from './EventArtworkSurface';

/**
 * Shared full-inspection gallery for HQ Admin & Regional Division reviewers:
 * Shows the main rendered preview + ALL uploaded images (cover, guest, and
 * every strip card with title/badge/end time) + full-size lightbox inspection.
 */
export default function EventReviewAssetsGallery({ event, isAr = false, locale = 'en' }) {
  const [lightbox, setLightbox] = useState(null); // { url, label }

  const stripCards = Array.isArray(event?.strip_cards) ? event.strip_cards : [];
  const uploadedAssets = [];

  if (event?.cover_image_url) {
    uploadedAssets.push({
      key: 'cover',
      url: event.cover_image_url,
      label: isAr ? 'صورة الغلاف المرفوعة' : 'Uploaded Cover Artwork',
    });
  }
  if (event?.guest_avatar_url) {
    uploadedAssets.push({
      key: 'guest',
      url: event.guest_avatar_url,
      label: event.guest_name
        ? (isAr ? `الضيف: ${event.guest_name}` : `Guest: ${event.guest_name}`)
        : (isAr ? 'صورة الضيف' : 'Guest Photo'),
    });
  }

  return (
    <div className="space-y-2.5">
      {/* Main Rendered Preview */}
      <EventArtworkSurface
        event={event}
        variant={event.display_format === 'hero_banner' ? 'hero' : 'card'}
        isAr={isAr}
        className={
          event.display_format === 'hero_banner'
            ? '!aspect-[702/220] min-h-[120px]'
            : '!aspect-[4/5] max-h-[260px] w-full'
        }
      />

      {/* Uploaded Cover & Guest Assets */}
      {uploadedAssets.length > 0 && (
        <div className="space-y-1">
          <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
            <ImageIcon className="w-3 h-3" />
            <span>{isAr ? `الصور المرفوعة (${uploadedAssets.length})` : `Uploaded Media (${uploadedAssets.length})`}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {uploadedAssets.map((asset) => (
              <button
                key={asset.key}
                type="button"
                onClick={() => setLightbox(asset)}
                className="group relative flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1 pe-2 text-[10px] font-semibold hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-800"
              >
                <img
                  src={asset.url}
                  alt={asset.label}
                  className="h-9 w-9 rounded object-cover"
                />
                <span className="truncate max-w-[100px]">{asset.label}</span>
                <Eye className="w-3 h-3 text-slate-400 group-hover:text-indigo-500" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* All Strip Cards Inspection Tray */}
      {stripCards.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-2 dark:border-indigo-900 dark:bg-indigo-950/30">
          <div className="flex items-center gap-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
            <Layers className="w-3 h-3" />
            <span>
              {isAr
                ? `جميع كروت الشريط للمراجعة (${stripCards.length})`
                : `All Strip Cards to Review (${stripCards.length})`}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {stripCards.map((card, idx) => (
              <div
                key={card.id || idx}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white text-[10px] dark:border-slate-700 dark:bg-slate-900"
              >
                {card.image_url ? (
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox({
                        url: card.image_url,
                        label: `${idx + 1}. ${card.title || event.title}`,
                      })
                    }
                    className="relative block w-full group"
                  >
                    <img
                      src={card.image_url}
                      alt={card.title || ''}
                      className="h-20 w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/40 group-hover:opacity-100">
                      <Eye className="w-4 h-4" />
                    </span>
                  </button>
                ) : (
                  <div className="flex h-14 items-center justify-center bg-slate-100 text-slate-400 dark:bg-slate-800">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                )}
                <div className="p-1.5 space-y-0.5">
                  <div className="font-bold truncate">
                    #{idx + 1} {card.title || event.title}
                  </div>
                  {card.badge && (
                    <div className="text-[9px] text-indigo-600 dark:text-indigo-300 truncate">
                      {card.badge}
                    </div>
                  )}
                  {card.ends_at && (
                    <div className="text-[9px] text-slate-500 truncate">
                      {new Date(card.ends_at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Extra Details: Description & Destination */}
      {(event?.description || event?.target_url || event?.target_room_id) && (
        <div className="space-y-1 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          {event.description && <p className="whitespace-pre-wrap leading-relaxed">{event.description}</p>}
          {(event.target_url || event.target_room_id) && (
            <div className="flex items-center gap-1 text-[10px] font-mono text-indigo-600 dark:text-indigo-300 break-all" dir="ltr">
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span>{event.target_url || `room:${event.target_room_id}`}</span>
            </div>
          )}
        </div>
      )}

      {/* Full-Size Image Lightbox */}
      <Dialog open={Boolean(lightbox)} onOpenChange={(o) => !o && setLightbox(null)}>
        <DialogContent
          dir={isAr ? 'rtl' : 'ltr'}
          className="w-[95vw] max-w-2xl p-3 dark:bg-slate-950 dark:border-slate-800 [&>button:last-child]:hidden"
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <DialogHeader className="text-start">
              <DialogTitle className="text-sm font-bold">{lightbox?.label}</DialogTitle>
            </DialogHeader>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {lightbox?.url && (
            <img
              src={lightbox.url}
              alt={lightbox.label || ''}
              className="max-h-[75dvh] w-full rounded-xl object-contain bg-black"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
