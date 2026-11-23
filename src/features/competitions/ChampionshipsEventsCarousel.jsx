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
import { InteractiveCompetitionCard } from './InteractiveCompetitionCard';
import { CHAMPIONSHIPS_HUB_PATH } from './ChampionshipPresentation';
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

  const competitions = useMemo(() => {
    if (query.error || !query.data?.available) return [];
    const list = query.data.competitions || [];
    const active = list.filter(c => c.state === 'active' && !c.cancellation_reason);
    const scheduled = list
      .filter(c => c.state === 'scheduled' && !c.cancellation_reason)
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
      .slice(0, 2);
    const ended = list
      .filter(c => ['settlement_pending', 'settled'].includes(c.state) && !c.cancellation_reason)
      .slice(0, 1);
    return [...active, ...scheduled, ...ended].slice(0, 4);
  }, [query.data, query.error]);

  useDeadlineRefresh(competitions[0] || null, now, query.refresh);

  const slides = useMemo(() => {
    const out = [];
    for (const cycle of competitions) {
      out.push({ id: `comp:${cycle.id}`, kind: 'competition', cycle });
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
  }, [competitions, items, renderCard]);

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
          <span className="champ-carousel-badge">
            <Trophy size={14} aria-hidden="true" />
            <span>{headingTitle}</span>
          </span>
          <p className="champ-carousel-sub">{headingSub}</p>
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
                <PrevIcon size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="champ-carousel-btn"
                onClick={() => scrollToSlide(activeIndex + 1)}
                aria-label={t('s3.competitions.carousel.nextSlide', langOpts)}
              >
                <NextIcon size={16} aria-hidden="true" />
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
                {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
              </button>
            </>
          )}
          <Link to={CHAMPIONSHIPS_HUB_PATH} className="champ-carousel-all-link">
            <span>{t('s3.competitions.carousel.viewAll', langOpts)}</span>
            <ArrowUpRight size={14} aria-hidden="true" />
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
          <div key={slide.id} className="champ-carousel-slide">
            {slide.kind === 'competition' && (
              <InteractiveCompetitionCard
                cycle={slide.cycle}
                now={now}
                variant="carousel"
                catalog={query.data?.reward_catalog || []}
              />
            )}
            {slide.kind === 'event' && (
              <div className="champ-carousel-event-wrap">
                {renderCard(slide.item)}
              </div>
            )}
            {slide.kind === 'hub' && (
              <Link to={CHAMPIONSHIPS_HUB_PATH} className="champ-hub-teaser-card">
                <div className="champ-hub-teaser-icon" aria-hidden="true">
                  <Award size={26} />
                </div>
                <div className="champ-hub-teaser-copy">
                  <small>
                    <Sparkles size={12} aria-hidden="true" />
                    {t('s3.competitions.carousel.hubCardEyebrow', langOpts)}
                  </small>
                  <h3>{t('s3.competitions.carousel.hubCardTitle', langOpts)}</h3>
                  <p>{t('s3.competitions.carousel.hubCardBody', langOpts)}</p>
                </div>
                <span className="champ-icard-cta">
                  {t('s3.competitions.carousel.hubCardCta', langOpts)}
                  <ArrowUpRight size={15} className="champ-icard-arrow" aria-hidden="true" />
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
