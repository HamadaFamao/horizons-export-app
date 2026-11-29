import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Info, Gift, ArrowUpRight, Send, Heart, Crown, Sparkles, Coins, Mic, Radio, Users, Award, X, Film } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { useCompetition } from './CompetitionContext';
import { GiftArtwork, Countdown, CycleStatus, RewardsView, HonorLadderSection } from './CompetitionViews';
import {
  formatCompetitionDisplayTitle,
  resolveCompetitionBannerUrl,
} from './competitionBannerAssets';
import { useCompetitionBannerAssets } from './useCompetitionBannerAssets';
import {
  BROADCASTER_HORIZONS,
  CREATOR_HORIZONS,
  broadcasterHorizon,
  creatorHorizon,
  isBroadcaster,
  isCoinScored,
  isVideoCreator,
  isVoiceRooms,
} from './model';
import './championship-public.css';
import './championship-banner.css';

export const WEEKLY_PATH = '/championships/weekly-gift';
export const GRAND_GIFTS_PATH = '/championships/grand-gifts';
export const VOICE_ROOMS_PATH = '/championships/voice-rooms';
export const BROADCASTERS_PATH = '/championships/broadcasters';
export const CREATORS_PATH = '/championships/creators';
export const CHAMPIONSHIPS_HUB_PATH = '/championships';
// Only approved read adapters supply cycles. This introduction is not a draft or a synthetic cycle.
export {
  featuredWeekly,
  featuredGrandGifts,
  featuredVoiceRooms,
  featuredBroadcasters,
  featuredBroadcasterByHorizon,
  featuredCreators,
  featuredCreatorByHorizon,
} from './public-selection';

const BROADCASTER_RULE_DEFAULTS = {
  daily: { minMinutes: 15, minViewers: 5 },
  weekly: { minMinutes: 60, minViewers: 15 },
  monthly: { minMinutes: 240, minViewers: 40 },
  yearly: { minMinutes: 1200, minViewers: 120 },
};

const CREATOR_RULE_DEFAULTS = {
  daily: { minVideos: 1, minEngagers: 5 },
  weekly: { minVideos: 2, minEngagers: 15 },
  monthly: { minVideos: 4, minEngagers: 40 },
  yearly: { minVideos: 12, minEngagers: 120 },
};

const HORIZON_KEYS = {
  daily: {
    label: 's3.competitions.broadcasters.horizonDaily',
    title: 's3.competitions.broadcasters.dailyTitle',
    cadence: 's3.competitions.broadcasters.cadenceDaily',
  },
  weekly: {
    label: 's3.competitions.broadcasters.horizonWeekly',
    title: 's3.competitions.broadcasters.weeklyTitle',
    cadence: 's3.competitions.broadcasters.cadenceWeekly',
  },
  monthly: {
    label: 's3.competitions.broadcasters.horizonMonthly',
    title: 's3.competitions.broadcasters.monthlyTitle',
    cadence: 's3.competitions.broadcasters.cadenceMonthly',
  },
  yearly: {
    label: 's3.competitions.broadcasters.horizonYearly',
    title: 's3.competitions.broadcasters.yearlyTitle',
    cadence: 's3.competitions.broadcasters.cadenceYearly',
  },
};

const CREATOR_HORIZON_KEYS = {
  daily: {
    label: 's3.competitions.creators.horizonDaily',
    title: 's3.competitions.creators.dailyTitle',
    cadence: 's3.competitions.creators.cadenceDaily',
  },
  weekly: {
    label: 's3.competitions.creators.horizonWeekly',
    title: 's3.competitions.creators.weeklyTitle',
    cadence: 's3.competitions.creators.cadenceWeekly',
  },
  monthly: {
    label: 's3.competitions.creators.horizonMonthly',
    title: 's3.competitions.creators.monthlyTitle',
    cadence: 's3.competitions.creators.cadenceMonthly',
  },
  yearly: {
    label: 's3.competitions.creators.horizonYearly',
    title: 's3.competitions.creators.yearlyTitle',
    cadence: 's3.competitions.creators.cadenceYearly',
  },
};

export function ChampionshipInfo({ cycle = null, mode = 'sender', catalog = [], activeHorizon = null }) {
  void catalog;
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = arabic ? 'rtl' : i18n.dir();
  const creator = isVideoCreator(cycle) || mode === 'creator';
  const broadcaster = !creator && (isBroadcaster(cycle) || mode === 'broadcaster');
  const voiceRooms = !creator && !broadcaster && (isVoiceRooms(cycle) || mode === 'room');
  const grand = !creator && !broadcaster && !voiceRooms && isCoinScored(cycle);
  const horizon = broadcasterHorizon(cycle) || activeHorizon || 'daily';
  const ruleDefaults = BROADCASTER_RULE_DEFAULTS[horizon] || BROADCASTER_RULE_DEFAULTS.daily;
  const minBroadcastMinutes = Number(cycle?.broadcast_rules?.min_broadcast_minutes || ruleDefaults.minMinutes);
  const minBroadcastViewers = Number(cycle?.broadcast_rules?.min_unique_viewers || ruleDefaults.minViewers);
  const cHorizon = creatorHorizon(cycle) || activeHorizon || 'weekly';
  const creatorRuleDefaults = CREATOR_RULE_DEFAULTS[cHorizon] || CREATOR_RULE_DEFAULTS.weekly;
  const minCreatorVideos = Number(cycle?.creator_rules?.min_videos_count || creatorRuleDefaults.minVideos);
  const minCreatorEngagers = Number(cycle?.creator_rules?.min_unique_engagers || creatorRuleDefaults.minEngagers);
  const minSpeakers = Number(cycle?.room_rules?.min_qualified_speakers || 6);
  const minMinutes = Math.max(1, Math.round(Number(cycle?.room_rules?.min_unmuted_seconds || 600) / 60));

  const steps = creator
    ? [
        [Film, t('s3.competitions.creators.explainerStep1Title', langOpts), t('s3.competitions.creators.explainerStep1Body', langOpts)],
        [Users, t('s3.competitions.creators.explainerStep2Title', langOpts), t('s3.competitions.creators.explainerStep2Body', { videos: minCreatorVideos, engagers: minCreatorEngagers, ...langOpts })],
        [Crown, t('s3.competitions.creators.explainerStep3Title', langOpts), t('s3.competitions.creators.explainerStep3Body', langOpts)],
      ]
    : broadcaster
      ? [
          [Radio, t('s3.competitions.broadcasters.explainerStep1Title', langOpts), t('s3.competitions.broadcasters.explainerStep1Body', langOpts)],
          [Users, t('s3.competitions.broadcasters.explainerStep2Title', langOpts), t('s3.competitions.broadcasters.explainerStep2Body', { minutes: minBroadcastMinutes, viewers: minBroadcastViewers, ...langOpts })],
          [Crown, t('s3.competitions.broadcasters.explainerStep3Title', langOpts), t('s3.competitions.broadcasters.explainerStep3Body', langOpts)],
        ]
      : voiceRooms
        ? [
            [Radio, t('s3.competitions.voiceRooms.explainerStep1Title', langOpts), t('s3.competitions.voiceRooms.explainerStep1Body', langOpts)],
            [Mic, t('s3.competitions.voiceRooms.explainerStep2Title', langOpts), t('s3.competitions.voiceRooms.explainerStep2Body', { speakers: minSpeakers, minutes: minMinutes, ...langOpts })],
            [Crown, t('s3.competitions.voiceRooms.explainerStep3Title', langOpts), t('s3.competitions.voiceRooms.explainerStep3Body', langOpts)],
          ]
        : grand
          ? [
              [Coins, t('s3.competitions.grand.explainerStep1Title', langOpts), t('s3.competitions.grand.explainerStep1Body', langOpts)],
              [Send, t('s3.competitions.grand.explainerStep2Title', langOpts), t('s3.competitions.grand.explainerStep2Body', langOpts)],
              [Crown, t('s3.competitions.grand.explainerStep3Title', langOpts), t('s3.competitions.grand.explainerStep3Body', langOpts)],
            ]
          : [
              [Gift, t('s3.competitions.explainer.step1Title', langOpts), t('s3.competitions.explainer.step1Body', langOpts)],
              [Send, t('s3.competitions.explainer.step2Title', langOpts), t('s3.competitions.explainer.step2Body', langOpts)],
              [Trophy, t('s3.competitions.explainer.step3Title', langOpts), t('s3.competitions.explainer.step3Body', langOpts)],
            ];

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className="champ-how-button" aria-label={t('s3.competitions.explainer.triggerAria', langOpts)}>
          <Info size={19} />
          <span>{t('s3.competitions.explainer.triggerLabel', langOpts)}</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="champ-dialog-overlay" />
        <Dialog.Content className="champ-explainer" dir={dir}>
          <div className={`champ-explainer-icon${creator ? ' champ-explainer-icon--creator' : broadcaster ? ' champ-explainer-icon--broadcaster' : voiceRooms ? ' champ-explainer-icon--voice' : ''}`}>
            {creator ? <Film size={27} /> : broadcaster ? <Radio size={27} /> : voiceRooms ? <Mic size={27} /> : grand ? <Crown size={27} /> : <Trophy size={27} />}
          </div>
          <Dialog.Title className="champ-explainer-title">
            {creator
              ? t('s3.competitions.creators.explainerTitle', langOpts)
              : broadcaster
                ? t('s3.competitions.broadcasters.explainerTitle', langOpts)
                : voiceRooms
                  ? t('s3.competitions.voiceRooms.explainerTitle', langOpts)
                  : grand
                    ? t('s3.competitions.grand.explainerTitle', langOpts)
                    : t('s3.competitions.explainer.title', langOpts)}
          </Dialog.Title>
          <Dialog.Description className="champ-explainer-description">
            {creator
              ? t('s3.competitions.creators.explainerDesc', langOpts)
              : broadcaster
                ? t('s3.competitions.broadcasters.explainerDesc', langOpts)
                : voiceRooms
                  ? t('s3.competitions.voiceRooms.explainerDesc', langOpts)
                  : grand
                    ? t('s3.competitions.grand.explainerDesc', langOpts)
                    : t('s3.competitions.explainer.description', langOpts)}
          </Dialog.Description>
          <ol className="champ-explainer-steps">
            {steps.map(([Icon, title, text], idx) => (
              <li key={idx}>
                <Icon size={21} />
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="champ-explainer-note">
            {creator
              ? t('s3.competitions.creators.explainerNote', langOpts)
              : broadcaster
                ? t('s3.competitions.broadcasters.explainerNote', langOpts)
                : voiceRooms
                  ? t('s3.competitions.voiceRooms.explainerNote', langOpts)
                  : grand
                    ? t('s3.competitions.grand.explainerNote', langOpts)
                    : t('s3.competitions.explainer.note', langOpts)}
          </p>
          <Dialog.Close asChild>
            <button className="champ-explainer-done">{t('s3.competitions.explainer.gotIt', langOpts)}</button>
          </Dialog.Close>
          <Dialog.Close asChild>
            <button className="champ-explainer-close" aria-label={t('s3.competitions.explainer.closeAria', langOpts)}>
              <X size={20} />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ChampionshipRewardsDialog({ cycle = null, mode = 'sender', catalog = [], activeHorizon = null }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const locale = i18n.resolvedLanguage || i18n.language || (arabic ? 'ar' : 'en');
  const dir = arabic ? 'rtl' : i18n.dir();
  const creator = isVideoCreator(cycle) || mode === 'creator';
  const broadcaster = !creator && (isBroadcaster(cycle) || mode === 'broadcaster');
  const voiceRooms = !creator && !broadcaster && (isVoiceRooms(cycle) || mode === 'room');
  const grand = !creator && !broadcaster && !voiceRooms && isCoinScored(cycle);
  const isDualMode = !creator && !broadcaster && !voiceRooms && Boolean(cycle);
  const defaultTabMode = creator
    ? 'creator'
    : broadcaster
      ? 'broadcaster'
      : voiceRooms
        ? 'room'
        : mode === 'receiver'
          ? 'receiver'
          : 'sender';
  const [open, setOpen] = useState(false);
  const [activeTabMode, setActiveTabMode] = useState(defaultTabMode);

  useEffect(() => {
    setActiveTabMode(defaultTabMode);
  }, [defaultTabMode, open]);

  const bHorizon = broadcasterHorizon(cycle) || activeHorizon || 'daily';
  const cHorizon = creatorHorizon(cycle) || activeHorizon || 'weekly';
  const horizonKeys = creator
    ? (CREATOR_HORIZON_KEYS[cHorizon] || CREATOR_HORIZON_KEYS.weekly)
    : (HORIZON_KEYS[bHorizon] || HORIZON_KEYS.daily);
  const cycleLabel = cycle?.title || (
    creator || broadcaster
      ? t(horizonKeys.title, langOpts)
      : voiceRooms
        ? t('s3.competitions.common.dailyVoiceRoomsChampionship', langOpts)
        : grand
          ? t('s3.competitions.common.grandAllGiftsChampionship', langOpts)
          : t('s3.competitions.common.weeklyGiftChampionship', langOpts)
  );
  const horizonLabel = (creator || broadcaster) ? t(horizonKeys.label, langOpts) : null;
  const themeMod = creator
    ? ' champ-rewards-modal--creator'
    : broadcaster
      ? ' champ-rewards-modal--broadcaster'
      : voiceRooms
        ? ' champ-rewards-modal--voice'
        : grand
          ? ' champ-rewards-modal--grand'
          : '';
  const iconMod = creator
    ? ' champ-explainer-icon--creator'
    : broadcaster
      ? ' champ-explainer-icon--broadcaster'
      : voiceRooms
        ? ' champ-explainer-icon--voice'
        : grand
          ? ' champ-explainer-icon--grand'
          : '';

  const keepOpenForVehiclePreview = event => {
    if (event?.target?.closest?.('.champ-vehicle-preview-host, .famo-vehicle-stage, .famo-vehicle-banner')) {
      event.preventDefault();
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="champ-prizes-button"
          aria-label={t('s3.competitions.hero.prizesTriggerAria', langOpts)}
        >
          <Gift size={18} aria-hidden="true" />
          <span>{t('s3.competitions.hero.prizesTriggerLabel', langOpts)}</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="champ-dialog-overlay" />
        <Dialog.Content
          className={`champ-rewards-modal${themeMod}`}
          dir={dir}
          onPointerDownOutside={keepOpenForVehiclePreview}
          onInteractOutside={keepOpenForVehiclePreview}
        >
          <div className="champ-rewards-modal-head">
            <div className={`champ-explainer-icon champ-rewards-modal-icon${iconMod}`} aria-hidden="true">
              {creator ? <Film size={24} /> : broadcaster ? <Radio size={24} /> : voiceRooms ? <Mic size={24} /> : grand ? <Crown size={24} /> : <Trophy size={24} />}
            </div>
            <div className="champ-rewards-modal-heading">
              <Dialog.Title className="champ-rewards-modal-title">
                {t('s3.competitions.rewards.modalTitle', langOpts)}
              </Dialog.Title>
              <Dialog.Description className="champ-rewards-modal-subtitle">
                {t('s3.competitions.rewards.modalSubtitle', langOpts)}
              </Dialog.Description>
              {(cycleLabel || horizonLabel) && (
                <div className="champ-rewards-modal-meta">
                  {cycleLabel && <span className="champ-rewards-modal-pill">{cycleLabel}</span>}
                  {horizonLabel && (
                    <span className="champ-rewards-modal-pill champ-rewards-modal-pill--horizon">
                      {horizonLabel}
                    </span>
                  )}
                </div>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="champ-explainer-close champ-rewards-modal-close"
                aria-label={t('s3.competitions.rewards.closeModal', langOpts)}
              >
                <X size={20} />
              </button>
            </Dialog.Close>
          </div>

          {isDualMode && (
            <div
              className="champ-rewards-modal-tabs"
              role="tablist"
              aria-label={t('s3.competitions.tabs.ariaLabel', langOpts)}
            >
              {['sender', 'receiver'].map(m => {
                const selected = activeTabMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`champ-rewards-modal-tab${selected ? ' is-active' : ''}`}
                    onClick={() => setActiveTabMode(m)}
                  >
                    {m === 'sender'
                      ? t('s3.competitions.tabs.senders', langOpts)
                      : t('s3.competitions.tabs.receivers', langOpts)}
                  </button>
                );
              })}
            </div>
          )}

          <div className="champ-rewards-modal-body">
            {cycle ? (
              <RewardsView
                cycle={cycle}
                mode={isDualMode ? activeTabMode : defaultTabMode}
                catalog={catalog}
              />
            ) : (
              <div className="champ-rewards-modal-preparing">
                <div className="champ-rewards-soon champ-rewards-soon--modal">
                  <div>
                    <Gift size={24} aria-hidden="true" />
                    <h3>{t('s3.competitions.detail.rewardsSoonTitle', langOpts)}</h3>
                    <p>{t('s3.competitions.detail.rewardsSoonBody', langOpts)}</p>
                  </div>
                </div>
                {(creator || broadcaster) && (
                  <HonorLadderSection
                    track={creator ? 'video_creator' : 'broadcaster'}
                    locale={locale}
                    t={t}
                    langOpts={langOpts}
                  />
                )}
              </div>
            )}
          </div>

          <Dialog.Close asChild>
            <button type="button" className="champ-explainer-done champ-rewards-modal-done">
              {t('s3.competitions.rewards.closeModal', langOpts)}
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ChampionshipHero({
  cycle = null,
  now,
  compact = false,
  detail = false,
  mode = 'sender',
  catalog = [],
  activeHorizon = null,
  onSelectHorizon = null,
  broadcasterByHorizon = null,
  creatorByHorizon = null,
}) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const creator = isVideoCreator(cycle) || (!cycle && mode === 'creator');
  const broadcaster = !creator && (isBroadcaster(cycle) || (!cycle && mode === 'broadcaster'));
  const voiceRooms = !creator && !broadcaster && (isVoiceRooms(cycle) || (!cycle && mode === 'room'));
  const grand = !creator && !broadcaster && !voiceRooms && isCoinScored(cycle);
  const currentHorizon = creator
    ? (creatorHorizon(cycle) || activeHorizon || 'weekly')
    : (broadcasterHorizon(cycle) || activeHorizon || 'daily');
  const horizonKeys = creator
    ? (CREATOR_HORIZON_KEYS[currentHorizon] || CREATOR_HORIZON_KEYS.weekly)
    : (HORIZON_KEYS[currentHorizon] || HORIZON_KEYS.daily);
  const horizonList = creator ? CREATOR_HORIZONS : BROADCASTER_HORIZONS;
  const horizonMap = creator ? creatorByHorizon : broadcasterByHorizon;
  const horizonKeysTable = creator ? CREATOR_HORIZON_KEYS : HORIZON_KEYS;
  const { map: bannerMap } = useCompetitionBannerAssets();
  const customBannerUrl = resolveCompetitionBannerUrl(bannerMap, cycle || mode, cycle?.banner?.image_url);
  const [bannerFailed, setBannerFailed] = useState(false);
  useEffect(() => {
    setBannerFailed(false);
  }, [customBannerUrl]);
  const hasCustomBanner = Boolean(customBannerUrl && !bannerFailed);
  const title = cycle
    ? formatCompetitionDisplayTitle(cycle, t, langOpts, { includeDate: true })
    : (
        creator
          ? t(horizonKeys.title, langOpts)
          : broadcaster
            ? t(horizonKeys.title, langOpts)
            : voiceRooms
              ? t('s3.competitions.common.dailyVoiceRoomsChampionship', langOpts)
              : grand
                ? t('s3.competitions.common.grandAllGiftsChampionship', langOpts)
                : t('s3.competitions.common.weeklyGiftChampionship', langOpts)
      );
  const gift = cycle?.gift_snapshot;
  const giftName = (creator || broadcaster)
    ? t(horizonKeys.cadence, langOpts)
    : voiceRooms
      ? t('s3.competitions.voiceRooms.scoringHint', langOpts)
      : grand
        ? t('s3.competitions.grand.coinsBadge', langOpts)
        : gift
          ? ((arabic || i18n.language?.startsWith('ar')) ? (gift.name_ar || gift.name_en) : (gift.name_en || gift.name_ar))
          : t('s3.competitions.hero.surpriseOnWay', langOpts);

  return (
    <div
      className={
        'champ-showcase' +
        (creator ? ' champ-showcase--creator' : '') +
        (broadcaster ? ' champ-showcase--broadcaster' : '') +
        (voiceRooms ? ' champ-showcase--voice' : '') +
        (grand ? ' champ-showcase--grand' : '') +
        (hasCustomBanner ? ' champ-has-custom-banner' : '') +
        (compact ? ' champ-showcase--compact' : '') +
        (detail ? ' champ-showcase--detail' : '')
      }
      data-champ-state={cycle?.state || 'preparing'}
    >
      {hasCustomBanner && (
        <div className="champ-banner-layer" aria-hidden="true">
          <img
            src={customBannerUrl}
            alt=""
            decoding="async"
            className="champ-banner-layer__img"
            onError={() => setBannerFailed(true)}
          />
          <span className="champ-banner-layer__scrim" />
        </div>
      )}
      <div className="champ-showcase-copy">
        <span className="champ-showcase-eyebrow">
          {creator ? <Film size={16} /> : broadcaster ? <Radio size={16} /> : voiceRooms ? <Mic size={16} /> : grand ? <Crown size={16} /> : <Trophy size={16} />}
          {creator
            ? t('s3.competitions.creators.eyebrow', langOpts)
            : broadcaster
              ? t('s3.competitions.broadcasters.eyebrow', langOpts)
              : voiceRooms
                ? t('s3.competitions.voiceRooms.eyebrow', langOpts)
                : grand
                  ? t('s3.competitions.grand.eyebrow', langOpts)
                  : t('s3.competitions.common.famoChampionships', langOpts)}
        </span>
        <div className="champ-showcase-status">
          {cycle?.is_trial && <span className="champ-coming">{t('s3.competitions.hero.trialRound', langOpts)}</span>}
          {cycle ? (
            <CycleStatus cycle={cycle} />
          ) : (
            <span className="champ-coming">
              <span />
              {t('s3.competitions.hero.comingSoonPreparing', langOpts)}
            </span>
          )}
          {creator && (
            <>
              <span className="champ-hero-badge champ-hero-badge--creator-engagement">
                <Sparkles size={12} aria-hidden="true" />
                {t('s3.competitions.creators.engagementBadge', langOpts)}
              </span>
              <span className="champ-hero-badge champ-hero-badge--creator-cumulative">
                <Award size={12} aria-hidden="true" />
                {t('s3.competitions.creators.cumulativeBadge', langOpts)}
              </span>
            </>
          )}
          {broadcaster && (
            <>
              <span className="champ-hero-badge champ-hero-badge--broadcaster-engagement">
                <Sparkles size={12} aria-hidden="true" />
                {t('s3.competitions.broadcasters.engagementBadge', langOpts)}
              </span>
              <span className="champ-hero-badge champ-hero-badge--broadcaster-cumulative">
                <Award size={12} aria-hidden="true" />
                {t('s3.competitions.broadcasters.cumulativeBadge', langOpts)}
              </span>
            </>
          )}
          {voiceRooms && (
            <>
              <span className="champ-hero-badge champ-hero-badge--points">
                <Sparkles size={12} aria-hidden="true" />
                {t('s3.competitions.voiceRooms.pointsBadge', langOpts)}
              </span>
              <span className="champ-hero-badge champ-hero-badge--top3">
                <Crown size={12} aria-hidden="true" />
                {t('s3.competitions.voiceRooms.top3Badge', langOpts)}
              </span>
            </>
          )}
        </div>
        {compact ? <h2>{title}</h2> : <h1>{title}</h1>}
        <p>
          {creator
            ? t('s3.competitions.creators.heroSubtitle', langOpts)
            : broadcaster
              ? t('s3.competitions.broadcasters.heroSubtitle', langOpts)
              : voiceRooms
                ? t('s3.competitions.voiceRooms.heroSubtitle', langOpts)
                : grand
                  ? t('s3.competitions.grand.heroSubtitle', langOpts)
                  : cycle
                    ? t('s3.competitions.hero.activeSubtitle', langOpts)
                    : t('s3.competitions.hero.preparingSubtitle', langOpts)}
        </p>
        {(creator || broadcaster) && typeof onSelectHorizon === 'function' && (
          <div
            className={`champ-horizon-switcher${creator ? ' champ-horizon-switcher--creator' : ''}`}
            role="group"
            aria-label={t(creator ? 's3.competitions.creators.horizonSwitchLabel' : 's3.competitions.broadcasters.horizonSwitchLabel', langOpts)}
          >
            {horizonList.map(h => {
              const horizonCycle = horizonMap?.[h];
              const selected = currentHorizon === h;
              const keys = horizonKeysTable[h];
              return (
                <button
                  key={h}
                  type="button"
                  className={`champ-horizon-pill${selected ? ' is-active' : ''}`}
                  aria-pressed={selected}
                  onClick={() => onSelectHorizon(h)}
                >
                  {horizonCycle?.state === 'active' && <span className="champ-live-dot" aria-hidden="true" />}
                  <span>{t(keys.label, langOpts)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="champ-showcase-gift">
        <div className="champ-gift-halo">
          <span className="champ-gift-orbit" aria-hidden="true" />
          <Sparkles className="champ-gift-spark" size={23} aria-hidden="true" />
          {creator ? (
            <div className="champ-hero-creator-emblem" aria-hidden="true">
              <Film size={38} strokeWidth={2} />
              <Crown size={20} className="champ-hero-creator-crown" />
              <span className="champ-hero-creator-flare">
                <i />
                <i />
              </span>
            </div>
          ) : broadcaster ? (
            <div className="champ-hero-broadcaster-emblem" aria-hidden="true">
              <Radio size={40} strokeWidth={2} />
              <Crown size={20} className="champ-hero-broadcaster-crown" />
              <span className="champ-hero-broadcast-waves">
                <i />
                <i />
              </span>
            </div>
          ) : voiceRooms ? (
            <div className="champ-hero-voice-emblem" aria-hidden="true">
              <Mic size={42} strokeWidth={2} />
              <Crown size={20} className="champ-hero-voice-crown" />
              <span className="champ-hero-eq-bars">
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>
          ) : grand ? (
            <div className="champ-hero-royal-emblem" aria-hidden="true">
              <Crown size={56} strokeWidth={1.8} />
              <Coins size={22} className="champ-hero-royal-coin" />
            </div>
          ) : (
            <GiftArtwork key={gift?.icon_url || gift?.id || 'pending'} gift={gift} />
          )}
        </div>
        <div className="champ-featured-label">
          <small>
            {creator
              ? t('s3.competitions.creators.horizonSwitchLabel', langOpts)
              : broadcaster
                ? t('s3.competitions.broadcasters.horizonSwitchLabel', langOpts)
                : voiceRooms
                  ? t('s3.competitions.voiceRooms.scoringLabel', langOpts)
                  : grand
                    ? t('s3.competitions.grand.scoringLabel', langOpts)
                    : t('s3.competitions.hero.giftOfTheWeek', langOpts)}
          </small>
          <strong>{giftName}</strong>
        </div>
      </div>
      <div className="champ-showcase-footer">
        <div className="champ-showcase-time">
          {cycle ? (
            <Countdown cycle={cycle} now={now} />
          ) : (
            <div className="champ-waiting-time">
              <span>{t('s3.competitions.hero.theCountdown', langOpts)}</span>
              <strong>{t('s3.competitions.hero.countdownWhenAnnounced', langOpts)}</strong>
            </div>
          )}
        </div>
        {detail && (
          <div className="champ-showcase-actions">
            <ChampionshipRewardsDialog
              cycle={cycle}
              mode={creator ? 'creator' : broadcaster ? 'broadcaster' : voiceRooms ? 'room' : mode}
              catalog={catalog}
              activeHorizon={currentHorizon}
            />
            <ChampionshipInfo
              cycle={cycle}
              mode={creator ? 'creator' : broadcaster ? 'broadcaster' : voiceRooms ? 'room' : mode}
              catalog={catalog}
              activeHorizon={currentHorizon}
            />
          </div>
        )}
        {compact && (
          <span className="champ-showcase-cta">
            {t('s3.competitions.hero.exploreCta', langOpts)} <ArrowUpRight size={18} />
          </span>
        )}
      </div>
    </div>
  );
}

export function PreparingLeaderboard({ mode }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isCreatorMode = mode === 'creator';
  const isBroadcasterMode = mode === 'broadcaster';
  const isRoom = mode === 'room';
  return (
    <section className="champ-preparing-board" id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-' + mode} tabIndex={0}>
      <header>
        <h2>
          {isCreatorMode
            ? t('s3.competitions.common.videoCreatorsChampionship', langOpts)
            : isBroadcasterMode
              ? t('s3.competitions.common.liveBroadcastersChampionship', langOpts)
              : isRoom
                ? t('s3.competitions.common.dailyVoiceRoomsChampionship', langOpts)
                : mode === 'sender'
                  ? t('s3.competitions.preparing.senderLeaderboard', langOpts)
                  : t('s3.competitions.preparing.receiverLeaderboard', langOpts)}
        </h2>
        <span>
          {isCreatorMode
            ? t('s3.competitions.creators.cumulativeBadge', langOpts)
            : isBroadcasterMode
              ? t('s3.competitions.broadcasters.cumulativeBadge', langOpts)
              : isRoom
                ? t('s3.competitions.voiceRooms.top3Badge', langOpts)
                : t('s3.competitions.preparing.top50', langOpts)}
        </span>
      </header>
      <div className="champ-podium-preview" aria-hidden="true">
        <span>2</span>
        <span>
          <Crown size={23} />1
        </span>
        <span>3</span>
      </div>
      <h3>{t('s3.competitions.preparing.stageTitle', langOpts)}</h3>
      <p>
        {isCreatorMode
          ? t('s3.competitions.creators.heroSubtitle', langOpts)
          : isBroadcasterMode
            ? t('s3.competitions.broadcasters.heroSubtitle', langOpts)
            : isRoom
              ? t('s3.competitions.voiceRooms.heroSubtitle', langOpts)
              : t('s3.competitions.preparing.stageBody', langOpts)}
      </p>
      <div className="champ-preparing-own">
        {isCreatorMode ? <Film size={18} /> : isBroadcasterMode ? <Radio size={18} /> : isRoom ? <Users size={18} /> : <Heart size={18} />}
        <span>
          {isCreatorMode
            ? t('s3.competitions.creators.engagementBadge', langOpts)
            : isBroadcasterMode
              ? t('s3.competitions.broadcasters.engagementBadge', langOpts)
              : isRoom
                ? t('s3.competitions.voiceRooms.scoringHint', langOpts)
                : t('s3.competitions.preparing.ownHint', langOpts)}
        </span>
      </div>
    </section>
  );
}

export function ChampionshipIntroCard({ cycle = null, mode = 'sender' } = {}) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const target = (isVideoCreator(cycle) || mode === 'creator')
    ? CREATORS_PATH
    : (isBroadcaster(cycle) || mode === 'broadcaster')
      ? BROADCASTERS_PATH
      : (isVoiceRooms(cycle) || mode === 'room')
        ? VOICE_ROOMS_PATH
        : WEEKLY_PATH;
  return (
    <Link to={target} className="champ-intro-link" aria-label={t('s3.competitions.hero.introCardAria', langOpts)}>
      <ChampionshipHero compact cycle={cycle} mode={mode} />
    </Link>
  );
}
