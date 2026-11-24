import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Trophy,
  Gift,
  Coins,
  Crown,
  Sparkles,
  Users,
  Clock3,
  ArrowUpRight,
  Lock,
  Radio,
  Mic,
  Award,
} from 'lucide-react';
import {
  competitionPath,
  countdown,
  durationText,
  honorTierMeta,
  isBroadcaster,
  isCoinScored,
  isVoiceRooms,
  safeArtwork,
  scoringContract,
  GIFT_ACCEPTANCE_V1,
  statusText,
  topPrizeHighlights,
  competitionVolumeStats,
} from './model';
import { BROADCASTERS_PATH, VOICE_ROOMS_PATH } from './ChampionshipPresentation';
import { useCompetition } from './CompetitionContext';
import { DEFAULT_AVATAR } from '@/lib/constants';
import './championship-carousel.css';

function BroadcastersEmblem({ variant = 'hub' }) {
  const compact = variant === 'carousel';
  return (
    <div className={`champ-icard-gift champ-icard-gift--pop champ-broadcaster-emblem${compact ? ' is-compact' : ''}`}>
      <span className="champ-icard-gift-halo champ-broadcaster-halo" aria-hidden="true" />
      <span className="champ-icard-gift-ring champ-broadcaster-ring" aria-hidden="true" />
      <span className="champ-broadcaster-core" aria-hidden="true">
        <Radio size={compact ? 24 : 32} strokeWidth={2.2} />
        <Crown size={compact ? 13 : 16} className="champ-broadcaster-crown-accent" />
        <span className="champ-broadcaster-waves">
          <i />
          <i />
        </span>
      </span>
    </div>
  );
}

function VoiceRoomsEmblem({ variant = 'hub' }) {
  const compact = variant === 'carousel';
  return (
    <div className={`champ-icard-gift champ-icard-gift--pop champ-voice-emblem${compact ? ' is-compact' : ''}`}>
      <span className="champ-icard-gift-halo champ-voice-halo" aria-hidden="true" />
      <span className="champ-icard-gift-ring champ-voice-ring" aria-hidden="true" />
      <span className="champ-voice-core" aria-hidden="true">
        <Mic size={compact ? 25 : 33} strokeWidth={2.2} />
        <Crown size={compact ? 13 : 16} className="champ-voice-crown-accent" />
        <span className="champ-voice-eq-bars">
          <i />
          <i />
          <i />
        </span>
      </span>
    </div>
  );
}

function RoyalGrandEmblem({ variant = 'hub' }) {
  const compact = variant === 'carousel';
  return (
    <div className={`champ-icard-gift champ-icard-gift--pop champ-grand-emblem${compact ? ' is-compact' : ''}`}>
      <span className="champ-icard-gift-halo champ-grand-halo" aria-hidden="true" />
      <span className="champ-icard-gift-ring champ-grand-ring" aria-hidden="true" />
      <span className="champ-grand-crown-core" aria-hidden="true">
        <Crown size={compact ? 30 : 40} strokeWidth={2.2} />
        <Coins size={compact ? 14 : 17} className="champ-grand-coin-accent" />
      </span>
    </div>
  );
}

function GiftArtThumb({ gift, variant = 'hub' }) {
  const [failed, setFailed] = useState(false);
  const { arabic } = useCompetition();
  const { i18n } = useTranslation();
  const isAr = arabic || i18n.language?.startsWith('ar');
  const giftName = isAr ? (gift?.name_ar || gift?.name_en || '') : (gift?.name_en || gift?.name_ar || '');
  const src = safeArtwork(gift?.icon_url);
  const compact = variant === 'carousel';

  return (
    <div className={`champ-icard-gift champ-icard-gift--pop${compact ? ' is-compact' : ''}`}>
      <span className="champ-icard-gift-halo" aria-hidden="true" />
      <span className="champ-icard-gift-ring" aria-hidden="true" />
      {src && !failed ? (
        <img src={src} alt={giftName} loading="lazy" onError={() => setFailed(true)} />
      ) : gift?.preview_symbol ? (
        <span className="champ-icard-gift-emoji" role="img" aria-label={giftName}>
          {gift.preview_symbol}
        </span>
      ) : (
        <Gift size={compact ? 38 : 54} aria-hidden="true" />
      )}
    </div>
  );
}

export function InteractiveCompetitionCard({
  cycle,
  now,
  variant = 'hub',
  catalog = [],
}) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = arabic || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || (isAr ? 'ar' : 'en');
  void catalog;

  if (!cycle) return null;

  const broadcaster = isBroadcaster(cycle);
  const voiceRooms = !broadcaster && isVoiceRooms(cycle);
  const grand = !broadcaster && !voiceRooms && isCoinScored(cycle);
  const gift = cycle.gift_snapshot || {};
  const giftName = isAr
    ? (gift.name_ar || gift.name_en || '')
    : (gift.name_en || gift.name_ar || '');
  const giftCost = grand || voiceRooms || broadcaster ? 0 : Number(gift.cost || 0);
  const cd = countdown(cycle, now);
  const state = cycle.cancellation_reason ? 'cancelled' : cycle.state;

  const stateLabel = scoringContract(cycle) === GIFT_ACCEPTANCE_V1 && state === 'settlement_pending'
    ? t('s3.competitions.status.endedSeeRanking', langOpts)
    : statusText(state, isAr);

  const countdownLabelMap = {
    starts: t('s3.competitions.countdown.startsIn', langOpts),
    ends: t('s3.competitions.countdown.endsIn', langOpts),
    refresh: t('s3.competitions.countdown.awaitingUpdate', langOpts),
    draft: t('s3.competitions.countdown.notScheduled', langOpts),
    syncing: t('s3.competitions.countdown.syncingTime', langOpts),
    settlement_pending: scoringContract(cycle) === GIFT_ACCEPTANCE_V1
      ? t('s3.competitions.status.endedSeeRanking', langOpts)
      : t('s3.competitions.status.settlementPending', langOpts),
    settled: t('s3.competitions.countdown.finalResults', langOpts),
    archived: t('s3.competitions.countdown.savedInHistory', langOpts),
    cancelled: t('s3.competitions.countdown.cancelled', langOpts),
  };

  const highlights = topPrizeHighlights(cycle);
  const stats = competitionVolumeStats(cycle);
  const ctaText = !cycle.cancellation_reason && ['settled', 'archived'].includes(cycle.state)
    ? t('s3.competitions.card.viewResults', langOpts)
    : cycle.state === 'active'
      ? t('s3.competitions.carousel.competeNow', langOpts)
      : t('s3.competitions.card.exploreChampionship', langOpts);
  const targetPath = broadcaster
    ? (['settled', 'archived', 'settlement_pending'].includes(state) ? competitionPath(cycle.id) : BROADCASTERS_PATH)
    : voiceRooms && cycle.state === 'active'
      ? VOICE_ROOMS_PATH
      : competitionPath(cycle.id);
  const displayTitle = broadcaster && ['active', 'scheduled'].includes(state)
    ? t('s3.competitions.common.liveBroadcastersChampionship', langOpts)
    : cycle.title;

  if (variant === 'carousel') {
    return (
      <Link
        to={targetPath}
        className={`champ-cover-card champ-cover-card--comp champ-cover-card--state-${state}${grand ? ' champ-cover-card--grand' : ''}${voiceRooms ? ' champ-cover-card--voice' : ''}${broadcaster ? ' champ-cover-card--broadcaster champ-showcase--broadcaster' : ''}`}
        data-cycle-state={state}
      >
        <span className="champ-cover-sheen" aria-hidden="true" />
        <span className="champ-cover-glow" aria-hidden="true" />

        <div className="champ-cover-head">
          <span className={`champ-cover-status champ-cover-status--${state}`}>
            {state === 'active' && <span className="champ-live-dot" />}
            <span>{stateLabel}</span>
          </span>
          {broadcaster ? (
            <span className="champ-cover-cost champ-cover-cost--broadcaster">
              <Radio size={10} aria-hidden="true" />
              <span>{t('s3.competitions.carousel.fourHorizonsTag', langOpts)}</span>
            </span>
          ) : voiceRooms ? (
            <span className="champ-cover-cost champ-cover-cost--voice">
              <Mic size={10} aria-hidden="true" />
              <span>{t('s3.competitions.voiceRooms.top3Badge', langOpts)}</span>
            </span>
          ) : grand ? (
            <span className="champ-cover-cost champ-cover-cost--royal">
              <Crown size={10} aria-hidden="true" />
              <span>{t('s3.competitions.grand.top3Badge', langOpts)}</span>
            </span>
          ) : (
            giftCost > 0 && (
              <span className="champ-cover-cost" dir="ltr">
                <Coins size={11} aria-hidden="true" />
                <span>{giftCost.toLocaleString(locale)}</span>
              </span>
            )
          )}
        </div>

        {broadcaster ? (
          <BroadcastersEmblem variant="carousel" />
        ) : voiceRooms ? (
          <VoiceRoomsEmblem variant="carousel" />
        ) : grand ? (
          <RoyalGrandEmblem variant="carousel" />
        ) : (
          <GiftArtThumb gift={gift} variant="carousel" />
        )}

        <div className="champ-cover-body">
          <h3 className="champ-cover-title">
            <span className="champ-3d-metallic-text">{displayTitle}</span>
          </h3>
          {broadcaster ? (
            <p className="champ-cover-gift-name" title={t('s3.competitions.broadcasters.engagementBadge', langOpts)}>
              <span className="champ-3d-gold-text">{t('s3.competitions.broadcasters.engagementBadge', langOpts)}</span>
            </p>
          ) : voiceRooms ? (
            <p className="champ-cover-gift-name" title={t('s3.competitions.voiceRooms.scoringHint', langOpts)}>
              <span className="champ-3d-gold-text">{t('s3.competitions.voiceRooms.scoringHint', langOpts)}</span>
            </p>
          ) : grand ? (
            <p className="champ-cover-gift-name" title={t('s3.competitions.grand.scoringHint', langOpts)}>
              <span className="champ-3d-gold-text">{t('s3.competitions.grand.scoringHint', langOpts)}</span>
            </p>
          ) : (
            giftName && (
              <p className="champ-cover-gift-name" title={giftName}>
                <span className="champ-3d-gold-text">{giftName}</span>
              </p>
            )
          )}
          <div className="champ-cover-timer" data-countdown={cd.kind}>
            <span className="champ-cover-timer-label">
              <Clock3 size={10} aria-hidden="true" />
              <span>{countdownLabelMap[cd.kind]}</span>
            </span>
            {cd.seconds > 0 && (
              <strong dir={isAr ? 'rtl' : 'ltr'}>
                <span className="champ-3d-gold-digits">{durationText(cd.seconds, isAr)}</span>
              </strong>
            )}
          </div>
        </div>

        <span className={`champ-cover-cta ${broadcaster ? 'champ-cover-cta--broadcaster' : voiceRooms ? 'champ-cover-cta--voice' : grand ? 'champ-cover-cta--royal' : 'champ-cover-cta--gold'}`}>
          <span>{ctaText}</span>
          <ArrowUpRight size={13} className="champ-icard-arrow" aria-hidden="true" />
        </span>
      </Link>
    );
  }

  return (
    <Link
      to={targetPath}
      className={`champ-icard champ-icard--${variant} champ-icard--state-${state}${grand ? ' champ-icard--grand' : ''}${voiceRooms ? ' champ-icard--voice' : ''}${broadcaster ? ' champ-icard--broadcaster champ-showcase--broadcaster' : ''}`}
      data-cycle-state={state}
    >
      <div className="champ-icard-bg-glow" aria-hidden="true" />
      <div className="champ-icard-head">
        <span className={`champ-icard-status champ-icard-status--${state}`}>
          {state === 'active' && <span className="champ-live-dot" />}
          {stateLabel}
        </span>
        {broadcaster ? (
          <span className="champ-icard-cost champ-icard-cost--broadcaster">
            <Radio size={13} aria-hidden="true" />
            {t('s3.competitions.carousel.fourHorizonsTag', langOpts)}
          </span>
        ) : voiceRooms ? (
          <span className="champ-icard-cost champ-icard-cost--voice">
            <Mic size={13} aria-hidden="true" />
            {t('s3.competitions.voiceRooms.top3Badge', langOpts)}
          </span>
        ) : grand ? (
          <span className="champ-icard-cost champ-icard-cost--royal">
            <Crown size={13} aria-hidden="true" />
            {t('s3.competitions.grand.top3Badge', langOpts)}
          </span>
        ) : (
          giftCost > 0 && (
            <span className="champ-icard-cost" dir="ltr">
              <Coins size={13} aria-hidden="true" />
              {giftCost.toLocaleString(locale)}
            </span>
          )
        )}
      </div>

      <div className="champ-icard-body">
        {broadcaster ? (
          <BroadcastersEmblem variant="hub" />
        ) : voiceRooms ? (
          <VoiceRoomsEmblem variant="hub" />
        ) : grand ? (
          <RoyalGrandEmblem variant="hub" />
        ) : (
          <GiftArtThumb gift={gift} variant="hub" />
        )}
        <div className="champ-icard-meta">
          <small className="champ-icard-eyebrow">
            {broadcaster ? (
              <Radio size={12} aria-hidden="true" />
            ) : voiceRooms ? (
              <Radio size={12} aria-hidden="true" />
            ) : grand ? (
              <Crown size={12} aria-hidden="true" />
            ) : (
              <Trophy size={12} aria-hidden="true" />
            )}
            {broadcaster
              ? t('s3.competitions.broadcasters.eyebrow', langOpts)
              : voiceRooms
                ? t('s3.competitions.voiceRooms.eyebrow', langOpts)
                : grand
                  ? t('s3.competitions.grand.eyebrow', langOpts)
                  : t('s3.competitions.card.eyebrow', langOpts)}
          </small>
          <h3 className="champ-icard-title champ-icard-title--3d">{displayTitle}</h3>
          {broadcaster ? (
            <p className="champ-icard-gift-name champ-icard-gift-name--3d">
              <Sparkles size={13} aria-hidden="true" />
              <span>{t('s3.competitions.broadcasters.engagementBadge', langOpts)}</span>
            </p>
          ) : voiceRooms ? (
            <p className="champ-icard-gift-name champ-icard-gift-name--3d">
              <Sparkles size={13} aria-hidden="true" />
              <span>{t('s3.competitions.voiceRooms.scoringHint', langOpts)}</span>
            </p>
          ) : grand ? (
            <p className="champ-icard-gift-name champ-icard-gift-name--3d">
              <Sparkles size={13} aria-hidden="true" />
              <span>{t('s3.competitions.grand.scoringHint', langOpts)}</span>
            </p>
          ) : (
            giftName && (
              <p className="champ-icard-gift-name champ-icard-gift-name--3d">
                <Sparkles size={13} aria-hidden="true" />
                <span>{t('s3.competitions.card.featuredGiftPrefix', { name: giftName, ...langOpts })}</span>
              </p>
            )
          )}
        </div>
      </div>

      <div className="champ-icard-pills">
        {broadcaster && (
          <>
            <span className="champ-icard-pill champ-icard-pill--broadcaster">
              <Radio size={12} aria-hidden="true" />
              {t('s3.competitions.carousel.fourHorizonsTag', langOpts)}
            </span>
            <span className="champ-icard-pill champ-icard-pill--honor">
              <Award size={12} aria-hidden="true" />
              {t('s3.competitions.broadcasters.cumulativeBadge', langOpts)}
            </span>
          </>
        )}
        {highlights.firstPlaceCoins > 0 && (
          <span className="champ-icard-pill champ-icard-pill--gold">
            <Coins size={12} aria-hidden="true" />
            {t('s3.competitions.carousel.topPrizeCoins', {
              amount: highlights.firstPlaceCoins.toLocaleString(locale),
              ...langOpts,
            })}
          </span>
        )}
        {voiceRooms && (
          <span className="champ-icard-pill champ-icard-pill--voice">
            <Mic size={12} aria-hidden="true" />
            {t('s3.competitions.voiceRooms.pointsBadge', langOpts)}
          </span>
        )}
        {highlights.maxVipTier > 0 && (
          <span className="champ-icard-pill champ-icard-pill--vip">
            <Crown size={12} aria-hidden="true" />
            {`VIP ${highlights.maxVipTier}`}
          </span>
        )}
        {highlights.cosmeticsCount > 0 && (
          <span className="champ-icard-pill champ-icard-pill--cosmetic">
            <Sparkles size={12} aria-hidden="true" />
            {t(grand ? 's3.competitions.grand.exclusive1of1Pill' : 's3.competitions.carousel.exclusiveItemsCount', {
              count: highlights.cosmeticsCount,
              ...langOpts,
            })}
          </span>
        )}
        {grand && stats.coinVolume > 0 && (
          <span className="champ-icard-pill champ-icard-pill--gold">
            <Coins size={12} aria-hidden="true" />
            {t('s3.competitions.carousel.coinsScoreCount', {
              count: stats.coinVolume.toLocaleString(locale),
              ...langOpts,
            })}
          </span>
        )}
        {stats.participantsCount > 0 && (
          <span className="champ-icard-pill">
            <Users size={12} aria-hidden="true" />
            {t('s3.competitions.carousel.participantsCount', {
              count: stats.participantsCount,
              ...langOpts,
            })}
          </span>
        )}
      </div>

      <div className="champ-icard-foot">
        <div className="champ-icard-timer champ-icard-timer--3d" data-countdown={cd.kind}>
          <Clock3 size={14} aria-hidden="true" />
          <span>{countdownLabelMap[cd.kind]}</span>
          {cd.seconds > 0 && (
            <strong className="champ-icard-timer-digits" dir={isAr ? 'rtl' : 'ltr'}>
              {durationText(cd.seconds, isAr)}
            </strong>
          )}
        </div>
        <span className="champ-icard-cta">
          {ctaText}
          <ArrowUpRight size={15} className="champ-icard-arrow" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function CompetitionLeaderCard({ cycle, mode = 'sender', leader = null }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = arabic || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || (isAr ? 'ar' : 'en');
  const [avatarFailed, setAvatarFailed] = useState(false);

  if (!cycle) return null;

  const isBroadcasterMode = mode === 'broadcaster' || isBroadcaster(cycle);
  const isRoom = !isBroadcasterMode && (mode === 'room' || isVoiceRooms(cycle));
  const grand = !isBroadcasterMode && !isRoom && isCoinScored(cycle);
  const isSender = mode === 'sender';
  const modeLabel = isBroadcasterMode
    ? t('s3.competitions.carousel.topBroadcasterBadge', langOpts)
    : isRoom
      ? t('s3.competitions.carousel.topRoomBadge', langOpts)
      : isSender
        ? t('s3.competitions.carousel.topSenderBadge', langOpts)
        : t('s3.competitions.carousel.topReceiverBadge', langOpts);
  const seriesShort = isBroadcasterMode
    ? t('s3.competitions.carousel.broadcastersShortTag', langOpts)
    : isRoom
      ? t('s3.competitions.carousel.voiceRoomsShortTag', langOpts)
      : grand
        ? t('s3.competitions.grand.shortTag', langOpts)
        : t('s3.competitions.carousel.weeklyShortTag', langOpts);

  const hasLeader = Boolean(leader && (leader.display_name || leader.score != null));
  const displayName = hasLeader
    ? (leader.visible && leader.display_name
        ? leader.display_name
        : t('s3.competitions.board.competitorFallback', langOpts))
    : t('s3.competitions.carousel.claimCrownTitle', langOpts);
  const rawAvatar = hasLeader && leader.visible && leader.avatar_url && !avatarFailed ? leader.avatar_url : null;
  const avatarSrc = isRoom ? rawAvatar : (rawAvatar || DEFAULT_AVATAR);
  const scoreValue = hasLeader ? Number(leader.score || 0).toLocaleString(locale) : null;
  const targetTo = isBroadcasterMode
    ? (['settled', 'archived'].includes(cycle.state) ? competitionPath(cycle.id) : BROADCASTERS_PATH)
    : isRoom
      ? (cycle.state === 'active' ? VOICE_ROOMS_PATH : competitionPath(cycle.id))
      : `${competitionPath(cycle.id)}?tab=${mode}`;
  const isLiveNow = Boolean(isBroadcasterMode && hasLeader && leader.is_live_now);
  const tierMeta = isBroadcasterMode && hasLeader && leader.visible && !leader.profile_hidden
    ? honorTierMeta(leader.equipped_tier || leader.honor_tier)
    : null;
  const themeVariant = isBroadcasterMode ? 'broadcaster' : isRoom ? 'room' : mode;

  return (
    <Link
      to={targetTo}
      className={`champ-cover-card champ-leader-card champ-leader-card--${themeVariant}${grand ? ' champ-leader-card--grand' : ''}${isRoom ? ' champ-leader-card--voice' : ''}${isBroadcasterMode ? ' champ-showcase--broadcaster' : ''}`}
      data-leader-mode={themeVariant}
    >
      <span className="champ-cover-sheen" aria-hidden="true" />
      <span className="champ-cover-glow" aria-hidden="true" />

      <div className="champ-cover-head">
        <span className="champ-leader-rank-badge">
          <Crown size={11} aria-hidden="true" />
          <span className="champ-3d-gold-digits">#1</span>
        </span>
        <span className={`champ-leader-mode-pill champ-leader-mode-pill--${themeVariant}`}>
          {modeLabel}
        </span>
      </div>

      {hasLeader ? (
        avatarSrc ? (
          <div className="champ-leader-avatar-ring">
            <img
              src={avatarSrc}
              alt={displayName}
              loading="lazy"
              onError={() => setAvatarFailed(true)}
            />
            {isLiveNow && (
              <span className="champ-leader-live-badge">
                <span className="champ-live-dot" aria-hidden="true" />
                <span>{t('s3.competitions.broadcasters.watchLiveCta', langOpts)}</span>
              </span>
            )}
          </div>
        ) : (
          <div className={`champ-leader-throne${isRoom ? ' champ-leader-throne--voice' : isBroadcasterMode ? ' champ-leader-throne--broadcaster' : ''}`} aria-hidden="true">
            {isBroadcasterMode ? <Radio size={28} /> : <Mic size={28} />}
          </div>
        )
      ) : (
        <div className={`champ-leader-throne${isRoom ? ' champ-leader-throne--voice' : isBroadcasterMode ? ' champ-leader-throne--broadcaster' : ''}`} aria-hidden="true">
          {isBroadcasterMode ? <Radio size={28} /> : isRoom ? <Mic size={28} /> : <Crown size={28} />}
        </div>
      )}

      <div className="champ-cover-body">
        <span className="champ-leader-series-tag">
          {seriesShort}
          {isRoom && hasLeader && leader.public_room_id ? ` · #${leader.public_room_id}` : ''}
        </span>
        <h3 className="champ-cover-title" title={displayName}>
          <bdi className="champ-3d-metallic-text" dir="auto">{displayName}</bdi>
        </h3>
        {tierMeta && (
          <span className={`champ-leader-honor-pill champ-leader-honor-pill--${tierMeta.tone}`}>
            <Award size={10} aria-hidden="true" />
            <span>{t(tierMeta.titleKey, langOpts)}</span>
          </span>
        )}
        {hasLeader ? (
          <p className="champ-leader-score" dir={isAr ? 'rtl' : 'ltr'}>
            {isBroadcasterMode ? (
              <Radio size={11} aria-hidden="true" />
            ) : isRoom ? (
              <Mic size={11} aria-hidden="true" />
            ) : grand ? (
              <Coins size={11} aria-hidden="true" />
            ) : (
              <Trophy size={11} aria-hidden="true" />
            )}
            <span className="champ-3d-gold-digits">
              {t(
                isBroadcasterMode || isRoom
                  ? 's3.competitions.carousel.pointsScoreCount'
                  : grand
                    ? 's3.competitions.carousel.coinsScoreCount'
                    : 's3.competitions.carousel.giftsScoreCount',
                {
                  count: scoreValue,
                  ...langOpts,
                }
              )}
            </span>
          </p>
        ) : (
          <p className="champ-leader-empty-sub">
            {t('s3.competitions.carousel.claimCrownBody', langOpts)}
          </p>
        )}
      </div>

      <span className={`champ-cover-cta champ-cover-cta--${themeVariant}`}>
        <span>
          {hasLeader
            ? t('s3.competitions.carousel.challengeLeaderCta', langOpts)
            : t('s3.competitions.carousel.claimCrownCta', langOpts)}
        </span>
        <ArrowUpRight size={13} className="champ-icard-arrow" aria-hidden="true" />
      </span>
    </Link>
  );
}

export function ComingSoonSeriesCard({ seriesKey = 'voice_rooms' }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const Icon = seriesKey === 'voice_rooms' ? Radio : Crown;

  return (
    <article className="champ-soon-card" aria-label={t(`s3.competitions.comingSoonSeries.${seriesKey}.title`, langOpts)}>
      <div className="champ-soon-top">
        <span className="champ-soon-badge">
          <Lock size={12} aria-hidden="true" />
          {t('s3.competitions.comingSoonSeries.badge', langOpts)}
        </span>
        <span className="champ-soon-icon" aria-hidden="true">
          <Icon size={20} />
        </span>
      </div>
      <h3>{t(`s3.competitions.comingSoonSeries.${seriesKey}.title`, langOpts)}</h3>
      <p>{t(`s3.competitions.comingSoonSeries.${seriesKey}.description`, langOpts)}</p>
    </article>
  );
}
