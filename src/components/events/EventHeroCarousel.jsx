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
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#130e2f] via-[#311b63] to-[#b81f5c] p-6 sm:p-10 text-white shadow-xl">
        <div className="pointer-events-none absolute -top-20 -end-16 h-64 w-64 rounded-full bg-amber-400/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -start-16 h-64 w-64 rounded-full bg-cyan-400/25 blur-3xl" />
        <div className="relative z-10 max-w-2xl space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-xs font-semibold backdrop-blur-md">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>{isAr ? 'مسرح فعاليات فامو' : 'FAMO Events Stage'}</span>
          </span>
          <h2 className="text-2xl sm:text-4xl font-extrabold leading-tight tracking-tight">
            {isAr
              ? 'سلّط الضوء على ليلتك القادمة أمام مجتمع فامو بالكامل'
              : 'Spotlight Your Next Voice Night, Live Show or Video Premiere'}
          </h2>
          <p className="text-xs sm:text-sm text-white/85 max-w-xl leading-relaxed">
            {isAr
              ? 'اختر قالباً احترافياً جاهزاً أو ارفع تصميمك الخاص، وحدد الموعد لتظهر فعاليتك بعد المراجعة في بانر الصدارة أو شرائط الكروت التفاعلية.'
              : 'Pick a studio-grade template or upload your custom artwork. Every approved event shines here with live countdowns and instant reminders.'}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              onClick={onOpenCreate}
              className="rounded-full bg-white text-slate-950 hover:bg-amber-100 font-bold gap-1.5 shadow-lg"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'أنشئ فعاليتك الآن' : 'Create Your Event'}</span>
            </Button>
          </div>
        </div>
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
      {/* Ambient glow halo matching event category */}
      <div
        className="pointer-events-none absolute -inset-x-2 top-4 -bottom-2 rounded-[2rem] opacity-25 blur-2xl transition-colors duration-500"
        style={{ backgroundColor: cat.ambientHex }}
      />

      <div className="relative z-10 overflow-hidden rounded-3xl border border-white/15 bg-slate-950 shadow-2xl">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active.id}
            initial={{ opacity: 0.25 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0.25 }}
            transition={{ duration: 0.22 }}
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

            {/* Interactive Action Bar below artwork */}
            <div className="flex flex-col gap-3 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-3 text-white min-w-0">
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  <CalendarDays className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{whenLabel}</span>
                </div>
                {active.creator?.verified && <VerifiedCheckBadge size={14} />}
                {countdown.parts && !countdown.isLive && (
                  <div
                    className="flex items-center gap-1 font-mono text-[11px] font-bold text-amber-300"
                    dir="ltr"
                  >
                    <span className="rounded bg-white/10 px-1.5 py-0.5">{countdown.parts.d}d</span>
                    <span>:</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5">{countdown.parts.h}h</span>
                    <span>:</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5">{countdown.parts.m}m</span>
                  </div>
                )}
                <span className="text-[11px] text-slate-400">
                  {Number(active.reminder_count || 0)} {isAr ? 'مهتم' : 'interested'}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  disabled={busyRemindId === active.id}
                  onClick={() => onToggleRemind?.(active)}
                  className={`rounded-full text-xs font-bold gap-1.5 ${
                    active.is_reminded
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : 'bg-white/15 text-white border border-white/25 hover:bg-white/25'
                  }`}
                >
                  {active.is_reminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                  <span>
                    {active.is_reminded
                      ? isAr
                        ? 'تم التذكير'
                        : 'Reminded'
                      : isAr
                        ? 'ذكّرني'
                        : 'Remind Me'}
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
                    className="rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'انضم الآن' : 'Join Now'}</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onOpenDetail?.(active)}
                    className="rounded-full text-xs font-bold"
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
                  className="h-8 w-8 rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Controls */}
        {safeLen > 1 && (
          <div className="flex items-center justify-center gap-2 border-t border-white/10 bg-slate-950/90 py-2">
            <button
              type="button"
              onClick={() => move(isAr ? 1 : -1)}
              aria-label={isAr ? 'السابق' : 'Previous'}
              className="rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <div className="flex items-center gap-1.5">
              {items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={`${idx + 1} / ${safeLen}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === activeIdx ? 'w-6 bg-amber-400' : 'w-1.5 bg-white/30 hover:bg-white/60'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => move(isAr ? -1 : 1)}
              aria-label={isAr ? 'التالي' : 'Next'}
              className="rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPaused((v) => !v)}
              aria-label={paused ? (isAr ? 'تشغيل' : 'Play') : isAr ? 'إيقاف مؤقت' : 'Pause'}
              className="ms-1 rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
