import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CalendarDays, ExternalLink, Globe, Share2, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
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
  if (!event) return null;

  const countdown = formatEventCountdown(event.starts_at, nowMs, isAr, event.status);
  const dest = resolveEventDestination(event);
  const creatorName = event?.creator?.name || (isAr ? 'مبدع فامو' : 'FAMO Creator');
  const whenFull = new Date(event.starts_at).toLocaleString(locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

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
        className="max-w-lg max-h-[92dvh] overflow-y-auto p-0 gap-0 overflow-hidden dark:bg-slate-900 dark:border-slate-800"
      >
        <EventArtworkSurface
          event={event}
          variant={event.display_format === 'hero_banner' ? 'hero' : 'card'}
          isAr={isAr}
          nowMs={nowMs}
          className="!rounded-none !aspect-[16/10]"
        />

        <div className="space-y-4 p-4 sm:p-5">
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

          {/* Creator Row */}
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              if (event.creator_user_id) navigate(`/user/${event.creator_user_id}`);
            }}
            className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-start hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/80"
          >
            <Avatar className="h-10 w-10 ring-2 ring-amber-400/40">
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

          {/* Details */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/70">
              <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 mb-0.5">
                <CalendarDays className="w-3.5 h-3.5 text-amber-500" />
                <span>{isAr ? 'الموعد' : 'Schedule'}</span>
              </div>
              <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                {whenFull}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/70">
              <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 mb-0.5">
                <Users className="w-3.5 h-3.5 text-emerald-500" />
                <span>{isAr ? 'المهتمون' : 'Interested'}</span>
              </div>
              <div className="font-bold text-slate-900 dark:text-white">
                {Number(event.reminder_count || 0)} {isAr ? 'شخص' : 'people'}
              </div>
            </div>
          </div>

          {event.event_language && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Globe className="w-3 h-3" />
              <span className="uppercase">{event.event_language}</span>
              {event.region_country && <span>· {event.region_country}</span>}
            </div>
          )}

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
                    className="rounded-xl border border-slate-200 p-2 text-xs dark:border-slate-800"
                  >
                    <div className="font-bold truncate">{card.title || `#${i + 1}`}</div>
                    {card.subtitle && (
                      <div className="text-[11px] text-slate-500 truncate">{card.subtitle}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button
              type="button"
              disabled={busyRemindId === event.id}
              onClick={() => onToggleRemind?.(event)}
              className={`flex-1 rounded-full font-bold gap-1.5 ${
                event.is_reminded
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950'
              }`}
            >
              {event.is_reminded ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              <span>
                {event.is_reminded
                  ? isAr
                    ? 'تم التذكير'
                    : 'Reminded'
                  : isAr
                    ? 'ذكّرني عند البدء'
                    : 'Remind Me'}
              </span>
            </Button>

            <Button
              type="button"
              onClick={handleOpenDestination}
              className={`rounded-full font-bold gap-1.5 ${
                countdown.isLive
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
              }`}
            >
              <ExternalLink className="w-4 h-4" />
              <span>
                {countdown.isLive
                  ? isAr
                    ? 'انضم الآن'
                    : 'Join Now'
                  : isAr
                    ? 'فتح الوجهة'
                    : 'Open Target'}
              </span>
            </Button>

            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => onShare?.(event)}
              aria-label={isAr ? 'مشاركة' : 'Share'}
              className="rounded-full"
            >
              <Share2 className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
