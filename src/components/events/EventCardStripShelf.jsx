import React from 'react';
import { Bell, BellRing, Layers, Share2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import EventArtworkSurface from './EventArtworkSurface';

export default function EventCardStripShelf({
  event,
  isAr = false,
  nowMs = Date.now(),
  busyRemindId = null,
  onToggleRemind,
  onOpenDetail,
  onShare,
}) {
  const cards = Array.isArray(event?.strip_cards) ? event.strip_cards : [];
  if (cards.length === 0) return null;

  const creatorName = event?.creator?.name || (isAr ? 'مبدع فامو' : 'FAMO Creator');

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white/90 p-3.5 sm:p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar className="h-9 w-9 ring-2 ring-amber-400/40 shrink-0">
            <AvatarImage src={event?.creator?.avatar_url || '/default-avatar.svg'} alt={creatorName} />
            <AvatarFallback className="text-xs">{creatorName.slice(0, 1)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                {event.title}
              </h3>
              {event?.creator?.verified && <VerifiedCheckBadge size={13} />}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-300">
                <Layers className="w-3 h-3" />
                {cards.length} {isAr ? 'عروض' : 'items'}
              </span>
              <span className="truncate">{creatorName}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            size="sm"
            variant={event.is_reminded ? 'default' : 'outline'}
            disabled={busyRemindId === event.id}
            onClick={() => onToggleRemind?.(event)}
            className={`h-8 rounded-full text-xs font-bold gap-1 ${
              event.is_reminded
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            {event.is_reminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
            <span>{event.is_reminded ? (isAr ? 'تم' : 'Saved') : isAr ? 'ذكّرني' : 'Remind'}</span>
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => onShare?.(event)}
            className="h-8 w-8 rounded-full"
            aria-label={isAr ? 'مشاركة' : 'Share'}
          >
            <Share2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {cards.map((card, idx) => {
          const itemEvent = {
            ...event,
            title: card.title || event.title,
            subtitle: card.subtitle || '',
            cover_image_url: card.image_url || event.cover_image_url,
            design_mode: card.image_url ? 'custom_upload' : event.design_mode,
            show_text_overlay: card.image_url ? card.show_text_overlay !== false : true,
            starts_at: card.starts_at || event.starts_at,
          };
          return (
            <button
              key={card.id || `${event.id}-${idx}`}
              type="button"
              onClick={() => onOpenDetail?.(event)}
              className="group w-[160px] sm:w-[195px] shrink-0 snap-start text-start focus:outline-none"
            >
              <EventArtworkSurface
                event={itemEvent}
                variant="strip"
                isAr={isAr}
                nowMs={nowMs}
                className="transition-transform duration-200 group-hover:scale-[1.02] ring-1 ring-black/10 dark:ring-white/10 shadow-md"
              />
              {card.badge && (
                <span className="mt-1.5 inline-block truncate max-w-full rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {card.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
