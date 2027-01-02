import React from 'react';
import { Bell, BellRing, Clock, Film, Layers, Mic, Radio, Share2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { formatEventCountdown, getEventCategoryMeta } from '@/lib/creatorEventsTemplates';
import EventArtworkSurface from './EventArtworkSurface';

function CategoryIcon({ category, className = 'w-3 h-3 shrink-0' }) {
  if (category === 'live_stream') return <Radio className={className} aria-hidden="true" />;
  if (category === 'video_episode') return <Film className={className} aria-hidden="true" />;
  return <Mic className={className} aria-hidden="true" />;
}

/**
 * Cohesive multi-card showcase shelf:
 * - Outer glowing category-tinted frame uniting all cards as ONE campaign
 * - Single shared Category & Live/Countdown pill in header (not repeated on every card)
 * - Tightly connected card track (`gap-1.5`) inside a sleek inner tray
 */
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
  const cat = getEventCategoryMeta(event?.event_category);
  const countdown = formatEventCountdown(event?.starts_at, nowMs, isAr, event?.status);

  return (
    <section
      className={`rounded-3xl p-[1.5px] bg-gradient-to-br ${cat.glow} shadow-lg`}
      aria-label={event.title}
    >
      <div className="rounded-[calc(1.5rem-1.5px)] bg-white/95 p-3 sm:p-4 dark:bg-slate-900/95">
        {/* Shared Header for the entire connected showcase */}
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar className="h-9 w-9 ring-2 shadow-sm shrink-0" style={{ '--tw-ring-color': cat.ambientHex }}>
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
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold whitespace-nowrap ${cat.badgeClass}`}>
                  <CategoryIcon category={event.event_category} className="w-2.5 h-2.5" />
                  <span>{isAr ? cat.labelAr : cat.labelEn}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold whitespace-nowrap ${
                    countdown.isLive
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Clock className="w-2.5 h-2.5" />
                  <span>{countdown.label}</span>
                </span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 dark:text-indigo-300">
                  <Layers className="w-3 h-3" />
                  <span>{cards.length} {isAr ? 'فقرات' : 'parts'}</span>
                </span>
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
              className={`h-7 rounded-full px-2.5 text-[11px] font-bold gap-1 ${
                event.is_reminded
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            >
              {event.is_reminded ? <BellRing className="w-3 h-3" /> : <Bell className="w-3 h-3" />}
              <span>{event.is_reminded ? (isAr ? 'تم' : 'Saved') : isAr ? 'ذكّرني' : 'Remind'}</span>
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => onShare?.(event)}
              className="h-7 w-7 rounded-full"
              aria-label={isAr ? 'مشاركة' : 'Share'}
            >
              <Share2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Connected Inner Ribbon Tray (tight gap-1.5 locks cards together visually) */}
        <div className="rounded-2xl bg-slate-100/90 p-1.5 ring-1 ring-slate-200/80 dark:bg-slate-950/80 dark:ring-white/10">
          <div className="flex gap-1.5 overflow-x-auto snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
              const numLabel = String(idx + 1).padStart(2, '0');
              return (
                <button
                  key={card.id || `${event.id}-${idx}`}
                  type="button"
                  onClick={() => onOpenDetail?.(event)}
                  className="group relative w-[142px] sm:w-[172px] shrink-0 snap-start overflow-hidden rounded-xl text-start focus:outline-none ring-1 ring-black/10 dark:ring-white/10"
                >
                  <EventArtworkSurface
                    event={itemEvent}
                    variant="strip"
                    isAr={isAr}
                    nowMs={nowMs}
                    hideTopPills={true}
                    className="!rounded-xl transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  {/* Sleek integrated chapter badge */}
                  <span className="absolute top-1.5 start-1.5 z-20 inline-flex items-center gap-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur-md border border-white/15">
                    <span className="font-mono text-amber-300">{numLabel}</span>
                    {card.badge && <span className="truncate max-w-[78px]">{card.badge}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
