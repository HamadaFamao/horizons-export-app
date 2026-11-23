import React from 'react';
import { useTranslation } from 'react-i18next';
import ChampionshipsEventsCarousel from './ChampionshipsEventsCarousel';

export default function HomeChampionshipsStrip({
  eventItems = [],
  renderEventCard = null,
}) {
  const { t } = useTranslation();

  return (
    <ChampionshipsEventsCarousel
      items={eventItems}
      renderCard={renderEventCard}
      surface="home"
      title={t('s3.competitions.homeStrip.heading')}
      subtitle={t('s3.competitions.homeStrip.subheading')}
    />
  );
}
