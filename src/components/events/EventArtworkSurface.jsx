import React from 'react';
import { Clock, Film, Mic, Radio, Sparkles } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  formatEventCountdown,
  getEventCategoryMeta,
  getEventTemplateMeta,
} from '@/lib/creatorEventsTemplates';

function CategoryIcon({ category, className = 'w-3.5 h-3.5' }) {
  if (category === 'live_stream') return <Radio className={className} aria-hidden="true" />;
  if (category === 'video_episode') return <Film className={className} aria-hidden="true" />;
  return <Mic className={className} aria-hidden="true" />;
}

/**
 * Pure pixel-consistent visual renderer shared across:
 * - Public /events page (Hero banner, Card strip items, Event cards)
 * - Creation Studio live preview
 * - HQ Admin & Regional Division review cards
 *
 * Keeps paid and complimentary events visually identical in every placement.
 */
export default function EventArtworkSurface({
  event,
  variant = 'card', // 'hero' | 'strip' | 'card'
  isAr = false,
  nowMs = Date.now(),
  className = '',
}) {
  const cat = getEventCategoryMeta(event?.event_category);
  const tpl = getEventTemplateMeta(event?.template_id);
  const isCustomUpload = event?.design_mode === 'custom_upload' && Boolean(event?.cover_image_url);
  const showOverlay = event?.show_text_overlay !== false;
  const countdown = formatEventCountdown(event?.starts_at, nowMs, isAr, event?.status);
  const isHero = variant === 'hero';
  const isStrip = variant === 'strip';

  const creatorName = event?.creator?.name || (isAr ? 'مبدع فامو' : 'FAMO Creator');
  const creatorAvatar = event?.creator?.avatar_url || '/default-avatar.svg';

  return (
    <div
      className={`relative overflow-hidden select-none ${
        isHero
          ? 'aspect-[16/10] sm:aspect-[16/7] rounded-2xl sm:rounded-3xl'
          : isStrip
            ? 'aspect-[4/5] rounded-2xl'
            : 'aspect-[4/5] rounded-2xl'
      } ${!isCustomUpload ? tpl.bgClass : 'bg-slate-900'} ${className}`}
    >
      {/* Artwork / Template Background */}
      {isCustomUpload ? (
        <img
          src={event.cover_image_url}
          alt={event.title || ''}
          className="absolute inset-0 h-full w-full object-cover"
          loading={isHero ? 'eager' : 'lazy'}
          decoding="async"
        />
      ) : (
        <>
          <div className="pointer-events-none absolute inset-0" style={tpl.patternStyle} />
          <div
            className={`pointer-events-none absolute -top-12 -end-12 h-44 w-44 rounded-full blur-3xl ${tpl.orbOne}`}
          />
          <div
            className={`pointer-events-none absolute -bottom-14 -start-10 h-44 w-44 rounded-full blur-3xl ${tpl.orbTwo}`}
          />
          {event?.cover_image_url && (
            <img
              src={event.cover_image_url}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-35 mix-blend-luminosity"
              loading={isHero ? 'eager' : 'lazy'}
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/15" />
        </>
      )}

      {/* Subtle readability scrim when custom artwork enables text overlay */}
      {isCustomUpload && showOverlay && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/25" />
      )}
      {isCustomUpload && !showOverlay && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent" />
      )}

      {/* Top status bar: Category + Live / Countdown */}
      <div className="relative z-10 flex items-center justify-between gap-2 p-2.5 sm:p-4">
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] sm:text-xs font-semibold backdrop-blur-md shadow-sm ${cat.badgeClass}`}
        >
          <CategoryIcon category={event?.event_category} className="w-3 h-3" />
          <span>{isAr ? cat.labelAr : cat.labelEn}</span>
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] sm:text-xs font-bold backdrop-blur-md shadow-sm ${
            countdown.isLive
              ? 'bg-rose-600 text-white ring-2 ring-rose-300/60'
              : 'bg-black/55 text-white border border-white/20'
          }`}
        >
          {countdown.isLive ? (
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
          ) : (
            <Clock className="w-3 h-3 opacity-85" aria-hidden="true" />
          )}
          <span>{countdown.label}</span>
        </span>
      </div>

      {/* Main content overlay (skipped when custom artwork disables overlay) */}
      {showOverlay && (
        <div
          className={`absolute inset-x-0 bottom-0 z-10 flex flex-col justify-end ${
            isHero ? 'p-4 sm:p-7 max-w-2xl' : 'p-3'
          }`}
        >
          {!isCustomUpload && isHero && (
            <span
              className={`mb-2 inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-md ${tpl.chipBg}`}
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>{isAr ? tpl.labelAr : tpl.labelEn}</span>
            </span>
          )}

          {/* Optional Guest Portrait Badge */}
          {event?.guest_name && (
            <div className="mb-1.5 inline-flex w-fit items-center gap-1.5 rounded-full bg-black/50 border border-white/20 px-2 py-0.5 text-[10px] text-white backdrop-blur-md">
              {event.guest_avatar_url && (
                <img
                  src={event.guest_avatar_url}
                  alt=""
                  className="h-4 w-4 rounded-full object-cover ring-1 ring-white/50"
                />
              )}
              <span className="truncate max-w-[140px]">
                {isAr ? `مع ${event.guest_name}` : `Featuring ${event.guest_name}`}
              </span>
            </div>
          )}

          <h3
            className={`font-extrabold leading-tight tracking-tight drop-shadow ${tpl.titleText} ${
              isHero
                ? 'text-xl sm:text-3xl lg:text-4xl line-clamp-2'
                : 'text-sm sm:text-base line-clamp-2'
            }`}
          >
            {event?.title || (isAr ? 'عنوان الفعالية' : 'Event Title')}
          </h3>

          {(event?.subtitle || isHero) && event?.subtitle && (
            <p
              className={`mt-1 drop-shadow-sm ${tpl.subtitleText} ${
                isHero ? 'text-xs sm:text-sm line-clamp-2' : 'text-[11px] line-clamp-1'
              }`}
            >
              {event.subtitle}
            </p>
          )}

          {/* Creator mini pill inside template hero */}
          {isHero && (
            <div className="mt-3 flex items-center gap-2">
              <Avatar className="h-7 w-7 ring-2 ring-white/60">
                <AvatarImage src={creatorAvatar} alt={creatorName} />
                <AvatarFallback className="text-[10px] bg-slate-800 text-white">
                  {creatorName.slice(0, 1)}
                </AvatarFallback>
              </Avatar>
              <span className="text-xs font-semibold text-white/95 drop-shadow">
                {creatorName}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
