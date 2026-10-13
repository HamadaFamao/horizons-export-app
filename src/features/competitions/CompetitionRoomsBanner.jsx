import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import RoomsBannerCarousel from '@/components/visual/RoomsBannerCarousel';
import { useCompetition, useCompetitionQuery, useServerNow, useDeadlineRefresh } from './CompetitionContext';
import { ChampionshipHero, ChampionshipInfo, featuredWeekly, WEEKLY_PATH } from './ChampionshipPresentation';
import { competitionPath } from './model';
export function CompetitionBanner({ cycle = null, now }) {
  return <article className="competition-promotion">
    <Link to={cycle ? competitionPath(cycle.id) : WEEKLY_PATH} className="competition-banner"><ChampionshipHero cycle={cycle} now={now} compact/></Link>
    <div className="competition-promotion-info"><ChampionshipInfo cycle={cycle}/></div>
  </article>;
}
export default function CompetitionRoomsCarousel({ items = [], arabic = false, renderCard }) {
  const { adapter } = useCompetition();
  const load = useCallback(signal => adapter.listCompetitions({ signal }), [adapter]);
  const query = useCompetitionQuery(load, 'rooms-promotion');
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  const cycle = !query.error ? featuredWeekly(query.data?.competitions) : null;
  useDeadlineRefresh(cycle, now, query.refresh);
  // The public introduction remains reachable before the first cycle is published.
  // Errors never transform stale data into an announced date, Gift or score.
  const slides = [{ id: 'competition:weekly-gift', championship: true }, ...items];
  return <RoomsBannerCarousel items={slides} arabic={arabic} renderCard={item => item.championship ? <CompetitionBanner cycle={cycle} now={now}/> : renderCard(item)}/>;
}
