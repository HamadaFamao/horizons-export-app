import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, ArrowUpRight } from 'lucide-react';
import RoomsBannerCarousel from '@/components/visual/RoomsBannerCarousel';
import { useCompetition, useCompetitionQuery, useServerNow } from './CompetitionContext';
import { BannerArtwork, GiftArtwork } from './CompetitionViews';
import { competitionPath } from './model';
export function CompetitionBanner({ cycle, arabic = false }) {
  const { adapter } = useCompetition();
  return <Link to={competitionPath(cycle.id)} className="competition-banner">
    <BannerArtwork banner={cycle.banner} className="competition-banner-backdrop"/><div className="competition-banner-copy"><small><Trophy size={15}/>{adapter.kind === 'local-preview' ? (arabic ? 'بطولة تجريبية محلية' : 'LOCAL CHAMPIONSHIP PREVIEW') : (arabic ? 'بطولة الأسبوع' : 'THIS WEEK’S CHAMPIONSHIP')}</small><strong>{cycle.title}</strong><span>{arabic ? 'هدية الأسبوع: ' : 'This week’s Gift: '}{arabic ? cycle.gift_snapshot.name_ar || cycle.gift_snapshot.name_en : cycle.gift_snapshot.name_en}</span><b>{arabic ? 'اكتشف ترتيبك' : 'Find your place'} <ArrowUpRight size={17}/></b></div><GiftArtwork gift={cycle.gift_snapshot} small/>
  </Link>;
}
// Same RoomsBannerCarousel used by DisplayLocation. Only this new card gets safe composition.
export default function CompetitionRoomsCarousel({ items = [], arabic = false, renderCard }) {
  const { adapter } = useCompetition();
  const load = useCallback(signal => adapter.listCompetitions({ signal }), [adapter]);
  const query = useCompetitionQuery(load, 'rooms-promotion');
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  const active = !query.error && query.data?.competitions?.find(c => c.state === 'active' && c.competition_type === 'weekly_gift' && now >= Date.parse(c.starts_at) && now < Date.parse(c.ends_at));
  const slides = active ? [{ id: 'competition:' + active.id, competition: active }, ...items] : items;
  if (!slides.length) return null;
  return <RoomsBannerCarousel items={slides} arabic={arabic} renderCard={item => item.competition ? <CompetitionBanner cycle={item.competition} arabic={arabic}/> : renderCard(item)}/>;
}
