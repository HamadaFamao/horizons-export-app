import React from 'react';
import { useTranslation } from 'react-i18next';
import { Clapperboard, PenSquare, Plus, Search } from 'lucide-react';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import { homeEntranceCopy, homeManagedMoments } from '@/lib/homeEntrance';
import { LiveRibbon } from './HomeDiscovery';

export default function HomeEntrance({
  arabic = false,
  moments,
  onSearch,
  onCreate,
  onCreateMoment,
}) {
  const welcome = useDisplayLocation('home.entrance');
  const ribbon = useDisplayLocation('home.moments');
  return (
    <HomeEntranceView
      items={welcome.items}
      ribbonItems={ribbon.items}
      moments={moments}
      arabic={arabic}
      onSearch={onSearch}
      onCreate={onCreate}
      onCreateMoment={onCreateMoment}
    />
  );
}

export function HomeEntranceView({
  items = [],
  ribbonItems = [],
  moments,
  arabic = false,
  onSearch,
  onCreate,
  onCreateMoment,
  onSelect,
  preview = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr =
    Boolean(arabic) ||
    String(i18n.resolvedLanguage || i18n.language || '').startsWith('ar');
  const copy = homeEntranceCopy(items, isAr);
  const managed = homeManagedMoments(ribbonItems, isAr);

  return (
    <>
      <div
        className="home-toolbar"
        onClick={
          preview && onSelect ? () => copy.id && onSelect(copy.id) : undefined
        }
      >
        <div>
          <p className="home-brand-kicker">{copy.kicker}</p>
          <h1>{copy.title}</h1>
          <p className="home-brand-copy">{copy.description}</p>
        </div>
        <div className="home-toolbar__actions">
          <button
            type="button"
            className="home-icon"
            disabled={preview}
            onClick={onSearch}
            aria-label={t('feed_moments.entrance.search_aria')}
          >
            <Search size={22} />
          </button>

          {onCreateMoment && (
            <button
              type="button"
              disabled={preview}
              onClick={onCreateMoment}
              aria-label={t('feed_moments.entrance.create_moment')}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-500 to-pink-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
            >
              <Clapperboard size={16} aria-hidden="true" />
              <Plus size={13} className="-ms-1" aria-hidden="true" />
              <span className="hidden sm:inline">
                {t('feed_moments.entrance.create_moment')}
              </span>
            </button>
          )}

          <button
            type="button"
            className="home-create"
            disabled={preview}
            onClick={onCreate}
            aria-label={t('feed_moments.entrance.new_post')}
          >
            <PenSquare size={19} aria-hidden="true" />
            <span>{t('feed_moments.entrance.new_post')}</span>
          </button>
        </div>
      </div>
      <div className="home-ribbon-band">
        <LiveRibbon
          moments={moments}
          managedItems={managed}
          arabic={isAr}
          preview={preview}
          onSelect={onSelect}
        />
      </div>
    </>
  );
}
