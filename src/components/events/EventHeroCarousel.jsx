import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  Plus,
  Share2,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import EventArtworkSurface from './EventArtworkSurface';
import {
  formatEventCountdown,
  getEventCategoryMeta,
  resolveEventDestination,
} from '@/lib/creatorEventsTemplates';

export default function EventHeroCarousel({
  items = [],
  isAr = false,
  locale = 'en',
  nowMs = Date.now(),
  busyRemindId = null,
  onToggleRemind,
  onOpenDetail,
  onShare,
  onOpenCreate,
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeLen = items.length;
  const activeIdx = safeLen > 0 ? index % safeLen : 0;
  const active = safeLen > 0 ? items[activeIdx] : null;

  useEffect(() => {
    if (safeLen <= 1 || paused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % safeLen);
    }, 6500);
    return () => clearInterval(timer);
  }, [safeLen, paused]);

  const move = (step) => {
    if (safeLen <= 1) return;
    setIndex((prev) => (prev + step + safeLen) % safeLen);
  };

  if (!active) {
    return (
      <section className="relative flex flex-col gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-[#130e2f] via-[#311b63] to-[#b81f5c] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5 text-white shadow-lg aspect-auto">
        <div className="pointer-events-none absolute -top-12 -end-12 h-36 w-36 rounded-full bg-amber-400/25 blur-3xl" />
        <div className="relative z-10 min-w-0 space-y-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-md">
            <Sparkles className="w-3 h-3 text-amber-300" aria-hidden="true" />
            <span>{isAr ? 'مسرح فعاليات فامو' : 'FAMO Events Stage'}</span>
          </span>
          <h2 className="text-base sm:text-xl font-extrabold leading-snug">
            {isAr
              ? 'اعرض ليلتك القادمة في بانر الصدارة (702×220)'
              : 'Spotlight Your Next Event on the Main Banner'}
          </h2>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={onOpenCreate}
          className="relative z-10 shrink-0 self-start sm:self-center rounded-full bg-white text-slate-950 hover:bg-amber-100 font-bold gap-1.5 text-xs shadow-md"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isAr ? 'إنشاء فعالية' : 'Create Event'}</span>
        </Button>
      </section>
    );
  }

  const cat = getEventCategoryMeta(active.event_category);
  const countdown = formatEventCountdown(active.starts_at, nowMs, isAr, active.status);
  const dest = resolveEventDestination(active);
  const whenLabel = new Date(active.starts_at).toLocaleString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <section
      className="relative"
      aria-roledescription="carousel"
      aria-label={isAr ? 'بانرات الفعاليات المميزة' : 'Featured Events Carousel'}
    >
      <div
        className="pointer-events-none absolute -inset-x-1 top-2 -bottom-1 rounded-3xl opacity-20 blur-xl transition-colors duration-500"
        style={{ backgroundColor: cat.ambientHex }}
      />

      <div className="relative z-10 overflow-hidden rounded-2xl border border-white/15 bg-slate-950 shadow-xl">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active.id}
            initial={{ opacity: 0.3 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0.3 }}
            transition={{ duration: 0.2 }}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => onOpenDetail?.(active)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenDetail?.(active);
                }
              }}
              className="cursor-pointer focus:outline-none"
            >
              <EventArtworkSurface
                event={active}
                variant="hero"
                isAr={isAr}
                nowMs={nowMs}
                className="!rounded-none"
              />
            </div>

            {/* Compact Balanced Single-Row Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/95 px-3 py-2 sm:px-4 sm:py-2.5 text-white border-t border-white/10">
              <div className="flex flex-wrap items-center gap-2 min-w-0 text-[11px] sm:text-xs">
                <span className="inline-flex items-center gap-1 text-slate-300">
                  <CalendarDays className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="whitespace-nowrap">{whenLabel}</span>
                </span>
                {active.creator?.verified && <VerifiedCheckBadge size={12} />}
                {countdown.parts && !countdown.isLive && (
                  <div className="hidden sm:flex items-center gap-1 font-mono text-[10px] font-bold text-amber-300" dir="ltr">
                    <span className="rounded bg-white/10 px-1.5 py-0.5">{countdown.parts.d}d</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5">{countdown.parts.h}h</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5">{countdown.parts.m}m</span>
                  </div>
                )}
                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                  {Number(active.reminder_count || 0)} {isAr ? 'مهتم' : 'interested'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  disabled={busyRemindId === active.id}
                  onClick={() => onToggleRemind?.(active)}
                  className={`h-7 rounded-full px-3 text-[11px] font-bold gap-1 ${
                    active.is_reminded
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : 'bg-white/15 text-white border border-white/25 hover:bg-white/25'
                  }`}
                >
                  {active.is_reminded ? <BellRing className="w-3 h-3" /> : <Bell className="w-3 h-3" />}
                  <span>
                    {active.is_reminded ? (isAr ? 'تم' : 'Saved') : isAr ? 'ذكّرني' : 'Remind'}
                  </span>
                </Button>

                {countdown.isLive ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (dest.external) window.open(dest.href, '_blank', 'noopener,noreferrer');
                      else onOpenDetail?.(active);
                    }}
                    className="h-7 rounded-full bg-rose-600 hover:bg-rose-500 text-white px-3 text-[11px] font-bold gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{isAr ? 'انضم' : 'Join'}</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onOpenDetail?.(active)}
                    className="h-7 rounded-full px-3 text-[11px] font-bold"
                  >
                    {isAr ? 'التفاصيل' : 'Details'}
                  </Button>
                )}

                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => onShare?.(active)}
                  aria-label={isAr ? 'مشاركة الفعالية' : 'Share event'}
                  className="h-7 w-7 rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                >
                  <Share2 className="w-3 h-3" />
                </Button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {safeLen > 1 && (
          <div className="flex items-center justify-center gap-2 border-t border-white/10 bg-slate-950/90 py-1.5">
            <button
              type="button"
              onClick={() => move(isAr ? 1 : -1)}
              aria-label={isAr ? 'السابق' : 'Previous'}
              className="rounded-full p-0.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              {isAr ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
            </button>
            <div className="flex items-center gap-1.5">
              {items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={`${idx + 1} / ${safeLen}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === activeIdx ? 'w-5 bg-amber-400' : 'w-1.5 bg-white/30 hover:bg-white/60'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => move(isAr ? -1 : 1)}
              aria-label={isAr ? 'التالي' : 'Next'}
              className="rounded-full p-0.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              {isAr ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setPaused((v) => !v)}
              aria-label={paused ? (isAr ? 'تشغيل' : 'Play') : isAr ? 'إيقاف مؤقت' : 'Pause'}
              className="ms-1 rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
