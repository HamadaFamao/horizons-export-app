import { layoutClass, layoutItems } from '@/lib/visualLayout';
import '@/components/visual/visual-layout.css';
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import { visualDestination, visualText } from '@/lib/visualContent';
import './visual-content.css';
import CompetitionRoomsCarousel from '@/features/competitions/CompetitionRoomsBanner';

export function VisualImage({ item, ...props }) {
  return item.image_url ? (
    <picture>
      {item.mobile_image_url && (
        <source media="(max-width: 640px)" srcSet={item.mobile_image_url} />
      )}
      <img
        src={item.image_url}
        alt={item.alt || ''}
        loading="lazy"
        decoding="async"
        {...props}
      />
    </picture>
  ) : null;
}

export function VisualCard({ item, preview = false, onSelect }) {
  const { t } = useTranslation();
  const href = visualDestination(item.destination);
  const titleText = visualText(item, 'title');
  const descText = visualText(item, 'description');
  const ctaText = visualText(item, 'cta') || t('s1.visual.default_cta');

  const content = (
    <>
      <VisualImage item={item} />
      <span className="visual-shade" />
      <span className="visual-copy">
        <strong>{titleText}</strong>
        {descText && <span>{descText}</span>}
        {href && <small>{ctaText} ↗</small>}
      </span>
    </>
  );

  const props = {
    className: 'visual-card' + layoutClass(item),
    style: { '--visual-accent': item.accent || '#6655cc' },
  };

  if (onSelect) {
    return (
      <button {...props} type="button" onClick={() => onSelect(item.id)}>
        {content}
      </button>
    );
  }
  return !href || preview ? (
    <article {...props}>{content}</article>
  ) : href.startsWith('/') ? (
    <Link {...props} to={href}>
      {content}
    </Link>
  ) : (
    <a {...props} href={href} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}

export function VisualLocationView({ items, layout = 'cards', preview = false, onSelect }) {
  const { i18n } = useTranslation();
  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';
  return (
    <div className={`visual-location visual-location--${layout}`} dir={dir}>
      {layoutItems(items).map((item) => (
        <VisualCard
          key={item.id || 'draft'}
          item={item}
          preview={preview}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

export default function DisplayLocation({ locationKey, enabled = true }) {
  const { i18n } = useTranslation();
  const { items, location } = useDisplayLocation(locationKey, enabled);
  if (!enabled || (!items.length && locationKey !== 'rooms.lobby.banner')) return null;
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : false;

  return (
    <section aria-label={location?.label || locationKey}>
      {locationKey === 'rooms.lobby.banner' ? (
        <CompetitionRoomsCarousel
          items={layoutItems(items)}
          arabic={isRtl}
          renderCard={(item) => <VisualCard item={item} />}
        />
      ) : (
        <VisualLocationView items={items} layout={location?.layout} />
      )}
    </section>
  );
}
