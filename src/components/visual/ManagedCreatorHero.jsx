import { layoutClass, layoutItems } from '@/lib/visualLayout';
import '@/components/visual/visual-layout.css';
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import { visualText, visualDestination } from '@/lib/visualContent';
import { VisualImage } from './DisplayLocation';

const STUDIO_TITLE_KEYS = {
  podcast: 's1.visual.studio_podcast',
  story: 's1.visual.studio_story',
  gaming: 's1.visual.studio_gaming',
  music: 's1.visual.studio_music',
  live: 's1.visual.studio_live',
  cooking: 's1.visual.studio_cooking',
  travel: 's1.visual.studio_travel',
  daily: 's1.visual.studio_daily',
  funny: 's1.visual.studio_funny',
  competitions: 's1.visual.studio_competitions',
};

export default function ManagedCreatorHero({ studio, active, Icon, onStart }) {
  const { items } = useDisplayLocation(`creator.hero.${studio.id}`, active);
  const item = layoutItems(items)[0];
  return <CreatorHeroView item={item} studio={studio} Icon={Icon} onStart={onStart} />;
}

export function CreatorHeroView({ item, studio, Icon, onStart = () => {} }) {
  const { t } = useTranslation();
  if (!item) return null;
  if (!layoutItems([item]).length) return null;

  const href = visualDestination(item.destination);
  const ctaText = visualText(item, 'cta') || t('s1.visual.default_cta');
  const studioKey = STUDIO_TITLE_KEYS[studio.id];
  const studioName = studioKey ? t(studioKey) : studio.en;

  const label = (
    <>
      {ctaText}
      <ArrowUpRight size={17} />
    </>
  );

  return (
    <div
      className={'creator-photo' + layoutClass(item)}
      style={{ '--studio-accent': item.accent || studio.color }}
    >
      <VisualImage item={item} width="960" height="720" loading="eager" />
      <div className="creator-photo-copy">
        <span>
          <Icon size={18} aria-hidden="true" />
          {studioName}
        </span>
        <h2>{visualText(item, 'title')}</h2>
        <p>{visualText(item, 'description')}</p>
        {href ? (
          href.startsWith('/') ? (
            <Link className="creator-start" to={href}>
              {label}
            </Link>
          ) : (
            <a
              className="creator-start"
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {label}
            </a>
          )
        ) : (
          <button
            type="button"
            className="creator-start"
            aria-controls={`workspace-${studio.id}`}
            onClick={() => onStart(studio.id)}
          >
            {label}
          </button>
        )}
      </div>
    </div>
  );
}
