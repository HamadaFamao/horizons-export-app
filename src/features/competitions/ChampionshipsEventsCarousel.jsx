import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Trophy,
  Sparkles,
  ArrowUpRight,
  Award,
} from 'lucide-react';
import {
  useCompetition,
  useCompetitionQuery,
  useServerNow,
  useDeadlineRefresh,
} from './CompetitionContext';
import { InteractiveCompetitionCard, CompetitionLeaderCard } from './InteractiveCompetitionCard';
import { CHAMPIONSHIPS_HUB_PATH } from './ChampionshipPresentation';
import { isBroadcaster, isVideoCreator, isVoiceRooms } from './model';
import { featuredBroadcasters, featuredCreators } from './public-selection';
import './championship-carousel.css';

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(Boolean(mq.matches));
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

export default function ChampionshipsEventsCarousel({
  items = [],
  renderCard = null,
  surface = 'rooms',
  title = null,
  subtitle = null,
  className = '',
}) {
  const { adapter, arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isRtl = i18n.dir() === 'rtl' || arabic;
  const reducedMotion = useReducedMotion();

  const loadList = useCallback(signal => adapter.listCompetitions({ signal }), [adapter]);
  const query = useCompetitionQuery(loadList, `carousel-${surface}`);
  const now = useServerNow(query.data?.server_time, query.receivedAt);

  // Deduplicate by championship series family: show ONE card per series family
  // (Active cycle takes priority; never show future scheduled cycles while an active cycle exists).
  const { competitions, activeBroadcasterCycles, activeCreatorCycles } = useMemo(() => {
    if (query.error || !query.data?.available) {
      return { competitions: [], activeBroadcasterCycles: [], activeCreatorCycles: [] };
    }
    const list = (query.data.competitions || []).filter(c => !c.cancellation_reason);
    const byFamily = new Map();

    for (const cycle of list) {
      const family = isBroadcaster(cycle)
        ? 'broadcasters'
        : isVideoCreator(cycle)
          ? 'creators'
          : (cycle.competition_type || 'weekly_gift');
      if (!byFamily.has(family)) byFamily.set(family, []);
      byFamily.get(family).push(cycle);
    }

    const chosen = [];
    for (const [family, group] of byFamily.entries()) {
      if (family === 'broadcasters') {
        const picked = featuredBroadcasters(group);
        if (picked) chosen.push(picked);
        continue;
      }
      if (family === 'creators') {
        const picked = featuredCreators(group);
        if (picked) chosen.push(picked);
        continue;
      }
      const active = group.find(c => c.state === 'active');
      if (active) {
        chosen.push(active);
        continue;
      }
      const nextScheduled = group
        .filter(c => c.state === 'scheduled')
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
      if (nextScheduled) {
        chosen.push(nextScheduled);
        continue;
      }
      const recentEnded = group
        .filter(c => ['settlement_pending', 'settled'].includes(c.state))
        .sort((a, b) => Date.parse(b.ends_at) - Date.parse(a.ends_at))[0];
      if (recentEnded) {
        chosen.push(recentEnded);
      }
    }

    const priority = { active: 0, scheduled: 1, settlement_pending: 2, settled: 3 };
    const seriesOrder = {
      weekly_gift: 0,
      weekly_all_gifts: 1,
      daily_voice_rooms: 2,
      broadcaster_daily: 3,
      broadcaster_weekly: 3,
      broadcaster_monthly: 3,
      broadcaster_yearly: 3,
      broadcasters: 3,
      video_creator_daily: 4,
      video_creator_weekly: 4,
      video_creator_monthly: 4,
      video_creator_yearly: 4,
      creators: 4,
    };
    const sorted = chosen.sort((a, b) => {
      const pDiff = (priority[a.state] ?? 9) - (priority[b.state] ?? 9);
      if (pDiff !== 0) return pDiff;
      return (seriesOrder[a.competition_type] ?? 9) - (seriesOrder[b.competition_type] ?? 9);
    });
    return {
      competitions: sorted,
      activeBroadcasterCycles: list.filter(c => isBroadcaster(c) && c.state === 'active'),
      activeCreatorCycles: list.filter(c => isVideoCreator(c) && c.state === 'active'),
    };
  }, [query.data, query.error]);

  useDeadlineRefresh(competitions[0] || null, now, query.refresh);

  const slides = useMemo(() => {
    const out = [];
    for (const cycle of competitions) {
      out.push({ id: `comp:${cycle.id}`, kind: 'competition', cycle });
      if (isVideoCreator(cycle)) {
        const leaderSource = cycle.top_leaders?.creator
          ? cycle
          : (activeCreatorCycles.find(c => c.top_leaders?.creator) || cycle);
        if (leaderSource.top_leaders?.creator || cycle.state === 'active') {
          out.push({
            id: `leader-creator:${leaderSource.id}`,
            kind: 'leader',
            mode: 'creator',
            cycle: leaderSource,
            leader: leaderSource.top_leaders?.creator || null,
          });
        }
      } else if (isBroadcaster(cycle)) {
        const leaderSource = cycle.top_leaders?.broadcaster
          ? cycle
          : (activeBroadcasterCycles.find(c => c.top_leaders?.broadcaster) || cycle);
        if (leaderSource.top_leaders?.broadcaster || cycle.state === 'active') {
          out.push({
            id: `leader-broadcaster:${leaderSource.id}`,
            kind: 'leader',
            mode: 'broadcaster',
            cycle: leaderSource,
            leader: leaderSource.top_leaders?.broadcaster || null,
          });
        }
      } else if (isVoiceRooms(cycle)) {
        if (cycle.top_leaders?.room || cycle.state === 'active') {
          out.push({
            id: `leader-room:${cycle.id}`,
            kind: 'leader',
            mode: 'room',
            cycle,
            leader: cycle.top_leaders?.room || null,
          });
        }
      } else if (cycle.state === 'active' || cycle.top_leaders) {
        out.push({
          id: `leader-sender:${cycle.id}`,
          kind: 'leader',
          mode: 'sender',
          cycle,
          leader: cycle.top_leaders?.sender || null,
        });
        out.push({
          id: `leader-receiver:${cycle.id}`,
          kind: 'leader',
          mode: 'receiver',
          cycle,
          leader: cycle.top_leaders?.receiver || null,
        });
      }
    }
    if (Array.isArray(items) && renderCard) {
      for (const item of items) {
        const textSample = [item?.title, item?.title_ar, item?.description, item?.description_ar]
          .filter(Boolean)
          .join(' ')
          .trim();
        if (!/[\p{L}\p{N}]/u.test(textSample)) continue;
        out.push({ id: `event:${item.id}`, kind: 'event', item });
      }
    }
    out.push({ id: 'explore:championships-hub', kind: 'hub' });
    return out;
  }, [competitions, activeBroadcasterCycles, activeCreatorCycles, items, renderCard]);

  const trackRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (activeIndex >= slides.length) setActiveIndex(0);
  }, [activeIndex, slides.length]);

  const scrollTrackToChild = useCallback((index, smooth = true) => {
    const track = trackRef.current;
    const card = track?.children?.[index];
    if (!track || !card || typeof track.scrollBy !== 'function') return;
    const delta = isRtl
      ? card.getBoundingClientRect().right - track.getBoundingClientRect().right
      : card.getBoundingClientRect().left - track.getBoundingClientRect().left;
    track.scrollBy({ left: delta, behavior: smooth && !reducedMotion ? 'smooth' : 'auto' });
  }, [isRtl, reducedMotion]);

  const scrollToSlide = useCallback((index) => {
    if (slides.length === 0) return;
    const bounded = ((index % slides.length) + slides.length) % slides.length;
    setActiveIndex(bounded);
    scrollTrackToChild(bounded, true);
  }, [slides.length, scrollTrackToChild]);

  useEffect(() => {
    if (paused || reducedMotion || slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex(prev => {
        const next = (prev + 1) % slides.length;
        scrollTrackToChild(next, true);
        return next;
      });
    }, 5800);
    return () => clearInterval(timer);
  }, [paused, reducedMotion, slides.length, scrollTrackToChild]);

  const headingTitle = title || t('s3.competitions.carousel.heading', langOpts);
  const headingSub = subtitle || t('s3.competitions.carousel.subheading', langOpts);
  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  return (
    <section
      className={`champ-carousel-section champ-carousel-section--${surface} ${className}`}
      aria-label={headingTitle}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="champ-carousel-head">
        <div className="champ-carousel-title-wrap">
          <div className="champ-carousel-heading-row">
            <span className="champ-carousel-heading-icon" aria-hidden="true">
              <Trophy size={16} />
            </span>
            <div className="champ-carousel-heading-copy">
              <span className="champ-carousel-badge">{headingTitle}</span>
              <p className="champ-carousel-sub">{headingSub}</p>
            </div>
          </div>
        </div>

        <div className="champ-carousel-controls">
          {slides.length > 1 && (
            <>
              <button
                type="button"
                className="champ-carousel-btn"
                onClick={() => scrollToSlide(activeIndex - 1)}
                aria-label={t('s3.competitions.carousel.prevSlide', langOpts)}
              >
                <PrevIcon size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="champ-carousel-btn"
                onClick={() => scrollToSlide(activeIndex + 1)}
                aria-label={t('s3.competitions.carousel.nextSlide', langOpts)}
              >
                <NextIcon size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="champ-carousel-btn champ-carousel-btn--motion"
                onClick={() => setPaused(v => !v)}
                aria-pressed={paused}
                aria-label={
                  paused
                    ? t('s3.competitions.carousel.resumeCarousel', langOpts)
                    : t('s3.competitions.carousel.pauseCarousel', langOpts)
                }
              >
                {paused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
              </button>
            </>
          )}
          <Link to={CHAMPIONSHIPS_HUB_PATH} className="champ-carousel-all-link">
            <span>{t('s3.competitions.carousel.viewAll', langOpts)}</span>
            <ArrowUpRight size={13} className="champ-icard-arrow" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div
        ref={trackRef}
        className="champ-carousel-track"
        role="region"
        aria-roledescription="carousel"
      >
        {slides.map(slide => (
          <div
            key={slide.id}
            className={`champ-carousel-slide${slide.kind === 'event' ? ' champ-carousel-slide--event' : ''}`}
          >
            {slide.kind === 'competition' && (
              <InteractiveCompetitionCard
                cycle={slide.cycle}
                now={now}
                variant="carousel"
                catalog={query.data?.reward_catalog || []}
              />
            )}
            {slide.kind === 'leader' && (
              <CompetitionLeaderCard
                cycle={slide.cycle}
                mode={slide.mode}
                leader={slide.leader}
              />
            )}
            {slide.kind === 'event' && (
              <div className="champ-carousel-event-wrap">
                {renderCard(slide.item)}
              </div>
            )}
            {slide.kind === 'hub' && (
              <Link to={CHAMPIONSHIPS_HUB_PATH} className="champ-cover-card champ-hub-teaser-card">
                <span className="champ-cover-sheen" aria-hidden="true" />
                <div className="champ-cover-head">
                  <span className="champ-leader-rank-badge">
                    <Sparkles size={11} aria-hidden="true" />
                    <span className="champ-3d-gold-digits">{t('s3.competitions.carousel.hubCardEyebrow', langOpts)}</span>
                  </span>
                </div>
                <div className="champ-hub-teaser-icon" aria-hidden="true">
                  <Award size={28} />
                </div>
                <div className="champ-cover-body">
                  <h3 className="champ-cover-title">
                    <span className="champ-3d-metallic-text">
                      {t('s3.competitions.carousel.hubCardTitle', langOpts)}
                    </span>
                  </h3>
                  <p className="champ-leader-empty-sub">
                    {t('s3.competitions.carousel.hubCardBody', langOpts)}
                  </p>
                </div>
                <span className="champ-cover-cta champ-cover-cta--gold">
                  <span>{t('s3.competitions.carousel.hubCardCta', langOpts)}</span>
                  <ArrowUpRight size={13} className="champ-icard-arrow" aria-hidden="true" />
                </span>
              </Link>
            )}
          </div>
        ))}
      </div>

      {slides.length > 1 && (
        <div className="champ-carousel-dots" role="tablist" aria-label={t('s3.competitions.carousel.slideIndicators', langOpts)}>
          {slides.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={activeIndex === idx}
              aria-label={`${idx + 1} / ${slides.length}`}
              className={'champ-carousel-dot' + (activeIndex === idx ? ' is-active' : '')}
              onClick={() => scrollToSlide(idx)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
