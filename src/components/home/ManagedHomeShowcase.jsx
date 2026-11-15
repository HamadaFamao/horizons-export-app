import { homeLiveDestination } from '@/lib/broadcastEntry';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import { layoutClass, layoutItems } from '@/lib/visualLayout';
import '@/components/visual/visual-layout.css';
import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Gamepad2,
  Mic,
  Radio,
  CalendarDays,
  Clapperboard,
  Trophy,
  Gift,
  HeartHandshake,
  ArrowUpRight,
  Compass,
  Flame,
  Building2,
  Megaphone,
} from 'lucide-react';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import { visualDestination, visualText } from '@/lib/visualContent';
import './managed-showcase.css';

const icons = {
  crush: Flame,
  games: Gamepad2,
  rooms: Mic,
  live: Radio,
  events: CalendarDays,
  studio: Clapperboard,
  championships: Trophy,
  rewards: Gift,
  families: HeartHandshake,
  business: Building2,
  ads: Megaphone,
};

export default function ManagedHomeShowcase({ arabic = false }) {
  const { classicEligible: qaLive } = useClassicLiveEligibility();
  const { items } = useDisplayLocation('home.explore');
  return <HomeShowcaseView items={items} arabic={arabic} qaLive={qaLive} />;
}

export function HomeShowcaseView({
  items,
  arabic = false,
  onSelect,
  selectedId,
  preview = false,
  qaLive = false,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr =
    Boolean(arabic) ||
    String(i18n.resolvedLanguage || i18n.language || '').startsWith('ar');
  const baseOrdered = layoutItems(items);
  const existingKeys = new Set(baseOrdered.map((item) => item?.key).filter(Boolean));
  const phase6QuickCards =
    !preview && !onSelect
      ? [
          !existingKeys.has('business') && {
            id: 'phase6-business-pages',
            key: 'business',
            destination: '/business',
            accent: '#F59E0B',
            title_ar: 'صفحات الأعمال',
            title_en: 'Business Pages',
            description_ar: 'أنشئ واجهة مشروعك أو تصفح الصفحات الموثقة',
            description_en: 'Create a storefront page or browse verified businesses',
            cta_ar: 'تصفح الأعمال',
            cta_en: 'Explore',
          },
          !existingKeys.has('ads') && {
            id: 'phase6-ads-center',
            key: 'ads',
            destination: '/ads',
            accent: '#EC4899',
            title_ar: 'مركز الإعلانات',
            title_en: 'Ads & Promotion',
            description_ar: 'روّج منشوراتك وغرفك وبثك المباشر بالعملات',
            description_en: 'Promote posts, voice rooms & live broadcasts with Coins',
            cta_ar: 'ابدأ حملة',
            cta_en: 'Promote',
          },
        ].filter(Boolean)
      : [];
  const ordered = [...baseOrdered, ...phase6QuickCards];
  const row = useRef(null);

  useEffect(() => {
    if (!selectedId || !row.current) return;
    const card = [...row.current.children].find(
      (x) => x.dataset.visualId === selectedId
    );
    if (card) {
      const r = row.current.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      row.current.scrollLeft += c.left - r.left - (r.width - c.width) / 2;
    }
  }, [selectedId]);

  if (!ordered.length) return null;

  return (
    <section
      className="home-explore-showcase home-explore-showcase--live"
      dir={isRtl ? 'rtl' : 'ltr'}
      aria-label={t('feed_moments.showcase.aria_label')}
    >
      <header>
        <h2>{t('feed_moments.showcase.title')}</h2>
        <p>{t('feed_moments.showcase.subtitle')}</p>
      </header>
      <div className="home-explore-districts" ref={row}>
        {ordered.map((item) => {
          const Icon = icons[item.key] || Compass;
          const href =
            item.key === 'championships'
              ? '/championships'
              : homeLiveDestination(
                  item,
                  visualDestination(item.destination),
                  qaLive
                );
          const photo = Boolean(item.image_url);
          const cta =
            item.key === 'live'
              ? t('feed_moments.showcase.watch_live')
              : visualText(item, 'cta', isAr);
          const itemTitle = visualText(item, 'title', isAr);
          const itemDescription = visualText(item, 'description', isAr);

          const props = {
            'data-visual-id': item.id,
            className: `home-district home-district--${icons[item.key] ? item.key : 'studio'}${photo ? ' home-creator-destination managed-destination-photo' : ''}${layoutClass(item)}`,
            style: { '--visual-accent': item.accent },
            key: item.id,
          };

          const identity = (
            <>
              {photo && (
                <picture>
                  {item.mobile_image_url && (
                    <source
                      media="(max-width:640px)"
                      srcSet={item.mobile_image_url}
                    />
                  )}
                  <img
                    className="home-creator-destination__photo"
                    src={item.image_url}
                    alt={item.alt || ''}
                    width="960"
                    height="720"
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
              )}
              {photo ? (
                <>
                  <span className="home-creator-destination__eyebrow">
                    <Icon size={15} />
                    {cta}
                  </span>
                  <span className="home-creator-destination__copy">
                    <span className="home-district-title">{itemTitle}</span>
                    <small>{itemDescription}</small>
                  </span>
                  <ArrowUpRight
                    className="home-creator-destination__arrow"
                    size={19}
                  />
                </>
              ) : (
                <>
                  <Icon size={27} />
                  <span className="home-district-title">{itemTitle}</span>
                  <small>{cta}</small>
                </>
              )}
            </>
          );

          if (preview && !onSelect) {
            return (
              <article {...props} key={item.id}>
                {identity}
              </article>
            );
          }
          if (onSelect) {
            return (
              <button
                {...props}
                key={item.id}
                data-visual-id={item.id}
                type="button"
                aria-pressed={selectedId ? item.id === selectedId : undefined}
                aria-label={t('feed_moments.showcase.edit_item', {
                  title: itemTitle,
                })}
                onClick={() => onSelect(item.id)}
              >
                {identity}
              </button>
            );
          }
          if (href) {
            return href.startsWith('/') ? (
              <Link {...props} to={href}>
                {identity}
              </Link>
            ) : (
              <a {...props} href={href} target="_blank" rel="noopener noreferrer">
                {identity}
              </a>
            );
          }
          return (
            <details {...props} key={item.id}>
              <summary>{identity}</summary>
              <p>{itemDescription}</p>
              <small>{t('feed_moments.showcase.future_experience')}</small>
            </details>
          );
        })}
      </div>
    </section>
  );
}
