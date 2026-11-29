import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Trophy,
  Gift,
  Crown,
  Coins,
  Car,
  Gem,
  Frame,
  BadgeCheck,
  ArrowUpRight,
  Info,
  Clock3,
  Pause,
  Play,
  Mic,
  Radio,
  Flame,
  Eye,
  Users,
  MessageSquare,
  UserPlus,
  Swords,
  Star,
  Award,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Film,
  Heart,
  Bookmark,
  Share2,
  X,
} from 'lucide-react';
import {
  CAREER_HONOR_TIERS,
  CREATOR_HONOR_TIERS,
  broadcasterHorizon,
  competitionPath,
  countdown,
  creatorHorizon,
  creatorHonorTierMeta,
  durationText,
  honorTierMeta,
  isBroadcaster,
  isCoinScored,
  isVideoCreator,
  isVoiceRooms,
  quantityText,
  rankGapInfo,
  rewardDetail,
  rewardName,
  safeArtwork,
  scoringContract,
  GIFT_ACCEPTANCE_V1,
  rankingPresentation,
  statusText,
  tierForRank,
  winnerCount,
} from './model';
import { resolveRewardItem } from './RewardCatalogPicker';
import { useStoreRewardCatalog } from './useStoreRewardCatalog';
import { useCompetition } from './CompetitionContext';
import { DEFAULT_AVATAR } from '@/lib/constants';
import './competitions.css';
import CompetitorAvatar from './CompetitorAvatar';
import AvatarFrame from '../accessories/AvatarFrame';
import HonorTierBadgeIcon from './HonorTierBadgeIcon';
const VehicleEntranceOverlay = lazy(() => import('@/components/cosmetics/VehicleEntranceOverlay'));
import './championship-stage.css';
import { competitorProfilePath } from './identities';
const rewardIcons = {
  coins: Coins,
  vip: Crown,
  vehicle: Car,
  accessory: Gem,
  profile_frame: Frame,
  title_badge: BadgeCheck,
  honor_stars: Star,
};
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
  const creator = isVideoCreator(cycle);
  const broadcaster = !creator && isBroadcaster(cycle);
  const voiceRooms = !creator && !broadcaster && isVoiceRooms(cycle);
  const grand = !creator && !broadcaster && !voiceRooms && isCoinScored(cycle);
  const giftName = creator
    ? t('s3.competitions.creators.engagementBadge', langOpts)
    : broadcaster
      ? t('s3.competitions.broadcasters.engagementBadge', langOpts)
      : voiceRooms
        ? t('s3.competitions.voiceRooms.scoringHint', langOpts)
        : grand
          ? t('s3.competitions.grand.scoringHint', langOpts)
          : (arabic || i18n.language?.startsWith('ar'))
            ? (cycle.gift_snapshot?.name_ar || cycle.gift_snapshot?.name_en)
            : (cycle.gift_snapshot?.name_en || cycle.gift_snapshot?.name_ar);
  const ctaText = !cycle.cancellation_reason && ['settled', 'archived'].includes(cycle.state)
    ? t('s3.competitions.card.viewResults', langOpts)
    : t('s3.competitions.card.exploreChampionship', langOpts);
  return <Link className={'champ-card champ-card--' + cycle.state + (creator ? ' champ-card--creator' : '')} to={competitionPath(cycle.id)}>
    <div className="champ-card-top"><CycleStatus cycle={cycle}/><ArrowUpRight size={19} aria-hidden="true"/></div>
    <div className="champ-card-content">{creator ? <Film size={34} aria-hidden="true"/> : broadcaster ? <Radio size={34} aria-hidden="true"/> : voiceRooms ? <Mic size={34} aria-hidden="true"/> : grand ? <Crown size={34} aria-hidden="true"/> : <GiftArtwork key={cycle.gift_snapshot?.icon_url} gift={cycle.gift_snapshot} small/>}<div><small>{creator ? t('s3.competitions.creators.eyebrow', langOpts) : broadcaster ? t('s3.competitions.broadcasters.eyebrow', langOpts) : voiceRooms ? t('s3.competitions.voiceRooms.eyebrow', langOpts) : grand ? t('s3.competitions.grand.eyebrow', langOpts) : t('s3.competitions.card.eyebrow', langOpts)}</small><h3>{cycle.title}</h3><p>{giftName}</p></div></div>
    <Countdown cycle={cycle} now={now}/><span className="champ-card-cta">{ctaText} <span aria-hidden="true">↗</span></span>
  </Link>;
}
function RewardArtworkThumb({ reward, item, src, itemName, isFrame, artVariant, Icon }) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  return (
    <span className={`champ-reward-art champ-reward-art--${artVariant}`}>
      {isFrame && item && src && !imgFailed ? (
        <AvatarFrame item={{ ...item, image_url: src }} animated compact>
          <span className="champ-reward-avatar-core" aria-hidden="true">
            <Crown size={15} />
          </span>
        </AvatarFrame>
      ) : src && !imgFailed ? (
        <img
          src={src}
          alt={itemName || ''}
          loading="lazy"
          onError={() => setImgFailed(true)}
        />
      ) : reward.kind === 'vip' ? (
        <span className="champ-reward-vip-emblem" aria-hidden="true">
          <Crown size={20} />
          <small>{`V${reward.tier || ''}`}</small>
        </span>
      ) : (
        <Icon size={24} aria-hidden="true" />
      )}
    </span>
  );
}

export function RewardPackage({ rewards, catalog = [], creatorMode = false }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const liveCatalog = useStoreRewardCatalog(catalog);
  const [previewVehicle, setPreviewVehicle] = useState(null);
  const [previewHost, setPreviewHost] = useState(null);
  if (!rewards?.length) return <p className="champ-muted">{t('s3.competitions.rewards.notConfiguredYet', langOpts)}</p>;
  return (
    <>
      <ul className="champ-reward-list">{rewards.map((r, i) => {
        const Icon = rewardIcons[r.kind] || Gift;
        const item = resolveRewardItem(r, liveCatalog);
        const src = safeArtwork(item?.image_url);
        const itemName = item?.localizedName || (r.kind === 'honor_stars' && creatorMode ? t('s3.competitions.creators.honorStarsLabel', langOpts) : rewardName(r, arabic));
        const isFrame = r.kind === 'profile_frame' || item?.subtype === 'avatar_frame';
        const isVehicle = r.kind === 'vehicle' || item?.subtype === 'vehicle';
        const canPreviewVehicle = isVehicle && Boolean(safeArtwork(item?.style_meta?.video_url));
        const artVariant = r.kind === 'coins'
          ? 'coins'
          : r.kind === 'vip'
            ? 'vip'
            : r.kind === 'honor_stars'
              ? (creatorMode ? 'honor-creator' : 'honor')
              : isFrame
                ? 'frame'
                : isVehicle
                  ? 'vehicle'
                  : 'cosmetic';
        return (
          <li key={i} data-reward-kind={r.kind} data-reward-subtype={item?.subtype || r.kind}>
            <RewardArtworkThumb
              reward={r}
              item={item}
              src={src}
              itemName={itemName}
              isFrame={isFrame}
              artVariant={artVariant}
              Icon={Icon}
            />
            <span className="champ-reward-copy">
              <strong>{itemName}</strong>
              <small>{rewardDetail(r, arabic)}</small>
              {!src && !['coins', 'vip', 'honor_stars'].includes(r.kind) && <small>{t('s3.competitions.rewards.artworkPlaceholder', langOpts)}</small>}
            </span>
            {canPreviewVehicle && (
              <button
                type="button"
                className="champ-reward-vehicle-play"
                aria-label={t('s3.competitions.rewards.previewVehicleAria', langOpts)}
                onClick={() => setPreviewVehicle(item)}
              >
                <Play size={12} fill="currentColor" aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}</ul>
      {previewVehicle && typeof document !== 'undefined' && createPortal(
        <div
          className="champ-vehicle-preview-host"
          role="dialog"
          aria-modal="true"
          aria-label={previewVehicle.localizedName || previewVehicle.name || t('s3.competitions.rewards.previewVehicleAria', langOpts)}
          onClick={() => setPreviewVehicle(null)}
        >
          <button
            type="button"
            className="champ-vehicle-preview-close"
            aria-label={t('s3.competitions.rewards.closeModal', langOpts)}
            onClick={e => {
              e.stopPropagation();
              setPreviewVehicle(null);
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
          <div className="champ-vehicle-preview-stage" ref={setPreviewHost}>
            {previewHost && (
              <Suspense fallback={null}>
                <VehicleEntranceOverlay
                  entrance={{
                    ...previewVehicle,
                    user_name: previewVehicle.localizedName || previewVehicle.name || previewVehicle.name_ar,
                  }}
                  container={previewHost}
                  onComplete={() => setPreviewVehicle(null)}
                />
              </Suspense>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

const ROOM_WINNER_BADGE_KEYS = {
  1: ['gold', '🥇', 's2.roomsLobby.dailyWinnerRank1'],
  2: ['silver', '🥈', 's2.roomsLobby.dailyWinnerRank2'],
  3: ['bronze', '🥉', 's2.roomsLobby.dailyWinnerRank3'],
};

export function HonorLadderSection({ track = 'broadcaster', locale, t, langOpts }) {
  const isCreator = track === 'video_creator';
  const tiers = isCreator ? CREATOR_HONOR_TIERS : CAREER_HONOR_TIERS;
  const prefix = isCreator ? 's3.competitions.creators' : 's3.competitions.broadcasters';
  return (
    <section
      className={`champ-honor-ladder-section${isCreator ? ' champ-honor-ladder-section--creator' : ''}`}
      aria-label={t(`${prefix}.ladderTitle`, langOpts)}
    >
      <header className="champ-honor-ladder-head">
        <h4>
          {isCreator ? <Film size={16} aria-hidden="true" /> : <Crown size={16} aria-hidden="true" />}
          <span>{t(`${prefix}.ladderTitle`, langOpts)}</span>
        </h4>
        <p className="champ-muted">{t(`${prefix}.ladderSubtitle`, langOpts)}</p>
      </header>
      <div className="champ-honor-ladder-grid">
        {tiers.map(tierObj => (
          <article key={tierObj.tier} className={`champ-honor-tier-card champ-honor-tier-card--${tierObj.tone}${isCreator ? ' champ-honor-tier-card--creator' : ''}`}>
            <div className="champ-honor-tier-top">
              <span className="champ-honor-tier-badge">
                <HonorTierBadgeIcon
                  track={track}
                  tier={tierObj.tier}
                  size={24}
                  fallback={<Star size={12} aria-hidden="true" />}
                />
                <span>T{tierObj.tier}</span>
              </span>
              <span className="champ-honor-tier-stars" dir="ltr">
                {t(`${prefix}.starsRequiredLabel`, {
                  stars: Number(tierObj.minStars).toLocaleString(locale),
                  ...langOpts,
                })}
              </span>
            </div>
            <h5>{t(tierObj.titleKey, langOpts)}</h5>
            <p>{t(tierObj.perkKey, langOpts)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function RewardsView({ cycle, mode, catalog = [] }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const locale = i18n.resolvedLanguage || i18n.language || (arabic ? 'ar' : 'en');
  const liveCatalog = useStoreRewardCatalog(catalog);
  const creatorMode = isVideoCreator(cycle) || mode === 'creator';
  const broadcasterMode = !creatorMode && (isBroadcaster(cycle) || mode === 'broadcaster');
  const voiceRooms = !creatorMode && !broadcasterMode && (isVoiceRooms(cycle) || mode === 'room');
  const effectiveMode = creatorMode ? 'creator' : broadcasterMode ? 'broadcaster' : voiceRooms ? 'room' : mode;
  const tiers = (cycle?.reward_tiers || []).filter(tier => tier.mode === effectiveMode);
  const hasBroadcasterCoins = broadcasterMode && tiers.some(tier => (tier.rewards || []).some(r => r.kind === 'coins' && Number(r.amount || 0) > 0));
  const hasCreatorCoins = creatorMode && tiers.some(tier => (tier.rewards || []).some(r => r.kind === 'coins' && Number(r.amount || 0) > 0));
  const cHorizon = creatorHorizon(cycle) || 'weekly';
  const cDefaultCap = cHorizon === 'yearly' ? 20000 : cHorizon === 'monthly' ? 6000 : cHorizon === 'weekly' ? 2000 : 500;
  const cGiftPct = Number(cycle?.creator_rules?.gift_coin_weight_pct ?? 20);
  const cGiftCap = Number(cycle?.creator_rules?.gift_points_cap_per_cycle ?? cDefaultCap);
  const rankBand = tier => (tier.rank_from === 1 ? 'gold' : tier.rank_from === 2 ? 'silver' : tier.rank_from === 3 ? 'bronze' : 'amethyst');
  const rankMedal = tier => (tier.rank_from === 1 ? '🥇' : tier.rank_from === 2 ? '🥈' : tier.rank_from === 3 ? '🥉' : '🏅');
  return <div className={`champ-rewards${creatorMode ? ' champ-rewards--creator' : ''}`}>
    <h3>
      {creatorMode
        ? t('s3.competitions.creators.rewardsTab', langOpts)
        : broadcasterMode
          ? t('s3.competitions.broadcasters.rewardsTab', langOpts)
          : voiceRooms
            ? t('s3.competitions.voiceRooms.rewardsTitle', langOpts)
            : effectiveMode === 'sender'
              ? t('s3.competitions.rewards.senderRewards', langOpts)
              : t('s3.competitions.rewards.receiverRewards', langOpts)}
    </h3>
    {creatorMode && (
      <>
        <div className="champ-bcast-rewards-badges">
          <span className="champ-bcast-rewards-badge champ-creator-rewards-badge--cumulative">
            <Star size={12} aria-hidden="true" />
            <span>{t('s3.competitions.creators.cumulativeBadge', langOpts)}</span>
          </span>
          <span className={`champ-bcast-rewards-badge ${hasCreatorCoins ? 'champ-bcast-rewards-badge--coins' : 'champ-bcast-rewards-badge--honors'}`}>
            <Coins size={12} aria-hidden="true" />
            <span>{t(hasCreatorCoins ? 's3.competitions.target.coinsEnabledBadge' : 's3.competitions.target.honorsOnlyBadge', langOpts)}</span>
          </span>
        </div>
        <p className="champ-muted champ-creator-rewards-scope">
          <strong>{t('s3.competitions.creators.rulesScopeTitle', langOpts)}:</strong>{' '}
          {t('s3.competitions.creators.rulesScopeBody', { pct: cGiftPct, cap: cGiftCap.toLocaleString(locale), ...langOpts })}
        </p>
      </>
    )}
    {broadcasterMode && (
      <div className="champ-bcast-rewards-badges">
        <span className="champ-bcast-rewards-badge champ-bcast-rewards-badge--cumulative">
          <Star size={12} aria-hidden="true" />
          <span>{t('s3.competitions.broadcasters.cumulativeBadge', langOpts)}</span>
        </span>
        <span className={`champ-bcast-rewards-badge ${hasBroadcasterCoins ? 'champ-bcast-rewards-badge--coins' : 'champ-bcast-rewards-badge--honors'}`}>
          <Coins size={12} aria-hidden="true" />
          <span>{t(hasBroadcasterCoins ? 's3.competitions.target.coinsEnabledBadge' : 's3.competitions.target.honorsOnlyBadge', langOpts)}</span>
        </span>
      </div>
    )}
    {voiceRooms && (
      <>
        <p className="champ-muted champ-rewards-badge-note">{t('s3.competitions.voiceRooms.rewardsBadgeNote', langOpts)}</p>
        <div className="champ-room-badges-showcase" aria-label={t('s2.roomsLobby.dailyWinnerBadgeHint', langOpts)}>
          {[1, 2, 3].map(rank => {
            const [band, medal, key] = ROOM_WINNER_BADGE_KEYS[rank];
            return (
              <div key={rank} className={`champ-room-badge-pill champ-room-badge-pill--${band}`}>
                <span aria-hidden="true">{medal}</span>
                <span>{t(key, langOpts)}</span>
              </div>
            );
          })}
        </div>
      </>
    )}
    {effectiveMode === 'receiver' && tiers.length > 0 && <p className="champ-muted">{t('s3.competitions.rewards.receiverSeparateNote', langOpts)}</p>}
    <div className="champ-reward-tiers">
      {tiers.map(tier => {
        const badgeInfo = voiceRooms && tier.rank_from >= 1 && tier.rank_from <= 3
          ? ROOM_WINNER_BADGE_KEYS[tier.rank_from]
          : null;
        return (
          <section className="champ-reward-tier" data-rank-band={rankBand(tier)} key={tier.id}>
            <h4>
              <span className="champ-tier-medal" aria-hidden="true">{rankMedal(tier)}</span>
              <span>{t('s3.competitions.rewards.rankHeading', { rank: tier.rank_from === tier.rank_to ? tier.rank_from : tier.rank_from + '–' + tier.rank_to, ...langOpts })}</span>
            </h4>
            <RewardPackage rewards={tier.rewards} catalog={liveCatalog} creatorMode={creatorMode}/>
            {badgeInfo && (
              <div className={`champ-tier-room-badge champ-tier-room-badge--${badgeInfo[0]}`}>
                <Crown size={13} aria-hidden="true" />
                <span>{t(badgeInfo[2], langOpts)}</span>
                <small>· {t('s2.roomsLobby.dailyWinnerBadgeHint', langOpts)}</small>
              </div>
            )}
          </section>
        );
      })}
    </div>
    {!tiers.length && <p className="champ-muted">{cycle?.is_trial ? t('s3.competitions.rewards.trialNoRewards', langOpts) : t('s3.competitions.rewards.positionsNotConfigured', langOpts)}</p>}
    {(broadcasterMode || creatorMode) && (
      <HonorLadderSection
        track={creatorMode ? 'video_creator' : 'broadcaster'}
        locale={locale}
        t={t}
        langOpts={langOpts}
      />
    )}
  </div>;
}
export function RulesView({ cycle }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const locale = i18n.resolvedLanguage || i18n.language || (arabic ? 'ar' : 'en');
  const creator = isVideoCreator(cycle);
  const broadcaster = !creator && isBroadcaster(cycle);
  const voiceRooms = !creator && !broadcaster && isVoiceRooms(cycle);
  const grand = !creator && !broadcaster && !voiceRooms && isCoinScored(cycle);
  const minSpeakers = Number(cycle?.room_rules?.min_qualified_speakers || 6);
  const minMinutes = Math.max(1, Math.round(Number(cycle?.room_rules?.min_unmuted_seconds || 600) / 60));

  if (creator) {
    const horizon = creatorHorizon(cycle) || 'weekly';
    const defaultVideos = horizon === 'yearly' ? 12 : horizon === 'monthly' ? 4 : horizon === 'weekly' ? 2 : 1;
    const defaultEngagers = horizon === 'yearly' ? 120 : horizon === 'monthly' ? 40 : horizon === 'weekly' ? 15 : 5;
    const defaultCap = horizon === 'yearly' ? 20000 : horizon === 'monthly' ? 6000 : horizon === 'weekly' ? 2000 : 500;
    const cMinVideos = Number(cycle?.creator_rules?.min_videos_count || defaultVideos);
    const cMinEngagers = Number(cycle?.creator_rules?.min_unique_engagers || defaultEngagers);
    const giftPct = Number(cycle?.creator_rules?.gift_coin_weight_pct ?? 20);
    const giftCap = Number(cycle?.creator_rules?.gift_points_cap_per_cycle ?? defaultCap);
    return <div className="champ-rules champ-rules--creator"><h3>{t('s3.competitions.creators.rulesScopeTitle', langOpts)}</h3>
      <p>{t('s3.competitions.creators.rulesScopeBody', { pct: giftPct, cap: giftCap.toLocaleString(locale), ...langOpts })}</p>
      <p>{t('s3.competitions.creators.qualificationGateHint', { videos: cMinVideos, engagers: cMinEngagers, ...langOpts })}</p>
      <p>{t('s3.competitions.creators.explainerNote', langOpts)}</p>
      <p>{t('s3.competitions.rules.ties', langOpts)}</p>
      <p>{t('s3.competitions.rules.staff', langOpts)}</p>
      {cycle.eligibility_text && <p>{cycle.eligibility_text}</p>}
    </div>;
  }

  if (broadcaster) {
    const horizon = broadcasterHorizon(cycle) || 'daily';
    const defaultMins = horizon === 'yearly' ? 1200 : horizon === 'monthly' ? 240 : horizon === 'weekly' ? 60 : 15;
    const defaultViewers = horizon === 'yearly' ? 120 : horizon === 'monthly' ? 40 : horizon === 'weekly' ? 15 : 5;
    const defaultCap = horizon === 'yearly' ? 20000 : horizon === 'monthly' ? 6000 : horizon === 'weekly' ? 2000 : 500;
    const bMinMins = Number(cycle?.broadcast_rules?.min_broadcast_minutes || defaultMins);
    const bMinViewers = Number(cycle?.broadcast_rules?.min_unique_viewers || defaultViewers);
    const giftPct = Number(cycle?.broadcast_rules?.gift_coin_weight_pct ?? 20);
    const giftCap = Number(cycle?.broadcast_rules?.gift_points_cap_per_cycle ?? defaultCap);
    return <div className="champ-rules"><h3>{t('s3.competitions.broadcasters.rulesScopeTitle', langOpts)}</h3>
      <p>{t('s3.competitions.broadcasters.rulesScopeBody', { pct: giftPct, cap: giftCap.toLocaleString(locale), ...langOpts })}</p>
      <p>{t('s3.competitions.broadcasters.qualificationGateHint', { minutes: bMinMins, viewers: bMinViewers, ...langOpts })}</p>
      <p>{t('s3.competitions.broadcasters.explainerNote', langOpts)}</p>
      <p>{t('s3.competitions.rules.ties', langOpts)}</p>
      <p>{t('s3.competitions.rules.staff', langOpts)}</p>
      {cycle.eligibility_text && <p>{cycle.eligibility_text}</p>}
    </div>;
  }

  if (voiceRooms) {
    return <div className="champ-rules"><h3>{t('s3.competitions.rules.title', langOpts)}</h3>
      <p>{t('s3.competitions.voiceRooms.rulesPointsDefinition', langOpts)}</p>
      <p>{t('s3.competitions.voiceRooms.rulesQualification', { speakers: minSpeakers, minutes: minMinutes, ...langOpts })}</p>
      <p>{t('s3.competitions.rules.ties', langOpts)}</p>
      <p>{t('s3.competitions.rules.staff', langOpts)}</p>
      {cycle.eligibility_text && <p>{cycle.eligibility_text}</p>}
    </div>;
  }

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
export function ModeTabs({ mode, onChange, cycle = null }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  if (isVoiceRooms(cycle) || isBroadcaster(cycle) || isVideoCreator(cycle) || mode === 'room' || mode === 'broadcaster' || mode === 'creator') return null;
  const modes = ['sender', 'receiver'];
  return <div className="champ-tabs" role="tablist" aria-label={t('s3.competitions.tabs.ariaLabel', langOpts)}>
    {modes.map((m, i) => <button key={m} id={'champ-tab-' + m} role="tab" type="button" tabIndex={mode === m ? 0 : -1} aria-selected={mode === m} aria-controls="champ-leaderboard-panel" onClick={() => onChange(m)} onKeyDown={e => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) { e.preventDefault(); const next = e.key === 'Home' ? 'sender' : e.key === 'End' ? 'receiver' : modes[1 - i]; onChange(next); document.getElementById('champ-tab-' + next)?.focus(); }
    }}>{m === 'sender' ? t('s3.competitions.tabs.senders', langOpts) : t('s3.competitions.tabs.receivers', langOpts)}</button>)}
  </div>;
}

function RoomAvatar({ src, title }) {
  const [failed, setFailed] = useState(false);
  const safeSrc = safeArtwork(src);
  return (
    <span className="champ-room-avatar" aria-hidden="true">
      {safeSrc && !failed ? (
        <img src={safeSrc} alt={title || ''} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <Mic size={20} />
      )}
    </span>
  );
}

function VoiceRoomRow({
  row,
  cycle,
  mine,
  final,
  minSpeakers,
  arabic,
  locale,
  t,
  langOpts,
}) {
  const [ownerAvatarFailed, setOwnerAvatarFailed] = useState(false);
  const rankNum = Number(row.rank || 0);
  const tier = row.is_qualified ? tierForRank(cycle.reward_tiers, 'room', rankNum) : null;
  const roomTitle = row.room_title || t('s3.competitions.board.competitorFallback', langOpts);
  const roomTarget = row.room_id ? `/rooms/${row.room_id}` : row.public_room_id ? `/rooms/${row.public_room_id}` : null;
  const ownerName = row.owner_name || t('s3.competitions.board.competitorFallback', langOpts);
  const ownerProfilePath = !row.owner_profile_hidden && row.owner_profile_path ? row.owner_profile_path : null;
  const ownerAvatar = !ownerAvatarFailed && safeArtwork(row.owner_avatar_url) ? row.owner_avatar_url : DEFAULT_AVATAR;
  const qualifiedCount = Number(row.qualified_speakers || 0);
  const minReqSpeakers = Number(row.min_qualified_speakers || minSpeakers);
  const activeViewers = Number(row.active_viewers || 0);
  const hasMvp = Boolean(row.mvp_name && Number(row.mvp_coins || 0) > 0);
  const podiumBand = rankNum === 1 ? 'gold' : rankNum === 2 ? 'silver' : rankNum === 3 ? 'bronze' : undefined;
  const medal = rankNum === 1 ? '🥇' : rankNum === 2 ? '🥈' : rankNum === 3 ? '🥉' : null;
  const TitleWrap = roomTarget ? Link : 'span';
  const OwnerWrap = ownerProfilePath ? Link : 'span';

  return (
    <div
      className={
        'champ-room-row' +
        (podiumBand ? ` champ-room-row--${podiumBand}` : '') +
        (tier ? ' champ-room-row--prize' : '') +
        (mine ? ' champ-room-row--mine' : '')
      }
      data-rank={rankNum}
      data-qualified={row.is_qualified ? 'true' : 'false'}
      data-prize={Boolean(tier)}
    >
      <div className="champ-room-main">
        <span className={`champ-room-rank${rankNum <= 3 ? ' champ-room-rank--podium' : ''}`}>
          {medal ? <span className="champ-room-medal" aria-hidden="true">{medal}</span> : null}
          <span>{rankNum <= 3 ? `#${rankNum}` : rankNum}</span>
        </span>

        {roomTarget ? (
          <Link to={roomTarget} className="champ-room-avatar-link" aria-label={roomTitle}>
            <RoomAvatar src={row.room_avatar_url} title={roomTitle} />
          </Link>
        ) : (
          <RoomAvatar src={row.room_avatar_url} title={roomTitle} />
        )}

        <div className="champ-room-identity">
          <div className="champ-room-title-line">
            <TitleWrap {...(roomTarget ? { to: roomTarget, className: 'champ-room-title-link' } : { className: 'champ-room-title-link' })}>
              <strong title={roomTitle}>
                <bdi dir="auto">{roomTitle}</bdi>
                {mine && <span className="champ-room-you"> · {t('s3.competitions.board.you', langOpts)}</span>}
              </strong>
            </TitleWrap>
            {row.is_on_fire && (
              <span className="champ-room-chip champ-room-chip--fire">
                <Flame size={11} aria-hidden="true" />
                <span>{t('s3.competitions.voiceRooms.onFireBadge', langOpts)}</span>
              </span>
            )}
          </div>

          <div className="champ-room-meta-badges">
            {row.public_room_id != null && (
              <span className="champ-room-chip champ-room-chip--id" dir="ltr">
                #{row.public_room_id}
              </span>
            )}
            {row.room_level != null && (
              <span className="champ-room-chip champ-room-chip--level" dir="ltr">
                Lv.{row.room_level}
              </span>
            )}
            {activeViewers > 0 && (
              <span className="champ-room-chip champ-room-chip--live">
                <Eye size={11} aria-hidden="true" />
                <span>{t('s3.competitions.voiceRooms.liveViewersCount', { count: activeViewers.toLocaleString(locale), ...langOpts })}</span>
              </span>
            )}
            <span className={`champ-room-chip ${row.is_qualified ? 'champ-room-chip--qualified' : 'champ-room-chip--unqualified'}`}>
              {row.is_qualified ? <CheckCircle2 size={11} aria-hidden="true" /> : <AlertCircle size={11} aria-hidden="true" />}
              <span>
                {t(
                  row.is_qualified ? 's3.competitions.voiceRooms.qualifiedPill' : 's3.competitions.voiceRooms.unqualifiedPill',
                  { count: qualifiedCount, min: minReqSpeakers, ...langOpts }
                )}
              </span>
            </span>
          </div>
        </div>

        <div className="champ-room-actions">
          <span className="champ-score champ-score--room">
            <strong className="champ-score-points" dir="ltr">
              {t('s3.competitions.carousel.pointsScoreCount', {
                count: quantityText(row.score, arabic),
                ...langOpts,
              })}
            </strong>
            <small>{t('s3.competitions.board.activityPoints', langOpts)}</small>
          </span>
          {roomTarget && (
            <Link to={roomTarget} className="champ-room-join-cta">
              <span>{t('s3.competitions.voiceRooms.joinRoomCta', langOpts)}</span>
              <ArrowUpRight size={14} className="champ-icard-arrow" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      <div className="champ-room-subline">
        <OwnerWrap
          {...(ownerProfilePath
            ? { to: ownerProfilePath, className: 'champ-room-owner champ-room-owner--link' }
            : { className: 'champ-room-owner' })}
        >
          <img
            src={ownerAvatar}
            alt=""
            className="champ-room-owner-avatar"
            onError={() => setOwnerAvatarFailed(true)}
          />
          <span>{t('s3.competitions.voiceRooms.ownerPrefix', { name: ownerName, ...langOpts })}</span>
        </OwnerWrap>

        {hasMvp && (
          <span className="champ-room-mvp">
            <Sparkles size={11} aria-hidden="true" />
            <span>
              {t('s3.competitions.voiceRooms.mvpLabel', {
                name: row.mvp_name,
                coins: Number(row.mvp_coins || 0).toLocaleString(locale),
                ...langOpts,
              })}
            </span>
          </span>
        )}

        {tier && (
          <span className="champ-room-placement">
            {final ? t('s3.competitions.board.winner', langOpts) : t('s3.competitions.board.prizeProvisional', langOpts)}
          </span>
        )}
      </div>

      <div className="champ-room-metrics">
        <span className="champ-room-stat champ-room-stat--coins">
          <Coins size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.gift_coins || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.voiceRooms.coinsStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <Users size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.visitors_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.voiceRooms.visitorsStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <Mic size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.speakers_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.voiceRooms.speakersStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <MessageSquare size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.chatters_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.voiceRooms.chattersStatLabel', langOpts)}</small>
        </span>
      </div>
    </div>
  );
}

function BroadcasterRow({
  row,
  cycle,
  mine,
  final,
  minBroadcastMinutes,
  minBroadcastViewers,
  arabic,
  locale,
  t,
  langOpts,
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => {
    setAvatarFailed(false);
  }, [row.avatar_url]);
  const rankNum = Number(row.rank || 0);
  const tier = row.is_qualified ? tierForRank(cycle.reward_tiers, 'broadcaster', rankNum) : null;
  const hasDisplayIdentity = Boolean(row.display_name);
  const isProfileLinkable = Boolean(!row.profile_hidden && row.display_name);
  const displayName = hasDisplayIdentity
    ? row.display_name
    : t('s3.competitions.board.competitorFallback', langOpts);
  const avatarSrc = hasDisplayIdentity && safeArtwork(row.avatar_url) && !avatarFailed
    ? row.avatar_url
    : DEFAULT_AVATAR;
  const profileTarget = isProfileLinkable
    ? (row.profile_id ? `/user/${row.profile_id}` : competitorProfilePath(row.user_id))
    : null;
  const equippedTierNum = Number(row.equipped_tier || 0);
  const honorMeta = equippedTierNum >= 1 ? honorTierMeta(equippedTierNum) : null;
  const winStreak = Number(row.win_streak || 0);
  const mins = Number(row.broadcast_minutes || 0);
  const minMins = Number(row.min_broadcast_minutes || minBroadcastMinutes);
  const viewers = Number(row.unique_viewers || 0);
  const minViewers = Number(row.min_unique_viewers || minBroadcastViewers);
  const liveViewers = Number(row.live_viewers || 0);
  const liveTarget = isProfileLinkable && row.is_live_now
    ? (row.live_channel_id
        ? `/live/channel/${row.live_channel_id}`
        : row.live_broadcast_id
          ? `/live/${row.live_broadcast_id}`
          : null)
    : null;
  const channelTarget = isProfileLinkable && !row.is_live_now && row.last_channel_id
    ? `/live/channel/${row.last_channel_id}`
    : null;
  const hasSupporter = Boolean(row.mvp_name && Number(row.mvp_coins || 0) > 0);
  const podiumBand = rankNum === 1 ? 'gold' : rankNum === 2 ? 'silver' : rankNum === 3 ? 'bronze' : undefined;
  const medal = rankNum === 1 ? '🥇' : rankNum === 2 ? '🥈' : rankNum === 3 ? '🥉' : null;
  const IdentityWrap = profileTarget ? Link : 'span';

  return (
    <div
      className={
        'champ-room-row champ-bcast-row' +
        (podiumBand ? ` champ-room-row--${podiumBand}` : '') +
        (row.is_live_now ? ' champ-bcast-row--live' : '') +
        (tier ? ' champ-room-row--prize' : '') +
        (mine ? ' champ-room-row--mine' : '')
      }
      data-rank={rankNum}
      data-qualified={row.is_qualified ? 'true' : 'false'}
      data-live-now={row.is_live_now ? 'true' : 'false'}
      data-prize={Boolean(tier)}
      data-profile-hidden={row.profile_hidden ? 'true' : 'false'}
    >
      <div className="champ-room-main">
        <span className={`champ-room-rank${rankNum <= 3 ? ' champ-room-rank--podium' : ''}`}>
          {medal ? <span className="champ-room-medal" aria-hidden="true">{medal}</span> : null}
          <span>{rankNum <= 3 ? `#${rankNum}` : rankNum}</span>
        </span>

        {profileTarget ? (
          <Link to={profileTarget} className="champ-bcast-avatar-link" aria-label={displayName}>
            <span className={`champ-bcast-avatar${row.is_live_now ? ' is-live' : ''}`}>
              <img src={avatarSrc} alt="" loading="lazy" onError={() => setAvatarFailed(true)} />
            </span>
          </Link>
        ) : (
          <span className={`champ-bcast-avatar${row.is_live_now ? ' is-live' : ''}`}>
            <img src={avatarSrc} alt="" loading="lazy" onError={() => setAvatarFailed(true)} />
          </span>
        )}

        <div className="champ-room-identity">
          <div className="champ-room-title-line">
            <IdentityWrap
              {...(profileTarget
                ? { to: profileTarget, className: 'champ-room-title-link' }
                : { className: 'champ-room-title-link' })}
            >
              <strong title={displayName}>
                <bdi dir="auto">{displayName}</bdi>
                {mine && <span className="champ-room-you"> · {t('s3.competitions.board.you', langOpts)}</span>}
              </strong>
            </IdentityWrap>

            {honorMeta && (
              <span className={`champ-bcast-chip champ-bcast-chip--tier-${honorMeta.tone}`}>
                <HonorTierBadgeIcon
                  track="broadcaster"
                  tier={honorMeta.tier}
                  size={16}
                  fallback={row.eternal_legend ? <Crown size={11} aria-hidden="true" /> : <Award size={11} aria-hidden="true" />}
                />
                <span>{t(honorMeta.titleKey, langOpts)}</span>
              </span>
            )}

            {winStreak >= 2 && (
              <span className="champ-bcast-chip champ-bcast-chip--streak">
                <Flame size={11} aria-hidden="true" />
                <span>{t('s3.competitions.broadcasters.winStreakBadge', { count: winStreak, ...langOpts })}</span>
              </span>
            )}
          </div>

          <div className="champ-room-meta-badges">
            <span className={`champ-room-chip ${row.is_qualified ? 'champ-room-chip--qualified' : 'champ-room-chip--unqualified'}`}>
              {row.is_qualified ? <CheckCircle2 size={11} aria-hidden="true" /> : <AlertCircle size={11} aria-hidden="true" />}
              <span>
                {t(
                  row.is_qualified ? 's3.competitions.broadcasters.qualifiedPill' : 's3.competitions.broadcasters.unqualifiedPill',
                  { mins, minMins, viewers, minViewers, ...langOpts }
                )}
              </span>
            </span>

            {row.is_live_now && liveViewers > 0 && (
              <span className="champ-room-chip champ-room-chip--live">
                <Eye size={11} aria-hidden="true" />
                <span>{t('s3.competitions.voiceRooms.liveViewersCount', { count: liveViewers.toLocaleString(locale), ...langOpts })}</span>
              </span>
            )}

            {tier && (
              <span className="champ-room-placement">
                {final ? t('s3.competitions.board.winner', langOpts) : t('s3.competitions.board.prizeProvisional', langOpts)}
              </span>
            )}
          </div>
        </div>

        <div className="champ-room-actions">
          <span className="champ-score champ-score--broadcaster">
            <strong className="champ-score-points champ-score-points--broadcaster" dir="ltr">
              {t('s3.competitions.carousel.pointsScoreCount', {
                count: quantityText(row.score, arabic),
                ...langOpts,
              })}
            </strong>
            <small>{t('s3.competitions.board.activityPoints', langOpts)}</small>
          </span>

          {liveTarget ? (
            <Link to={liveTarget} className="champ-bcast-live-cta">
              <span className="champ-live-dot" aria-hidden="true" />
              <span>{t('s3.competitions.broadcasters.watchLiveCta', langOpts)}</span>
              <ArrowUpRight size={14} className="champ-icard-arrow" aria-hidden="true" />
            </Link>
          ) : channelTarget ? (
            <Link to={channelTarget} className="champ-bcast-channel-cta">
              <Radio size={13} aria-hidden="true" />
              <span>{t('s3.competitions.broadcasters.viewChannelCta', langOpts)}</span>
              <ArrowUpRight size={13} className="champ-icard-arrow" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>

      {(hasSupporter || (isProfileLinkable && row.last_broadcast_title)) && (
        <div className="champ-room-subline">
          {isProfileLinkable && row.last_broadcast_title && (
            <span className="champ-bcast-stream-title">
              <Radio size={12} aria-hidden="true" />
              <bdi dir="auto">{row.last_broadcast_title}</bdi>
            </span>
          )}
          {hasSupporter && (
            <span className="champ-room-mvp">
              <Sparkles size={11} aria-hidden="true" />
              <span>
                {t('s3.competitions.broadcasters.supporterLabel', {
                  name: row.mvp_name,
                  coins: Number(row.mvp_coins || 0).toLocaleString(locale),
                  ...langOpts,
                })}
              </span>
            </span>
          )}
        </div>
      )}

      <div className="champ-bcast-metrics">
        <span className="champ-room-stat">
          <Clock3 size={12} aria-hidden="true" />
          <strong dir="ltr">{mins.toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.broadcasters.minutesStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <Users size={12} aria-hidden="true" />
          <strong dir="ltr">{viewers.toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.broadcasters.viewersStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <MessageSquare size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.chatters_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.broadcasters.chattersStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <UserPlus size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.new_followers || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.broadcasters.followersStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <Swords size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.pk_wins || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.broadcasters.pkWinsStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat champ-room-stat--coins">
          <Coins size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.gift_coins || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.broadcasters.giftsStatLabel', langOpts)}</small>
        </span>
      </div>
    </div>
  );
}

function CreatorRow({
  row,
  cycle,
  mine,
  final,
  minCreatorVideos,
  minCreatorEngagers,
  arabic,
  locale,
  t,
  langOpts,
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => {
    setAvatarFailed(false);
  }, [row.avatar_url]);
  const [thumbFailed, setThumbFailed] = useState(false);
  const rankNum = Number(row.rank || 0);
  const tier = row.is_qualified ? tierForRank(cycle.reward_tiers, 'creator', rankNum) : null;
  const hasDisplayIdentity = Boolean(row.display_name);
  const isProfileLinkable = Boolean(!row.profile_hidden && row.display_name);
  const displayName = hasDisplayIdentity
    ? row.display_name
    : t('s3.competitions.board.competitorFallback', langOpts);
  const avatarSrc = hasDisplayIdentity && safeArtwork(row.avatar_url) && !avatarFailed
    ? row.avatar_url
    : DEFAULT_AVATAR;
  const profileTarget = isProfileLinkable
    ? (row.profile_id ? `/user/${row.profile_id}` : competitorProfilePath(row.user_id))
    : null;
  const honorTierNum = Number(row.equipped_tier || row.honor_tier || 0);
  const honorMeta = honorTierNum >= 1 ? creatorHonorTierMeta(honorTierNum) : null;
  const winStreak = Number(row.win_streak || 0);
  const videos = Number(row.videos_count || 0);
  const minVideos = Number(row.min_videos_count || minCreatorVideos);
  const engagers = Number(row.unique_engagers || 0);
  const minEngagers = Number(row.min_unique_engagers || minCreatorEngagers);
  const topVideoId = isProfileLinkable && row.top_video_id ? String(row.top_video_id) : null;
  const topVideoTarget = topVideoId ? `/post/${topVideoId}` : null;
  const topVideoThumb = !thumbFailed ? safeArtwork(row.top_video_thumb) : null;
  const hasSupporter = Boolean(row.mvp_name && Number(row.mvp_coins || 0) > 0);
  const podiumBand = rankNum === 1 ? 'gold' : rankNum === 2 ? 'silver' : rankNum === 3 ? 'bronze' : undefined;
  const medal = rankNum === 1 ? '🥇' : rankNum === 2 ? '🥈' : rankNum === 3 ? '🥉' : null;
  const IdentityWrap = profileTarget ? Link : 'span';

  return (
    <div
      className={
        'champ-room-row champ-bcast-row champ-creator-row' +
        (rankNum <= 3 ? ' champ-creator-row--podium' : '') +
        (podiumBand ? ` champ-room-row--${podiumBand}` : '') +
        (tier ? ' champ-room-row--prize' : '') +
        (mine ? ' champ-room-row--mine champ-creator-row--mine' : '')
      }
      data-rank={rankNum}
      data-qualified={row.is_qualified ? 'true' : 'false'}
      data-prize={Boolean(tier)}
      data-profile-hidden={row.profile_hidden ? 'true' : 'false'}
    >
      <div className="champ-room-main">
        <span className={`champ-room-rank${rankNum <= 3 ? ' champ-room-rank--podium' : ''}`}>
          {medal ? <span className="champ-room-medal" aria-hidden="true">{medal}</span> : null}
          <span>{rankNum <= 3 ? `#${rankNum}` : rankNum}</span>
        </span>

        {profileTarget ? (
          <Link to={profileTarget} className="champ-bcast-avatar-link champ-creator-avatar-link" aria-label={displayName}>
            <span className={`champ-bcast-avatar champ-creator-avatar${rankNum <= 3 ? ' is-podium' : ''}`}>
              <img src={avatarSrc} alt="" loading="lazy" onError={() => setAvatarFailed(true)} />
            </span>
          </Link>
        ) : (
          <span className={`champ-bcast-avatar champ-creator-avatar${rankNum <= 3 ? ' is-podium' : ''}`}>
            <img src={avatarSrc} alt="" loading="lazy" onError={() => setAvatarFailed(true)} />
          </span>
        )}

        <div className="champ-room-identity">
          <div className="champ-room-title-line">
            <IdentityWrap
              {...(profileTarget
                ? { to: profileTarget, className: 'champ-room-title-link' }
                : { className: 'champ-room-title-link' })}
            >
              <strong title={displayName}>
                <bdi dir="auto">{displayName}</bdi>
                {mine && <span className="champ-room-you champ-creator-you"> · {t('s3.competitions.board.you', langOpts)}</span>}
              </strong>
            </IdentityWrap>

            {honorMeta && (
              <span className={`champ-bcast-chip champ-creator-chip--tier-${honorMeta.tone}`}>
                <HonorTierBadgeIcon
                  track="video_creator"
                  tier={honorMeta.tier}
                  size={16}
                  fallback={row.eternal_legend ? <Crown size={11} aria-hidden="true" /> : <Award size={11} aria-hidden="true" />}
                />
                <span>{t(honorMeta.titleKey, langOpts)}</span>
              </span>
            )}

            {winStreak >= 2 && (
              <span className="champ-bcast-chip champ-bcast-chip--streak">
                <Flame size={11} aria-hidden="true" />
                <span>{t('s3.competitions.creators.winStreakBadge', { count: winStreak, ...langOpts })}</span>
              </span>
            )}
          </div>

          <div className="champ-room-meta-badges">
            <span className={`champ-room-chip ${row.is_qualified ? 'champ-room-chip--qualified' : 'champ-room-chip--unqualified'}`}>
              {row.is_qualified ? <CheckCircle2 size={11} aria-hidden="true" /> : <AlertCircle size={11} aria-hidden="true" />}
              <span>
                {t(
                  row.is_qualified ? 's3.competitions.creators.qualifiedPill' : 's3.competitions.creators.unqualifiedPill',
                  { videos, minVideos, engagers, minEngagers, ...langOpts }
                )}
              </span>
            </span>

            {tier && (
              <span className="champ-room-placement">
                {final ? t('s3.competitions.board.winner', langOpts) : t('s3.competitions.board.prizeProvisional', langOpts)}
              </span>
            )}
          </div>
        </div>

        <div className="champ-room-actions champ-creator-actions">
          <span className="champ-score champ-score--creator">
            <strong className="champ-score-points champ-score-points--creator" dir="ltr">
              {t('s3.competitions.carousel.pointsScoreCount', {
                count: quantityText(row.score, arabic),
                ...langOpts,
              })}
            </strong>
            <small>{t('s3.competitions.board.activityPoints', langOpts)}</small>
          </span>

          {topVideoTarget && (
            <Link
              to={topVideoTarget}
              className="champ-creator-top-video-btn"
              onClick={e => e.stopPropagation()}
            >
              {topVideoThumb ? (
                <span className="champ-creator-top-video-thumb" aria-hidden="true">
                  <img src={topVideoThumb} alt="" loading="lazy" onError={() => setThumbFailed(true)} />
                  <Play size={10} />
                </span>
              ) : (
                <Film size={13} aria-hidden="true" />
              )}
              <span>{t('s3.competitions.creators.topVideoCta', langOpts)}</span>
            </Link>
          )}
        </div>
      </div>

      {(hasSupporter || (isProfileLinkable && row.top_video_caption)) && (
        <div className="champ-room-subline">
          {isProfileLinkable && row.top_video_caption && (
            <span className="champ-creator-video-caption">
              <Film size={12} aria-hidden="true" />
              <bdi dir="auto">{row.top_video_caption}</bdi>
            </span>
          )}
          {hasSupporter && (
            <span className="champ-room-mvp">
              <Sparkles size={11} aria-hidden="true" />
              <span>
                {t('s3.competitions.creators.supporterLabel', {
                  name: row.mvp_name,
                  coins: Number(row.mvp_coins || 0).toLocaleString(locale),
                  ...langOpts,
                })}
              </span>
            </span>
          )}
        </div>
      )}

      <div className="champ-bcast-metrics champ-creator-metrics">
        <span className="champ-room-stat">
          <Eye size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.completed_views || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.creators.completedViewsStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <Heart size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.likes_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.creators.likesStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <MessageSquare size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.comments_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.creators.commentsStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <Bookmark size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.saves_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.creators.savesStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat">
          <Share2 size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.shares_count || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.creators.sharesStatLabel', langOpts)}</small>
        </span>
        <span className="champ-room-stat champ-room-stat--coins">
          <Coins size={12} aria-hidden="true" />
          <strong dir="ltr">{Number(row.gift_coins || 0).toLocaleString(locale)}</strong>
          <small>{t('s3.competitions.creators.giftsStatLabel', langOpts)}</small>
        </span>
      </div>
    </div>
  );
}

export function Leaderboard({ result, cycle, mode, tools = null, active = true }) {
  const [motionPaused, setMotionPaused] = useState(false);
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const locale = i18n.resolvedLanguage || i18n.language || (arabic ? 'ar' : 'en');
  const { final, rewards } = rankingPresentation(cycle, result);
  const creatorMode = mode === 'creator' || isVideoCreator(cycle);
  const broadcasterMode = !creatorMode && (mode === 'broadcaster' || isBroadcaster(cycle));
  const roomMode = !creatorMode && !broadcasterMode && (mode === 'room' || isVoiceRooms(cycle));
  const pointsMode = roomMode || broadcasterMode || creatorMode;
  const effectiveMode = creatorMode ? 'creator' : broadcasterMode ? 'broadcaster' : roomMode ? 'room' : mode;
  const grand = !pointsMode && isCoinScored(cycle);
  const label = pointsMode
    ? t('s3.competitions.board.activityPoints', langOpts)
    : grand
      ? (mode === 'sender' ? t('s3.competitions.board.coinsSent', langOpts) : t('s3.competitions.board.coinsReceived', langOpts))
      : (mode === 'sender' ? t('s3.competitions.board.giftsSent', langOpts) : t('s3.competitions.board.giftsReceived', langOpts));
  const count = winnerCount(cycle.reward_tiers, effectiveMode);
  const own = result.my_entry;
  const motionLabel = motionPaused ? t('s3.competitions.board.playAnimation', langOpts) : t('s3.competitions.board.pauseAnimation', langOpts);
  const minSpeakers = Number(cycle?.room_rules?.min_qualified_speakers || result?.rows?.[0]?.min_qualified_speakers || 6);
  const minMinutes = Math.max(1, Math.round(Number(cycle?.room_rules?.min_unmuted_seconds || 600) / 60));
  const horizon = broadcasterHorizon(cycle) || 'daily';
  const defaultBMins = horizon === 'yearly' ? 1200 : horizon === 'monthly' ? 240 : horizon === 'weekly' ? 60 : 15;
  const defaultBViewers = horizon === 'yearly' ? 120 : horizon === 'monthly' ? 40 : horizon === 'weekly' ? 15 : 5;
  const minBroadcastMinutes = Number(cycle?.broadcast_rules?.min_broadcast_minutes || result?.rows?.[0]?.min_broadcast_minutes || defaultBMins);
  const minBroadcastViewers = Number(cycle?.broadcast_rules?.min_unique_viewers || result?.rows?.[0]?.min_unique_viewers || defaultBViewers);
  const cHorizon = creatorHorizon(cycle) || 'weekly';
  const defaultCVideos = cHorizon === 'yearly' ? 12 : cHorizon === 'monthly' ? 4 : cHorizon === 'weekly' ? 2 : 1;
  const defaultCEngagers = cHorizon === 'yearly' ? 120 : cHorizon === 'monthly' ? 40 : cHorizon === 'weekly' ? 15 : 5;
  const minCreatorVideos = Number(cycle?.creator_rules?.min_videos_count || result?.rows?.[0]?.min_videos_count || defaultCVideos);
  const minCreatorEngagers = Number(cycle?.creator_rules?.min_unique_engagers || result?.rows?.[0]?.min_unique_engagers || defaultCEngagers);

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
  const cutoff = pointsMode ? (count || 3) : grand ? (count || 3) : (count || 10);
  const gap = !final ? rankGapInfo({ mode: effectiveMode, rows: result.rows, myEntry: own, prizeCutoff: cutoff }) : null;
  const gateHint = creatorMode
    ? t('s3.competitions.creators.qualificationGateHint', { videos: minCreatorVideos, engagers: minCreatorEngagers, ...langOpts })
    : broadcasterMode
      ? t('s3.competitions.broadcasters.qualificationGateHint', { minutes: minBroadcastMinutes, viewers: minBroadcastViewers, ...langOpts })
      : roomMode
        ? t('s3.competitions.voiceRooms.qualificationGateHint', { speakers: minSpeakers, minutes: minMinutes, ...langOpts })
        : null;
  const gapMessage = gap
    ? pointsMode
      ? gap.status === 'leader'
        ? (gap.leadOverSecond > 0
            ? t('s3.competitions.rankGap.leadingBy', {
                count: t('s3.competitions.carousel.pointsScoreCount', { count: quantityText(gap.leadOverSecond, arabic), ...langOpts }),
                ...langOpts,
              })
            : t('s3.competitions.rankGap.leadingSolo', langOpts))
        : (gap.status === 'top3' || gap.status === 'ranked')
          ? t('s3.competitions.rankGap.overtakeRank', {
              count: t('s3.competitions.carousel.pointsScoreCount', { count: quantityText(gap.delta, arabic), ...langOpts }),
              rank: gap.targetRank,
              ...langOpts,
            })
          : gateHint
      : gap.status === 'leader'
        ? (gap.leadOverSecond > 0
            ? t(grand ? 's3.competitions.rankGap.leadingByCoins' : 's3.competitions.rankGap.leadingBy', { count: quantityText(gap.leadOverSecond, arabic), ...langOpts })
            : t('s3.competitions.rankGap.leadingSolo', langOpts))
        : gap.status === 'unranked_open_top10'
          ? t(grand ? 's3.competitions.rankGap.enterGrandTop3' : 's3.competitions.rankGap.enterWithOne', langOpts)
          : gap.status === 'unranked_top10_cut'
            ? t(grand ? 's3.competitions.rankGap.enterCutoffCoins' : 's3.competitions.rankGap.enterTopTen', { count: quantityText(gap.delta, arabic), rank: gap.targetRank, ...langOpts })
            : t(grand ? 's3.competitions.rankGap.overtakeRankCoins' : 's3.competitions.rankGap.overtakeRank', { count: quantityText(gap.delta, arabic), rank: gap.targetRank, ...langOpts })
    : null;
  return <div className={`champ-board${roomMode ? ' champ-board--rooms' : ''}${broadcasterMode ? ' champ-board--broadcasters' : ''}${creatorMode ? ' champ-board--creators' : ''}`} data-motion={motionPaused ? 'paused' : 'playing'}>
    <div className="champ-board-heading sr-only"><div><h2>{final ? t('s3.competitions.board.finalLeaderboardHeading', langOpts) : t('s3.competitions.board.leaderboardHeading', langOpts)}</h2><p>{t('s3.competitions.board.visibleSummary', { limit: cycle.leaderboard_display_limit, count, ...langOpts })}</p></div><span className="champ-board-caption"><Trophy size={15}/>{count ? t('s3.competitions.board.prizeZone', langOpts) : t('s3.competitions.board.rankingOnly', langOpts)}</span></div>
    {final && <p className="champ-final-note" data-reward-status={rewards}>{finalNote}</p>}
    <div className="champ-place-strip">
      <section className="champ-own-line" aria-label={t('s3.competitions.board.yourRankAria', langOpts)} data-rank={own?.rank}>
        <h3>{t('s3.competitions.board.yourPlaceTitle', langOpts)}</h3>
        {own ? (
          <span className="champ-own-facts">
            <strong>#{own.rank}</strong>
            <span>
              {pointsMode
                ? t('s3.competitions.carousel.pointsScoreCount', { count: quantityText(own.score, arabic), ...langOpts })
                : `${quantityText(own.score, arabic)} ${label}`}
            </span>
            {roomMode && own.room_title && <span className="champ-own-room-name"><bdi dir="auto">{own.room_title}</bdi></span>}
            {Number(own.rank) > cycle.leaderboard_display_limit && <span className="sr-only">{t('s3.competitions.board.outsideVisibleNote', langOpts)}</span>}
          </span>
        ) : (
          <span className="champ-unranked" title={t('s3.competitions.board.unrankedHint', langOpts)}>—</span>
        )}
      </section>
      <div className="champ-board-actions">
        {!pointsMode && result.rows.some(r => r.rank <= 3) && (
          <button type="button" className="champ-motion-button" aria-label={motionLabel} title={motionLabel} aria-pressed={motionPaused} onClick={() => setMotionPaused(v => !v)}>
            {motionPaused ? <Play size={15}/> : <Pause size={15}/>}
          </button>
        )}
        {tools}
      </div>
    </div>
    {gapMessage && <p className="champ-rank-gap" data-gap-status={gap.status}><Trophy size={15} aria-hidden="true"/><span>{gapMessage}</span></p>}
    {pointsMode && gateHint && gapMessage !== gateHint && (
      <p className={creatorMode ? 'champ-voice-gate-hint champ-creator-gate-hint' : broadcasterMode ? 'champ-voice-gate-hint champ-bcast-gate-hint' : 'champ-voice-gate-hint'}>
        {creatorMode ? <Film size={14} aria-hidden="true" /> : broadcasterMode ? <Radio size={14} aria-hidden="true" /> : <Mic size={14} aria-hidden="true" />}
        <span>{gateHint}</span>
      </p>
    )}
    <p className="sr-only">{t('s3.competitions.board.scoreSrNote', langOpts)}</p>
    {creatorMode ? (
      <ol className="champ-room-rank-list" aria-label={t('s3.competitions.board.rankedCompetitorsAria', langOpts)}>
        {result.rows.map(r => (
          <li key={r.user_id} value={Number(r.rank)}>
            <CreatorRow
              row={r}
              cycle={cycle}
              mine={own?.user_id === r.user_id}
              final={final}
              minCreatorVideos={minCreatorVideos}
              minCreatorEngagers={minCreatorEngagers}
              arabic={arabic}
              locale={locale}
              t={t}
              langOpts={langOpts}
            />
          </li>
        ))}
      </ol>
    ) : broadcasterMode ? (
      <ol className="champ-room-rank-list" aria-label={t('s3.competitions.board.rankedCompetitorsAria', langOpts)}>
        {result.rows.map(r => (
          <li key={r.user_id} value={Number(r.rank)}>
            <BroadcasterRow
              row={r}
              cycle={cycle}
              mine={own?.user_id === r.user_id}
              final={final}
              minBroadcastMinutes={minBroadcastMinutes}
              minBroadcastViewers={minBroadcastViewers}
              arabic={arabic}
              locale={locale}
              t={t}
              langOpts={langOpts}
            />
          </li>
        ))}
      </ol>
    ) : roomMode ? (
      <ol className="champ-room-rank-list" aria-label={t('s3.competitions.board.rankedCompetitorsAria', langOpts)}>
        {result.rows.map(r => {
          const mine = own?.room_id ? own.room_id === r.room_id : own?.user_id === r.user_id;
          return (
            <li key={r.room_id || r.user_id} value={Number(r.rank)}>
              <VoiceRoomRow
                row={r}
                cycle={cycle}
                mine={mine}
                final={final}
                minSpeakers={minSpeakers}
                arabic={arabic}
                locale={locale}
                t={t}
                langOpts={langOpts}
              />
            </li>
          );
        })}
      </ol>
    ) : (
      <ol className="champ-rank-list" data-has-podium={result.rows.some(r => r.rank <= 3)} aria-label={t('s3.competitions.board.rankedCompetitorsAria', langOpts)}>{result.rows.map(r => <li key={r.user_id} value={r.rank} className={r.rank <= 3 ? 'champ-podium-entry champ-podium-entry--' + r.rank : 'champ-standing-entry'}>{row(r, own?.user_id === r.user_id, r.rank <= 3)}</li>)}</ol>
    )}
    {!result.rows.length && (
      <div className="champ-empty">
        {creatorMode ? <Film size={30} /> : broadcasterMode ? <Radio size={30} /> : roomMode ? <Mic size={30} /> : <Gift size={30} />}
        <h3>{t('s3.competitions.board.emptyTitle', langOpts)}</h3>
        <p>
          {creatorMode
            ? t('s3.competitions.creators.heroSubtitle', langOpts)
            : broadcasterMode
              ? t('s3.competitions.broadcasters.heroSubtitle', langOpts)
              : roomMode
                ? t('s3.competitions.voiceRooms.heroSubtitle', langOpts)
                : t('s3.competitions.board.emptyBody', langOpts)}
        </p>
      </div>
    )}
  </div>;
}
