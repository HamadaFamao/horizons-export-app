import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Mic,
  Users,
  Lock,
  Waves,
  HeartHandshake,
} from 'lucide-react';
import CountryDisplay from '@/components/CountryDisplay';
import { profileLocations } from '@/lib/profileLocation';
import { homePresence, homeCarouselRecords } from '@/lib/homeExperience';
import HomeCrushShelf from './HomeCrushShelf';
import HomeGamesShelf from './HomeGamesShelf';

function PersonSlide({ person, now }) {
  const { t, i18n } = useTranslation();
  const [failed, setFailed] = useState(false);
  const status = homePresence(
    person,
    now,
    i18n.resolvedLanguage || i18n.language || 'en'
  );

  if (failed) {
    return (
      <div className="home-slide-unavailable">
        {t('feed_moments.carousel.photo_unavailable')}
      </div>
    );
  }

  const reasonLabel =
    person.reason_kind === 'mutual' && person.mutual_count > 0
      ? t('feed_moments.carousel.reason_mutual', { count: person.mutual_count })
      : person.reason_kind === 'nearby'
        ? t('feed_moments.carousel.reason_nearby')
        : person.reason_kind === 'community'
          ? t('feed_moments.carousel.reason_community')
          : null;

  return (
    <Link className="home-person-slide" to={`/user/${person.profile_id}`}>
      <div className="home-person-slide__photo">
        <img
          src={person.avatar_url}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
        <span className={`home-presence ${status.online ? 'is-online' : ''}`}>
          <i />
          {!status.known
            ? t('feed_moments.carousel.unknown')
            : status.online
              ? t('feed_moments.carousel.online')
              : t('feed_moments.carousel.offline')}
        </span>
      </div>
      <div className="home-person-slide__info">
        <strong>
          {person.name || t('feed_moments.common.famo_member')}
        </strong>
        <CountryDisplay code={profileLocations(person).living} />
        {reasonLabel && <span className="home-person-reason-pill">{reasonLabel}</span>}
        <small>{status.text}</small>
      </div>
    </Link>
  );
}

function RoomSlide({ room }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="home-slide-unavailable">
        {t('feed_moments.carousel.cover_unavailable')}
      </div>
    );
  }

  const count = room.participant_count;
  return (
    <Link
      className="home-person-slide home-room-slide"
      to={`/rooms/${room.id}`}
    >
      <div className="home-person-slide__photo home-room-slide__cover">
        <img
          src={room.avatar_url}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
        <span>
          {room.is_locked ? <Lock size={13} /> : <Mic size={13} />}{' '}
          {room.is_locked
            ? t('feed_moments.carousel.locked')
            : t('feed_moments.carousel.voice_room')}
        </span>
      </div>
      <div className="home-person-slide__info home-room-slide__info">
        <strong>
          {room.title || t('feed_moments.carousel.famo_room')}
        </strong>
        <small>
          <Users size={14} />
          {count == null
            ? t('feed_moments.carousel.participants_unavailable')
            : t('feed_moments.carousel.participants_in_room', { count })}
        </small>
        <div className="home-room-activity">
          <span>
            {room.topic || t('feed_moments.carousel.activity_not_set')}
          </span>
          <span>
            {count === 0
              ? t('feed_moments.carousel.quiet_now')
              : t('feed_moments.carousel.voice')}
          </span>
          <ArrowUpRight size={16} />
        </div>
      </div>
    </Link>
  );
}

export default function HomeCarousel({
  type,
  people,
  rooms,
  crush,
  games,
  seed = 0,
  onExplorePeople,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isPeople = type === 'people';
  const records = homeCarouselRecords((isPeople ? people : rooms) || [], seed);
  const rail = useRef(null);
  const reduced = useReducedMotion();
  const [edges, setEdges] = useState({ start: true, end: false });
  const [now, setNow] = useState(Date.now());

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

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  if (type === 'crush') {
    return <HomeCrushShelf items={crush} seed={seed} />;
  }

  if (type === 'games') {
    return <HomeGamesShelf items={games} seed={seed} />;
  }

  if (!records.length) return null;

  const move = (direction) =>
    rail.current?.scrollBy({
      left: direction * (isRtl ? -1 : 1) * rail.current.clientWidth * 0.8,
      behavior: reduced ? 'instant' : 'smooth',
    });

  return (
    <section
      className={`home-invitation home-invitation--${type}`}
      aria-label={
        isPeople
          ? t('feed_moments.carousel.aria_people')
          : t('feed_moments.carousel.aria_rooms')
      }
    >
      <div className="home-invitation__heading">
        <span className="home-showcase-mark" aria-hidden="true">
          {isPeople ? <HeartHandshake size={21} /> : <Waves size={22} />}
        </span>
        <div>
          <span className="home-eyebrow home-carousel-eyebrow">
            {isPeople
              ? t('feed_moments.carousel.eyebrow_people')
              : t('feed_moments.carousel.eyebrow_rooms')}
          </span>
          <h2>
            {isPeople
              ? t('feed_moments.carousel.heading_people')
              : t('feed_moments.carousel.heading_rooms')}
          </h2>
        </div>
        {isPeople ? (
          <button
            type="button"
            className="home-icon home-carousel-explore"
            onClick={() => onExplorePeople?.()}
            aria-label={t('feed_moments.carousel.explore_people')}
          >
            <ArrowUpRight size={18} />
          </button>
        ) : (
          <Link
            className="home-icon home-carousel-explore"
            to="/rooms"
            aria-label={t('feed_moments.carousel.explore_rooms')}
          >
            <ArrowUpRight size={18} />
          </Link>
        )}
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
        className={`home-carousel home-carousel--${type}`}
        aria-label={
          isPeople
            ? t('feed_moments.carousel.people_carousel')
            : t('feed_moments.carousel.rooms_carousel')
        }
      >
        {records.slice(0, 8).map((record) =>
          isPeople ? (
            <PersonSlide key={record.profile_id} person={record} now={now} />
          ) : (
            <RoomSlide key={record.id} room={record} />
          )
        )}
      </div>
    </section>
  );
}
