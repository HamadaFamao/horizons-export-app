import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Clapperboard,
  Eye,
  Film,
  Heart,
  Music2,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import { formatCount, resolvePostDisplayIdentity, safeMediaUrl } from '@/lib/postsService';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { ensureStudioSvgFilters, getFilterCss } from '@/lib/postFilters';
import { creatorHonorTierMeta } from '@/features/competitions/model';
import { activeCreatorHonorTier, useCreatorHonors } from '@/features/competitions/useCreatorHonors';
import HonorTierBadgeIcon from '@/features/competitions/HonorTierBadgeIcon';

function MomentPreviewCard({ moment, language, creatorHonor = null, onSelect }) {
  const { t } = useTranslation();
  const videoRef = useRef(null);
  const [hovering, setHovering] = useState(false);

  const mediaUrl = safeMediaUrl(moment.media_url ?? moment.mediaUrl);
  const posterUrl = safeMediaUrl(moment.thumbnail_url ?? moment.thumbnailUrl);
  const displayIdentity = resolvePostDisplayIdentity(
    moment,
    t('feed_moments.common.famo_member')
  );
  const authorName = displayIdentity.name;
  const authorAvatar = displayIdentity.avatarUrl || '/default-avatar.svg';
  const viewCount = Number(moment.view_count ?? moment.counts?.views ?? 0);
  const likeCount = Number(moment.like_count ?? moment.counts?.likes ?? 0);
  const hasAudio = Boolean(moment.audio?.title || moment.audio_track_id);
  const filterCss = getFilterCss(moment.filter_preset ?? moment.filterPreset);
  const creatorTierMeta = creatorHonorTierMeta(activeCreatorHonorTier(creatorHonor));

  const startHoverPreview = () => {
    setHovering(true);
    const v = videoRef.current;
    if (v) {
      v.muted = true;
      v.play().catch(() => {});
    }
  };

  const stopHoverPreview = () => {
    setHovering(false);
    const v = videoRef.current;
    if (v) {
      try {
        v.pause();
        v.currentTime = Number(moment.trim_start_sec || 0);
      } catch {
        /* ignore */
      }
    }
  };

  return (
    <button
      type="button"
      onClick={() => onSelect?.(moment)}
      onMouseEnter={startHoverPreview}
      onMouseLeave={stopHoverPreview}
      onFocus={startHoverPreview}
      onBlur={stopHoverPreview}
      aria-label={t('feed_moments.moments_shelf.card_aria', {
        name: authorName,
      })}
      className="group relative aspect-[9/16] w-[136px] shrink-0 snap-start overflow-hidden rounded-2xl bg-slate-900 text-start shadow-md ring-1 ring-black/5 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:ring-white/15 sm:w-[152px]"
    >
      {mediaUrl && (hovering || !posterUrl) ? (
        <video
          ref={videoRef}
          src={mediaUrl}
          poster={posterUrl || undefined}
          autoPlay={hovering}
          muted
          loop
          playsInline
          preload={hovering ? 'auto' : 'metadata'}
          style={filterCss !== 'none' ? { filter: filterCss } : undefined}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        posterUrl && (
          <img
            src={posterUrl}
            alt=""
            loading="lazy"
            decoding="async"
            style={filterCss !== 'none' ? { filter: filterCss } : undefined}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        )
      )}

      {/* Subtle vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/30"
      />

      {/* Top stats & audio indicator */}
      <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          <Eye className="h-3 w-3 text-rose-300" aria-hidden="true" />
          {formatCount(viewCount, language)}
        </span>
        {hasAudio && (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-amber-300 backdrop-blur-sm">
            <Music2 className="h-3 w-3" aria-hidden="true" />
          </span>
        )}
      </div>

      {/* Center play hint when idle */}
      {!hovering && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white opacity-90 backdrop-blur-sm transition group-hover:scale-110 group-hover:bg-rose-500/90"
        >
          <Play className="ms-0.5 h-4 w-4 fill-current" />
        </span>
      )}

      {/* Bottom creator + caption + likes */}
      <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 space-y-1">
        {creatorTierMeta && (
          <div className="flex items-center">
            <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-violet-400/65 bg-gradient-to-r from-violet-950/90 via-fuchsia-900/85 to-amber-500/35 px-2 py-0.5 text-[9.5px] font-extrabold leading-tight text-amber-200 shadow-[0_2px_10px_rgba(124,58,237,0.45)] backdrop-blur-sm">
              <HonorTierBadgeIcon
                track="video_creator"
                tier={creatorTierMeta.tier}
                size={15}
                fallback={<Film className="h-2.5 w-2.5 shrink-0 text-amber-300" aria-hidden="true" />}
              />
              <span className="truncate">{t(creatorTierMeta.titleKey)}</span>
            </span>
          </div>
        )}
        {moment.caption && (
          <p
            dir="auto"
            className="line-clamp-1 text-[11px] font-medium leading-tight text-white/95 drop-shadow"
          >
            {moment.caption}
          </p>
        )}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <img
              src={authorAvatar}
              alt=""
              loading="lazy"
              className="h-5 w-5 shrink-0 rounded-full border border-white/60 object-cover bg-slate-700"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                  e.currentTarget.src = '/default-avatar.svg';
                }
              }}
            />
            <span
              dir="auto"
              className="truncate text-[11px] font-bold text-white drop-shadow"
            >
              {authorName}
            </span>
            {displayIdentity.isBusiness && displayIdentity.verified && (
              <VerifiedCheckBadge verified size="sm" tone="dark" className="pointer-events-auto" />
            )}
          </div>
          {likeCount > 0 && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-rose-200">
              <Heart className="h-2.5 w-2.5 fill-rose-400 text-rose-400" />
              {formatCount(likeCount, language)}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

export default function HomeMomentsShelf({
  moments = [],
  onSelectMoment,
  onCreateMoment,
  onOpenAllMoments,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const railRef = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const authorIds = useMemo(
    () => moments.map((m) => m?.author?.id || m?.user_id).filter(Boolean),
    [moments]
  );
  const creatorHonors = useCreatorHonors(authorIds);

  useEffect(() => {
    ensureStudioSvgFilters();
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return undefined;
    const update = () => {
      setEdges({
        start: Math.abs(el.scrollLeft) < 4,
        end: Math.abs(el.scrollLeft) + el.clientWidth >= el.scrollWidth - 4,
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [moments.length]);

  if (!moments.length && !onCreateMoment) return null;

  const scrollRail = (dir) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * (isRtl ? -1 : 1) * Math.max(240, el.clientWidth * 0.75),
      behavior: 'smooth',
    });
  };

  return (
    <section
      aria-label={t('feed_moments.moments_shelf.aria_label')}
      className="my-2 rounded-2xl border border-rose-100/80 bg-gradient-to-br from-white via-rose-50/35 to-amber-50/30 p-3.5 shadow-sm dark:border-slate-700/80 dark:from-slate-900 dark:via-slate-900/95 dark:to-rose-950/35 sm:p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-pink-500 text-white shadow-sm"
          >
            <Clapperboard className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-base">
                {t('feed_moments.moments_shelf.title')}
              </h2>
              <Sparkles
                className="h-3.5 w-3.5 shrink-0 text-amber-500"
                aria-hidden="true"
              />
            </div>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-300">
              {t('feed_moments.moments_shelf.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {moments.length > 0 && onOpenAllMoments && (
            <button
              type="button"
              onClick={onOpenAllMoments}
              className="rounded-full border border-rose-200 bg-white px-3 py-1 text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:border-cyan-500/40 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-slate-700"
            >
              {t('feed_moments.moments_shelf.watch_all')}
            </button>
          )}
          {moments.length > 2 && (
            <div className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                disabled={edges.start}
                onClick={() => scrollRail(-1)}
                aria-label={t('feed_moments.moments_shelf.prev')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={edges.end}
                onClick={() => scrollRail(1)}
                aria-label={t('feed_moments.moments_shelf.next')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div
        ref={railRef}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {onCreateMoment && (
          <button
            type="button"
            onClick={onCreateMoment}
            className="group sticky start-0 z-20 flex aspect-[9/16] w-[124px] shrink-0 snap-start flex-col items-center justify-center gap-2.5 overflow-hidden rounded-2xl border-2 border-dashed border-rose-300 bg-gradient-to-b from-rose-50 via-white to-pink-50 p-3 text-center shadow-[8px_0_18px_-6px_rgba(15,23,42,0.16)] transition hover:border-rose-400 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rtl:shadow-[-8px_0_18px_-6px_rgba(15,23,42,0.16)] dark:border-cyan-500/50 dark:from-slate-900 dark:via-slate-900 dark:to-cyan-950/40 dark:hover:border-cyan-400 dark:shadow-[8px_0_18px_-6px_rgba(0,0,0,0.55)] sm:w-[140px]"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-pink-500 text-white shadow-md shadow-rose-200 transition group-hover:scale-105 dark:shadow-none">
              <Plus className="h-6 w-6" />
            </span>
            <span className="text-xs font-extrabold leading-snug text-slate-800 dark:text-slate-100">
              {t('feed_moments.moments_shelf.create_card_title')}
            </span>
            <span className="text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-300">
              {t('feed_moments.moments_shelf.create_card_hint')}
            </span>
          </button>
        )}

        {moments.map((moment) => {
          const authorId = moment?.author?.id || moment?.user_id;
          const creatorHonor = authorId ? creatorHonors[String(authorId)] || null : null;
          return (
            <MomentPreviewCard
              key={moment.id}
              moment={moment}
              creatorHonor={creatorHonor}
              language={i18n.resolvedLanguage || i18n.language || 'en'}
              onSelect={(m) => onSelectMoment?.(m.id)}
            />
          );
        })}
      </div>
    </section>
  );
}
