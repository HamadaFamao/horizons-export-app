import React from 'react';
import { Clock, Film, Mic, Radio, Sparkles } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  formatEventCountdown,
  getEventCategoryMeta,
  getEventTemplateMeta,
} from '@/lib/creatorEventsTemplates';

function CategoryIcon({ category, className = 'w-3 h-3 shrink-0' }) {
  if (category === 'live_stream') return <Radio className={className} aria-hidden="true" />;
  if (category === 'video_episode') return <Film className={className} aria-hidden="true" />;
  return <Mic className={className} aria-hidden="true" />;
}

/**
 * Pure pixel-consistent visual renderer shared across:
 * - Public /events page (702x220 Hero Wide Banner, Card strip items, Event cards)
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

  const aiCfg = event?.ai_design_config && typeof event.ai_design_config === 'object' ? event.ai_design_config : {};
  const layoutPreset = aiCfg.layout_preset || (event?.guest_name ? 'host_duet' : isHero ? 'spotlight_split' : 'center_premiere');
  const accentHex = /^#[0-9a-fA-F]{6}$/.test(String(aiCfg.accent_color || ''))
    ? aiCfg.accent_color
    : cat.ambientHex;
  const badgeText = String(aiCfg.badge_text || '').trim() || (isAr ? tpl.labelAr : tpl.labelEn);
  const visualStyle = aiCfg.visual_style || 'glow_waves';
  const isCentered = layoutPreset === 'center_premiere' || aiCfg.headline_align === 'center';

  const creatorName = event?.creator?.name || (isAr ? 'مبدع فامو' : 'FAMO Creator');
  const creatorAvatar = event?.creator?.avatar_url || '/default-avatar.svg';
  const hasGuest = Boolean(event?.guest_name || event?.guest_avatar_url);

  return (
    <div
      className={`relative overflow-hidden select-none ${
        isHero
          ? 'aspect-[702/220] min-h-[126px] sm:min-h-[168px] rounded-2xl'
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
          {/* Dynamic AI Accent Lighting Orbs */}
          <div
            className="pointer-events-none absolute -top-10 -end-10 h-44 w-44 rounded-full blur-3xl opacity-55"
            style={{ backgroundColor: accentHex }}
          />
          <div
            className={`pointer-events-none absolute -bottom-14 -start-10 h-44 w-44 rounded-full blur-3xl ${tpl.orbTwo}`}
          />
          {visualStyle === 'spotlight_beams' && (
            <div
              className="pointer-events-none absolute inset-0 opacity-25"
              style={{
                background: `conic-gradient(from 210deg at 20% 0%, transparent 0deg, ${accentHex} 22deg, transparent 48deg, transparent 360deg)`,
              }}
            />
          )}
          {visualStyle === 'cinema_frame' && (
            <div className="pointer-events-none absolute inset-1.5 rounded-xl border border-white/15" />
          )}
          {layoutPreset === 'magazine_ribbon' && (
            <div
              className="pointer-events-none absolute -inset-y-6 end-[22%] w-24 rotate-12 opacity-20"
              style={{ backgroundColor: accentHex }}
            />
          )}
          {event?.cover_image_url && (
            <img
              src={event.cover_image_url}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-30 mix-blend-luminosity"
              loading={isHero ? 'eager' : 'lazy'}
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/15" />
        </>
      )}

      {/* Subtle readability scrim when custom artwork enables text overlay */}
      {isCustomUpload && showOverlay && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/20" />
      )}
      {isCustomUpload && !showOverlay && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/55 to-transparent" />
      )}

      {/* Top status bar: non-wrapping crisp pills */}
      <div className={`relative z-20 flex items-center justify-between gap-1.5 ${isHero ? 'px-3 pt-2 sm:px-5 sm:pt-3' : 'p-2 sm:p-2.5'}`}>
        <span
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 font-semibold backdrop-blur-md shadow-sm ${
            isHero ? 'text-[10px] sm:text-xs' : 'text-[9px] sm:text-[10px]'
          } ${cat.badgeClass}`}
        >
          <CategoryIcon category={event?.event_category} className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
          <span>{isAr ? cat.labelAr : cat.labelEn}</span>
        </span>

        <span
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-bold backdrop-blur-md shadow-sm ${
            isHero ? 'text-[10px] sm:text-xs' : 'text-[9px] sm:text-[10px]'
          } ${
            countdown.isLive
              ? 'bg-rose-600 text-white ring-2 ring-rose-300/60'
              : 'bg-black/60 text-white border border-white/20'
          }`}
        >
          {countdown.isLive ? (
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse shrink-0" />
          ) : (
            <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3 opacity-85 shrink-0" aria-hidden="true" />
          )}
          <span>{countdown.label}</span>
        </span>
      </div>

      {/* Main Content Area */}
      {showOverlay && isHero && (
        <div
          className={`relative z-10 flex h-[calc(100%-34px)] sm:h-[calc(100%-44px)] items-center gap-3 px-3 pb-2.5 sm:gap-6 sm:px-6 sm:pb-4 ${
            isCentered ? 'justify-center text-center' : 'justify-between'
          }`}
        >
          {/* Copy Column */}
          <div className={`min-w-0 flex-1 flex flex-col ${isCentered ? 'items-center max-w-xl' : 'items-start text-start'}`}>
            {!isCustomUpload && (
              <span
                className="mb-1 inline-flex w-fit items-center gap-1 rounded-full border border-white/25 bg-black/35 px-2 py-0.5 text-[9px] sm:text-[11px] font-bold tracking-wide text-white backdrop-blur-md"
                style={{ boxShadow: `0 0 14px ${accentHex}55` }}
              >
                <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" style={{ color: accentHex }} aria-hidden="true" />
                <span className="truncate max-w-[160px]">{badgeText}</span>
              </span>
            )}

            <h3 className={`font-extrabold leading-tight tracking-tight drop-shadow line-clamp-1 sm:line-clamp-2 ${tpl.titleText} text-base sm:text-2xl lg:text-3xl`}>
              {event?.title || (isAr ? 'عنوان الفعالية' : 'Event Title')}
            </h3>

            {event?.subtitle && (
              <p className={`mt-0.5 drop-shadow-sm line-clamp-1 ${tpl.subtitleText} text-[11px] sm:text-sm`}>
                {event.subtitle}
              </p>
            )}

            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] sm:text-xs font-semibold text-white/90">
              <span className="truncate max-w-[140px]">{creatorName}</span>
              {hasGuest && event?.guest_name && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-white/15 border border-white/20 px-2 py-0.5 text-[10px]"
                >
                  <span>×</span>
                  <span className="truncate max-w-[100px]">{event.guest_name}</span>
                </span>
              )}
            </div>
          </div>

          {/* Balanced Visual Spotlight Column (Host + Optional Guest Medallion) */}
          {!isCustomUpload && !isCentered && (
            <div className="relative flex shrink-0 items-center justify-center pe-1 sm:pe-2">
              <div
                className="pointer-events-none absolute h-20 w-20 sm:h-32 sm:w-32 rounded-full opacity-45 blur-xl"
                style={{ backgroundColor: accentHex }}
              />
              <div className="relative flex items-center -space-x-4 rtl:space-x-reverse">
                <div
                  className="rounded-full p-[2.5px] shadow-xl"
                  style={{
                    background: `linear-gradient(135deg, ${accentHex}, rgba(255,255,255,0.85))`,
                  }}
                >
                  <Avatar className="h-14 w-14 sm:h-24 sm:w-24 border-2 border-slate-950">
                    <AvatarImage src={creatorAvatar} alt={creatorName} className="object-cover" />
                    <AvatarFallback className="bg-slate-800 text-white text-sm font-bold">
                      {creatorName.slice(0, 1)}
                    </AvatarFallback>
                  </Avatar>
                </div>

                {hasGuest && (
                  <div
                    className="rounded-full p-[2.5px] shadow-xl"
                    style={{
                      background: `linear-gradient(135deg, rgba(255,255,255,0.9), ${accentHex})`,
                    }}
                  >
                    <Avatar className="h-12 w-12 sm:h-20 sm:w-20 border-2 border-slate-950">
                      <AvatarImage src={event.guest_avatar_url || '/default-avatar.svg'} alt={event.guest_name || ''} className="object-cover" />
                      <AvatarFallback className="bg-slate-800 text-white text-xs font-bold">
                        {(event.guest_name || 'G').slice(0, 1)}
                      </AvatarFallback>
                    </Avatar>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Card & Strip Content Overlay */}
      {showOverlay && !isHero && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col justify-end p-2.5 sm:p-3">
          {!isCustomUpload && (
            <div className="mb-1.5 flex items-center -space-x-2 rtl:space-x-reverse">
              <Avatar
                className="h-9 w-9 sm:h-10 sm:w-10 ring-2 shadow-md"
                style={{ '--tw-ring-color': accentHex }}
              >
                <AvatarImage src={creatorAvatar} alt={creatorName} className="object-cover" />
                <AvatarFallback className="bg-slate-800 text-white text-xs">
                  {creatorName.slice(0, 1)}
                </AvatarFallback>
              </Avatar>
              {hasGuest && event?.guest_avatar_url && (
                <Avatar className="h-8 w-8 sm:h-9 sm:w-9 ring-2 ring-white/70 shadow-md">
                  <AvatarImage src={event.guest_avatar_url} alt={event.guest_name || ''} className="object-cover" />
                  <AvatarFallback className="bg-slate-800 text-white text-[10px]">
                    {(event.guest_name || 'G').slice(0, 1)}
                  </AvatarFallback>
                </Avatar>
              )}
            </div>
          )}

          {!isCustomUpload && badgeText && (
            <span
              className="mb-1 inline-flex w-fit items-center gap-1 rounded-full border border-white/20 bg-black/40 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur-md"
            >
              <Sparkles className="w-2.5 h-2.5 shrink-0" style={{ color: accentHex }} />
              <span className="truncate max-w-[115px]">{badgeText}</span>
            </span>
          )}

          {hasGuest && event?.guest_name && (
            <div className="mb-1 inline-flex w-fit items-center gap-1 rounded-full bg-black/50 border border-white/15 px-1.5 py-0.5 text-[9px] text-white/95 backdrop-blur-md">
              <span className="truncate max-w-[115px]">
                {isAr ? `مع ${event.guest_name}` : `With ${event.guest_name}`}
              </span>
            </div>
          )}

          <h3 className={`font-extrabold leading-tight tracking-tight drop-shadow ${tpl.titleText} text-xs sm:text-sm line-clamp-2`}>
            {event?.title || (isAr ? 'عنوان الفعالية' : 'Event Title')}
          </h3>

          {event?.subtitle && (
            <p className={`mt-0.5 drop-shadow-sm ${tpl.subtitleText} text-[10px] line-clamp-1`}>
              {event.subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
