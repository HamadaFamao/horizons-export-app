import React from 'react';
import { Bell, BellRing, CalendarDays, Share2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import EventArtworkSurface from './EventArtworkSurface';

export default function EventCard({
  event,
  isAr = false,
  locale = 'en',
  nowMs = Date.now(),
  busyRemindId = null,
  onToggleRemind,
  onOpenDetail,
  onShare,
}) {
  const creatorName = event?.creator?.name || (isAr ? 'مبدع فامو' : 'FAMO Creator');
  const whenShort = new Date(event?.starts_at || Date.now()).toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => onOpenDetail?.(event)}
        className="text-start focus:outline-none"
      >
        <EventArtworkSurface
          event={event}
          variant="card"
          isAr={isAr}
          nowMs={nowMs}
          className="!rounded-b-none"
        />
      </button>

      <div className="flex flex-1 flex-col gap-2 p-2.5 sm:p-3">
        <div className="flex items-center gap-2 min-w-0">
          <Avatar className="h-6 w-6 shrink-0 ring-1 ring-slate-200 dark:ring-slate-700">
            <AvatarImage src={event?.creator?.avatar_url || '/default-avatar.svg'} alt={creatorName} />
            <AvatarFallback className="text-[10px]">{creatorName.slice(0, 1)}</AvatarFallback>
          </Avatar>
          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
            {creatorName}
          </span>
          {event?.creator?.verified && <VerifiedCheckBadge size={12} />}
        </div>

        <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <CalendarDays className="w-3 h-3 text-amber-500 shrink-0" />
          <span className="truncate">{whenShort}</span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-1.5 pt-1">
          <button
            type="button"
            disabled={busyRemindId === event.id}
            onClick={() => onToggleRemind?.(event)}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-full py-1.5 px-2 text-[11px] font-bold transition-colors ${
              event.is_reminded
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200'
            }`}
          >
            {event.is_reminded ? <BellRing className="w-3 h-3" /> : <Bell className="w-3 h-3" />}
            <span>
              {event.is_reminded
                ? isAr
                  ? 'تم التذكير'
                  : 'Reminded'
                : isAr
                  ? 'ذكّرني'
                  : 'Remind'}
            </span>
            <span className="opacity-75" dir="ltr">({Number(event.reminder_count || 0)})</span>
          </button>

          <button
            type="button"
            onClick={() => onShare?.(event)}
            aria-label={isAr ? 'مشاركة' : 'Share'}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
