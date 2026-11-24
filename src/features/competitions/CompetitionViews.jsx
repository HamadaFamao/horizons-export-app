import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Gift, Crown, Coins, Car, Gem, Frame, BadgeCheck, ArrowUpRight, Info, Clock3, Pause, Play } from 'lucide-react';
import { competitionPath, countdown, durationText, isCoinScored, quantityText, rankGapInfo, rewardDetail, rewardName, safeArtwork, scoringContract, GIFT_ACCEPTANCE_V1, rankingPresentation, statusText, tierForRank, winnerCount } from './model';
import { resolveRewardItem } from './RewardCatalogPicker';
import { useCompetition } from './CompetitionContext';
import './competitions.css';
import CompetitorAvatar from './CompetitorAvatar';
import AvatarFrame from '../accessories/AvatarFrame';
import './championship-stage.css';
import {competitorProfilePath} from './identities';
const rewardIcons = { coins: Coins, vip: Crown, vehicle: Car, accessory: Gem, profile_frame: Frame, title_badge: BadgeCheck };
export function PreviewNotice() {
  const { adapter, arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  return adapter.kind === 'local-preview' ? <aside className="champ-preview" role="note"><Info size={16} aria-hidden="true"/>{t('s3.competitions.views.previewNotice', langOpts)}</aside> : null;
}
export function QueryState({ query, children, admin = false }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  if (query.loading) return <div className="champ-empty" role="status">{t('s3.competitions.views.loading', langOpts)}</div>;
  if (query.error && !query.data) return <div className="champ-empty" role="alert"><h2>{t('s3.competitions.views.loadErrorTitle', langOpts)}</h2><p>{t('s3.competitions.views.loadErrorBody', langOpts)}</p><button className="champ-button" onClick={query.refresh}>{t('s3.competitions.views.retry', langOpts)}</button></div>;
  if (!query.data?.available) return <div className="champ-empty"><Trophy size={38}/><h2>{t('s3.competitions.views.unavailableTitle', langOpts)}</h2><p>{admin ? t('s3.competitions.views.unavailableAdminBody', langOpts) : t('s3.competitions.views.unavailablePublicBody', langOpts)}</p><button className="champ-button champ-button--quiet" onClick={query.refresh}>{t('s3.competitions.views.refresh', langOpts)}</button></div>;
  return <>{query.error && <p className="champ-warning" role="alert">{t('s3.competitions.views.refreshFailed', langOpts)}<button onClick={query.refresh}>{t('s3.competitions.views.retryAgain', langOpts)}</button></p>}{children}</>;
}
export function GiftArtwork({ gift, small = false }) {
  const [failed, setFailed] = useState(false);
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const giftName = (arabic || i18n.language?.startsWith('ar')) ? (gift?.name_ar || gift?.name_en) : (gift?.name_en || gift?.name_ar);
  const image = safeArtwork(gift?.icon_url);
  return <div className={'champ-gift-art' + (small ? ' champ-gift-art--small' : '')}>
    {image && !failed ? <img src={image} alt={giftName || ''} onError={() => setFailed(true)}/> :
      gift?.preview_symbol ? <span className="champ-gift-symbol" role="img" aria-label={t('s3.competitions.views.sampleArtworkAria', { name: giftName || '', ...langOpts })}>{gift.preview_symbol}</span> : <Gift size={small ? 38 : 84} aria-label={t('s3.competitions.views.giftArtworkUnavailable', langOpts)}/>}
  </div>;
}
export function BannerArtwork({ banner, className }) {
  const src = safeArtwork(banner?.image_url);
  return src ? <img className={className} src={src} alt="" aria-hidden="true" onError={e => { e.currentTarget.hidden = true; }}/> : null;
}
export function CycleStatus({ cycle }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  return <span className={'champ-status champ-status--' + cycle.state}>{cycle.state === 'active' && <span className="champ-live-dot"/>}{scoringContract(cycle) === GIFT_ACCEPTANCE_V1 && cycle.state === 'settlement_pending' && !cycle.cancellation_reason ? t('s3.competitions.status.endedSeeRanking', langOpts) : statusText(cycle.cancellation_reason ? 'cancelled' : cycle.state, arabic)}</span>;
}
export function Countdown({ cycle, now }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const value = countdown(cycle, now);
  const labels = {
    starts: t('s3.competitions.countdown.startsIn', langOpts),
    ends: t('s3.competitions.countdown.endsIn', langOpts),
    refresh: t('s3.competitions.countdown.awaitingUpdate', langOpts),
    draft: t('s3.competitions.countdown.notScheduled', langOpts),
    syncing: t('s3.competitions.countdown.syncingTime', langOpts),
    settlement_pending: scoringContract(cycle) === GIFT_ACCEPTANCE_V1 ? t('s3.competitions.status.endedSeeRanking', langOpts) : t('s3.competitions.status.settlementPending', langOpts),
    settled: t('s3.competitions.countdown.finalResults', langOpts),
    archived: t('s3.competitions.countdown.savedInHistory', langOpts),
    cancelled: t('s3.competitions.countdown.cancelled', langOpts),
  };
  return <div className="champ-countdown" data-countdown={value.kind}><Clock3 size={16} aria-hidden="true"/><span>{labels[value.kind]}</span>{value.seconds > 0 && <strong dir={arabic || i18n.language?.startsWith('ar') ? 'rtl' : 'ltr'}>{durationText(value.seconds, arabic)}</strong>}</div>;
}
export function CompetitionCard({ cycle, now }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const grand = isCoinScored(cycle);
  const giftName = grand
    ? t('s3.competitions.grand.scoringHint', langOpts)
    : (arabic || i18n.language?.startsWith('ar'))
      ? (cycle.gift_snapshot?.name_ar || cycle.gift_snapshot?.name_en)
      : (cycle.gift_snapshot?.name_en || cycle.gift_snapshot?.name_ar);
  const ctaText = !cycle.cancellation_reason && ['settled', 'archived'].includes(cycle.state)
    ? t('s3.competitions.card.viewResults', langOpts)
    : t('s3.competitions.card.exploreChampionship', langOpts);
  return <Link className={'champ-card champ-card--' + cycle.state} to={competitionPath(cycle.id)}>
    <div className="champ-card-top"><CycleStatus cycle={cycle}/><ArrowUpRight size={19} aria-hidden="true"/></div>
    <div className="champ-card-content">{grand ? <Crown size={34} aria-hidden="true"/> : <GiftArtwork key={cycle.gift_snapshot?.icon_url} gift={cycle.gift_snapshot} small/>}<div><small>{grand ? t('s3.competitions.grand.eyebrow', langOpts) : t('s3.competitions.card.eyebrow', langOpts)}</small><h3>{cycle.title}</h3><p>{giftName}</p></div></div>
    <Countdown cycle={cycle} now={now}/><span className="champ-card-cta">{ctaText} <span aria-hidden="true">↗</span></span>
  </Link>;
}
export function RewardPackage({ rewards, catalog = [] }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  if (!rewards?.length) return <p className="champ-muted">{t('s3.competitions.rewards.notConfiguredYet', langOpts)}</p>;
  return <ul className="champ-reward-list">{rewards.map((r, i) => {
    const Icon = rewardIcons[r.kind] || Gift;
    const item = resolveRewardItem(r, catalog);
    const src = safeArtwork(item?.image_url);
    const itemName = item?.localizedName || rewardName(r, arabic);
    const isFrame = r.kind === 'profile_frame' || item?.subtype === 'avatar_frame';
    const isVehicle = r.kind === 'vehicle' || item?.subtype === 'vehicle';
    const artVariant = r.kind === 'coins'
      ? 'coins'
      : r.kind === 'vip'
        ? 'vip'
        : isFrame
          ? 'frame'
          : isVehicle
            ? 'vehicle'
            : 'cosmetic';
    return (
      <li key={i} data-reward-kind={r.kind} data-reward-subtype={item?.subtype || r.kind}>
        <span className={`champ-reward-art champ-reward-art--${artVariant}`}>
          {isFrame && item && src ? (
            <AvatarFrame item={item} animated compact>
              <span className="champ-reward-avatar-core" aria-hidden="true">
                <Crown size={15} />
              </span>
            </AvatarFrame>
          ) : src ? (
            <img src={src} alt={itemName || ''} loading="lazy" onError={e => { e.currentTarget.hidden = true; }}/>
          ) : r.kind === 'vip' ? (
            <span className="champ-reward-vip-emblem" aria-hidden="true">
              <Crown size={20} />
              <small>{`V${r.tier || ''}`}</small>
            </span>
          ) : (
            <Icon size={24} aria-hidden="true"/>
          )}
        </span>
        <span className="champ-reward-copy">
          <strong>{itemName}</strong>
          <small>{rewardDetail(r, arabic)}</small>
          {!src && !['coins', 'vip'].includes(r.kind) && <small>{t('s3.competitions.rewards.artworkPlaceholder', langOpts)}</small>}
        </span>
      </li>
    );
  })}</ul>;
}
export function RewardsView({ cycle, mode, catalog = [] }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const tiers = (cycle.reward_tiers || []).filter(tier => tier.mode === mode);
  const rankBand = tier => (tier.rank_from === 1 ? 'gold' : tier.rank_from === 2 ? 'silver' : tier.rank_from === 3 ? 'bronze' : 'amethyst');
  const rankMedal = tier => (tier.rank_from === 1 ? '🥇' : tier.rank_from === 2 ? '🥈' : tier.rank_from === 3 ? '🥉' : '🏅');
  return <div className="champ-rewards"><h3>{mode === 'sender' ? t('s3.competitions.rewards.senderRewards', langOpts) : t('s3.competitions.rewards.receiverRewards', langOpts)}</h3>
    {mode === 'receiver' && tiers.length > 0 && <p className="champ-muted">{t('s3.competitions.rewards.receiverSeparateNote', langOpts)}</p>}
    <div className="champ-reward-tiers">{tiers.map(tier => <section className="champ-reward-tier" data-rank-band={rankBand(tier)} key={tier.id}><h4><span className="champ-tier-medal" aria-hidden="true">{rankMedal(tier)}</span><span>{t('s3.competitions.rewards.rankHeading', { rank: tier.rank_from === tier.rank_to ? tier.rank_from : tier.rank_from + '–' + tier.rank_to, ...langOpts })}</span></h4><RewardPackage rewards={tier.rewards} catalog={catalog}/></section>)}</div>
    {!tiers.length && <p className="champ-muted">{cycle.is_trial ? t('s3.competitions.rewards.trialNoRewards', langOpts) : t('s3.competitions.rewards.positionsNotConfigured', langOpts)}</p>}
  </div>;
}
export function RulesView({ cycle }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const grand = isCoinScored(cycle);
  return <div className="champ-rules"><h3>{t('s3.competitions.rules.title', langOpts)}</h3>
    <p>{grand ? t('s3.competitions.grand.rulesPointsDefinition', langOpts) : t('s3.competitions.rules.pointsDefinition', langOpts)}</p>
    {scoringContract(cycle) === GIFT_ACCEPTANCE_V1 ? <>
      <p>{t('s3.competitions.rules.acceptanceWindow', langOpts)}</p>
      <p>{t('s3.competitions.rules.acceptanceProvisional', langOpts)}</p>
    </> : scoringContract(cycle) === 'settled_at' ? <p>{t('s3.competitions.rules.settledAtWindow', langOpts)}</p> : <p className="champ-warning">{t('s3.competitions.rules.contractUnavailable', langOpts)}</p>}

    <p>{t('s3.competitions.rules.ties', langOpts)}</p>
    <p>{grand ? t('s3.competitions.grand.rulesExclusive', langOpts) : t('s3.competitions.rules.vip', langOpts)}</p>
    <p>{t('s3.competitions.rules.staff', langOpts)}</p>
    {cycle.eligibility_text && <p>{cycle.eligibility_text}</p>}
  </div>;
}
export function ModeTabs({ mode, onChange }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const modes = ['sender', 'receiver'];
  return <div className="champ-tabs" role="tablist" aria-label={t('s3.competitions.tabs.ariaLabel', langOpts)}>
    {modes.map((m, i) => <button key={m} id={'champ-tab-' + m} role="tab" type="button" tabIndex={mode === m ? 0 : -1} aria-selected={mode === m} aria-controls="champ-leaderboard-panel" onClick={() => onChange(m)} onKeyDown={e => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) { e.preventDefault(); const next = e.key === 'Home' ? 'sender' : e.key === 'End' ? 'receiver' : modes[1 - i]; onChange(next); document.getElementById('champ-tab-' + next)?.focus(); }
    }}>{m === 'sender' ? t('s3.competitions.tabs.senders', langOpts) : t('s3.competitions.tabs.receivers', langOpts)}</button>)}
  </div>;
}
export function Leaderboard({ result, cycle, mode, tools = null, active = true }) {
  const [motionPaused, setMotionPaused] = useState(false);
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const { final, rewards } = rankingPresentation(cycle, result);
  const grand = isCoinScored(cycle);
  const label = grand
    ? (mode === 'sender' ? t('s3.competitions.board.coinsSent', langOpts) : t('s3.competitions.board.coinsReceived', langOpts))
    : (mode === 'sender' ? t('s3.competitions.board.giftsSent', langOpts) : t('s3.competitions.board.giftsReceived', langOpts));
  const count = winnerCount(cycle.reward_tiers, mode);
  const own = result.my_entry;
  const motionLabel = motionPaused ? t('s3.competitions.board.playAnimation', langOpts) : t('s3.competitions.board.pauseAnimation', langOpts);
  const row = (r, mine = false, podium = false) => {
    const tier = tierForRank(cycle.reward_tiers, mode, r.rank), name = r.display_name || t('s3.competitions.board.competitorFallback', langOpts);
    const profile = result.identity_state === 'available' && r.display_name && !r.profile_hidden && r.profile_path === competitorProfilePath(r.user_id) ? r.profile_path : null;
    const Person = profile ? Link : 'div';
    const placementLabel = tier
      ? (final ? t('s3.competitions.board.winner', langOpts) : t('s3.competitions.board.prizeProvisional', langOpts))
      : t('s3.competitions.board.outsidePrize', langOpts);
    return <div key={r.user_id} className={'champ-rank-row' + (tier ? ' champ-rank-row--prize' : '') + (mine ? ' champ-rank-row--mine' : '') + (podium ? ' champ-rank-row--stage' : '')} data-rank={r.rank} data-prize={Boolean(tier)} data-profile-hidden={r.profile_hidden ? 'true' : 'false'}>
      {!podium && <span className={'champ-rank-number' + (r.rank <= 3 ? ' champ-rank-number--podium' : '')}>{r.rank <= 3 ? <><Trophy size={17} aria-hidden="true"/>{r.rank}</> : r.rank}</span>}
      <Person className="champ-competitor" {...(profile ? { to: profile, 'aria-label': t('s3.competitions.board.viewProfileAria', { name, ...langOpts }) } : {})}>
      {podium || (tier && r.rank <= 10) ? <AvatarFrame rank={r.rank} animated={podium} compact={!podium}><CompetitorAvatar preview={result.identity_state === 'available' ? r.avatar_preview : null} priority={podium?'podium':undefined} active={active} revision={result.identity_valid_until} name={name} src={result.identity_state === 'available' ? r.avatar_url : null}/></AvatarFrame> : <CompetitorAvatar preview={result.identity_state === 'available' ? r.avatar_preview : null} priority={podium?'podium':undefined} active={active} revision={result.identity_valid_until} name={name} src={result.identity_state === 'available' ? r.avatar_url : null}/>}

      {podium && <span className="champ-rank-number champ-rank-number--podium">{r.rank}</span>}
      <span className="champ-person"><strong title={name}><bdi dir="auto">{name}</bdi>{mine && <span> · {t('s3.competitions.board.you', langOpts)}</span>}</strong><small>{placementLabel}</small></span>
      </Person>
      <span className="champ-score"><strong className={grand ? 'champ-score-coins' : undefined}>{grand && <Coins size={15} aria-hidden="true"/>}{quantityText(r.score, arabic)}</strong><small>{label}</small></span>
    </div>;
  };
  const finalNote = rewards === 'granted'
    ? t('s3.competitions.board.finalGranted', langOpts)
    : rewards === 'pending'
      ? t('s3.competitions.board.finalPending', langOpts)
      : t('s3.competitions.board.finalUnconfirmed', langOpts);
  const cutoff = grand ? (count || 3) : (count || 10);
  const gap = !final ? rankGapInfo({ mode, rows: result.rows, myEntry: own, prizeCutoff: cutoff }) : null;
  const gapMessage = gap
    ? gap.status === 'leader'
      ? (gap.leadOverSecond > 0
          ? t(grand ? 's3.competitions.rankGap.leadingByCoins' : 's3.competitions.rankGap.leadingBy', { count: quantityText(gap.leadOverSecond, arabic), ...langOpts })
          : t('s3.competitions.rankGap.leadingSolo', langOpts))
      : gap.status === 'unranked_open_top10'
        ? t(grand ? 's3.competitions.rankGap.enterGrandTop3' : 's3.competitions.rankGap.enterWithOne', langOpts)
        : gap.status === 'unranked_top10_cut'
          ? t(grand ? 's3.competitions.rankGap.enterCutoffCoins' : 's3.competitions.rankGap.enterTopTen', { count: quantityText(gap.delta, arabic), rank: gap.targetRank, ...langOpts })
          : t(grand ? 's3.competitions.rankGap.overtakeRankCoins' : 's3.competitions.rankGap.overtakeRank', { count: quantityText(gap.delta, arabic), rank: gap.targetRank, ...langOpts })
    : null;
  return <div className="champ-board" data-motion={motionPaused ? 'paused' : 'playing'}>
    <div className="champ-board-heading sr-only"><div><h2>{final ? t('s3.competitions.board.finalLeaderboardHeading', langOpts) : t('s3.competitions.board.leaderboardHeading', langOpts)}</h2><p>{t('s3.competitions.board.visibleSummary', { limit: cycle.leaderboard_display_limit, count, ...langOpts })}</p></div><span className="champ-board-caption"><Trophy size={15}/>{count ? t('s3.competitions.board.prizeZone', langOpts) : t('s3.competitions.board.rankingOnly', langOpts)}</span></div>
    {final && <p className="champ-final-note" data-reward-status={rewards}>{finalNote}</p>}
    <div className="champ-place-strip">
      <section className="champ-own-line" aria-label={t('s3.competitions.board.yourRankAria', langOpts)} data-rank={own?.rank}>
        <h3>{t('s3.competitions.board.yourPlaceTitle', langOpts)}</h3>
        {own ? <span className="champ-own-facts"><strong>#{own.rank}</strong><span>{quantityText(own.score, arabic)} {label}</span>{own.rank > cycle.leaderboard_display_limit && <span className="sr-only">{t('s3.competitions.board.outsideVisibleNote', langOpts)}</span>}</span> : <span className="champ-unranked" title={t('s3.competitions.board.unrankedHint', langOpts)}>—</span>}
      </section>
      <div className="champ-board-actions">{result.rows.some(r => r.rank <= 3) && <button type="button" className="champ-motion-button" aria-label={motionLabel} title={motionLabel} aria-pressed={motionPaused} onClick={() => setMotionPaused(v => !v)}>{motionPaused ? <Play size={15}/> : <Pause size={15}/>}</button>}{tools}</div>
    </div>
    {gapMessage && <p className="champ-rank-gap" data-gap-status={gap.status}><Trophy size={15} aria-hidden="true"/><span>{gapMessage}</span></p>}
    <p className="sr-only">{t('s3.competitions.board.scoreSrNote', langOpts)}</p>
    <ol className="champ-rank-list" data-has-podium={result.rows.some(r => r.rank <= 3)} aria-label={t('s3.competitions.board.rankedCompetitorsAria', langOpts)}>{result.rows.map(r => <li key={r.user_id} value={r.rank} className={r.rank <= 3 ? 'champ-podium-entry champ-podium-entry--' + r.rank : 'champ-standing-entry'}>{row(r, own?.user_id === r.user_id, r.rank <= 3)}</li>)}</ol>
    {!result.rows.length && <div className="champ-empty"><Gift size={30}/><h3>{t('s3.competitions.board.emptyTitle', langOpts)}</h3><p>{t('s3.competitions.board.emptyBody', langOpts)}</p></div>}
  </div>;
}
