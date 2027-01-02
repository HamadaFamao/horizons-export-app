import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CalendarDays, Clock, ExternalLink, Globe, Share2, Users, X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import useModalBackClose from '@/hooks/useModalBackClose';
import EventArtworkSurface from './EventArtworkSurface';
import {
  formatEventCountdown,
  resolveEventDestination,
} from '@/lib/creatorEventsTemplates';

export default function EventDetailModal({
  event,
  open,
  onOpenChange,
  isAr = false,
  locale = 'en',
  nowMs = Date.now(),
  busyRemindId = null,
  onToggleRemind,
  onShare,
}) {
  const navigate = useNavigate();

  useModalBackClose(open, () => onOpenChange(false), 'event-detail');

  if (!event) return null;

  const countdown = formatEventCountdown(event.starts_at, nowMs, isAr, event.status);
  const dest = resolveEventDestination(event);
  const creatorName = event?.creator?.name || (isAr ? 'مبدع فامو' : 'FAMO Creator');
  const startLabel = new Date(event.starts_at).toLocaleString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const endLabel = event.ends_at
    ? new Date(event.ends_at).toLocaleString(locale, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const handleOpenDestination = () => {
    if (dest.external) {
      window.open(dest.href, '_blank', 'noopener,noreferrer');
      return;
    }
    onOpenChange(false);
    navigate(dest.href);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-[95vw] max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-2xl p-0 gap-0 border border-slate-200 dark:border-slate-800 dark:bg-slate-900 [&>button:last-child]:hidden"
      >
        {/* Prominent High-Contrast Close Button */}
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          className="absolute top-2.5 end-2.5 z-40 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-black/75 text-white shadow-lg backdrop-blur-md transition-transform hover:scale-105 hover:bg-black"
        >
          <X className="h-4 w-4" />
        </button>

        <EventArtworkSurface
          event={event}
          variant={event.display_format === 'hero_banner' ? 'hero' : 'card'}
          isAr={isAr}
          nowMs={nowMs}
          reserveCloseSpace={true}
          className={
            event.display_format === 'hero_banner'
              ? '!rounded-none !aspect-[702/220] min-h-[140px]'
              : '!rounded-none !aspect-[16/10]'
          }
        />

        <div className="space-y-3.5 p-4 sm:p-5">
          <DialogHeader className="text-start space-y-1">
            <DialogTitle className="text-lg sm:text-xl font-extrabold leading-snug">
              {event.title}
            </DialogTitle>
            {event.subtitle && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {event.subtitle}
              </p>
            )}
          </DialogHeader>

          {/* Host Row */}
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              if (event.creator_user_id) navigate(`/user/${event.creator_user_id}`);
            }}
            className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-start transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/80"
          >
            <Avatar className="h-10 w-10 ring-2 ring-amber-400/40 shrink-0">
              <AvatarImage src={event?.creator?.avatar_url || '/default-avatar.svg'} alt={creatorName} />
              <AvatarFallback>{creatorName.slice(0, 1)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold">{creatorName}</span>
                {event?.creator?.verified && <VerifiedCheckBadge size={14} />}
              </div>
              {event?.creator?.profile_id && (
                <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                  #{event.creator.profile_id}
                </div>
              )}
            </div>
          </button>

          {/* Balanced Info Grid */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/70">
              <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 mb-0.5">
                <CalendarDays className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>{isAr ? 'البداية' : 'Starts'}</span>
              </div>
              <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                {startLabel}
              </div>
            </div>

            {endLabel ? (
              <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/70">
                <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 mb-0.5">
                  <Clock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>{isAr ? 'النهاية' : 'Ends'}</span>
                </div>
                <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                  {endLabel}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/70">
                <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 mb-0.5">
                  <Users className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>{isAr ? 'المهتمون' : 'Interested'}</span>
                </div>
                <div className="font-bold text-slate-900 dark:text-white">
                  {Number(event.reminder_count || 0)} {isAr ? 'شخص' : 'people'}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {endLabel && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                <Users className="w-3 h-3" />
                {Number(event.reminder_count || 0)} {isAr ? 'مهتم' : 'interested'}
              </span>
            )}
            {event.event_language && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Globe className="w-3 h-3" />
                <span className="uppercase">{event.event_language}</span>
                {event.region_country && <span>· {event.region_country}</span>}
              </span>
            )}
          </div>

          {event.description && (
            <p className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {event.description}
            </p>
          )}

          {Array.isArray(event.strip_cards) && event.strip_cards.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {isAr ? 'فقرات / حلقات العرض' : 'Included Highlights'}
              </h4>
              <div className="grid grid-cols-2 gap-2">
                {event.strip_cards.map((card, i) => (
                  <div
                    key={card.id || i}
                    className="rounded-xl border border-slate-200 p-2 text-xs dark:border-slate-800 overflow-hidden"
                  >
                    {card.image_url && (
                      <img
                        src={card.image_url}
                        alt={card.title || ''}
                        className="mb-1.5 h-20 w-full rounded-lg object-cover"
                      />
                    )}
                    <div className="font-bold truncate">{card.title || `#${i + 1}`}</div>
                    {card.subtitle && (
                      <div className="text-[11px] text-slate-500 truncate">{card.subtitle}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Balanced Action Bar */}
          <div className="grid grid-cols-12 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              disabled={busyRemindId === event.id}
              onClick={() => onToggleRemind?.(event)}
              className={`col-span-6 rounded-full font-bold gap-1.5 text-xs ${
                event.is_reminded
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950'
              }`}
            >
              {event.is_reminded ? <BellRing className="w-4 h-4 shrink-0" /> : <Bell className="w-4 h-4 shrink-0" />}
              <span className="truncate">
                {event.is_reminded
                  ? isAr
                    ? 'تم التذكير'
                    : 'Reminded'
                  : isAr
                    ? 'ذكّرني'
                    : 'Remind Me'}
              </span>
            </Button>

            <Button
              type="button"
              onClick={handleOpenDestination}
              className={`col-span-4 rounded-full font-bold gap-1 text-xs ${
                countdown.isLive
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
              }`}
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {countdown.isLive
                  ? isAr
                    ? 'انضم'
                    : 'Join'
                  : isAr
                    ? 'فتح'
                    : 'Open'}
              </span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => onShare?.(event)}
              aria-label={isAr ? 'مشاركة' : 'Share'}
              className="col-span-2 rounded-full p-0"
            >
              <Share2 className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
