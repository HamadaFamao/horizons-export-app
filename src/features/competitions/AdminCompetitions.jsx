import RewardCatalogPicker from './RewardCatalogPicker';
import { useStoreRewardCatalog } from './useStoreRewardCatalog';
import AdminTrialControls from './AdminTrialControls';
import AdminGiftIdentity, { giftOption } from './AdminGiftIdentity';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AdminChampionshipsHub, { championshipAdminLink } from './AdminChampionshipsHub';
import AdminHonorBadges from './AdminHonorBadges';
import AdminCompetitionBanners from './AdminCompetitionBanners';
import WeeklyDefaultsEditor from './WeeklyDefaultsEditor';
import {
  Eye,
  Plus,
  Save,
  Trash2,
  Trophy,
  LockKeyhole,
  Zap,
  RefreshCw,
  Power,
  Sparkles,
  CheckCircle2,
  Mic,
  Radio,
  Film,
  Coins,
  Award,
} from 'lucide-react';
import { useCompetition, useCompetitionQuery } from './CompetitionContext';
import { CycleStatus, GiftArtwork, ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView } from './CompetitionViews';
import CompetitionLeaderboard from './CompetitionLeaderboard';
import AdminOperations from './AdminOperations';
import CycleTargetCard from './CycleTargetCard';
import { parseEconomics } from './cycle-target';
import { restoreAdminWorkspace } from './admin-continuity';
import { CompetitionAdminAccessStatus, useCompetitionAdminAccess, canShowCompetitionAdmin } from './CompetitionAdminSession';
import {
  BROADCASTER_HORIZONS,
  BROADCASTER_TYPES,
  broadcasterHorizon,
  CREATOR_HORIZONS,
  CREATOR_TYPES,
  creatorHorizon,
  clone,
  getSeriesHorizonKind,
  isBroadcaster,
  isHonorOnlySeries,
  isVideoCreator,
  isVoiceRooms,
  MODES,
  newDraft,
  periodText,
  REWARD_KINDS,
  rewardName,
  safeArtwork,
  validateDraft,
  winnerCount,
} from './model';
import { nextCycleDateForType, recurringConfiguration, windowForCompetitionType } from './weekly-calendar';
import './competition-admin-details.css';

const SERIES_BY_CODE = {
  'weekly-gift': 'weekly_gift',
  'grand-gifts': 'weekly_all_gifts',
  'voice-rooms': 'daily_voice_rooms',
  broadcasters: 'broadcaster_daily',
  'broadcaster-daily': 'broadcaster_daily',
  'broadcaster-weekly': 'broadcaster_weekly',
  'broadcaster-monthly': 'broadcaster_monthly',
  'broadcaster-yearly': 'broadcaster_yearly',
  creators: 'video_creator_daily',
  'video-creators': 'video_creator_daily',
  'creator-daily': 'video_creator_daily',
  'creator-weekly': 'video_creator_weekly',
  'creator-monthly': 'video_creator_monthly',
  'creator-yearly': 'video_creator_yearly',
  'video-creator-daily': 'video_creator_daily',
  'video-creator-weekly': 'video_creator_weekly',
  'video-creator-monthly': 'video_creator_monthly',
  'video-creator-yearly': 'video_creator_yearly',
  video_creator_daily: 'video_creator_daily',
  video_creator_weekly: 'video_creator_weekly',
  video_creator_monthly: 'video_creator_monthly',
  video_creator_yearly: 'video_creator_yearly',
};

const HORIZON_TO_SERIES = {
  daily: 'broadcaster_daily',
  weekly: 'broadcaster_weekly',
  monthly: 'broadcaster_monthly',
  yearly: 'broadcaster_yearly',
};

const CREATOR_HORIZON_TO_SERIES = {
  daily: 'video_creator_daily',
  weekly: 'video_creator_weekly',
  monthly: 'video_creator_monthly',
  yearly: 'video_creator_yearly',
};

export const BROADCASTER_HORIZON_META = {
  daily: {
    seriesCode: 'broadcaster_daily',
    labelKey: 's3.competitions.broadcasters.horizonDaily',
    titleKey: 's3.competitions.broadcasters.dailyTitle',
    cadenceKey: 's3.competitions.broadcasters.cadenceDaily',
  },
  weekly: {
    seriesCode: 'broadcaster_weekly',
    labelKey: 's3.competitions.broadcasters.horizonWeekly',
    titleKey: 's3.competitions.broadcasters.weeklyTitle',
    cadenceKey: 's3.competitions.broadcasters.cadenceWeekly',
  },
  monthly: {
    seriesCode: 'broadcaster_monthly',
    labelKey: 's3.competitions.broadcasters.horizonMonthly',
    titleKey: 's3.competitions.broadcasters.monthlyTitle',
    cadenceKey: 's3.competitions.broadcasters.cadenceMonthly',
  },
  yearly: {
    seriesCode: 'broadcaster_yearly',
    labelKey: 's3.competitions.broadcasters.horizonYearly',
    titleKey: 's3.competitions.broadcasters.yearlyTitle',
    cadenceKey: 's3.competitions.broadcasters.cadenceYearly',
  },
};

export const CREATOR_HORIZON_META = {
  daily: {
    seriesCode: 'video_creator_daily',
    labelKey: 's3.competitions.creators.horizonDaily',
    titleKey: 's3.competitions.creators.dailyTitle',
    cadenceKey: 's3.competitions.creators.cadenceDaily',
  },
  weekly: {
    seriesCode: 'video_creator_weekly',
    labelKey: 's3.competitions.creators.horizonWeekly',
    titleKey: 's3.competitions.creators.weeklyTitle',
    cadenceKey: 's3.competitions.creators.cadenceWeekly',
  },
  monthly: {
    seriesCode: 'video_creator_monthly',
    labelKey: 's3.competitions.creators.horizonMonthly',
    titleKey: 's3.competitions.creators.monthlyTitle',
    cadenceKey: 's3.competitions.creators.cadenceMonthly',
  },
  yearly: {
    seriesCode: 'video_creator_yearly',
    labelKey: 's3.competitions.creators.horizonYearly',
    titleKey: 's3.competitions.creators.yearlyTitle',
    cadenceKey: 's3.competitions.creators.cadenceYearly',
  },
};

export const DEFAULT_BROADCAST_RULES_BY_HORIZON = {
  daily: {
    min_broadcast_minutes: 15,
    min_unique_viewers: 5,
    min_viewer_seconds: 120,
    viewer_points: 10,
    viewer_cap_per_broadcast: 40,
    chatter_points: 8,
    chatter_cap_per_broadcast: 50,
    emoji_points: 3,
    emoji_cap_per_broadcast: 60,
    follower_points: 20,
    follower_cap_per_cycle: 40,
    pk_win_points: 100,
    pk_win_cap_per_cycle: 20,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 500,
  },
  weekly: {
    min_broadcast_minutes: 60,
    min_unique_viewers: 15,
    min_viewer_seconds: 120,
    viewer_points: 10,
    viewer_cap_per_broadcast: 40,
    chatter_points: 8,
    chatter_cap_per_broadcast: 50,
    emoji_points: 3,
    emoji_cap_per_broadcast: 60,
    follower_points: 20,
    follower_cap_per_cycle: 150,
    pk_win_points: 100,
    pk_win_cap_per_cycle: 60,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 2000,
  },
  monthly: {
    min_broadcast_minutes: 240,
    min_unique_viewers: 40,
    min_viewer_seconds: 120,
    viewer_points: 10,
    viewer_cap_per_broadcast: 40,
    chatter_points: 8,
    chatter_cap_per_broadcast: 50,
    emoji_points: 3,
    emoji_cap_per_broadcast: 60,
    follower_points: 20,
    follower_cap_per_cycle: 500,
    pk_win_points: 100,
    pk_win_cap_per_cycle: 150,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 6000,
  },
  yearly: {
    min_broadcast_minutes: 1200,
    min_unique_viewers: 120,
    min_viewer_seconds: 120,
    viewer_points: 10,
    viewer_cap_per_broadcast: 40,
    chatter_points: 8,
    chatter_cap_per_broadcast: 50,
    emoji_points: 3,
    emoji_cap_per_broadcast: 60,
    follower_points: 20,
    follower_cap_per_cycle: 2000,
    pk_win_points: 100,
    pk_win_cap_per_cycle: 500,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 20000,
  },
};

export const DEFAULT_CREATOR_RULES_BY_HORIZON = {
  daily: {
    min_videos_count: 1,
    min_unique_engagers: 5,
    completed_view_points: 4,
    view_points: 1,
    like_points: 3,
    comment_points: 8,
    save_points: 12,
    share_points: 15,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 500,
  },
  weekly: {
    min_videos_count: 2,
    min_unique_engagers: 15,
    completed_view_points: 4,
    view_points: 1,
    like_points: 3,
    comment_points: 8,
    save_points: 12,
    share_points: 15,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 2000,
  },
  monthly: {
    min_videos_count: 4,
    min_unique_engagers: 40,
    completed_view_points: 4,
    view_points: 1,
    like_points: 3,
    comment_points: 8,
    save_points: 12,
    share_points: 15,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 6000,
  },
  yearly: {
    min_videos_count: 12,
    min_unique_engagers: 120,
    completed_view_points: 4,
    view_points: 1,
    like_points: 3,
    comment_points: 8,
    save_points: 12,
    share_points: 15,
    gift_coin_weight_pct: 20,
    gift_points_cap_per_cycle: 20000,
  },
};

export function broadcasterHorizonLink(search, horizon) {
  const params = new URLSearchParams(search);
  params.set('competition', 'broadcasters');
  params.set('horizon', horizon);
  return '/admin/competitions?' + params.toString();
}

export function creatorHorizonLink(search, horizon) {
  const params = new URLSearchParams(search);
  params.set('competition', 'creators');
  params.set('horizon', horizon);
  return '/admin/competitions?' + params.toString();
}

function validateGiftWeightAndCap(rules, extra, t, langOpts) {
  const w = rules.gift_coin_weight_pct;
  const cap = rules.gift_points_cap_per_cycle;
  if (w === '' || w == null || !Number.isInteger(Number(w)) || Number(w) < 0 || Number(w) > 200) {
    extra.push(t('s3.competitions.broadcasters.invalidGiftWeight', langOpts));
  }
  if (cap === '' || cap == null || !Number.isInteger(Number(cap)) || Number(cap) < 0 || Number(cap) > 1000000) {
    extra.push(t('s3.competitions.broadcasters.invalidGiftCap', langOpts));
  }
}

export function validateBroadcasterRulesInputs(broadcastRules, isBroadcasterItem, t, langOpts) {
  if (!isBroadcasterItem || !broadcastRules) return [];
  const extra = [];
  validateGiftWeightAndCap(broadcastRules, extra, t, langOpts);
  return extra;
}

export function validateCreatorRulesInputs(creatorRules, isCreatorItem, t, langOpts) {
  if (!isCreatorItem || !creatorRules) return [];
  const extra = [];
  const vids = creatorRules.min_videos_count;
  const engagers = creatorRules.min_unique_engagers;
  if (vids === '' || vids == null || !Number.isInteger(Number(vids)) || Number(vids) < 1 || Number(vids) > 1000) {
    extra.push(t('s3.competitions.creators.invalidMinVideos', langOpts));
  }
  if (engagers === '' || engagers == null || !Number.isInteger(Number(engagers)) || Number(engagers) < 1 || Number(engagers) > 50000) {
    extra.push(t('s3.competitions.creators.invalidMinEngagers', langOpts));
  }
  validateGiftWeightAndCap(creatorRules, extra, t, langOpts);
  return extra;
}

const DEFAULT_ROOM_RULES = {
  min_qualified_speakers: 6,
  min_unmuted_seconds: 600,
  visitor_points: 15,
  visitor_cap: 40,
  speaker_points: 25,
  speaker_cap: 20,
  chatter_points: 5,
  chatter_cap: 60,
};

function RewardEditor({ reward, onChange, onRemove, catalog, disabled, label }) {
  const { arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const number = event => (event.target.value === '' ? null : Number(event.target.value));
  const set = (field, value) => onChange({ ...reward, [field]: value });

  return (
    <div className="champ-reward-editor">
      <div className="champ-reward-editor-heading">
        <strong>{rewardName(reward, ar)}</strong>
        <button
          type="button"
          className="champ-icon-button"
          disabled={disabled}
          aria-label={t('s3.competitions.admin.removeAria', { label, ...langOpts })}
          onClick={onRemove}
        >
          <Trash2 size={16} />
        </button>
      </div>
      {reward.kind === 'coins' ? (
        <label>
          {t('s3.competitions.admin.coinAmountLabel', langOpts)}
          <input
            aria-label={'Coin amount ' + label}
            type="number"
            min="1"
            max="999999999"
            step="1"
            value={reward.amount ?? ''}
            onChange={e => set('amount', number(e))}
          />
        </label>
      ) : reward.kind === 'honor_stars' ? (
        <label>
          {t(
            reward.track === 'video_creator'
              ? 's3.competitions.creators.honorStarsLabel'
              : 's3.competitions.broadcasters.honorStarsLabel',
            langOpts
          )}
          <input
            aria-label={'Honor stars ' + label}
            type="number"
            min="1"
            max="500"
            step="1"
            value={reward.stars ?? ''}
            onChange={e => set('stars', e.target.value === '' ? '' : Number(e.target.value))}
          />
        </label>
      ) : reward.kind === 'vip' ? (
        <div className="champ-form-grid">
          <label>
            {t('s3.competitions.admin.vipLevelLabel', langOpts)}
            <select aria-label={'VIP level ' + label} value={reward.tier ?? ''} onChange={e => set('tier', number(e))}>
              <option value="">{t('s3.competitions.admin.chooseLevel', langOpts)}</option>
              {[1, 2, 3, 4].map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            {t('s3.competitions.admin.durationDaysLabel', langOpts)}
            <input aria-label={'VIP days ' + label} type="number" min="1" max="999" value={reward.days ?? ''} onChange={e => set('days', number(e))} />
          </label>
        </div>
      ) : (
        <div className="champ-form-grid">
          <RewardCatalogPicker
            catalog={catalog}
            kind={reward.kind}
            value={reward.item_id}
            label={label}
            ar={ar}
            disabled={disabled}
            onChange={item => onChange({ ...reward, item_id: item?.id || '', revision: item?.revision ?? null })}
          />
          <label>
            {t('s3.competitions.admin.optionalDurationDays', langOpts)}
            <input
              aria-label={'Duration days ' + label}
              type="number"
              min="1"
              max="9999"
              placeholder={t('s3.competitions.rewards.permanentItem', langOpts)}
              value={reward.duration_days ?? ''}
              onChange={e => {
                const next = { ...reward };
                if (!e.target.value) delete next.duration_days;
                else next.duration_days = number(e);
                onChange(next);
              }}
            />
            <small className="champ-muted">{t('s3.competitions.admin.blankMeansPermanent', langOpts)}</small>
          </label>
        </div>
      )}
    </div>
  );
}

export function TierEditor({ tier, index, onChange, onRemove, catalog, disabled, kind, onKindChange }) {
  const { arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const label = tier.mode + ' tier ' + (index + 1);
  const changeReward = (i, reward) => onChange({ ...tier, rewards: tier.rewards.map((r, at) => (at === i ? reward : r)) });
  const add = () =>
    onChange({
      ...tier,
      rewards: [
        ...tier.rewards,
        kind === 'coins'
          ? { kind, amount: null }
          : kind === 'honor_stars'
            ? { kind, stars: 1, horizon: 'daily', track: tier.mode === 'creator' ? 'video_creator' : 'broadcaster' }
            : kind === 'vip'
              ? { kind, tier: null, days: 7 }
              : { kind, item_id: '', revision: null },
      ],
    });

  return (
    <fieldset className="champ-tier-editor" disabled={disabled}>
      <legend>
        <span className="champ-tier-number">{t('s3.competitions.admin.tierNumber', { index: index + 1, ...langOpts })}</span>
      </legend>
      <div className="champ-tier-context">
        <strong className="champ-tier-position">
          {t('s3.competitions.rewards.rankHeading', {
            rank: tier.rank_from === tier.rank_to ? tier.rank_from : `${tier.rank_from}–${tier.rank_to}`,
            ...langOpts,
          })}
        </strong>
        <span className="champ-tier-mode">
          {tier.mode === 'creator'
            ? t('s3.competitions.creators.rewardsTab', langOpts)
            : tier.mode === 'broadcaster'
              ? t('s3.competitions.broadcasters.rewardsTab', langOpts)
              : tier.mode === 'room'
                ? t('s3.competitions.voiceRooms.roomRewardsTab', langOpts)
                : tier.mode === 'sender'
                  ? t('s3.competitions.rewards.senderRewards', langOpts)
                  : t('s3.competitions.rewards.receiverRewards', langOpts)}
        </span>
      </div>
      <p className="champ-tier-help">{t('s3.competitions.admin.tierHelp', langOpts)}</p>
      <div className="champ-tier-range">
        <label>
          {t('s3.competitions.admin.fromRank', langOpts)}
          <input aria-label={'From rank ' + label} type="number" min="1" max="10000" value={tier.rank_from} onChange={e => onChange({ ...tier, rank_from: Number(e.target.value) })} />
        </label>
        <label>
          {t('s3.competitions.admin.throughRank', langOpts)}
          <input aria-label={'Through rank ' + label} type="number" min="1" max="10000" value={tier.rank_to} onChange={e => onChange({ ...tier, rank_to: Number(e.target.value) })} />
        </label>
        <button className="champ-icon-button" type="button" aria-label={t('s3.competitions.admin.removeAria', { label, ...langOpts })} onClick={onRemove}>
          <Trash2 size={17} />
        </button>
      </div>
      {tier.rewards.map((reward, i) => (
        <RewardEditor
          key={i}
          reward={reward}
          label={label + ' reward ' + (i + 1)}
          catalog={catalog}
          disabled={disabled}
          onChange={r => changeReward(i, r)}
          onRemove={() => onChange({ ...tier, rewards: tier.rewards.filter((_, n) => i !== n) })}
        />
      ))}
      {tier.rewards.some(r => catalog.some(item => item.id === r.item_id && item.grant_available === false)) && (
        <p className="champ-warning">{t('s3.competitions.admin.grantAdapterAwaiting', langOpts)}</p>
      )}
      {!tier.rewards.length && <p className="champ-muted">{t('s3.competitions.admin.tierEmpty', langOpts)}</p>}
      <div className="champ-add-reward">
        <select aria-label={'Reward type ' + label} value={kind} onChange={e => onKindChange(e.target.value)}>
          {REWARD_KINDS.filter(k => (tier.mode === 'broadcaster' || tier.mode === 'creator') || k !== 'honor_stars').map(k => (
            <option key={k} value={k} disabled={!['coins', 'vip', 'honor_stars'].includes(k) && !catalog.some(item => item.kind === k)}>
              {rewardName({ kind: k }, ar)}
            </option>
          ))}
        </select>
        <button type="button" className="champ-button champ-button--quiet" onClick={add} disabled={disabled || tier.rewards.length >= 32}>
          <Plus size={16} />
          {t('s3.competitions.admin.addRewardBtn', langOpts)}
        </button>
      </div>
    </fieldset>
  );
}

const HONOR_TRACK_RULES_CONFIG = {
  broadcaster: {
    Icon: Radio,
    infoBoxClass: 'champ-broadcaster-info-box',
    rulesCardClass: 'champ-broadcaster-rules-card',
    scopeTitleKey: 's3.competitions.broadcasters.rulesScopeTitle',
    scopeBodyKey: 's3.competitions.broadcasters.rulesScopeBody',
    gateTitleKey: 's3.competitions.broadcasters.gateSettingsTitle',
    fields: [
      { key: 'min_broadcast_minutes', labelKey: 's3.competitions.broadcasters.minMinutesLabel', min: 1, max: 50000 },
      { key: 'min_unique_viewers', labelKey: 's3.competitions.broadcasters.minViewersLabel', min: 1, max: 50000 },
      { key: 'gift_coin_weight_pct', labelKey: 's3.competitions.broadcasters.giftWeightLabel', min: 0, max: 200 },
      { key: 'gift_points_cap_per_cycle', labelKey: 's3.competitions.broadcasters.giftCapLabel', min: 0, max: 1000000 },
    ],
  },
  creator: {
    Icon: Film,
    infoBoxClass: 'champ-creator-info-box',
    rulesCardClass: 'champ-creator-rules-card',
    scopeTitleKey: 's3.competitions.creators.rulesScopeTitle',
    scopeBodyKey: 's3.competitions.creators.rulesScopeBody',
    gateTitleKey: 's3.competitions.creators.gateSettingsTitle',
    fields: [
      { key: 'min_videos_count', labelKey: 's3.competitions.creators.minVideosLabel', min: 1, max: 1000 },
      { key: 'min_unique_engagers', labelKey: 's3.competitions.creators.minEngagersLabel', min: 1, max: 50000 },
      { key: 'gift_coin_weight_pct', labelKey: 's3.competitions.creators.giftWeightLabel', min: 0, max: 200 },
      { key: 'gift_points_cap_per_cycle', labelKey: 's3.competitions.creators.giftCapLabel', min: 0, max: 1000000 },
    ],
  },
};

function HonorTrackRulesSection({ config, rules, onPatchRules, disabled = false, locale = 'en', langOpts }) {
  const { t } = useTranslation();
  const num = raw => (raw === '' ? '' : Number(raw));
  const { Icon } = config;

  return (
    <section className="champ-form-section">
      <div className={`champ-voice-info-box ${config.infoBoxClass}`}>
        <Icon size={20} aria-hidden="true" />
        <div>
          <strong>{t(config.scopeTitleKey, langOpts)}</strong>
          <p>
            {t(config.scopeBodyKey, {
              pct: Number(rules.gift_coin_weight_pct ?? 20),
              cap: Number(rules.gift_points_cap_per_cycle ?? 500).toLocaleString(locale),
              ...langOpts,
            })}
          </p>
        </div>
      </div>
      <div className={`champ-voice-rules-card ${config.rulesCardClass}`}>
        <h3>{t(config.gateTitleKey, langOpts)}</h3>
        <div className="champ-form-grid">
          {config.fields.map(field => {
            const label = t(field.labelKey, langOpts);
            return (
              <label key={field.key}>
                {label}
                <input
                  type="number"
                  min={field.min}
                  max={field.max}
                  step="1"
                  disabled={disabled}
                  aria-label={label}
                  value={rules[field.key] ?? ''}
                  onChange={e => onPatchRules({ [field.key]: num(e.target.value) })}
                />
              </label>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function BroadcasterRulesSection({ broadcastRules, onPatchRules, disabled = false, locale = 'en', langOpts }) {
  return (
    <HonorTrackRulesSection
      config={HONOR_TRACK_RULES_CONFIG.broadcaster}
      rules={broadcastRules}
      onPatchRules={onPatchRules}
      disabled={disabled}
      locale={locale}
      langOpts={langOpts}
    />
  );
}

export function CreatorRulesSection({ creatorRules, onPatchRules, disabled = false, locale = 'en', langOpts }) {
  return (
    <HonorTrackRulesSection
      config={HONOR_TRACK_RULES_CONFIG.creator}
      rules={creatorRules}
      onPatchRules={onPatchRules}
      disabled={disabled}
      locale={locale}
      langOpts={langOpts}
    />
  );
}

const HONOR_TRACK_REWARDS_CONFIG = {
  broadcaster: {
    mode: 'broadcaster',
    track: 'broadcaster',
    ns: 'broadcasters',
    tierClass: 'champ-broadcaster-tier-card',
  },
  creator: {
    mode: 'creator',
    track: 'video_creator',
    ns: 'creators',
    tierClass: 'champ-creator-tier-card',
  },
};

function HonorTrackRewardsSection({
  trackConfig,
  tiers = [],
  horizon = 'daily',
  onChangeTiers,
  catalog = [],
  disabled = false,
  resetKey = '',
  addButtonLabel,
  langOpts,
}) {
  const { t } = useTranslation();
  const { mode, track, ns, tierClass } = trackConfig;
  const trackTiers = (tiers || []).filter(tItem => tItem.mode === mode);
  const hasCoinRewards = trackTiers.some(tItem => (tItem.rewards || []).some(r => r.kind === 'coins'));

  const [coinsEnabled, setCoinsEnabled] = useState(hasCoinRewards);
  const prevResetKey = useRef(resetKey);
  useEffect(() => {
    if (prevResetKey.current !== resetKey) {
      prevResetKey.current = resetKey;
      setCoinsEnabled(hasCoinRewards);
    } else if (hasCoinRewards) {
      setCoinsEnabled(true);
    }
  }, [resetKey, hasCoinRewards]);

  const updateTier = (tierId, nextTier) => {
    onChangeTiers((tiers || []).map(tItem => (tItem.id === tierId ? nextTier : tItem)));
  };

  const removeTier = tierId => {
    onChangeTiers((tiers || []).filter(tItem => tItem.id !== tierId));
  };

  const handleToggleCoins = event => {
    const enabled = event.target.checked;
    setCoinsEnabled(enabled);
    if (!enabled) {
      onChangeTiers(
        (tiers || []).map(tItem =>
          tItem.mode === mode
            ? { ...tItem, rewards: (tItem.rewards || []).filter(r => r.kind !== 'coins') }
            : tItem
        )
      );
    }
  };

  const updateStars = (tItem, rawValue) => {
    const starsVal = rawValue === '' ? '' : Number(rawValue);
    const nextStar = { kind: 'honor_stars', stars: starsVal, horizon, track };
    const rest = (tItem.rewards || []).filter(r => r.kind !== 'honor_stars');
    updateTier(tItem.id, { ...tItem, rewards: [nextStar, ...rest] });
  };

  const updateCoins = (tItem, rawValue) => {
    const rest = (tItem.rewards || []).filter(r => r.kind !== 'coins');
    if (rawValue === '') {
      updateTier(tItem.id, { ...tItem, rewards: rest });
      return;
    }
    const nextCoin = { kind: 'coins', amount: Number(rawValue) };
    const stars = rest.filter(r => r.kind === 'honor_stars');
    const others = rest.filter(r => r.kind !== 'honor_stars');
    updateTier(tItem.id, { ...tItem, rewards: [...stars, nextCoin, ...others] });
  };

  const addTrackTier = () => {
    const end = Math.max(0, ...trackTiers.map(tItem => Number(tItem.rank_to || 0)));
    onChangeTiers([
      ...(tiers || []),
      {
        id: crypto.randomUUID(),
        mode,
        rank_from: end + 1,
        rank_to: end + 1,
        rewards: [{ kind: 'honor_stars', stars: 1, horizon, track }],
      },
    ]);
  };

  return (
    <>
      <div className={`champ-optional-coins-card${coinsEnabled ? ' is-enabled' : ''}`}>
        <label className="champ-optional-coins-toggle">
          <input
            type="checkbox"
            disabled={disabled}
            checked={coinsEnabled}
            onChange={handleToggleCoins}
          />
          <span className="champ-optional-coins-copy">
            <strong>
              <Coins size={15} aria-hidden="true" />
              {t(`s3.competitions.${ns}.optionalCoinsLabel`, langOpts)}
            </strong>
            <small>
              {t(
                coinsEnabled
                  ? `s3.competitions.${ns}.optionalCoinsEnabledHint`
                  : `s3.competitions.${ns}.optionalCoinsDisabledHint`,
                langOpts
              )}
            </small>
          </span>
        </label>
      </div>

      {trackTiers.map((tItem, index) => {
        const starReward = (tItem.rewards || []).find(r => r.kind === 'honor_stars');
        const coinReward = (tItem.rewards || []).find(r => r.kind === 'coins');
        const extraRewards = (tItem.rewards || []).filter(r => !['honor_stars', 'coins'].includes(r.kind));
        const label = `${mode} tier ${index + 1}`;
        return (
          <fieldset className={`champ-tier-editor ${tierClass}`} key={tItem.id} disabled={disabled}>
            <legend>
              <span className="champ-tier-number">{t('s3.competitions.admin.tierNumber', { index: index + 1, ...langOpts })}</span>
            </legend>
            <div className="champ-tier-context">
              <strong className="champ-tier-position">
                {t('s3.competitions.rewards.rankHeading', {
                  rank: tItem.rank_from === tItem.rank_to ? tItem.rank_from : `${tItem.rank_from}–${tItem.rank_to}`,
                  ...langOpts,
                })}
              </strong>
              <span className="champ-tier-mode">{t(`s3.competitions.${ns}.rewardsTab`, langOpts)}</span>
            </div>
            <div className="champ-tier-range">
              <label>
                {t('s3.competitions.admin.fromRank', langOpts)}
                <input
                  aria-label={'From rank ' + label}
                  type="number"
                  min="1"
                  max="10000"
                  value={tItem.rank_from}
                  onChange={e => updateTier(tItem.id, { ...tItem, rank_from: Number(e.target.value) })}
                />
              </label>
              <label>
                {t('s3.competitions.admin.throughRank', langOpts)}
                <input
                  aria-label={'Through rank ' + label}
                  type="number"
                  min="1"
                  max="10000"
                  value={tItem.rank_to}
                  onChange={e => updateTier(tItem.id, { ...tItem, rank_to: Number(e.target.value) })}
                />
              </label>
              <button
                className="champ-icon-button"
                type="button"
                aria-label={t('s3.competitions.admin.removeAria', { label, ...langOpts })}
                onClick={() => removeTier(tItem.id)}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <div className="champ-broadcaster-tier-fields">
              <label>
                {t(`s3.competitions.${ns}.honorStarsLabel`, langOpts)}
                <input
                  type="number"
                  min="1"
                  max="500"
                  step="1"
                  aria-label={`${t(`s3.competitions.${ns}.honorStarsLabel`, langOpts)} #${tItem.rank_from}`}
                  value={starReward?.stars ?? ''}
                  onChange={e => updateStars(tItem, e.target.value)}
                />
              </label>
              {coinsEnabled && (
                <label>
                  {t(`s3.competitions.${ns}.coinBonusAmountLabel`, langOpts)}
                  <input
                    type="number"
                    min="1"
                    max="999999999"
                    step="1"
                    aria-label={`${t(`s3.competitions.${ns}.coinBonusAmountLabel`, langOpts)} #${tItem.rank_from}`}
                    value={coinReward?.amount ?? ''}
                    onChange={e => updateCoins(tItem, e.target.value)}
                  />
                </label>
              )}
            </div>
            {extraRewards.map((reward, rIdx) => (
              <RewardEditor
                key={rIdx}
                reward={reward}
                label={`${label} extra ${rIdx + 1}`}
                catalog={catalog}
                disabled={disabled}
                onChange={nextR => {
                  let seen = 0;
                  const nextRewards = (tItem.rewards || []).map(orig => {
                    if (['honor_stars', 'coins'].includes(orig.kind)) return orig;
                    const match = seen === rIdx;
                    seen += 1;
                    return match ? nextR : orig;
                  });
                  updateTier(tItem.id, { ...tItem, rewards: nextRewards });
                }}
                onRemove={() => {
                  let seen = 0;
                  const nextRewards = (tItem.rewards || []).filter(orig => {
                    if (['honor_stars', 'coins'].includes(orig.kind)) return true;
                    const match = seen === rIdx;
                    seen += 1;
                    return !match;
                  });
                  updateTier(tItem.id, { ...tItem, rewards: nextRewards });
                }}
              />
            ))}
          </fieldset>
        );
      })}

      <button type="button" className="champ-button champ-button--quiet" onClick={addTrackTier}>
        <Plus size={16} />
        {addButtonLabel}
      </button>
    </>
  );
}

export function BroadcasterRewardsSection(props) {
  return <HonorTrackRewardsSection {...props} trackConfig={HONOR_TRACK_REWARDS_CONFIG.broadcaster} />;
}

export function CreatorRewardsSection(props) {
  return <HonorTrackRewardsSection {...props} trackConfig={HONOR_TRACK_REWARDS_CONFIG.creator} />;
}

export default function AdminCompetitions() {
  const { search } = useLocation();
  const { adapter } = useCompetition();
  const access = useCompetitionAdminAccess();

  if (adapter.kind !== 'local-preview' && !canShowCompetitionAdmin(access)) {
    return (
      <main className="champ-page">
        <CompetitionAdminAccessStatus />
      </main>
    );
  }
  const params = new URLSearchParams(search);
  const param = params.get('competition');
  if (param === 'honor-badges') {
    return <AdminHonorBadges />;
  }
  if (param === 'banners') {
    return <AdminCompetitionBanners />;
  }
  const horizonParam = params.get('horizon');
  let seriesCode = SERIES_BY_CODE[param] || (Object.values(SERIES_BY_CODE).includes(param) ? param : null);
  if (param === 'broadcasters' && HORIZON_TO_SERIES[horizonParam]) {
    seriesCode = HORIZON_TO_SERIES[horizonParam];
  } else if ((param === 'creators' || param === 'video-creators') && CREATOR_HORIZON_TO_SERIES[horizonParam]) {
    seriesCode = CREATOR_HORIZON_TO_SERIES[horizonParam];
  }
  if (seriesCode) {
    return <WeeklyAdmin key={seriesCode} seriesCode={seriesCode} />;
  }
  return <AdminChampionshipsHub />;
}

function WeeklyAdmin({ seriesCode = 'weekly_gift' }) {
  const { search } = useLocation();
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = ar ? 'rtl' : i18n.dir();

  const load = useCallback(signal => adapter.getDraftWorkspace({ signal, seriesCode }), [adapter, seriesCode]);
  const query = useCompetitionQuery(load, `admin-workspace:${seriesCode}`, { poll: true });

  return (
    <main className="champ-page champ-admin" dir={dir}>
      <Link className="champ-back" to={championshipAdminLink(search, null)}>
        {t('s3.competitions.admin.backToHub', langOpts)}
      </Link>
      <PreviewNotice />
      {adapter.kind !== 'local-preview' && <CompetitionAdminAccessStatus />}
      <QueryState query={query} admin>
        {query.data?.available && (
          <AdminWorkspace
            key={`${seriesCode}:${String(query.data.can_edit_drafts)}`}
            seriesCode={seriesCode}
            workspace={query.data}
            refreshWorkspace={query.refresh}
          />
        )}
      </QueryState>
    </main>
  );
}

function AdminWorkspace({ seriesCode = 'weekly_gift', workspace, refreshWorkspace }) {
  const { search } = useLocation();
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = ar || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const drafts = adapter.draftContinuity;
  const liveRewardCatalog = useStoreRewardCatalog(workspace?.reward_catalog || []);

  const [restored] = useState(() => {
    const saved = workspace.can_edit_drafts ? drafts?.read() : null;
    return restoreAdminWorkspace(saved, workspace);
  });

  const mounted = useRef(true);
  const saveInFlight = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const isGrandGifts = seriesCode === 'weekly_all_gifts' || workspace?.series?.competition_type === 'weekly_all_gifts';
  const isVoiceRoomsSeries = isVoiceRooms({ competition_type: seriesCode }) || isVoiceRooms(workspace?.series);
  const isBroadcasterSeries = isBroadcaster({ competition_type: seriesCode }) || isBroadcaster(workspace?.series);
  const isCreatorSeries = isVideoCreator({ competition_type: seriesCode }) || isVideoCreator(workspace?.series);
  const isGiftSeries = !isGrandGifts && !isVoiceRoomsSeries && !isBroadcasterSeries && !isCreatorSeries;
  const horizonKind = getSeriesHorizonKind(workspace?.series?.competition_type || seriesCode);

  const [results, setResults] = useState(false);
  const [operationBusy, setOperationBusy] = useState(false);
  const [opsStatus, setOpsStatus] = useState(null);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoBanner, setAutoBanner] = useState('');
  const [creating, setCreating] = useState(restored?.creating ?? false);
  const [createDate, setCreateDate] = useState(restored?.createDate ?? '');
  const [createOverride, setCreateOverride] = useState(restored?.createOverride ?? '');
  const [draft, setDraft] = useState(restored?.draft ?? null);
  const [original, setOriginal] = useState(restored?.original ?? '');
  const [expectedPool, setExpectedPool] = useState(restored?.expectedPool ?? []);
  const [mode, setMode] = useState(
    () => restored?.mode ?? (isVoiceRoomsSeries ? 'room' : isBroadcasterSeries ? 'broadcaster' : isCreatorSeries ? 'creator' : 'sender')
  );
  const [preview, setPreview] = useState(restored?.preview ?? false);
  const [rewardKinds, setRewardKinds] = useState(restored?.rewardKinds ?? {});

  const isVoiceRoomsDraft = isVoiceRooms(draft) || isVoiceRoomsSeries;
  const isBroadcasterDraft = isBroadcaster(draft) || isBroadcasterSeries;
  const isCreatorDraft = isVideoCreator(draft) || isCreatorSeries;
  const isHonorTrackDraft =
    isHonorOnlySeries(draft?.competition_type || workspace?.series?.competition_type || seriesCode) ||
    isBroadcasterDraft ||
    isCreatorDraft;
  const activeHorizon = isCreatorDraft
    ? (creatorHorizon(draft) || creatorHorizon({ competition_type: seriesCode }) || 'daily')
    : (broadcasterHorizon(draft) || broadcasterHorizon({ competition_type: seriesCode }) || 'daily');
  const horizonMeta = isCreatorDraft
    ? (CREATOR_HORIZON_META[activeHorizon] || CREATOR_HORIZON_META.daily)
    : (BROADCASTER_HORIZON_META[activeHorizon] || BROADCASTER_HORIZON_META.daily);
  const isNoFeaturedGift = isGrandGifts || isVoiceRoomsDraft || isBroadcasterDraft || isCreatorDraft;
  const effectiveModes = isVoiceRoomsDraft ? ['room'] : isBroadcasterDraft ? ['broadcaster'] : isCreatorDraft ? ['creator'] : MODES;
  const activeMode = effectiveModes.includes(mode) ? mode : effectiveModes[0];

  useLayoutEffect(() => {
    if (!workspace.can_edit_drafts) {
      drafts?.discard();
      return;
    }
    drafts?.write({
      ...drafts?.read(),
      seriesCode,
      draft,
      original,
      expectedPool,
      mode,
      preview,
      rewardKinds,
      creating,
      createDate,
      createOverride,
    });
  }, [drafts, seriesCode, workspace.can_edit_drafts, draft, original, expectedPool, mode, preview, rewardKinds, creating, createDate, createOverride]);

  const [errors, setErrors] = useState([]);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const dirty = draft && JSON.stringify(draft) !== original;
  const editable = Boolean(workspace?.can_edit_drafts && draft?.state === 'draft');
  const rewardsEditable = Boolean(
    workspace?.can_edit_drafts &&
    ['draft', 'scheduled', 'active'].includes(draft?.state) &&
    !draft?.cancellation_reason &&
    !draft?.settled_summary
  );
  const originalTiersJson = (() => {
    try { return original ? JSON.stringify(JSON.parse(original)?.reward_tiers || []) : ''; } catch { return ''; }
  })();
  const rewardsDirty = Boolean(draft && originalTiersJson && JSON.stringify(draft.reward_tiers || []) !== originalTiersJson);

  const open = useCallback(cycle => {
    const next = { ...clone(cycle), gift_pool: clone(workspace?.gift_pool || []) };
    setDraft(next);
    setOriginal(JSON.stringify(next));
    setExpectedPool(clone(workspace?.gift_pool || []));
    setErrors([]);
    setNotice('');
    setPreview(false);
    setResults(false);
  }, [workspace]);

  useEffect(() => {
    if (!draft && workspace?.competitions?.length) {
      open(
        workspace.competitions.find(c => c.state === 'active') ||
        workspace.competitions.find(c => c.state === 'scheduled') ||
        workspace.competitions.find(c => c.state === 'draft') ||
        workspace.competitions[0]
      );
    }
  }, [draft, workspace, open]);

  useEffect(() => {
    const before = e => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty]);

  useEffect(() => {
    const current = workspace.competitions.find(c => c.id === draft?.id);
    if (current && !dirty && !operationBusy && current.revision > draft.revision) {
      open(current);
    }
  }, [workspace, draft, dirty, operationBusy, open]);

  useEffect(() => {
    setOpsStatus(null);
  }, [draft?.id]);

  const canLeave = () =>
    !operationBusy &&
    !saveInFlight.current &&
    (!dirty || window.confirm(t('s3.competitions.admin.confirmDiscardUnsaved', langOpts)));

  const patch = fields => {
    setDraft(old => ({ ...old, ...fields }));
    setNotice('');
    setErrors([]);
  };

  const handleToggleLaunch = async () => {
    if (autoBusy || !adapter.toggleLaunch) return;
    const nextEnabled = !(workspace.weekly_settings?.launch_enabled === true);
    if (
      nextEnabled &&
      !window.confirm(t(`s3.competitions.horizonAudit.confirmEnable_${horizonKind}`, langOpts))
    ) {
      return;
    }
    setAutoBusy(true);
    setErrors([]);
    setAutoBanner('');
    try {
      await adapter.toggleLaunch(nextEnabled, seriesCode);
      if (nextEnabled && adapter.runAutomation) {
        const res = await adapter.runAutomation();
        const a = res?.automation || {};
        setAutoBanner(
          t('s3.competitions.admin.automation.enabledAndSynced', {
            created: a.created || 0,
            published: a.published || 0,
            activated: a.activated || 0,
            settled: a.settled || 0,
            ...langOpts,
          })
        );
      } else {
        setAutoBanner(
          nextEnabled
            ? t(`s3.competitions.horizonAudit.autoEnabledNotice_${horizonKind}`, langOpts)
            : t(`s3.competitions.horizonAudit.autoPausedNotice_${horizonKind}`, langOpts)
        );
      }
      refreshWorkspace();
    } catch (e) {
      if (mounted.current) setErrors([e.message || t('s3.competitions.admin.automation.actionFailed', langOpts)]);
    } finally {
      if (mounted.current) setAutoBusy(false);
    }
  };

  const handleSyncGeneralPool = async () => {
    if (autoBusy || !adapter.syncGeneralPool) return;
    setAutoBusy(true);
    setErrors([]);
    setAutoBanner('');
    try {
      const res = await adapter.syncGeneralPool(999);
      const count = (res?.gift_pool || []).filter(p => p.enabled).length;
      setAutoBanner(t('s3.competitions.admin.automation.poolSyncedNotice', { count, ...langOpts }));
      refreshWorkspace();
    } catch (e) {
      if (mounted.current) setErrors([e.message || t('s3.competitions.admin.automation.actionFailed', langOpts)]);
    } finally {
      if (mounted.current) setAutoBusy(false);
    }
  };

  const handleRunAutomationNow = async () => {
    if (autoBusy || !adapter.runAutomation) return;
    setAutoBusy(true);
    setErrors([]);
    setAutoBanner('');
    try {
      const res = await adapter.runAutomation();
      const a = res?.automation || {};
      setAutoBanner(
        t('s3.competitions.admin.automation.tickSuccess', {
          created: a.created || 0,
          published: a.published || 0,
          activated: a.activated || 0,
          settled: a.settled || 0,
          ...langOpts,
        })
      );
      refreshWorkspace();
    } catch (e) {
      if (mounted.current) setErrors([e.message || t('s3.competitions.admin.automation.actionFailed', langOpts)]);
    } finally {
      if (mounted.current) setAutoBusy(false);
    }
  };

  const create = () => {
    if (!canLeave()) return;
    if (adapter.createWeeklyDraft) {
      setCreateDate(old => old || nextCycleDateForType(seriesCode, workspace.server_time));
      setCreating(true);
      setErrors([]);
      return;
    }
    const next = newDraft(workspace.server_time, workspace.gift_catalog, ar, seriesCode);
    if (workspace.contract_version != null) next.contract_version = workspace.contract_version;
    next.gift_pool = isNoFeaturedGift ? [] : clone(workspace.gift_pool || []);
    next.featured_gift_id = isNoFeaturedGift
      ? null
      : (workspace.gift_pool.find(
          p => p.enabled && workspace.gift_catalog.some(g => g.id === p.gift_id && g.is_active)
        )?.gift_id ?? null);
    setDraft(next);
    setOriginal('');
    setExpectedPool(isNoFeaturedGift ? [] : clone(workspace.gift_pool));
    setPreview(false);
    setResults(false);
    setErrors([]);
    setNotice('');
  };

  const save = async () => {
    if (!editable || operationBusy || saveInFlight.current) return;
    const issues = [
      ...new Set([
        ...validateDraft(draft, workspace.gift_catalog, ar),
        ...validateBroadcasterRulesInputs(draft?.broadcast_rules, isBroadcasterDraft, t, langOpts),
        ...validateCreatorRulesInputs(draft?.creator_rules, isCreatorDraft, t, langOpts),
      ]),
    ];
    if (issues.length) {
      setErrors(issues);
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setErrors([]);
    try {
      if (
        isVoiceRoomsDraft &&
        draft.room_rules &&
        adapter.saveWeeklyDefaults &&
        workspace.weekly_settings?.configuration &&
        JSON.stringify(draft.room_rules) !== JSON.stringify(workspace.weekly_settings.configuration.room_rules)
      ) {
        await adapter.saveWeeklyDefaults({
          seriesCode,
          configuration: recurringConfiguration({
            ...workspace.weekly_settings.configuration,
            room_rules: clone(draft.room_rules),
          }),
          gift_pool: [],
          expectedRevision: workspace.weekly_settings.revision,
          expectedPool: [],
          syncLiveCycles: false,
        });
      }
      if (
        isBroadcasterDraft &&
        draft.broadcast_rules &&
        adapter.saveWeeklyDefaults &&
        workspace.weekly_settings?.configuration &&
        JSON.stringify(draft.broadcast_rules) !== JSON.stringify(workspace.weekly_settings.configuration.broadcast_rules)
      ) {
        await adapter.saveWeeklyDefaults({
          seriesCode,
          configuration: recurringConfiguration({
            ...workspace.weekly_settings.configuration,
            broadcast_rules: clone(draft.broadcast_rules),
          }),
          gift_pool: [],
          expectedRevision: workspace.weekly_settings.revision,
          expectedPool: [],
          syncLiveCycles: false,
        });
      }
      if (
        isCreatorDraft &&
        draft.creator_rules &&
        adapter.saveWeeklyDefaults &&
        workspace.weekly_settings?.configuration &&
        JSON.stringify(draft.creator_rules) !== JSON.stringify(workspace.weekly_settings.configuration.creator_rules)
      ) {
        await adapter.saveWeeklyDefaults({
          seriesCode,
          configuration: recurringConfiguration({
            ...workspace.weekly_settings.configuration,
            creator_rules: clone(draft.creator_rules),
          }),
          gift_pool: [],
          expectedRevision: workspace.weekly_settings.revision,
          expectedPool: [],
          syncLiveCycles: false,
        });
      }
      const result = await adapter.saveDraft(clone(draft), {
        seriesCode,
        expectedRevision: draft.revision,
        expectedPool: isNoFeaturedGift ? [] : clone(expectedPool),
      });
      if (!mounted.current) return;
      const savedDraft = result.draft;
      if (isVoiceRoomsDraft && !savedDraft.room_rules && draft.room_rules) {
        savedDraft.room_rules = clone(draft.room_rules);
      }
      if (isBroadcasterDraft && !savedDraft.broadcast_rules && draft.broadcast_rules) {
        savedDraft.broadcast_rules = clone(draft.broadcast_rules);
      }
      if (isCreatorDraft && !savedDraft.creator_rules && draft.creator_rules) {
        savedDraft.creator_rules = clone(draft.creator_rules);
      }
      setDraft(savedDraft);
      setOriginal(JSON.stringify(savedDraft));
      setExpectedPool(clone(savedDraft.gift_pool || []));
      setNotice(
        adapter.kind === 'local-preview'
          ? t('s3.competitions.admin.savedLocalPreview', langOpts)
          : t('s3.competitions.admin.savedDraft', langOpts)
      );
      refreshWorkspace();
    } catch (error) {
      if (mounted.current) setErrors([error.message || t('s3.competitions.admin.saveFailed', langOpts)]);
    } finally {
      saveInFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const saveRewards = async (applyToUpcomingAndDefaults = false) => {
    if (!rewardsEditable || operationBusy || saveInFlight.current || !adapter.updateCycleRewards) return;
    const rewardIssues = validateDraft(
      {
        ...newDraft(workspace.server_time, [], ar, draft.competition_type || seriesCode),
        ...draft,
        reward_tiers: draft.reward_tiers,
      },
      workspace.gift_catalog,
      ar
    ).filter(msg => ![
      t('s3.competitions.validation.titleLength', langOpts),
      t('s3.competitions.validation.draftOnly', langOpts),
      t('s3.competitions.validation.weeklyGiftOnly', langOpts),
      t('s3.competitions.validation.endAfterStart', langOpts),
      t('s3.competitions.validation.validTimezone', langOpts),
      t('s3.competitions.validation.displayLimitRange', langOpts),
      t('s3.competitions.validation.selectActiveGift', langOpts),
      t('s3.competitions.validation.featuredGiftInPool', langOpts),
      t('s3.competitions.validation.overrideInPool', langOpts),
      t('s3.competitions.validation.validBannerUrl', langOpts),
      t('s3.competitions.voiceRooms.invalidMinSpeakers', langOpts),
      t('s3.competitions.voiceRooms.invalidMinSeconds', langOpts),
      t('s3.competitions.broadcasters.invalidMinMinutes', langOpts),
      t('s3.competitions.broadcasters.invalidMinViewers', langOpts),
      t('s3.competitions.creators.invalidMinVideos', langOpts),
      t('s3.competitions.creators.invalidMinEngagers', langOpts),
      t('s3.competitions.broadcasters.invalidGiftWeight', langOpts),
      t('s3.competitions.broadcasters.invalidGiftCap', langOpts),
    ].includes(msg));
    if (rewardIssues.length) {
      setErrors(rewardIssues);
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setErrors([]);
    setNotice('');
    try {
      const result = await adapter.updateCycleRewards({
        seriesCode,
        competitionId: draft.id,
        expectedRevision: draft.revision,
        reward_tiers: clone(draft.reward_tiers),
        applyToUpcomingAndDefaults: Boolean(applyToUpcomingAndDefaults),
      });
      if (!mounted.current) return;
      const updated = { ...clone(result.draft), gift_pool: clone(result.draft.gift_pool || draft.gift_pool) };
      setDraft(updated);
      setOriginal(JSON.stringify(updated));
      setExpectedPool(clone(updated.gift_pool));
      setNotice(
        applyToUpcomingAndDefaults
          ? t(`s3.competitions.horizonAudit.rewardsSavedAndSynced_${horizonKind}`, { count: result.synced_upcoming || 0, ...langOpts })
          : t('s3.competitions.admin.rewardsSavedNotice', langOpts)
      );
      refreshWorkspace();
    } catch (error) {
      if (mounted.current) setErrors([error.message || t('s3.competitions.admin.saveFailed', langOpts)]);
    } finally {
      saveInFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const createOnServer = async event => {
    event.preventDefault();
    if (!workspace.can_edit_drafts || saveInFlight.current) return;
    if (isVoiceRoomsSeries || isBroadcasterSeries || isCreatorSeries) {
      try {
        windowForCompetitionType(seriesCode, createDate);
      } catch (err) {
        setErrors([err.message]);
        return;
      }
    }
    saveInFlight.current = true;
    setSaving(true);
    setErrors([]);
    try {
      const result = await adapter.createWeeklyDraft({
        seriesCode,
        cycleDate: createDate,
        overrideId: isGiftSeries && createOverride ? Number(createOverride) : null,
      });
      if (!mounted.current) return;
      open(result.draft);
      setCreating(false);
      setCreateDate('');
      refreshWorkspace();
    } catch (error) {
      if (mounted.current) setErrors([error.message]);
    } finally {
      saveInFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const gift = !isNoFeaturedGift
    ? (draft?.state === 'draft'
        ? workspace?.gift_catalog?.find(g => g.id === draft?.featured_gift_id)
        : draft?.gift_snapshot)
    : null;
  const previewCycle = draft
    ? { ...draft, gift_snapshot: isNoFeaturedGift ? {} : (gift || { name_en: 'Gift not selected' }) }
    : null;
  const savedSelectedCycle = draft ? workspace.competitions.find(c => c.id === draft.id) : null;
  const eco = draft ? parseEconomics(savedSelectedCycle, draft) : null;
  const roomRules = { ...DEFAULT_ROOM_RULES, ...(draft?.room_rules || {}) };
  const patchRoomRules = fields => patch({ room_rules: { ...roomRules, ...fields } });
  const defaultBroadcastRules = DEFAULT_BROADCAST_RULES_BY_HORIZON[activeHorizon] || DEFAULT_BROADCAST_RULES_BY_HORIZON.daily;
  const broadcastRules = { ...defaultBroadcastRules, ...(draft?.broadcast_rules || {}) };
  const patchBroadcastRules = fields => patch({ broadcast_rules: { ...broadcastRules, ...fields } });
  const defaultCreatorRules = DEFAULT_CREATOR_RULES_BY_HORIZON[activeHorizon] || DEFAULT_CREATOR_RULES_BY_HORIZON.daily;
  const creatorRules = { ...defaultCreatorRules, ...(draft?.creator_rules || {}) };
  const patchCreatorRules = fields => patch({ creator_rules: { ...creatorRules, ...fields } });
  const createWindowPreview = (() => {
    if ((!isVoiceRoomsSeries && !isBroadcasterSeries && !isCreatorSeries) || !createDate) return null;
    try {
      return windowForCompetitionType(seriesCode, createDate);
    } catch {
      return null;
    }
  })();

  const launchEnabled = workspace.weekly_settings?.launch_enabled === true;
  const enabledPoolCount = (workspace.gift_pool || []).filter(p => p.enabled).length;
  const activeCount = (workspace.competitions || []).filter(c => c.state === 'active' && !c.cancellation_reason).length;
  const scheduledCount = (workspace.competitions || []).filter(c => c.state === 'scheduled' && !c.cancellation_reason).length;
  const settledCount = (workspace.competitions || []).filter(c => ['settled', 'archived'].includes(c.state) && !c.cancellation_reason).length;
  const lastRunAt = typeof workspace.last_automation_run === 'string'
    ? workspace.last_automation_run
    : (workspace.last_automation_run?.ran_at || null);
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map(d => t(`s3.competitions.admin.weekdays.${d}`, langOpts));

  return (
    <>
      <header className="champ-admin-heading">
        <div>
          <small className="champ-eyebrow">FAMO / {t('s3.competitions.admin.eyebrow', langOpts)}</small>
          <h1>
            {isCreatorSeries
              ? t('s3.competitions.creators.adminTitle', langOpts)
              : isBroadcasterSeries
                ? t('s3.competitions.broadcasters.adminTitle', langOpts)
                : isVoiceRoomsSeries
                  ? t('s3.competitions.voiceRooms.adminTitle', langOpts)
                  : isGrandGifts
                    ? t('s3.competitions.grand.adminTitle', langOpts)
                    : t('s3.competitions.admin.weeklyTitle', langOpts)}
          </h1>
          <p>
            {isCreatorSeries
              ? t('s3.competitions.creators.adminSubtitle', langOpts)
              : isBroadcasterSeries
                ? t('s3.competitions.broadcasters.adminSubtitle', langOpts)
                : isVoiceRoomsSeries
                  ? t('s3.competitions.voiceRooms.adminSubtitle', langOpts)
                  : isGrandGifts
                    ? t('s3.competitions.grand.adminSubtitle', langOpts)
                    : t('s3.competitions.admin.weeklySubtitle', langOpts)}
          </p>
          {(isBroadcasterSeries || isCreatorSeries) && (
            <div className={`champ-horizon-bar${isCreatorSeries ? ' champ-horizon-bar--creator' : ''}`}>
              <nav
                className="champ-horizon-switcher"
                aria-label={t(
                  isCreatorSeries
                    ? 's3.competitions.creators.horizonSwitchLabel'
                    : 's3.competitions.broadcasters.horizonSwitchLabel',
                  langOpts
                )}
              >
                {(isCreatorSeries ? CREATOR_HORIZONS : BROADCASTER_HORIZONS).map(h => {
                  const meta = isCreatorSeries ? CREATOR_HORIZON_META[h] : BROADCASTER_HORIZON_META[h];
                  const current = activeHorizon === h;
                  return (
                    <Link
                      key={h}
                      to={isCreatorSeries ? creatorHorizonLink(search, h) : broadcasterHorizonLink(search, h)}
                      className={`champ-horizon-tab${current ? ' is-active' : ''}`}
                      aria-current={current ? 'page' : undefined}
                      onClick={e => {
                        if (current || !canLeave()) e.preventDefault();
                      }}
                    >
                      {t(meta.labelKey, langOpts)}
                    </Link>
                  );
                })}
              </nav>
              <span className="champ-cadence-pill">{t(horizonMeta.cadenceKey, langOpts)}</span>
            </div>
          )}
        </div>
        <div className="champ-admin-heading-actions">
          {(isBroadcasterSeries || isCreatorSeries) && (
            <Link
              className="champ-button champ-button--quiet"
              to={`${championshipAdminLink(search, 'honor-badges')}&track=${isCreatorSeries ? 'video_creator' : 'broadcaster'}`}
            >
              <Award size={16} />
              {t('s3.competitions.honorBadges.shortcutBtn', langOpts)}
            </Link>
          )}
          {workspace?.can_edit_drafts && (
            <button type="button" className="champ-button" onClick={create} disabled={saving || autoBusy}>
              <Plus size={18} />
              {t('s3.competitions.admin.newDraftBtn', langOpts)}
            </button>
          )}
        </div>
      </header>

      {/* Production Automation & KPI Command Panel */}
      {adapter.toggleLaunch && (
        <section className="champ-form-section champ-auto-panel" aria-label={t(`s3.competitions.horizonAudit.automationTitle_${horizonKind}`, langOpts)}>
          <div className="champ-auto-head">
            <div>
              <small className="champ-eyebrow">
                <Zap size={13} aria-hidden="true" />
                {t('s3.competitions.admin.automation.eyebrow', langOpts)}
              </small>
              <h2>{t(`s3.competitions.horizonAudit.automationTitle_${horizonKind}`, langOpts)}</h2>
            </div>
            <div className="champ-auto-actions">
              <button
                type="button"
                className={launchEnabled ? 'champ-button' : 'champ-button champ-button--quiet'}
                disabled={autoBusy || !workspace.can_edit_drafts}
                onClick={handleToggleLaunch}
              >
                <Power size={15} />
                {launchEnabled
                  ? t('s3.competitions.admin.automation.disableSwitch', langOpts)
                  : t('s3.competitions.admin.automation.enableSwitch', langOpts)}
              </button>
              {isGiftSeries && (
                <button
                  type="button"
                  className="champ-button champ-button--quiet"
                  disabled={autoBusy || !workspace.can_edit_drafts}
                  onClick={handleSyncGeneralPool}
                >
                  <Sparkles size={15} />
                  {t('s3.competitions.admin.automation.syncPoolBtn', langOpts)}
                </button>
              )}
              <button
                type="button"
                className="champ-button champ-button--quiet"
                disabled={autoBusy || !workspace.operations_available}
                onClick={handleRunAutomationNow}
              >
                <RefreshCw size={15} />
                {t('s3.competitions.admin.automation.runNowBtn', langOpts)}
              </button>
            </div>
          </div>

          <div className="champ-operations-metrics">
            <div>
              <span>{t('s3.competitions.admin.automation.kpiModeLabel', langOpts)}</span>
              <strong>
                {launchEnabled
                  ? t(`s3.competitions.horizonAudit.kpiModeActive_${horizonKind}`, langOpts)
                  : t('s3.competitions.admin.automation.kpiModePaused', langOpts)}
              </strong>
            </div>
            <div>
              <span>
                {isCreatorSeries
                  ? t('s3.competitions.creators.horizonSwitchLabel', langOpts)
                  : isBroadcasterSeries
                    ? t('s3.competitions.broadcasters.horizonSwitchLabel', langOpts)
                    : isVoiceRoomsSeries
                      ? t('s3.competitions.voiceRooms.kpiScopeLabel', langOpts)
                      : isGrandGifts
                        ? t('s3.competitions.grand.kpiScopeLabel', langOpts)
                        : t('s3.competitions.admin.automation.kpiPoolLabel', langOpts)}
              </span>
              <strong dir={isCreatorSeries || isBroadcasterSeries || isVoiceRoomsSeries || isGrandGifts ? (ar ? 'rtl' : i18n.dir()) : 'ltr'}>
                {isCreatorSeries || isBroadcasterSeries
                  ? t(horizonMeta.cadenceKey, langOpts)
                  : isVoiceRoomsSeries
                    ? t('s3.competitions.voiceRooms.kpiScopePublicUnlocked', langOpts)
                    : isGrandGifts
                      ? t('s3.competitions.grand.kpiScopeAllPaid', langOpts)
                      : enabledPoolCount}
              </strong>
            </div>
            <div>
              <span>{t('s3.competitions.admin.automation.kpiCyclesLabel', langOpts)}</span>
              <strong dir="ltr">
                {activeCount} / {scheduledCount} / {settledCount}
              </strong>
            </div>
            <div>
              <span>{t('s3.competitions.admin.automation.kpiLastRunLabel', langOpts)}</span>
              <strong>
                {lastRunAt && Number.isFinite(Date.parse(lastRunAt))
                  ? new Date(lastRunAt).toLocaleString(locale)
                  : '—'}
              </strong>
            </div>
          </div>

          {autoBanner && (
            <p className="champ-success" role="status">
              <CheckCircle2 size={15} style={{ display: 'inline', marginInlineEnd: 6 }} />
              {autoBanner}
            </p>
          )}
        </section>
      )}

      {workspace.trial_operations_available && (
        <details className="champ-recurring">
          <summary>{t('s3.competitions.admin.trial.sectionSummary', langOpts)}</summary>
          <AdminTrialControls workspace={workspace} onChanged={refreshWorkspace} />
        </details>
      )}

      {workspace.weekly_settings && (
        <WeeklyDefaultsEditor seriesCode={seriesCode} workspace={workspace} sourceDraft={draft} sourceDirty={dirty} onSaved={refreshWorkspace} />
      )}

      {creating && (
        <form
          className="champ-form-section"
          onSubmit={createOnServer}
          aria-label={t(`s3.competitions.horizonAudit.createFormTitle_${horizonKind}`, langOpts)}
        >
          <h2>{t(`s3.competitions.horizonAudit.createFormTitle_${horizonKind}`, langOpts)}</h2>
          <p className="champ-muted">
            {isCreatorSeries || isBroadcasterSeries
              ? t(horizonMeta.cadenceKey, langOpts)
              : isVoiceRoomsSeries
                ? t('s3.competitions.voiceRooms.everyDayOslo', langOpts)
                : t('s3.competitions.admin.weekStartsOn', {
                    day: weekdays[workspace.series?.week_day] || '',
                    tz: workspace.series?.timezone || 'Europe/Oslo',
                    ...langOpts,
                  })}
          </p>
          {createWindowPreview && (
            <p className="champ-muted">{periodText(createWindowPreview, ar)}</p>
          )}
          <div className="champ-form-grid">
            <label>
              {t(`s3.competitions.horizonAudit.cycleStartDateLabel_${horizonKind}`, langOpts)}
              <input
                type="date"
                aria-label={t(`s3.competitions.horizonAudit.cycleStartDateLabel_${horizonKind}`, langOpts)}
                required
                value={createDate}
                disabled={saving}
                onChange={e => setCreateDate(e.target.value)}
              />
            </label>
            {isGiftSeries && (
              <label>
                {t('s3.competitions.admin.weeklyGiftOverrideLabel', langOpts)}
                <select
                  aria-label="Creation Gift override"
                  disabled={saving}
                  value={createOverride}
                  onChange={e => setCreateOverride(e.target.value)}
                >
                  <option value="">{t('s3.competitions.admin.useWeeklyRotation', langOpts)}</option>
                  {workspace.gift_catalog
                    .filter(g => g.is_active && workspace.gift_pool.some(p => p.enabled && p.gift_id === g.id))
                    .map(g => (
                      <option key={g.id} value={g.id}>
                        {giftOption(g, isAr)}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          {isGiftSeries && createOverride && (
            <div className="champ-selected-gift">
              <AdminGiftIdentity gift={workspace.gift_catalog.find(g => g.id === Number(createOverride))} />
            </div>
          )}
          {!draft && errors.length > 0 && <p role="alert">{errors.join(' ')}</p>}
          <button type="submit" className="champ-button" disabled={saving}>
            {t(`s3.competitions.horizonAudit.createDraftSubmit_${horizonKind}`, langOpts)}
          </button>{' '}
          <button
            type="button"
            className="champ-button champ-button--quiet"
            disabled={saving}
            onClick={() => { setCreating(false); setCreateDate(''); }}
          >
            {t('s3.competitions.admin.cancelBtn', langOpts)}
          </button>
        </form>
      )}

      <div className="champ-admin-layout">
        <aside className="champ-admin-sidebar">
          <h2>{t('s3.competitions.admin.cyclesSidebarTitle', langOpts)}</h2>
          <nav aria-label={t('s3.competitions.admin.cyclesSidebarTitle', langOpts)}>
            {workspace?.competitions?.map(c => (
              <button
                type="button"
                key={c.id}
                disabled={saving}
                aria-current={draft?.id === c.id ? 'page' : undefined}
                onClick={() => { if (canLeave()) open(c); }}
              >
                <strong>{c.title}</strong>
                <CycleStatus cycle={c} />
              </button>
            ))}
          </nav>

          {draft && (
            <CycleTargetCard
              key={draft.id}
              cycle={draft}
              savedCycle={workspace.competitions.find(c => c.id === draft.id)}
              giftCatalog={workspace.gift_catalog}
            />
          )}

          <div className="champ-authority-note">
            <LockKeyhole size={20} />
            <strong>
              {workspace.operations_available
                ? t('s3.competitions.admin.authorityProductionTitle', langOpts)
                : workspace.trial_operations_available
                  ? t('s3.competitions.admin.authorityTrialTitle', langOpts)
                  : t('s3.competitions.admin.authorityUnavailableTitle', langOpts)}
            </strong>
            <p>
              {workspace.operations_available
                ? t(
                    isHonorTrackDraft
                      ? 's3.competitions.admin.authorityProductionBodyHonorTrack'
                      : 's3.competitions.admin.authorityProductionBody',
                    langOpts
                  )
                : workspace.trial_operations_available
                  ? t('s3.competitions.admin.authorityTrialBody', langOpts)
                  : workspace.settings_only
                    ? t('s3.competitions.admin.authoritySettingsOnlyBody', langOpts)
                    : t('s3.competitions.admin.authorityPreviewBody', langOpts)}
            </p>
          </div>
        </aside>

        {draft && (
          <section className="champ-admin-editor" aria-label={t('s3.competitions.admin.draftEditorAria', langOpts)}>
            <div className="champ-editor-top">
              <CycleStatus cycle={draft} />
              <span>
                {t('s3.competitions.admin.revisionLabel', { revision: draft.revision, ...langOpts })}
                {dirty ? ` · ${t('s3.competitions.admin.unsavedSuffix', langOpts)}` : ''}
              </span>
              <button
                type="button"
                className="champ-button champ-button--quiet"
                disabled={saving}
                aria-pressed={preview}
                onClick={() => { setResults(false); setPreview(p => !p); }}
              >
                <Eye size={16} />
                {preview
                  ? t('s3.competitions.admin.backToEditor', langOpts)
                  : t('s3.competitions.admin.previewRulesRewards', langOpts)}
              </button>
              {draft.state !== 'draft' && (
                <button
                  type="button"
                  className="champ-button champ-button--quiet"
                  aria-pressed={results}
                  onClick={() => { setPreview(false); setResults(r => !r); }}
                >
                  <Trophy size={16} />
                  {results
                    ? t('s3.competitions.admin.backToConfiguration', langOpts)
                    : t('s3.competitions.admin.viewLeaderboardBtn', langOpts)}
                </button>
              )}
            </div>

            {workspace.operations_available && (
              <AdminOperations
                launchPaused={workspace.weekly_settings?.launch_enabled === false}
                key={draft.id + ':' + draft.revision}
                cycle={draft}
                dirty={dirty}
                disabled={saving}
                onBusy={setOperationBusy}
                onChanged={refreshWorkspace}
                onStatusLoaded={setOpsStatus}
              />
            )}

            {!editable && (
              <p className={rewardsEditable ? 'champ-explainer-note' : 'champ-warning'}>
                {draft.state === 'draft'
                  ? t('s3.competitions.admin.draftReadOnlyPermission', langOpts)
                  : rewardsEditable
                    ? t(
                        isHonorTrackDraft
                          ? 's3.competitions.admin.rewardsEditableNoticeHonorTrack'
                          : 's3.competitions.admin.rewardsEditableNotice',
                        langOpts
                      )
                    : t('s3.competitions.admin.cycleFrozenNotice', langOpts)}
              </p>
            )}

            {errors.length > 0 && (
              <div className="champ-error" role="alert">
                <strong>{t('s3.competitions.admin.checkDraftTitle', langOpts)}</strong>
                <ul>{errors.map(e => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {notice && <p className="champ-success" role="status">{notice}</p>}

            {results ? (
              <div className="champ-admin-results">
                <h2>{draft.title}</h2>
                <p className="champ-muted">{t('s3.competitions.admin.resultsReadOnlyNote', langOpts)}</p>
                {isVoiceRoomsDraft && (
                  <div className="champ-admin-results-summary">
                    <div>
                      <span>{t('s3.competitions.admin.ops.metricActiveRooms', langOpts)}</span>
                      <strong>
                        {opsStatus?.unique_senders != null
                          ? Number(opsStatus.unique_senders).toLocaleString(locale)
                          : '—'}
                      </strong>
                    </div>
                    <div>
                      <span>{t('s3.competitions.admin.ops.metricQualifiedRooms', langOpts)}</span>
                      <strong>
                        {opsStatus?.unique_receivers != null
                          ? Number(opsStatus.unique_receivers).toLocaleString(locale)
                          : (eco?.qualifiedRoomsCount != null ? eco.qualifiedRoomsCount.toLocaleString(locale) : '—')}
                      </strong>
                    </div>
                  </div>
                )}
                {(isBroadcasterDraft || isCreatorDraft) && (
                  <div className="champ-admin-results-summary">
                    <div>
                      <span>
                        {t(
                          isCreatorDraft
                            ? 's3.competitions.admin.ops.metricActiveCreators'
                            : 's3.competitions.admin.ops.metricActiveBroadcasters',
                          langOpts
                        )}
                      </span>
                      <strong>
                        {opsStatus?.unique_senders != null
                          ? Number(opsStatus.unique_senders).toLocaleString(locale)
                          : ((isCreatorDraft ? eco?.activeCreatorsCount : eco?.activeBroadcastersCount) != null
                              ? (isCreatorDraft ? eco.activeCreatorsCount : eco.activeBroadcastersCount).toLocaleString(locale)
                              : '—')}
                      </strong>
                    </div>
                    <div>
                      <span>
                        {t(
                          isCreatorDraft
                            ? 's3.competitions.admin.ops.metricQualifiedCreators'
                            : 's3.competitions.admin.ops.metricQualifiedBroadcasters',
                          langOpts
                        )}
                      </span>
                      <strong>
                        {opsStatus?.unique_receivers != null
                          ? Number(opsStatus.unique_receivers).toLocaleString(locale)
                          : ((isCreatorDraft ? eco?.qualifiedCreatorsCount : eco?.qualifiedBroadcastersCount) != null
                              ? (isCreatorDraft ? eco.qualifiedCreatorsCount : eco.qualifiedBroadcastersCount).toLocaleString(locale)
                              : '—')}
                      </strong>
                    </div>
                  </div>
                )}
                {!isVoiceRoomsDraft && !isBroadcasterDraft && !isCreatorDraft && <ModeTabs mode={activeMode} onChange={setMode} />}
                <section id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-' + activeMode} tabIndex={0}>
                  <CompetitionLeaderboard cycle={draft} mode={activeMode} />
                </section>
                {!draft.cancellation_reason && draft.state !== 'cancelled' && (
                  <RewardsView cycle={draft} mode={activeMode} catalog={liveRewardCatalog} />
                )}
              </div>
            ) : preview ? (
              <div className="champ-admin-preview">
                <div className="champ-preview-title">
                  {isCreatorDraft ? <Film size={34} /> : isBroadcasterDraft ? <Radio size={34} /> : isVoiceRoomsDraft ? <Mic size={34} /> : isGrandGifts ? <Trophy size={34} /> : <GiftArtwork gift={previewCycle.gift_snapshot} small />}
                  <div>
                    <h2>{draft.title}</h2>
                    <p>
                      {isCreatorDraft
                        ? t('s3.competitions.creators.heroSubtitle', langOpts)
                        : isBroadcasterDraft
                          ? t('s3.competitions.broadcasters.heroSubtitle', langOpts)
                          : isVoiceRoomsDraft
                            ? t('s3.competitions.voiceRooms.scoringHint', langOpts)
                            : isGrandGifts
                              ? t('s3.competitions.grand.scoringHint', langOpts)
                              : (isAr ? gift?.name_ar || gift?.name_en : gift?.name_en)}
                    </p>
                  </div>
                </div>
                {(isBroadcasterDraft || isCreatorDraft) && (() => {
                  const trackRules = isCreatorDraft ? creatorRules : broadcastRules;
                  const trackNs = isCreatorDraft ? 'creators' : 'broadcasters';
                  const TrackIcon = isCreatorDraft ? Film : Radio;
                  const activeFallback = isCreatorDraft ? eco?.activeCreatorsCount : eco?.activeBroadcastersCount;
                  const qualifiedFallback = isCreatorDraft ? eco?.qualifiedCreatorsCount : eco?.qualifiedBroadcastersCount;
                  return (
                    <>
                      <div className={`champ-voice-info-box ${isCreatorDraft ? 'champ-creator-info-box' : 'champ-broadcaster-info-box'}`}>
                        <TrackIcon size={20} aria-hidden="true" />
                        <div>
                          <strong>{t(`s3.competitions.${trackNs}.rulesScopeTitle`, langOpts)}</strong>
                          <p>
                            {t(`s3.competitions.${trackNs}.rulesScopeBody`, {
                              pct: Number(trackRules.gift_coin_weight_pct ?? 20),
                              cap: Number(trackRules.gift_points_cap_per_cycle ?? 500).toLocaleString(locale),
                              ...langOpts,
                            })}
                          </p>
                        </div>
                      </div>
                      <div className={`champ-voice-preview-metrics ${isCreatorDraft ? 'champ-creator-preview-metrics' : 'champ-broadcaster-preview-metrics'}`}>
                        {isCreatorDraft ? (
                          <>
                            <div>
                              <span>{t('s3.competitions.creators.minVideosLabel', langOpts)}</span>
                              <strong>{Number(creatorRules.min_videos_count || 1).toLocaleString(locale)}</strong>
                            </div>
                            <div>
                              <span>{t('s3.competitions.creators.minEngagersLabel', langOpts)}</span>
                              <strong>{Number(creatorRules.min_unique_engagers || 5).toLocaleString(locale)}</strong>
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              <span>{t('s3.competitions.broadcasters.minMinutesLabel', langOpts)}</span>
                              <strong>{Number(broadcastRules.min_broadcast_minutes || 15).toLocaleString(locale)}</strong>
                            </div>
                            <div>
                              <span>{t('s3.competitions.broadcasters.minViewersLabel', langOpts)}</span>
                              <strong>{Number(broadcastRules.min_unique_viewers || 5).toLocaleString(locale)}</strong>
                            </div>
                          </>
                        )}
                        <div>
                          <span>{t(`s3.competitions.${trackNs}.giftWeightLabel`, langOpts)}</span>
                          <strong dir="ltr">{Number(trackRules.gift_coin_weight_pct ?? 20).toLocaleString(locale)}%</strong>
                        </div>
                        <div>
                          <span>{t(`s3.competitions.${trackNs}.giftCapLabel`, langOpts)}</span>
                          <strong>{Number(trackRules.gift_points_cap_per_cycle ?? 500).toLocaleString(locale)}</strong>
                        </div>
                        {draft.state !== 'draft' && (
                          <>
                            <div>
                              <span>
                                {t(
                                  isCreatorDraft
                                    ? 's3.competitions.admin.ops.metricActiveCreators'
                                    : 's3.competitions.admin.ops.metricActiveBroadcasters',
                                  langOpts
                                )}
                              </span>
                              <strong>
                                {opsStatus?.unique_senders != null
                                  ? Number(opsStatus.unique_senders).toLocaleString(locale)
                                  : (activeFallback != null ? activeFallback.toLocaleString(locale) : '—')}
                              </strong>
                            </div>
                            <div>
                              <span>
                                {t(
                                  isCreatorDraft
                                    ? 's3.competitions.admin.ops.metricQualifiedCreators'
                                    : 's3.competitions.admin.ops.metricQualifiedBroadcasters',
                                  langOpts
                                )}
                              </span>
                              <strong>
                                {opsStatus?.unique_receivers != null
                                  ? Number(opsStatus.unique_receivers).toLocaleString(locale)
                                  : (qualifiedFallback != null ? qualifiedFallback.toLocaleString(locale) : '—')}
                              </strong>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
                {isVoiceRoomsDraft && (
                  <>
                    <div className="champ-voice-info-box">
                      <Mic size={20} aria-hidden="true" />
                      <div>
                        <strong>{t('s3.competitions.voiceRooms.rulesScopeTitle', langOpts)}</strong>
                        <p>{t('s3.competitions.voiceRooms.rulesScopeBody', langOpts)}</p>
                      </div>
                    </div>
                    <div className="champ-voice-preview-metrics">
                      <div>
                        <span>{t('s3.competitions.voiceRooms.minSpeakersLabel', langOpts)}</span>
                        <strong>{Number(roomRules.min_qualified_speakers || 6).toLocaleString(locale)}</strong>
                      </div>
                      <div>
                        <span>{t('s3.competitions.voiceRooms.minMinutesLabel', langOpts)}</span>
                        <strong>{Math.round(Number(roomRules.min_unmuted_seconds || 600) / 60).toLocaleString(locale)}</strong>
                      </div>
                      {draft.state !== 'draft' && (
                        <>
                          <div>
                            <span>{t('s3.competitions.admin.ops.metricActiveRooms', langOpts)}</span>
                            <strong>
                              {opsStatus?.unique_senders != null
                                ? Number(opsStatus.unique_senders).toLocaleString(locale)
                                : '—'}
                            </strong>
                          </div>
                          <div>
                            <span>{t('s3.competitions.admin.ops.metricQualifiedRooms', langOpts)}</span>
                            <strong>
                              {opsStatus?.unique_receivers != null
                                ? Number(opsStatus.unique_receivers).toLocaleString(locale)
                                : (eco?.qualifiedRoomsCount != null ? eco.qualifiedRoomsCount.toLocaleString(locale) : '—')}
                            </strong>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
                <RulesView cycle={previewCycle} />
                {effectiveModes.map(m => (
                  <RewardsView key={m} cycle={previewCycle} mode={m} catalog={liveRewardCatalog} />
                ))}
                {(isVoiceRoomsDraft || isBroadcasterDraft || isCreatorDraft) && draft.state !== 'draft' && (
                  <CompetitionLeaderboard
                    cycle={draft}
                    mode={isCreatorDraft ? 'creator' : isBroadcasterDraft ? 'broadcaster' : 'room'}
                  />
                )}
              </div>
            ) : (
              <form onSubmit={e => { e.preventDefault(); save(); }}>
                <fieldset disabled={!editable || saving || operationBusy} className="champ-form-body">
                  <section className="champ-form-section">
                    <h2>{t('s3.competitions.admin.detailsScheduleTitle', langOpts)}</h2>
                    <div className="champ-form-grid">
                      <label>
                        {t('s3.competitions.admin.competitionTitleLabel', langOpts)}
                        <input name="title" maxLength={160} value={draft.title} onChange={e => patch({ title: e.target.value })} />
                      </label>
                      <label>
                        {t('s3.competitions.admin.competitionTypeLabel', langOpts)}
                        <select value={draft.competition_type || seriesCode} disabled>
                          <option value="weekly_gift">{t('s3.competitions.admin.weeklyTitle', langOpts)}</option>
                          <option value="weekly_all_gifts">{t('s3.competitions.grand.adminTitle', langOpts)}</option>
                          <option value="daily_voice_rooms">{t('s3.competitions.voiceRooms.adminTitle', langOpts)}</option>
                          {BROADCASTER_TYPES.map(type => {
                            const h = broadcasterHorizon({ competition_type: type });
                            const meta = BROADCASTER_HORIZON_META[h];
                            return (
                              <option key={type} value={type}>
                                {t(meta.titleKey, langOpts)}
                              </option>
                            );
                          })}
                          {CREATOR_TYPES.map(type => {
                            const h = creatorHorizon({ competition_type: type });
                            const meta = CREATOR_HORIZON_META[h];
                            return (
                              <option key={type} value={type}>
                                {t(meta.titleKey, langOpts)}
                              </option>
                            );
                          })}
                        </select>
                      </label>
                      {draft.is_trial ? (
                        <div className="champ-wide champ-weekly-schedule">
                          <strong>{t('s3.competitions.admin.trialImmediateStart', langOpts)}</strong>
                          <p>{periodText(draft, ar)}</p>
                        </div>
                      ) : workspace.weekly_settings ? (
                        <div className="champ-wide champ-weekly-schedule">
                          <strong>
                            {isCreatorDraft || isBroadcasterDraft
                              ? t(horizonMeta.cadenceKey, langOpts)
                              : isVoiceRoomsDraft
                                ? t('s3.competitions.voiceRooms.everyDayOslo', langOpts)
                                : t('s3.competitions.admin.everyMondayOslo', langOpts)}
                          </strong>
                          <p>{periodText(draft, ar)}</p>
                          <small>
                            {isCreatorDraft
                              ? t('s3.competitions.creators.adminSubtitle', langOpts)
                              : isBroadcasterDraft
                                ? t('s3.competitions.broadcasters.adminSubtitle', langOpts)
                                : isVoiceRoomsDraft
                                  ? t('s3.competitions.voiceRooms.dailyCountdownNote', langOpts)
                                  : t('s3.competitions.admin.weeklyCountdownNote', langOpts)}
                          </small>
                        </div>
                      ) : (
                        <>
                          <label>
                            Starts at (UTC)
                            <input
                              type="datetime-local"
                              value={draft.starts_at?.slice(0, 16) || ''}
                              onChange={e => patch({ starts_at: e.target.value ? e.target.value + ':00.000Z' : '' })}
                            />
                          </label>
                          <label>
                            Ends at (UTC)
                            <input
                              type="datetime-local"
                              value={draft.ends_at?.slice(0, 16) || ''}
                              onChange={e => patch({ ends_at: e.target.value ? e.target.value + ':00.000Z' : '' })}
                            />
                          </label>
                          <label>
                            Display timezone
                            <input value={draft.timezone} onChange={e => patch({ timezone: e.target.value })} />
                          </label>
                        </>
                      )}
                      <label>
                        {t('s3.competitions.admin.leaderboardLimitLabel', langOpts)}
                        <input
                          type="number"
                          min="50"
                          max="200"
                          value={draft.leaderboard_display_limit}
                          onChange={e => patch({ leaderboard_display_limit: Number(e.target.value) })}
                        />
                      </label>
                      <label className="champ-wide">
                        {t('s3.competitions.admin.eligibilityNotesLabel', langOpts)}
                        <textarea rows={3} value={draft.eligibility_text || ''} onChange={e => patch({ eligibility_text: e.target.value })} />
                      </label>
                    </div>
                  </section>

                  <section className="champ-form-section">
                    <h2>{t('s3.competitions.admin.bannerArtworkTitle', langOpts)}</h2>
                    <p className="champ-muted">{t('s3.competitions.admin.bannerArtworkHint', langOpts)}</p>
                    <div className="champ-form-grid">
                      <label>
                        {t('s3.competitions.admin.bannerImageUrlLabel', langOpts)}
                        <input
                          type="text"
                          value={draft.banner?.image_url || ''}
                          placeholder="/approved-artwork.webp"
                          onChange={e => patch({ banner: { ...draft.banner, image_url: e.target.value } })}
                        />
                      </label>
                      <label>
                        {t('s3.competitions.admin.bannerDescriptionLabel', langOpts)}
                        <input
                          value={draft.banner?.alt || ''}
                          onChange={e => patch({ banner: { ...draft.banner, alt: e.target.value } })}
                        />
                      </label>
                    </div>
                    {safeArtwork(draft.banner?.image_url) && (
                      <img className="champ-banner-preview" src={draft.banner.image_url} alt={draft.banner.alt || ''} />
                    )}
                  </section>

                  {isCreatorDraft ? (
                    <CreatorRulesSection
                      creatorRules={creatorRules}
                      onPatchRules={patchCreatorRules}
                      disabled={!editable || saving || operationBusy}
                      locale={locale}
                      langOpts={langOpts}
                    />
                  ) : isBroadcasterDraft ? (
                    <BroadcasterRulesSection
                      broadcastRules={broadcastRules}
                      onPatchRules={patchBroadcastRules}
                      disabled={!editable || saving || operationBusy}
                      locale={locale}
                      langOpts={langOpts}
                    />
                  ) : isVoiceRoomsDraft ? (
                    <section className="champ-form-section">
                      <div className="champ-voice-info-box">
                        <Mic size={20} aria-hidden="true" />
                        <div>
                          <strong>{t('s3.competitions.voiceRooms.rulesScopeTitle', langOpts)}</strong>
                          <p>{t('s3.competitions.voiceRooms.rulesScopeBody', langOpts)}</p>
                        </div>
                      </div>
                      <div className="champ-voice-rules-card">
                        <h3>{t('s3.competitions.voiceRooms.rulesSettingsTitle', langOpts)}</h3>
                        <div className="champ-form-grid">
                          <label>
                            {t('s3.competitions.voiceRooms.minSpeakersLabel', langOpts)}
                            <input
                              type="number"
                              min="1"
                              max="50"
                              step="1"
                              aria-label={t('s3.competitions.voiceRooms.minSpeakersLabel', langOpts)}
                              value={roomRules.min_qualified_speakers === '' ? '' : roomRules.min_qualified_speakers}
                              onChange={e => {
                                const raw = e.target.value;
                                patchRoomRules({ min_qualified_speakers: raw === '' ? '' : Number(raw) });
                              }}
                            />
                          </label>
                          <label>
                            {t('s3.competitions.voiceRooms.minMinutesLabel', langOpts)}
                            <input
                              type="number"
                              min="1"
                              max="120"
                              step="1"
                              aria-label={t('s3.competitions.voiceRooms.minMinutesLabel', langOpts)}
                              value={roomRules.min_unmuted_seconds === '' ? '' : Math.round(Number(roomRules.min_unmuted_seconds) / 60)}
                              onChange={e => {
                                const raw = e.target.value;
                                patchRoomRules({ min_unmuted_seconds: raw === '' ? '' : Math.round(Number(raw) * 60) });
                              }}
                            />
                            <small className="champ-muted">{t('s3.competitions.voiceRooms.minMinutesHint', langOpts)}</small>
                          </label>
                        </div>
                      </div>
                    </section>
                  ) : isGrandGifts ? (
                    <section className="champ-form-section">
                      <div className="champ-grand-info-box">
                        <Trophy size={20} aria-hidden="true" />
                        <div>
                          <strong>{t('s3.competitions.grand.allPaidScopeTitle', langOpts)}</strong>
                          <p>{t('s3.competitions.grand.allPaidScopeBody', langOpts)}</p>
                        </div>
                      </div>
                    </section>
                  ) : (
                    <section className="champ-form-section">
                      <h2>{t('s3.competitions.admin.weeklyGiftPoolTitle', langOpts)}</h2>
                      <p className="champ-muted">{t('s3.competitions.admin.weeklyGiftPoolHint', langOpts)}</p>
                      <div className="champ-gift-pool">
                        {workspace.gift_catalog.map(g => {
                          const member = draft.gift_pool.find(p => p.gift_id === g.id);
                          return (
                            <label className="champ-pool-item" key={g.id}>
                              <input
                                type="checkbox"
                                checked={Boolean(member?.enabled)}
                                disabled={!g.is_active}
                                onChange={e =>
                                  patch({
                                    gift_pool: member
                                      ? draft.gift_pool.map(p => (p.gift_id === g.id ? { ...p, enabled: e.target.checked } : p))
                                      : [...draft.gift_pool, { gift_id: g.id, enabled: true, rotation_order: draft.gift_pool.length }],
                                  })
                                }
                              />
                              <AdminGiftIdentity gift={g} />
                            </label>
                          );
                        })}
                      </div>
                      <label>
                        {t('s3.competitions.admin.featuredGiftLabel', langOpts)}
                        <select
                          aria-label={t('s3.competitions.admin.featuredGiftLabel', langOpts)}
                          value={draft.featured_gift_id ?? ''}
                          onChange={e => patch({ featured_gift_id: Number(e.target.value), gift_override_id: Number(e.target.value) })}
                        >
                          <option value="">{t('s3.competitions.admin.selectGift', langOpts)}</option>
                          {workspace.gift_catalog
                            .filter(g => g.is_active)
                            .map(g => (
                              <option key={g.id} value={g.id}>
                                {giftOption(g, isAr)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <div className="champ-selected-gift">
                        <AdminGiftIdentity gift={workspace.gift_catalog.find(g => g.id === draft.featured_gift_id)} />
                      </div>
                      <label>
                        {t('s3.competitions.admin.overrideGiftLabel', langOpts)}
                        <select
                          aria-label={t('s3.competitions.admin.overrideGiftLabel', langOpts)}
                          value={draft.gift_override_id ?? ''}
                          onChange={e => {
                            const id = e.target.value ? Number(e.target.value) : null;
                            patch({ gift_override_id: id, ...(id ? { featured_gift_id: id } : {}) });
                          }}
                        >
                          <option value="">{t('s3.competitions.admin.noOverrideOption', langOpts)}</option>
                          {workspace.gift_catalog
                            .filter(g => g.is_active && draft.gift_pool.some(p => p.gift_id === g.id && p.enabled))
                            .map(g => (
                              <option key={g.id} value={g.id}>
                                {giftOption(g, isAr)}
                              </option>
                            ))}
                        </select>
                      </label>
                    </section>
                  )}
                </fieldset>

                <fieldset disabled={!rewardsEditable || saving || operationBusy} className="champ-form-body">
                  <section className="champ-form-section">
                    <h2>{t('s3.competitions.admin.winnerPositionsTitle', langOpts)}</h2>
                    <div className="champ-mode-buttons">
                      {effectiveModes.map(m => (
                        <button
                          type="button"
                          key={m}
                          className={'champ-button ' + (activeMode === m ? '' : 'champ-button--quiet')}
                          aria-pressed={activeMode === m}
                          onClick={() => setMode(m)}
                        >
                          {m === 'creator'
                            ? t('s3.competitions.creators.rewardsTab', langOpts)
                            : m === 'broadcaster'
                              ? t('s3.competitions.broadcasters.rewardsTab', langOpts)
                              : m === 'room'
                                ? t('s3.competitions.voiceRooms.roomRewardsTab', langOpts)
                                : m === 'sender'
                                  ? t('s3.competitions.rewards.senderRewards', langOpts)
                                  : t('s3.competitions.rewards.receiverRewards', langOpts)}
                        </button>
                      ))}
                    </div>
                    <p className="champ-muted">
                      {t('s3.competitions.admin.tiersSummaryLine', {
                        count: winnerCount(draft.reward_tiers, activeMode),
                        limit: draft.leaderboard_display_limit,
                        ...langOpts,
                      })}{' '}
                      {activeMode === 'receiver' && t('s3.competitions.admin.receiverCoinsNotRequired', langOpts)}
                    </p>
                    {isCreatorDraft ? (
                      <CreatorRewardsSection
                        tiers={draft.reward_tiers}
                        horizon={activeHorizon}
                        onChangeTiers={nextTiers => patch({ reward_tiers: nextTiers })}
                        catalog={liveRewardCatalog}
                        disabled={!rewardsEditable || saving || operationBusy}
                        resetKey={`${draft.id ?? 'new'}:${draft.revision}`}
                        addButtonLabel={t('s3.competitions.admin.addWinnerTierBtn', langOpts)}
                        langOpts={langOpts}
                      />
                    ) : isBroadcasterDraft ? (
                      <BroadcasterRewardsSection
                        tiers={draft.reward_tiers}
                        horizon={activeHorizon}
                        onChangeTiers={nextTiers => patch({ reward_tiers: nextTiers })}
                        catalog={liveRewardCatalog}
                        disabled={!rewardsEditable || saving || operationBusy}
                        resetKey={`${draft.id ?? 'new'}:${draft.revision}`}
                        addButtonLabel={t('s3.competitions.admin.addWinnerTierBtn', langOpts)}
                        langOpts={langOpts}
                      />
                    ) : (
                      <>
                        {draft.reward_tiers
                          .filter(tItem => tItem.mode === activeMode)
                          .map((tItem, i) => (
                            <TierEditor
                              key={tItem.id}
                              tier={tItem}
                              index={i}
                              kind={rewardKinds[tItem.id] || (isGrandGifts ? 'vehicle' : 'coins')}
                              onKindChange={kind => setRewardKinds(old => ({ ...old, [tItem.id]: kind }))}
                              disabled={!rewardsEditable || saving || operationBusy}
                              catalog={liveRewardCatalog}
                              onChange={next => patch({ reward_tiers: draft.reward_tiers.map(x => (x.id === tItem.id ? next : x)) })}
                              onRemove={() => patch({ reward_tiers: draft.reward_tiers.filter(x => x.id !== tItem.id) })}
                            />
                          ))}
                        <button
                          type="button"
                          className="champ-button champ-button--quiet"
                          onClick={() => {
                            const end = Math.max(0, ...draft.reward_tiers.filter(tItem => tItem.mode === activeMode).map(tItem => tItem.rank_to));
                            patch({
                              reward_tiers: [...draft.reward_tiers, { id: crypto.randomUUID(), mode: activeMode, rank_from: end + 1, rank_to: end + 1, rewards: [] }],
                            });
                          }}
                        >
                          <Plus size={16} />
                          {t('s3.competitions.admin.addWinnerTierBtn', langOpts)}
                        </button>
                      </>
                    )}
                    <p className="champ-vip-contract">
                      <Trophy size={17} />
                      {t(
                        isHonorTrackDraft
                          ? 's3.competitions.admin.honorContractNote'
                          : 's3.competitions.admin.vipContractNote',
                        langOpts
                      )}
                    </p>
                    {draft.state !== 'draft' && rewardsEditable && adapter.updateCycleRewards && (
                      <div className="champ-default-actions">
                        <button
                          type="button"
                          className="champ-button"
                          disabled={saving || operationBusy || !rewardsDirty}
                          onClick={() => saveRewards(false)}
                        >
                          <Save size={17} />
                          {saving ? t('s3.competitions.admin.saving', langOpts) : t('s3.competitions.admin.saveCycleRewardsBtn', langOpts)}
                        </button>
                        <button
                          type="button"
                          className="champ-button champ-button--quiet"
                          disabled={saving || operationBusy || !rewardsDirty}
                          onClick={() => saveRewards(true)}
                        >
                          <Sparkles size={16} />
                          {t('s3.competitions.admin.saveAndApplyAllRewardsBtn', langOpts)}
                        </button>
                      </div>
                    )}
                  </section>
                </fieldset>
                <div className="champ-editor-actions">
                  <span>{t('s3.competitions.admin.draftDoesNotPublishNote', langOpts)}</span>
                  <button className="champ-button" type="submit" disabled={!editable || saving || operationBusy || !dirty}>
                    <Save size={17} />
                    {saving ? t('s3.competitions.admin.saving', langOpts) : t('s3.competitions.admin.saveDraftBtn', langOpts)}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}
      </div>
    </>
  );
}
