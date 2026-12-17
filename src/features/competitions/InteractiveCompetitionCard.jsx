import React, { useEffect, useState } from 'react';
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
  Film,
} from 'lucide-react';
import {
  competitionPath,
  countdown,
  creatorHonorTierMeta,
  durationText,
  honorTierMeta,
  isBroadcaster,
  isCoinScored,
  isVideoCreator,
  isVoiceRooms,
  safeArtwork,
  scoringContract,
  GIFT_ACCEPTANCE_V1,
  statusText,
  topPrizeHighlights,
  competitionVolumeStats,
} from './model';
import { BROADCASTERS_PATH, CREATORS_PATH, VOICE_ROOMS_PATH } from './ChampionshipPresentation';
import { useCompetition } from './CompetitionContext';
import { useStoreRewardCatalog } from './useStoreRewardCatalog';
import { resolveRewardItem } from './RewardCatalogPicker';
import AvatarFrame from '../accessories/AvatarFrame';
import { DEFAULT_AVATAR } from '@/lib/constants';
import HonorTierBadgeIcon from './HonorTierBadgeIcon';
import {
  formatCompetitionDisplayTitle,
  resolveCompetitionBannerUrl,
} from './competitionBannerAssets';
import { useCompetitionBannerAssets } from './useCompetitionBannerAssets';
import './championship-carousel.css';

const VISUAL_REWARD_KINDS = new Set(['vehicle', 'profile_frame', 'title_badge', 'accessory']);

function collectCardPrizeThumbs(cycle, liveCatalog) {
  const tiers = Array.isArray(cycle?.reward_tiers) ? cycle.reward_tiers : [];
  const sorted = [...tiers].sort((a, b) => {
    const rankDiff = Number(a?.rank_from || 99) - Number(b?.rank_from || 99);
    if (rankDiff !== 0) return rankDiff;
    if (a?.mode === b?.mode) return 0;
    return a?.mode === 'sender' ? -1 : 1;
  });
  const thumbs = [];
  const seen = new Set();
  for (const tier of sorted) {
    for (const r of tier?.rewards || []) {
      if (!VISUAL_REWARD_KINDS.has(r?.kind)) continue;
      const item = resolveRewardItem(r, liveCatalog);
      const src = safeArtwork(item?.image_url);
      if (!item || !src) continue;
      const key = String(item.id || r.item_id || src);
      if (seen.has(key)) continue;
      seen.add(key);
      const isFrame = r.kind === 'profile_frame' || item.subtype === 'avatar_frame';
      thumbs.push({ key, item, src, isFrame });
      if (thumbs.length >= 4) return thumbs;
    }
  }
  return thumbs;
}

function CardPrizeThumb({ item, src, isFrame }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) return null;

  return (
    <span
      className={`champ-card-prize-thumb${isFrame ? ' champ-card-prize-thumb--frame' : ''}`}
      title={item.localizedName || ''}
    >
      {isFrame ? (
        <AvatarFrame item={{ ...item, image_url: src }} compact>
          <span className="champ-card-prize-frame-core" aria-hidden="true" />
        </AvatarFrame>
      ) : (
        <img
          src={src}
          alt={item.localizedName || ''}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

function CreatorsEmblem({ variant = 'hub' }) {
  const compact = variant === 'carousel';
  return (
    <div className={`champ-icard-gift champ-icard-gift--pop champ-creator-emblem${compact ? ' is-compact' : ''}`}>
      <span className="champ-icard-gift-halo champ-creator-halo" aria-hidden="true" />
      <span className="champ-icard-gift-ring champ-creator-ring" aria-hidden="true" />
      <span className="champ-creator-core" aria-hidden="true">
        <Film size={compact ? 24 : 32} strokeWidth={2.2} />
        <Crown size={compact ? 13 : 16} className="champ-creator-crown-accent" />
        <span className="champ-creator-flare">
          <i />
          <i />
        </span>
      </span>
    </div>
  );
}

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
  const liveCatalog = useStoreRewardCatalog(catalog);
  const { map: bannerMap } = useCompetitionBannerAssets();
  const customBannerUrl = resolveCompetitionBannerUrl(bannerMap, cycle, cycle?.banner?.image_url);
  const [bannerFailed, setBannerFailed] = useState(false);

  useEffect(() => {
    setBannerFailed(false);
  }, [customBannerUrl]);

  if (!cycle) return null;

  const hasCustomBanner = Boolean(customBannerUrl && !bannerFailed);

  const creator = isVideoCreator(cycle);
  const broadcaster = !creator && isBroadcaster(cycle);
  const voiceRooms = !creator && !broadcaster && isVoiceRooms(cycle);
  const grand = !creator && !broadcaster && !voiceRooms && isCoinScored(cycle);
  const isGiftCard = !creator && !broadcaster && !voiceRooms;
  const prizeThumbs = isGiftCard ? collectCardPrizeThumbs(cycle, liveCatalog) : [];
  const gift = cycle.gift_snapshot || {};
  const giftName = isAr
    ? (gift.name_ar || gift.name_en || '')
    : (gift.name_en || gift.name_ar || '');
  const giftCost = grand || voiceRooms || broadcaster || creator ? 0 : Number(gift.cost || 0);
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
  const targetPath = creator
    ? (['settled', 'archived', 'settlement_pending'].includes(state) ? competitionPath(cycle.id) : CREATORS_PATH)
    : broadcaster
      ? (['settled', 'archived', 'settlement_pending'].includes(state) ? competitionPath(cycle.id) : BROADCASTERS_PATH)
      : voiceRooms && cycle.state === 'active'
        ? VOICE_ROOMS_PATH
        : competitionPath(cycle.id);
  const displayTitle = formatCompetitionDisplayTitle(cycle, t, langOpts);
  const topCreator = creator ? cycle.top_leaders?.creator : null;
  const topCreatorVisible = Boolean(topCreator && (topCreator.display_name || topCreator.score != null));
  const topCreatorName = topCreatorVisible
    ? (topCreator.visible && topCreator.display_name
        ? topCreator.display_name
        : t('s3.competitions.board.competitorFallback', langOpts))
    : null;
  const topCreatorAvatar = topCreatorVisible && topCreator.visible && safeArtwork(topCreator.avatar_url)
    ? topCreator.avatar_url
    : DEFAULT_AVATAR;
  const topCreatorTier = topCreatorVisible && topCreator.visible && !topCreator.profile_hidden
    ? creatorHonorTierMeta(topCreator.equipped_tier || topCreator.honor_tier)
    : null;

  if (variant === 'carousel') {
    return (
      <Link
        to={targetPath}
        className={`champ-cover-card champ-cover-card--comp champ-cover-card--state-${state}${grand ? ' champ-cover-card--grand' : ''}${voiceRooms ? ' champ-cover-card--voice' : ''}${broadcaster ? ' champ-cover-card--broadcaster champ-showcase--broadcaster' : ''}${creator ? ' champ-card--creator champ-cover-card--creator champ-showcase--creator' : ''}${hasCustomBanner ? ' champ-has-custom-banner' : ''}${prizeThumbs.length > 0 ? ' champ-cover-card--has-thumbs' : ''}`}
        data-cycle-state={state}
      >
        {hasCustomBanner && (
          <div className="champ-card-banner-layer" aria-hidden="true">
            <img
              src={customBannerUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="champ-card-banner-layer__img"
              onError={() => setBannerFailed(true)}
            />
            <span className="champ-card-banner-layer__scrim" />
          </div>
        )}
        <span className="champ-cover-sheen" aria-hidden="true" />
        <span className="champ-cover-glow" aria-hidden="true" />

        <div className="champ-cover-head">
          <span className={`champ-cover-status champ-cover-status--${state}`}>
            {state === 'active' && <span className="champ-live-dot" />}
            <span>{stateLabel}</span>
          </span>
          {creator ? (
            <span className="champ-cover-cost champ-cover-cost--creator">
              <Film size={10} aria-hidden="true" />
              <span>{t('s3.competitions.carousel.fourHorizonsTag', langOpts)}</span>
            </span>
          ) : broadcaster ? (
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

        {creator ? (
          <CreatorsEmblem variant="carousel" />
        ) : broadcaster ? (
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
          {creator ? (
            <p className="champ-cover-gift-name" title={t('s3.competitions.creators.engagementBadge', langOpts)}>
              <span className="champ-3d-gold-text">{t('s3.competitions.creators.engagementBadge', langOpts)}</span>
            </p>
          ) : broadcaster ? (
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
          {prizeThumbs.length > 0 && (
            <div className="champ-card-prize-thumbs champ-card-prize-thumbs--carousel" aria-hidden="true">
              {prizeThumbs.map(thumb => (
                <CardPrizeThumb key={thumb.key} item={thumb.item} src={thumb.src} isFrame={thumb.isFrame} />
              ))}
            </div>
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

        <span className={`champ-cover-cta ${creator ? 'champ-cover-cta--creator' : broadcaster ? 'champ-cover-cta--broadcaster' : voiceRooms ? 'champ-cover-cta--voice' : grand ? 'champ-cover-cta--royal' : 'champ-cover-cta--gold'}`}>
          <span>{ctaText}</span>
          <ArrowUpRight size={13} className="champ-icard-arrow" aria-hidden="true" />
        </span>
      </Link>
    );
  }

  return (
    <Link
      to={targetPath}
      className={`champ-icard champ-icard--${variant} champ-icard--state-${state}${grand ? ' champ-icard--grand' : ''}${voiceRooms ? ' champ-icard--voice' : ''}${broadcaster ? ' champ-icard--broadcaster champ-showcase--broadcaster' : ''}${creator ? ' champ-card--creator champ-icard--creator champ-showcase--creator' : ''}${hasCustomBanner ? ' champ-has-custom-banner' : ''}`}
      data-cycle-state={state}
    >
      {hasCustomBanner && (
        <div className="champ-card-banner-layer" aria-hidden="true">
          <img
            src={customBannerUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="champ-card-banner-layer__img"
            onError={() => setBannerFailed(true)}
          />
          <span className="champ-card-banner-layer__scrim" />
        </div>
      )}
      <div className="champ-icard-bg-glow" aria-hidden="true" />
      <div className="champ-icard-head">
        <span className={`champ-icard-status champ-icard-status--${state}`}>
          {state === 'active' && <span className="champ-live-dot" />}
          {stateLabel}
        </span>
        {creator ? (
          <span className="champ-icard-cost champ-icard-cost--creator">
            <Film size={13} aria-hidden="true" />
            {t('s3.competitions.carousel.fourHorizonsTag', langOpts)}
          </span>
        ) : broadcaster ? (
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
        {creator ? (
          <CreatorsEmblem variant="hub" />
        ) : broadcaster ? (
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
            {creator ? (
              <Film size={12} aria-hidden="true" />
            ) : broadcaster ? (
              <Radio size={12} aria-hidden="true" />
            ) : voiceRooms ? (
              <Radio size={12} aria-hidden="true" />
            ) : grand ? (
              <Crown size={12} aria-hidden="true" />
            ) : (
              <Trophy size={12} aria-hidden="true" />
            )}
            {creator
              ? t('s3.competitions.creators.eyebrow', langOpts)
              : broadcaster
                ? t('s3.competitions.broadcasters.eyebrow', langOpts)
                : voiceRooms
                  ? t('s3.competitions.voiceRooms.eyebrow', langOpts)
                  : grand
                    ? t('s3.competitions.grand.eyebrow', langOpts)
                    : t('s3.competitions.card.eyebrow', langOpts)}
          </small>
          <h3 className="champ-icard-title champ-icard-title--3d">{displayTitle}</h3>
          {creator ? (
            <p className="champ-icard-gift-name champ-icard-gift-name--3d">
              <Sparkles size={13} aria-hidden="true" />
              <span>{t('s3.competitions.creators.engagementBadge', langOpts)}</span>
            </p>
          ) : broadcaster ? (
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

      {topCreatorVisible && (
        <div className="champ-icard-leader-preview">
          <span className="champ-icard-leader-tag">
            <Crown size={11} aria-hidden="true" />
            <span>{t('s3.competitions.carousel.topCreatorBadge', langOpts)}</span>
          </span>
          <span className="champ-icard-leader-user">
            <img
              src={topCreatorAvatar}
              alt=""
              loading="lazy"
              onError={e => { e.currentTarget.src = DEFAULT_AVATAR; }}
            />
            <bdi dir="auto">{topCreatorName}</bdi>
            {topCreatorTier && (
              <small className="champ-icard-leader-tier">
                <HonorTierBadgeIcon
                  track="video_creator"
                  tier={topCreatorTier.tier}
                  size={14}
                  fallback={null}
                />
                <span>{t(topCreatorTier.titleKey, langOpts)}</span>
              </small>
            )}
          </span>
          <strong className="champ-icard-leader-pts" dir="ltr">
            {t('s3.competitions.carousel.pointsScoreCount', {
              count: Number(topCreator.score || 0).toLocaleString(locale),
              ...langOpts,
            })}
          </strong>
        </div>
      )}

      {prizeThumbs.length > 0 && (
        <div className="champ-card-prize-thumbs">
          {prizeThumbs.map(thumb => (
            <CardPrizeThumb key={thumb.key} item={thumb.item} src={thumb.src} isFrame={thumb.isFrame} />
          ))}
        </div>
      )}

      <div className="champ-icard-pills">
        {creator && (
          <>
            <span className="champ-icard-pill champ-icard-pill--creator">
              <Film size={12} aria-hidden="true" />
              {t('s3.competitions.carousel.fourHorizonsTag', langOpts)}
            </span>
            <span className="champ-icard-pill champ-icard-pill--honor">
              <Award size={12} aria-hidden="true" />
              {t('s3.competitions.creators.cumulativeBadge', langOpts)}
            </span>
          </>
        )}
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

  const isCreatorMode = mode === 'creator' || isVideoCreator(cycle);
  const isBroadcasterMode = !isCreatorMode && (mode === 'broadcaster' || isBroadcaster(cycle));
  const isRoom = !isCreatorMode && !isBroadcasterMode && (mode === 'room' || isVoiceRooms(cycle));
  const grand = !isCreatorMode && !isBroadcasterMode && !isRoom && isCoinScored(cycle);
  const isSender = mode === 'sender';
  const modeLabel = isCreatorMode
    ? t('s3.competitions.carousel.topCreatorBadge', langOpts)
    : isBroadcasterMode
      ? t('s3.competitions.carousel.topBroadcasterBadge', langOpts)
      : isRoom
        ? t('s3.competitions.carousel.topRoomBadge', langOpts)
        : isSender
          ? t('s3.competitions.carousel.topSenderBadge', langOpts)
          : t('s3.competitions.carousel.topReceiverBadge', langOpts);
  const seriesShort = isCreatorMode
    ? t('s3.competitions.carousel.creatorsShortTag', langOpts)
    : isBroadcasterMode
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
  const targetTo = isCreatorMode
    ? (['settled', 'archived'].includes(cycle.state) ? competitionPath(cycle.id) : CREATORS_PATH)
    : isBroadcasterMode
      ? (['settled', 'archived'].includes(cycle.state) ? competitionPath(cycle.id) : BROADCASTERS_PATH)
      : isRoom
        ? (cycle.state === 'active' ? VOICE_ROOMS_PATH : competitionPath(cycle.id))
        : `${competitionPath(cycle.id)}?tab=${mode}`;
  const isLiveNow = Boolean(isBroadcasterMode && hasLeader && leader.is_live_now);
  const hasTopVideo = Boolean(isCreatorMode && hasLeader && leader.top_video_id);
  const tierMeta = isCreatorMode && hasLeader && leader.visible && !leader.profile_hidden
    ? creatorHonorTierMeta(leader.equipped_tier || leader.honor_tier)
    : isBroadcasterMode && hasLeader && leader.visible && !leader.profile_hidden
      ? honorTierMeta(leader.equipped_tier || leader.honor_tier)
      : null;
  const themeVariant = isCreatorMode ? 'creator' : isBroadcasterMode ? 'broadcaster' : isRoom ? 'room' : mode;

  return (
    <Link
      to={targetTo}
      className={`champ-cover-card champ-leader-card champ-leader-card--${themeVariant}${grand ? ' champ-leader-card--grand' : ''}${isRoom ? ' champ-leader-card--voice' : ''}${isBroadcasterMode ? ' champ-showcase--broadcaster' : ''}${isCreatorMode ? ' champ-card--creator champ-showcase--creator' : ''}`}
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
            <span className="champ-leader-avatar-frame">
              <img
                src={avatarSrc}
                alt={displayName}
                loading="lazy"
                onError={() => setAvatarFailed(true)}
              />
            </span>
            {isLiveNow && (
              <span className="champ-leader-live-badge">
                <span className="champ-live-dot" aria-hidden="true" />
                <span>{t('s3.competitions.broadcasters.watchLiveCta', langOpts)}</span>
              </span>
            )}
            {hasTopVideo && (
              <span className="champ-leader-video-badge">
                <Film size={9} aria-hidden="true" />
                <span>{t('s3.competitions.creators.topVideoCta', langOpts)}</span>
              </span>
            )}
          </div>
        ) : (
          <div className={`champ-leader-throne${isRoom ? ' champ-leader-throne--voice' : isBroadcasterMode ? ' champ-leader-throne--broadcaster' : isCreatorMode ? ' champ-leader-throne--creator' : ''}`} aria-hidden="true">
            {isCreatorMode ? <Film size={28} /> : isBroadcasterMode ? <Radio size={28} /> : <Mic size={28} />}
          </div>
        )
      ) : (
        <div className={`champ-leader-throne${isRoom ? ' champ-leader-throne--voice' : isBroadcasterMode ? ' champ-leader-throne--broadcaster' : isCreatorMode ? ' champ-leader-throne--creator' : ''}`} aria-hidden="true">
          {isCreatorMode ? <Film size={28} /> : isBroadcasterMode ? <Radio size={28} /> : isRoom ? <Mic size={28} /> : <Crown size={28} />}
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
            <HonorTierBadgeIcon
              track={isCreatorMode ? 'video_creator' : 'broadcaster'}
              tier={tierMeta.tier}
              size={15}
              fallback={<Award size={10} aria-hidden="true" />}
            />
            <span>{t(tierMeta.titleKey, langOpts)}</span>
          </span>
        )}
        {hasLeader ? (
          <p className="champ-leader-score" dir={isAr ? 'rtl' : 'ltr'}>
            {isCreatorMode ? (
              <Film size={11} aria-hidden="true" />
            ) : isBroadcasterMode ? (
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
                isCreatorMode || isBroadcasterMode || isRoom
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
