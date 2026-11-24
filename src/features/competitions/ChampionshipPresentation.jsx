import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Info, Gift, ArrowUpRight, Send, Heart, Crown, Sparkles, Coins, Mic, Radio, Users, Award, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { useCompetition } from './CompetitionContext';
import { GiftArtwork, BannerArtwork, Countdown, CycleStatus, RewardsView } from './CompetitionViews';
import { BROADCASTER_HORIZONS, broadcasterHorizon, isBroadcaster, isCoinScored, isVoiceRooms } from './model';
import './championship-public.css';
import './championship-banner.css';

export const WEEKLY_PATH = '/championships/weekly-gift';
export const GRAND_GIFTS_PATH = '/championships/grand-gifts';
export const VOICE_ROOMS_PATH = '/championships/voice-rooms';
export const BROADCASTERS_PATH = '/championships/broadcasters';
export const CHAMPIONSHIPS_HUB_PATH = '/championships';
// Only approved read adapters supply cycles. This introduction is not a draft or a synthetic cycle.
export {
  featuredWeekly,
  featuredGrandGifts,
  featuredVoiceRooms,
  featuredBroadcasters,
  featuredBroadcasterByHorizon,
} from './public-selection';

const BROADCASTER_RULE_DEFAULTS = {
  daily: { minMinutes: 15, minViewers: 5 },
  weekly: { minMinutes: 60, minViewers: 15 },
  monthly: { minMinutes: 240, minViewers: 40 },
  yearly: { minMinutes: 1200, minViewers: 120 },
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

export function ChampionshipInfo({ cycle = null, mode = 'sender', catalog = [], activeHorizon = null }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = arabic ? 'rtl' : i18n.dir();
  const broadcaster = isBroadcaster(cycle) || mode === 'broadcaster';
  const voiceRooms = !broadcaster && (isVoiceRooms(cycle) || mode === 'room');
  const grand = !broadcaster && !voiceRooms && isCoinScored(cycle);
  const horizon = broadcasterHorizon(cycle) || activeHorizon || 'daily';
  const ruleDefaults = BROADCASTER_RULE_DEFAULTS[horizon] || BROADCASTER_RULE_DEFAULTS.daily;
  const minBroadcastMinutes = Number(cycle?.broadcast_rules?.min_broadcast_minutes || ruleDefaults.minMinutes);
  const minBroadcastViewers = Number(cycle?.broadcast_rules?.min_unique_viewers || ruleDefaults.minViewers);
  const minSpeakers = Number(cycle?.room_rules?.min_qualified_speakers || 6);
  const minMinutes = Math.max(1, Math.round(Number(cycle?.room_rules?.min_unmuted_seconds || 600) / 60));

  const steps = broadcaster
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
          <div className={`champ-explainer-icon${broadcaster ? ' champ-explainer-icon--broadcaster' : voiceRooms ? ' champ-explainer-icon--voice' : ''}`}>
            {broadcaster ? <Radio size={27} /> : voiceRooms ? <Mic size={27} /> : grand ? <Crown size={27} /> : <Trophy size={27} />}
          </div>
          <Dialog.Title className="champ-explainer-title">
            {broadcaster
              ? t('s3.competitions.broadcasters.explainerTitle', langOpts)
              : voiceRooms
                ? t('s3.competitions.voiceRooms.explainerTitle', langOpts)
                : grand
                  ? t('s3.competitions.grand.explainerTitle', langOpts)
                  : t('s3.competitions.explainer.title', langOpts)}
          </Dialog.Title>
          <Dialog.Description className="champ-explainer-description">
            {broadcaster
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
            {broadcaster
              ? t('s3.competitions.broadcasters.explainerNote', langOpts)
              : voiceRooms
                ? t('s3.competitions.voiceRooms.explainerNote', langOpts)
                : grand
                  ? t('s3.competitions.grand.explainerNote', langOpts)
                  : t('s3.competitions.explainer.note', langOpts)}
          </p>
          {cycle && <RewardsView cycle={cycle} mode={broadcaster ? 'broadcaster' : voiceRooms ? 'room' : mode} catalog={catalog} />}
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
}) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const broadcaster = isBroadcaster(cycle) || (!cycle && mode === 'broadcaster');
  const voiceRooms = !broadcaster && (isVoiceRooms(cycle) || (!cycle && mode === 'room'));
  const grand = !broadcaster && !voiceRooms && isCoinScored(cycle);
  const currentHorizon = broadcasterHorizon(cycle) || activeHorizon || 'daily';
  const horizonKeys = HORIZON_KEYS[currentHorizon] || HORIZON_KEYS.daily;
  const title = cycle?.title || (
    broadcaster
      ? t(horizonKeys.title, langOpts)
      : voiceRooms
        ? t('s3.competitions.common.dailyVoiceRoomsChampionship', langOpts)
        : t('s3.competitions.common.weeklyGiftChampionship', langOpts)
  );
  const gift = cycle?.gift_snapshot;
  const giftName = broadcaster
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
        (broadcaster ? ' champ-showcase--broadcaster' : '') +
        (voiceRooms ? ' champ-showcase--voice' : '') +
        (grand ? ' champ-showcase--grand' : '') +
        (compact ? ' champ-showcase--compact' : '') +
        (detail ? ' champ-showcase--detail' : '')
      }
      data-champ-state={cycle?.state || 'preparing'}
    >
      {cycle && <BannerArtwork banner={cycle.banner} className="champ-showcase-backdrop" />}
      <div className="champ-showcase-copy">
        <span className="champ-showcase-eyebrow">
          {broadcaster ? <Radio size={16} /> : voiceRooms ? <Mic size={16} /> : grand ? <Crown size={16} /> : <Trophy size={16} />}
          {broadcaster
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
          {broadcaster
            ? t('s3.competitions.broadcasters.heroSubtitle', langOpts)
            : voiceRooms
              ? t('s3.competitions.voiceRooms.heroSubtitle', langOpts)
              : grand
                ? t('s3.competitions.grand.heroSubtitle', langOpts)
                : cycle
                  ? t('s3.competitions.hero.activeSubtitle', langOpts)
                  : t('s3.competitions.hero.preparingSubtitle', langOpts)}
        </p>
        {broadcaster && typeof onSelectHorizon === 'function' && (
          <div className="champ-horizon-switcher" role="group" aria-label={t('s3.competitions.broadcasters.horizonSwitchLabel', langOpts)}>
            {BROADCASTER_HORIZONS.map(h => {
              const horizonCycle = broadcasterByHorizon?.[h];
              const selected = currentHorizon === h;
              const keys = HORIZON_KEYS[h];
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
          {broadcaster ? (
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
            {broadcaster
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
          <ChampionshipInfo
            cycle={cycle}
            mode={broadcaster ? 'broadcaster' : voiceRooms ? 'room' : mode}
            catalog={catalog}
            activeHorizon={currentHorizon}
          />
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
  const isBroadcasterMode = mode === 'broadcaster';
  const isRoom = mode === 'room';
  return (
    <section className="champ-preparing-board" id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-' + mode} tabIndex={0}>
      <header>
        <h2>
          {isBroadcasterMode
            ? t('s3.competitions.common.liveBroadcastersChampionship', langOpts)
            : isRoom
              ? t('s3.competitions.common.dailyVoiceRoomsChampionship', langOpts)
              : mode === 'sender'
                ? t('s3.competitions.preparing.senderLeaderboard', langOpts)
                : t('s3.competitions.preparing.receiverLeaderboard', langOpts)}
        </h2>
        <span>
          {isBroadcasterMode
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
        {isBroadcasterMode
          ? t('s3.competitions.broadcasters.heroSubtitle', langOpts)
          : isRoom
            ? t('s3.competitions.voiceRooms.heroSubtitle', langOpts)
            : t('s3.competitions.preparing.stageBody', langOpts)}
      </p>
      <div className="champ-preparing-own">
        {isBroadcasterMode ? <Radio size={18} /> : isRoom ? <Users size={18} /> : <Heart size={18} />}
        <span>
          {isBroadcasterMode
            ? t('s3.competitions.broadcasters.engagementBadge', langOpts)
            : isRoom
              ? t('s3.competitions.voiceRooms.scoringHint', langOpts)
              : t('s3.competitions.preparing.ownHint', langOpts)}
        </span>
      </div>
    </section>
  );
}

export function ChampionshipIntroCard() {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  return (
    <Link to={WEEKLY_PATH} className="champ-intro-link" aria-label={t('s3.competitions.hero.introCardAria', langOpts)}>
      <ChampionshipHero compact />
    </Link>
  );
}
