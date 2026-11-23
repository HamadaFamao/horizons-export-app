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
} from 'lucide-react';
import {
  competitionPath,
  countdown,
  durationText,
  safeArtwork,
  scoringContract,
  GIFT_ACCEPTANCE_V1,
  statusText,
  topPrizeHighlights,
  competitionVolumeStats,
} from './model';
import { useCompetition } from './CompetitionContext';
import './championship-carousel.css';

function GiftArtThumb({ gift, compact = false }) {
  const [failed, setFailed] = useState(false);
  const { arabic } = useCompetition();
  const { i18n } = useTranslation();
  const isAr = arabic || i18n.language?.startsWith('ar');
  const giftName = isAr ? (gift?.name_ar || gift?.name_en || '') : (gift?.name_en || gift?.name_ar || '');
  const src = safeArtwork(gift?.icon_url);

  return (
    <div className={'champ-icard-gift' + (compact ? ' is-compact' : '')}>
      <span className="champ-icard-gift-halo" aria-hidden="true" />
      {src && !failed ? (
        <img src={src} alt={giftName} loading="lazy" onError={() => setFailed(true)} />
      ) : gift?.preview_symbol ? (
        <span className="champ-icard-gift-emoji" role="img" aria-label={giftName}>
          {gift.preview_symbol}
        </span>
      ) : (
        <Gift size={compact ? 36 : 52} aria-hidden="true" />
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

  if (!cycle) return null;

  const gift = cycle.gift_snapshot || {};
  const giftName = isAr
    ? (gift.name_ar || gift.name_en || '')
    : (gift.name_en || gift.name_ar || '');
  const giftCost = Number(gift.cost || 0);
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

  return (
    <Link
      to={competitionPath(cycle.id)}
      className={`champ-icard champ-icard--${variant} champ-icard--state-${state}`}
      data-cycle-state={state}
    >
      <div className="champ-icard-bg-glow" aria-hidden="true" />
      <div className="champ-icard-head">
        <span className={`champ-icard-status champ-icard-status--${state}`}>
          {state === 'active' && <span className="champ-live-dot" />}
          {stateLabel}
        </span>
        {giftCost > 0 && (
          <span className="champ-icard-cost" dir="ltr">
            <Coins size={13} aria-hidden="true" />
            {giftCost.toLocaleString(locale)}
          </span>
        )}
      </div>

      <div className="champ-icard-body">
        <GiftArtThumb gift={gift} compact={variant === 'carousel'} />
        <div className="champ-icard-meta">
          <small className="champ-icard-eyebrow">
            <Trophy size={12} aria-hidden="true" />
            {t('s3.competitions.card.eyebrow', langOpts)}
          </small>
          <h3 className="champ-icard-title">{cycle.title}</h3>
          {giftName && (
            <p className="champ-icard-gift-name">
              <Sparkles size={13} aria-hidden="true" />
              <span>{t('s3.competitions.card.featuredGiftPrefix', { name: giftName, ...langOpts })}</span>
            </p>
          )}
        </div>
      </div>

      <div className="champ-icard-pills">
        {highlights.firstPlaceCoins > 0 && (
          <span className="champ-icard-pill champ-icard-pill--gold">
            <Coins size={12} aria-hidden="true" />
            {t('s3.competitions.carousel.topPrizeCoins', {
              amount: highlights.firstPlaceCoins.toLocaleString(locale),
              ...langOpts,
            })}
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
            {t('s3.competitions.carousel.exclusiveItemsCount', {
              count: highlights.cosmeticsCount,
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
        <div className="champ-icard-timer" data-countdown={cd.kind}>
          <Clock3 size={14} aria-hidden="true" />
          <span>{countdownLabelMap[cd.kind]}</span>
          {cd.seconds > 0 && <strong dir={isAr ? 'rtl' : 'ltr'}>{durationText(cd.seconds, isAr)}</strong>}
        </div>
        <span className="champ-icard-cta">
          {ctaText}
          <ArrowUpRight size={15} className="champ-icard-arrow" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function ComingSoonSeriesCard({ seriesKey = 'grand_gifts' }) {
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
