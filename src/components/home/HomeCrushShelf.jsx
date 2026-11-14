import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, ArrowUpRight, Flame, ShieldCheck } from 'lucide-react';
import CountryDisplay from '@/components/CountryDisplay';
import { homeCarouselRecords } from '@/lib/homeExperience';

export default function HomeCrushShelf({ items, seed = 0 }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const records = homeCarouselRecords(Array.isArray(items) ? items : [], seed);
  const rail = useRef(null);
  const reduced = useReducedMotion();
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    const update = () => {
      const el = rail.current;
      if (el) {
        setEdges({
          start: Math.abs(el.scrollLeft) < 2,
          end: Math.abs(el.scrollLeft) + el.clientWidth >= el.scrollWidth - 2,
        });
      }
    };
    update();
    const resize = new ResizeObserver(update);
    if (rail.current) resize.observe(rail.current);
    const el = rail.current;
    el?.addEventListener('scroll', update, { passive: true });
    return () => {
      resize.disconnect();
      el?.removeEventListener('scroll', update);
    };
  }, [records.length]);

  if (!records.length) return null;

  const move = (direction) =>
    rail.current?.scrollBy({
      left: direction * (isRtl ? -1 : 1) * rail.current.clientWidth * 0.8,
      behavior: reduced ? 'instant' : 'smooth',
    });

  return (
    <section
      className="home-invitation home-invitation--crush"
      aria-label={t('crush.home_shelf.aria')}
    >
      <div className="home-invitation__heading">
        <span className="home-showcase-mark" aria-hidden="true">
          <Flame size={21} />
        </span>
        <div>
          <span className="home-eyebrow home-carousel-eyebrow">
            {t('crush.home_shelf.eyebrow')}
          </span>
          <h2>{t('crush.home_shelf.heading')}</h2>
        </div>
        <Link
          className="home-icon home-carousel-explore"
          to="/crush"
          aria-label={t('crush.home_shelf.play_free_cta')}
        >
          <ArrowUpRight size={18} />
        </Link>
        <button
          type="button"
          className="home-icon home-carousel-arrow"
          disabled={edges.start}
          onClick={() => move(-1)}
          aria-label={t('feed_moments.carousel.prev_cards')}
        >
          <ArrowLeft size={17} />
        </button>
        <button
          type="button"
          className="home-icon home-carousel-arrow"
          disabled={edges.end}
          onClick={() => move(1)}
          aria-label={t('feed_moments.carousel.next_cards')}
        >
          <ArrowRight size={17} />
        </button>
      </div>

      <div
        ref={rail}
        className="home-carousel home-carousel--crush"
        aria-label={t('crush.home_shelf.aria')}
      >
        {records.slice(0, 8).map((item) => (
          <Link
            key={item.player_id}
            className="home-person-slide home-crush-slide"
            to="/crush"
          >
            <div className="home-person-slide__photo">
              <img
                src={item.primary_photo_url || '/creator-photos/crush.webp'}
                alt=""
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.src = '/creator-photos/crush.webp';
                }}
              />
              <span className="home-presence home-crush-pill">
                <ShieldCheck size={12} />
                {t(`crush.goals.${item.looking_for || 'serious'}`)}
              </span>
            </div>
            <div className="home-person-slide__info">
              <strong>
                {item.display_name}
                {item.age ? `, ${item.age}` : ''}
              </strong>
              <CountryDisplay code={item.country_code} />
              <small>{item.city || t('crush.home_shelf.play_free_cta')}</small>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
