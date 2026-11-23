import React from 'react';
import { Link } from 'react-router-dom';
import ChampionshipsEventsCarousel from './ChampionshipsEventsCarousel';
import { ChampionshipHero, ChampionshipInfo, WEEKLY_PATH } from './ChampionshipPresentation';
import { competitionPath } from './model';

export function CompetitionBanner({ cycle = null, now }) {
  return (
    <article className="competition-promotion">
      <Link to={cycle ? competitionPath(cycle.id) : WEEKLY_PATH} className="competition-banner">
        <ChampionshipHero cycle={cycle} now={now} compact />
      </Link>
      <div className="competition-promotion-info">
        <ChampionshipInfo cycle={cycle} />
      </div>
    </article>
  );
}

export default function CompetitionRoomsCarousel({ items = [], arabic = false, renderCard }) {
  return (
    <ChampionshipsEventsCarousel
      items={items}
      renderCard={renderCard}
      surface="rooms"
    />
  );
}
