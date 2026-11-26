import i18n from '@/i18n';
import { nextCycleDateForType, windowForCompetitionType } from './weekly-calendar.js';
export const MODES = ['sender', 'receiver'];
export const ALL_MODES = ['sender', 'receiver', 'room', 'broadcaster', 'creator'];
export const BROADCASTER_TYPES = ['broadcaster_daily', 'broadcaster_weekly', 'broadcaster_monthly', 'broadcaster_yearly'];
export const BROADCASTER_HORIZONS = ['daily', 'weekly', 'monthly', 'yearly'];
export const CREATOR_TYPES = ['video_creator_daily', 'video_creator_weekly', 'video_creator_monthly', 'video_creator_yearly'];
export const CREATOR_HORIZONS = ['daily', 'weekly', 'monthly', 'yearly'];
export const COMPETITION_TYPES = ['weekly_gift', 'weekly_all_gifts', 'daily_voice_rooms', ...BROADCASTER_TYPES, ...CREATOR_TYPES];
export const REWARD_KINDS = ['coins', 'vip', 'vehicle', 'accessory', 'profile_frame', 'title_badge', 'honor_stars'];
export const CLOSED_STATES = ['settled', 'archived', 'cancelled'];
export const CAREER_HONOR_TIERS = [
  { tier: 1, minStars: 1, titleKey: 's3.competitions.broadcasters.tier1Title', perkKey: 's3.competitions.broadcasters.tier1Perk', tone: 'bronze' },
  { tier: 2, minStars: 5, titleKey: 's3.competitions.broadcasters.tier2Title', perkKey: 's3.competitions.broadcasters.tier2Perk', tone: 'silver' },
  { tier: 3, minStars: 15, titleKey: 's3.competitions.broadcasters.tier3Title', perkKey: 's3.competitions.broadcasters.tier3Perk', tone: 'emerald' },
  { tier: 4, minStars: 40, titleKey: 's3.competitions.broadcasters.tier4Title', perkKey: 's3.competitions.broadcasters.tier4Perk', tone: 'sapphire' },
  { tier: 5, minStars: 100, titleKey: 's3.competitions.broadcasters.tier5Title', perkKey: 's3.competitions.broadcasters.tier5Perk', tone: 'gold' },
  { tier: 6, minStars: 250, titleKey: 's3.competitions.broadcasters.tier6Title', perkKey: 's3.competitions.broadcasters.tier6Perk', tone: 'legend' },
];
export const CREATOR_HONOR_TIERS = [
  { tier: 1, minStars: 1, titleKey: 's3.competitions.creators.tier1Title', perkKey: 's3.competitions.creators.tier1Perk', tone: 'bronze' },
  { tier: 2, minStars: 5, titleKey: 's3.competitions.creators.tier2Title', perkKey: 's3.competitions.creators.tier2Perk', tone: 'silver' },
  { tier: 3, minStars: 15, titleKey: 's3.competitions.creators.tier3Title', perkKey: 's3.competitions.creators.tier3Perk', tone: 'emerald' },
  { tier: 4, minStars: 40, titleKey: 's3.competitions.creators.tier4Title', perkKey: 's3.competitions.creators.tier4Perk', tone: 'sapphire' },
  { tier: 5, minStars: 100, titleKey: 's3.competitions.creators.tier5Title', perkKey: 's3.competitions.creators.tier5Perk', tone: 'gold' },
  { tier: 6, minStars: 250, titleKey: 's3.competitions.creators.tier6Title', perkKey: 's3.competitions.creators.tier6Perk', tone: 'legend' },
];
export function honorTierMeta(tier, track = 'broadcaster') {
  const table = track === 'video_creator' ? CREATOR_HONOR_TIERS : CAREER_HONOR_TIERS;
  return table.find(t => t.tier === Number(tier)) || null;
}
export function creatorHonorTierMeta(tier) {
  return CREATOR_HONOR_TIERS.find(t => t.tier === Number(tier)) || null;
}
export function isCoinScored(cycle) {
  return cycle?.scoring_unit === 'coins' || cycle?.competition_type === 'weekly_all_gifts';
}
export function isVoiceRooms(cycle) {
  return cycle?.competition_type === 'daily_voice_rooms';
}
export function isBroadcaster(cycle) {
  return BROADCASTER_TYPES.includes(cycle?.competition_type);
}
export function isVideoCreator(cycle) {
  return CREATOR_TYPES.includes(cycle?.competition_type);
}
export function getSeriesHorizonKind(seriesCode) {
  const raw = typeof seriesCode === 'string' ? seriesCode : (seriesCode?.competition_type || '');
  const code = String(raw || '').trim().toLowerCase();
  if (
    code === 'daily_voice_rooms' ||
    code === 'voice-rooms' ||
    code === 'broadcasters' ||
    code === 'creators' ||
    code === 'video-creators' ||
    code.endsWith('_daily') ||
    code.endsWith('-daily')
  ) {
    return 'daily';
  }
  if (code.endsWith('_monthly') || code.endsWith('-monthly')) {
    return 'monthly';
  }
  if (code.endsWith('_yearly') || code.endsWith('-yearly')) {
    return 'yearly';
  }
  return 'weekly';
}
export function isHonorOnlySeries(seriesCode) {
  if (!seriesCode) return false;
  if (typeof seriesCode === 'object') {
    return isBroadcaster(seriesCode) || isVideoCreator(seriesCode);
  }
  const code = String(seriesCode).trim().toLowerCase();
  if (isBroadcaster({ competition_type: code }) || isVideoCreator({ competition_type: code })) {
    return true;
  }
  return (
    code === 'broadcasters' ||
    code === 'creators' ||
    code === 'video-creators' ||
    code.startsWith('broadcaster-') ||
    code.startsWith('creator-') ||
    code.startsWith('video-creator-')
  );
}
export function broadcasterHorizon(cycle) {
  if (BROADCASTER_HORIZONS.includes(cycle?.horizon)) return cycle.horizon;
  const type = cycle?.competition_type;
  if (type === 'broadcaster_daily') return 'daily';
  if (type === 'broadcaster_weekly') return 'weekly';
  if (type === 'broadcaster_monthly') return 'monthly';
  if (type === 'broadcaster_yearly') return 'yearly';
  return null;
}
export function creatorHorizon(cycle) {
  if (CREATOR_HORIZONS.includes(cycle?.horizon)) return cycle.horizon;
  const type = cycle?.competition_type;
  if (type === 'video_creator_daily') return 'daily';
  if (type === 'video_creator_weekly') return 'weekly';
  if (type === 'video_creator_monthly') return 'monthly';
  if (type === 'video_creator_yearly') return 'yearly';
  return null;
}
export function isPointScored(cycle) {
  return cycle?.scoring_unit === 'points' || isVoiceRooms(cycle) || isBroadcaster(cycle) || isVideoCreator(cycle);
}

export const GIFT_ACCEPTANCE_V1 = 'gift_acceptance_v1';
export function scoringContract(cycle) {
  return cycle.contract_version == null ? 'settled_at' : cycle.contract_version === GIFT_ACCEPTANCE_V1 ? GIFT_ACCEPTANCE_V1 : 'unknown';
}
// Presentation integrity only; authorization and finalization belong to the server.
export function validateLeaderboardResponse(cycle, result, mode) {
  if (!result.available) return result;
  if (result.mode !== mode) throw new Error('Leaderboard mode does not match the requested view.');
  const contract = scoringContract(cycle);
  if (contract === 'unknown' || (cycle.contract_version ?? null) !== (result.contract_version ?? null))
    throw new Error('Leaderboard scoring contract does not match this competition.');
  if (contract === GIFT_ACCEPTANCE_V1) {
    if (result.state !== cycle.state || typeof result.final !== 'boolean' || typeof result.rewards_granted !== 'boolean')
      throw new Error('Leaderboard state is not supported by the acceptance contract.');
    if (result.rewards_granted && (!['settled','archived'].includes(cycle.state) || cycle.cancellation_reason ||
      !result.final || !Number.isFinite(Date.parse(result.rewards_completed_at))))
      throw new Error('Leaderboard reward completion evidence is inconsistent.');
    if (result.final ? !Number.isFinite(Date.parse(result.closed_at)) : result.closed_at !== null)
      throw new Error('Leaderboard closure evidence is inconsistent.');
  }
  return result;
}
// Exact integer text from PostgreSQL; do not round bigint counts through Number.
export function quantityText(value, ar = false) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw Error('Unsafe Gift quantity.');
  if (!/^(0|[1-9][0-9]*)$/.test(String(value))) throw Error('Invalid Gift quantity.');
  const locale = ar === true ? 'ar' : (i18n.resolvedLanguage || i18n.language || 'en');
  return BigInt(value).toLocaleString(locale);
}
export function leaderboardCycle(cycle, result) {
  if (!result?.competition) return cycle; // Existing closed/unavailable adapters.
  const snapshot = result.competition;
  if (snapshot.id !== cycle.id || snapshot.contract_version !== cycle.contract_version)
    throw Error('Leaderboard competition does not match the requested view.');
  return snapshot;
}
export function rankingPresentation(cycle, result) {
  const cancelled = cycle.state === 'cancelled' || Boolean(cycle.cancellation_reason);
  const matching = scoringContract(cycle) !== 'unknown' && (cycle.contract_version ?? null) === (result?.contract_version ?? null);
  const accepted = scoringContract(cycle) === GIFT_ACCEPTANCE_V1;
  const eligible = (accepted ? ['settlement_pending', 'settled', 'archived'] : ['settled', 'archived']).includes(cycle.state);
  const closure = !accepted || (result?.state === cycle.state && Number.isFinite(Date.parse(result?.closed_at)));
  const final = !cancelled && matching && eligible && closure && result?.final === true;
  // Only an explicit completion assertion from the read authority can confirm rewards.
  const granted = final && accepted && ['settled','archived'].includes(cycle.state) &&
    result.rewards_granted === true && Number.isFinite(Date.parse(result.rewards_completed_at));
  return { final, rewards: granted ? 'granted' : final && accepted && result.rewards_granted === false ? 'pending' : 'unconfirmed' };
}
export const competitionPath = id => '/championships/' + encodeURIComponent(id);
export const clone = value => structuredClone(value);
export function safeArtwork(value) {
  if (typeof value !== 'string' || /[\\\s]/.test(value)) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? value : null; } catch { return null; }
}
export function tierForRank(tiers, mode, rank) {
  return (tiers || []).find(t => t.mode === mode && rank >= t.rank_from && rank <= t.rank_to) || null;
}
export function winnerCount(tiers, mode) {
  return (tiers || []).filter(t => t.mode === mode).reduce((total, t) => total + t.rank_to - t.rank_from + 1, 0);
}
export function groupCompetitions(cycles) {
  return {
    active: cycles.filter(c => c.state === 'active'),
    upcoming: cycles.filter(c => c.state === 'scheduled'),
    finished: cycles.filter(c => ['settlement_pending', 'settled', 'archived', 'cancelled'].includes(c.state)),
  };
}
export function countdown(cycle, serverNow) {
  if (cycle.cancellation_reason) return { kind: 'cancelled', seconds: 0 };
  if (cycle.state === 'draft') return { kind: 'draft', seconds: 0 };
  if (['cancelled', 'settled', 'archived', 'settlement_pending'].includes(cycle.state)) return { kind: cycle.state, seconds: 0 };
  if (!Number.isFinite(serverNow)) return { kind: 'syncing', seconds: 0 };
  const start = Date.parse(cycle.starts_at), end = Date.parse(cycle.ends_at);
  if (serverNow >= end) return { kind: 'refresh', seconds: 0 };
  if (serverNow < start) return { kind: 'starts', seconds: Math.ceil((start - serverNow) / 1000) };
  return { kind: cycle.state === 'active' ? 'ends' : 'refresh', seconds: cycle.state === 'active' ? Math.ceil((end - serverNow) / 1000) : 0 };
}
const STATUS_KEYS = {
  draft: 's3.competitions.status.draft',
  scheduled: 's3.competitions.status.scheduled',
  active: 's3.competitions.status.active',
  settlement_pending: 's3.competitions.status.settlementPending',
  settled: 's3.competitions.status.settled',
  archived: 's3.competitions.status.archived',
  cancelled: 's3.competitions.status.cancelled',
};
const REWARD_KIND_KEYS = {
  coins: 's3.competitions.rewardKinds.coins',
  vip: 's3.competitions.rewardKinds.vip',
  vehicle: 's3.competitions.rewardKinds.vehicle',
  accessory: 's3.competitions.rewardKinds.accessory',
  profile_frame: 's3.competitions.rewardKinds.profileFrame',
  title_badge: 's3.competitions.rewardKinds.titleBadge',
  honor_stars: 's3.competitions.rewardKinds.honorStars',
};
export function durationText(seconds, arabic = false) {
  const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  const time = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  return i18n.t('s3.competitions.time.duration', { days: d, time, ...(arabic === true ? { lng: 'ar' } : {}) });
}
export function periodText(cycle, arabic = false) {
  const opts = arabic === true ? { lng: 'ar' } : undefined;
  try {
    const locale = arabic === true ? 'ar' : (i18n.resolvedLanguage || i18n.language || 'en');
    const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: cycle.timezone });
    return i18n.t('s3.competitions.time.periodRange', {
      start: format.format(new Date(cycle.starts_at)),
      end: format.format(new Date(cycle.ends_at)),
      timezone: cycle.timezone,
      ...opts,
    });
  } catch {
    return i18n.t('s3.competitions.time.scheduleNotSet', opts);
  }
}
export function statusText(state, ar = false) {
  const key = STATUS_KEYS[state] || 's3.competitions.status.unavailable';
  return i18n.t(key, ar === true ? { lng: 'ar' } : undefined);
}
export function visibleLeaderboard(result, cycle) {
  const limit = Math.min(200, Math.max(50, cycle.leaderboard_display_limit));
  return { ...result, rows: (result?.rows || []).filter(r => r.rank > 0 && r.rank <= limit).sort((a, b) => a.rank - b.rank) };
}
const BROADCASTER_DEFAULTS = {
  broadcaster_daily: {
    horizon: 'daily',
    stars: [3, 2, 1],
    titleKey: 's3.competitions.broadcasters.dailyTitle',
    rules: {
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
  },
  broadcaster_weekly: {
    horizon: 'weekly',
    stars: [15, 10, 8],
    titleKey: 's3.competitions.broadcasters.weeklyTitle',
    rules: {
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
  },
  broadcaster_monthly: {
    horizon: 'monthly',
    stars: [45, 35, 25],
    titleKey: 's3.competitions.broadcasters.monthlyTitle',
    rules: {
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
  },
  broadcaster_yearly: {
    horizon: 'yearly',
    stars: [250, 175, 150],
    titleKey: 's3.competitions.broadcasters.yearlyTitle',
    rules: {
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
  },
};

const CREATOR_DEFAULTS = {
  video_creator_daily: {
    horizon: 'daily',
    stars: [3, 2, 1],
    titleKey: 's3.competitions.creators.dailyTitle',
    rules: {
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
  },
  video_creator_weekly: {
    horizon: 'weekly',
    stars: [15, 10, 8],
    titleKey: 's3.competitions.creators.weeklyTitle',
    rules: {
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
  },
  video_creator_monthly: {
    horizon: 'monthly',
    stars: [45, 35, 25],
    titleKey: 's3.competitions.creators.monthlyTitle',
    rules: {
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
  },
  video_creator_yearly: {
    horizon: 'yearly',
    stars: [250, 175, 150],
    titleKey: 's3.competitions.creators.yearlyTitle',
    rules: {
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
  },
};

export function newDraft(serverTime, catalog = [], ar = false, competitionType = 'weekly_gift') {
  const isVoiceRoomSeries = competitionType === 'daily_voice_rooms';
  const isAllGifts = competitionType === 'weekly_all_gifts';
  const bSpec = BROADCASTER_DEFAULTS[competitionType] || null;
  const cSpec = CREATOR_DEFAULTS[competitionType] || null;
  const effectiveType = COMPETITION_TYPES.includes(competitionType) ? competitionType : 'weekly_gift';
  const calendar = windowForCompetitionType(effectiveType, nextCycleDateForType(effectiveType, serverTime));
  const opts = ar === true ? { lng: 'ar' } : undefined;
  const defaultTitle = cSpec
    ? i18n.t(cSpec.titleKey, opts)
    : bSpec
    ? i18n.t(bSpec.titleKey, opts)
    : isVoiceRoomSeries
      ? i18n.t('s3.competitions.common.dailyVoiceRoomsChampionship', opts)
      : isAllGifts
        ? i18n.t('s3.competitions.common.grandAllGiftsChampionship', opts)
        : i18n.t('s3.competitions.common.weeklyGiftChampionship', opts);
  const noFeaturedGift = isAllGifts || isVoiceRoomSeries || Boolean(bSpec) || Boolean(cSpec);
  return {
    id: null, revision: 0, state: 'draft',
    title: defaultTitle,
    competition_type: effectiveType,
    scoring_unit: (isVoiceRoomSeries || bSpec || cSpec) ? 'points' : isAllGifts ? 'coins' : 'gifts',
    ...calendar,
    featured_gift_id: noFeaturedGift ? null : (catalog.find(g => g.is_active)?.id ?? null),
    gift_override_id: null,
    gift_pool: noFeaturedGift ? [] : catalog.filter(g => g.is_active).map((g, i) => ({ gift_id: g.id, enabled: true, rotation_order: i })),
    banner: { image_url: '', alt: '' }, eligibility_text: '', leaderboard_display_limit: 50,
    ...(cSpec
      ? {
          horizon: cSpec.horizon,
          creator_rules: { ...cSpec.rules },
          reward_tiers: cSpec.stars.map((stars, idx) => ({
            id: `new-creator-${idx}`,
            mode: 'creator',
            rank_from: idx + 1,
            rank_to: idx + 1,
            rewards: [{ kind: 'honor_stars', stars, horizon: cSpec.horizon, track: 'video_creator' }],
          })),
        }
      : bSpec
      ? {
          horizon: bSpec.horizon,
          broadcast_rules: { ...bSpec.rules },
          reward_tiers: bSpec.stars.map((stars, idx) => ({
            id: `new-broadcaster-${idx}`,
            mode: 'broadcaster',
            rank_from: idx + 1,
            rank_to: idx + 1,
            rewards: [{ kind: 'honor_stars', stars, horizon: bSpec.horizon, track: 'broadcaster' }],
          })),
        }
      : isVoiceRoomSeries
      ? {
          room_rules: {
            min_qualified_speakers: 6,
            min_unmuted_seconds: 600,
            visitor_points: 15,
            visitor_cap: 40,
            speaker_points: 25,
            speaker_cap: 20,
            chatter_points: 5,
            chatter_cap: 60,
          },
          reward_tiers: [
            { id: 'new-room-0', mode: 'room', rank_from: 1, rank_to: 1, rewards: [{ kind: 'coins', amount: 15000 }] },
            { id: 'new-room-1', mode: 'room', rank_from: 2, rank_to: 2, rewards: [{ kind: 'coins', amount: 10000 }] },
            { id: 'new-room-2', mode: 'room', rank_from: 3, rank_to: 3, rewards: [{ kind: 'coins', amount: 5000 }] },
          ],
        }
      : {
          reward_tiers: isAllGifts
            ? MODES.flatMap(mode => [[1, 1], [2, 2], [3, 3]].map(([from, to], i) => ({ id: `new-${mode}-${i}`, mode, rank_from: from, rank_to: to, rewards: [] })))
            : [[1, 1], [2, 2], [3, 3], [4, 10]].map(([from, to], i) => ({ id: 'new-sender-' + i, mode: 'sender', rank_from: from, rank_to: to, rewards: [] })),
        }),
  };
}
// UI validation only. A future trusted server adapter must independently validate every command.
export function validateDraft(draft, catalog, ar = false) {
  const opts = ar === true ? { lng: 'ar' } : undefined;
  const tr = key => i18n.t(key, opts);
  const errors = [];
  if (!draft.title?.trim() || draft.title.trim().length > 160) errors.push(tr('s3.competitions.validation.titleLength'));
  if (draft.state !== 'draft') errors.push(tr('s3.competitions.validation.draftOnly'));
  if (!COMPETITION_TYPES.includes(draft.competition_type)) errors.push(tr('s3.competitions.validation.weeklyGiftOnly'));
  if (!Number.isFinite(Date.parse(draft.starts_at)) || !Number.isFinite(Date.parse(draft.ends_at)) || Date.parse(draft.ends_at) <= Date.parse(draft.starts_at)) errors.push(tr('s3.competitions.validation.endAfterStart'));
  try { new Intl.DateTimeFormat('en', { timeZone: draft.timezone }).format(); } catch { errors.push(tr('s3.competitions.validation.validTimezone')); }
  if (!Number.isInteger(draft.leaderboard_display_limit) || draft.leaderboard_display_limit < 50 || draft.leaderboard_display_limit > 200) errors.push(tr('s3.competitions.validation.displayLimitRange'));
  if (draft.competition_type === 'weekly_gift') {
    const eligible = (draft.gift_pool || []).filter(p => p.enabled && catalog.some(g => g.id === p.gift_id && g.is_active)).map(p => p.gift_id);
    if (!eligible.length) errors.push(tr('s3.competitions.validation.selectActiveGift'));
    if (!eligible.includes(draft.featured_gift_id)) errors.push(tr('s3.competitions.validation.featuredGiftInPool'));
    if (draft.gift_override_id != null && !eligible.includes(draft.gift_override_id)) errors.push(tr('s3.competitions.validation.overrideInPool'));
  }
  if (draft.competition_type === 'daily_voice_rooms' && draft.room_rules) {
    const s = Number(draft.room_rules.min_qualified_speakers);
    const secs = Number(draft.room_rules.min_unmuted_seconds);
    if (!Number.isInteger(s) || s < 1 || s > 50) errors.push(tr('s3.competitions.voiceRooms.invalidMinSpeakers'));
    if (!Number.isInteger(secs) || secs < 60 || secs > 7200) errors.push(tr('s3.competitions.voiceRooms.invalidMinSeconds'));
  }
  if (BROADCASTER_TYPES.includes(draft.competition_type) && draft.broadcast_rules) {
    const mins = Number(draft.broadcast_rules.min_broadcast_minutes);
    const viewers = Number(draft.broadcast_rules.min_unique_viewers);
    const giftWeight = draft.broadcast_rules.gift_coin_weight_pct;
    const giftCap = draft.broadcast_rules.gift_points_cap_per_cycle;
    if (!Number.isInteger(mins) || mins < 1 || mins > 50000) errors.push(tr('s3.competitions.broadcasters.invalidMinMinutes'));
    if (!Number.isInteger(viewers) || viewers < 1 || viewers > 50000) errors.push(tr('s3.competitions.broadcasters.invalidMinViewers'));
    if (giftWeight != null && (!Number.isInteger(Number(giftWeight)) || Number(giftWeight) < 0 || Number(giftWeight) > 200)) errors.push(tr('s3.competitions.broadcasters.invalidGiftWeight'));
    if (giftCap != null && (!Number.isInteger(Number(giftCap)) || Number(giftCap) < 0 || Number(giftCap) > 1000000)) errors.push(tr('s3.competitions.broadcasters.invalidGiftCap'));
  }
  if (CREATOR_TYPES.includes(draft.competition_type) && draft.creator_rules) {
    const vids = Number(draft.creator_rules.min_videos_count);
    const engagers = Number(draft.creator_rules.min_unique_engagers);
    const giftWeight = draft.creator_rules.gift_coin_weight_pct;
    const giftCap = draft.creator_rules.gift_points_cap_per_cycle;
    if (!Number.isInteger(vids) || vids < 1 || vids > 5000) errors.push(tr('s3.competitions.creators.invalidMinVideos'));
    if (!Number.isInteger(engagers) || engagers < 1 || engagers > 100000) errors.push(tr('s3.competitions.creators.invalidMinEngagers'));
    if (giftWeight != null && (!Number.isInteger(Number(giftWeight)) || Number(giftWeight) < 0 || Number(giftWeight) > 200)) errors.push(tr('s3.competitions.broadcasters.invalidGiftWeight'));
    if (giftCap != null && (!Number.isInteger(Number(giftCap)) || Number(giftCap) < 0 || Number(giftCap) > 1000000)) errors.push(tr('s3.competitions.broadcasters.invalidGiftCap'));
  }
  if (draft.banner?.image_url && !safeArtwork(draft.banner.image_url)) errors.push(tr('s3.competitions.validation.validBannerUrl'));
  const allowedModes = draft.competition_type === 'daily_voice_rooms'
    ? ['room']
    : BROADCASTER_TYPES.includes(draft.competition_type)
      ? ['broadcaster']
      : CREATOR_TYPES.includes(draft.competition_type)
        ? ['creator']
        : MODES;
  for (const mode of allowedModes) {
    const tiers = (draft.reward_tiers || []).filter(t => t.mode === mode).sort((a, b) => a.rank_from - b.rank_from);
    tiers.forEach((tier, i) => {
      if (!Number.isInteger(tier.rank_from) || !Number.isInteger(tier.rank_to) || tier.rank_from < 1 || tier.rank_to < tier.rank_from || tier.rank_to > 10000) errors.push(tr('s3.competitions.validation.validWinnerPositions'));
      if (i && tier.rank_from <= tiers[i - 1].rank_to) errors.push(tr('s3.competitions.validation.tiersOverlap'));
      if (tier.rewards.length > 32) errors.push(tr('s3.competitions.validation.maxRewardsPerTier'));
      for (const reward of tier.rewards) {
        if (!REWARD_KINDS.includes(reward.kind)) errors.push(tr('s3.competitions.validation.unknownRewardType'));
        if (reward.kind === 'coins' && (!Number.isInteger(reward.amount) || reward.amount < 1 || reward.amount > 999999999)) errors.push(tr('s3.competitions.validation.positiveCoinAmount'));
        if (reward.kind === 'vip' && (!Number.isInteger(reward.tier) || reward.tier < 1 || reward.tier > 4 || !Number.isInteger(reward.days) || reward.days < 1 || reward.days > 999)) errors.push(tr('s3.competitions.validation.validVip'));
        if (reward.kind === 'honor_stars') {
          if (!Number.isInteger(reward.stars) || reward.stars < 1 || reward.stars > 500 || !BROADCASTER_HORIZONS.includes(reward.horizon) || !['broadcaster', 'video_creator'].includes(reward.track)) {
            errors.push(tr('s3.competitions.broadcasters.invalidHonorStars'));
          }
        } else if (!['coins', 'vip'].includes(reward.kind)) {
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reward.item_id || '') || !Number.isInteger(reward.revision) || reward.revision < 1 || reward.revision > 999999999) errors.push(tr('s3.competitions.validation.validCatalogItem'));
          if (reward.duration_days != null && (!Number.isInteger(reward.duration_days) || reward.duration_days < 1 || reward.duration_days > 9999)) errors.push(tr('s3.competitions.validation.validCosmeticDuration'));
        }
      }
    });
  }
  if ((draft.reward_tiers || []).some(t => !allowedModes.includes(t.mode))) errors.push(tr('s3.competitions.validation.unknownMode'));
  return [...new Set(errors)];
}
export function rewardName(reward, ar = false) {
  const key = REWARD_KIND_KEYS[reward?.kind] || 's3.competitions.rewardKinds.default';
  return i18n.t(key, ar === true ? { lng: 'ar' } : undefined);
}
export function rewardDetail(reward, ar = false) {
  const opts = ar === true ? { lng: 'ar' } : undefined;
  if (reward.kind === 'coins') {
    if (!reward.amount) return i18n.t('s3.competitions.rewards.amountNotSet', opts);
    const locale = ar === true ? 'ar' : (i18n.resolvedLanguage || i18n.language || 'en');
    return i18n.t('s3.competitions.rewards.coinsAmount', { amount: Number(reward.amount).toLocaleString(locale), ...opts });
  }
  if (reward.kind === 'vip') {
    return i18n.t('s3.competitions.rewards.vipDetail', { tier: reward.tier || '—', days: reward.days || '—', ...opts });
  }
  if (reward.kind === 'honor_stars') {
    const locale = ar === true ? 'ar' : (i18n.resolvedLanguage || i18n.language || 'en');
    return i18n.t('s3.competitions.rewards.honorStarsDetail', { stars: Number(reward.stars || 0).toLocaleString(locale), ...opts });
  }
  return reward?.duration_days
    ? i18n.t('s3.competitions.rewards.durationDays', { days: reward.duration_days, ...opts })
    : i18n.t('s3.competitions.rewards.permanentItem', opts);
}

export function rankGapInfo({ mode = 'sender', rows = [], myEntry = null, prizeCutoff = 10 } = {}) {
  const cutoff = Math.max(1, Number(prizeCutoff) || 10);
  const sorted = [...(rows || [])]
    .filter(r => Number.isFinite(Number(r?.rank)) && Number.isFinite(Number(r?.score)))
    .sort((a, b) => Number(a.rank) - Number(b.rank));

  const myRank = myEntry?.rank != null ? Number(myEntry.rank) : null;
  const myScore = myEntry?.score != null ? Number(myEntry.score) : 0;

  if (myRank === 1) {
    const second = sorted.find(r => Number(r.rank) === 2);
    const leadOverSecond = second ? Math.max(0, myScore - Number(second.score)) : myScore;
    return {
      mode,
      status: 'leader',
      myRank: 1,
      myScore,
      targetRank: 1,
      targetScore: myScore,
      delta: 0,
      leadOverSecond,
      prizeCutoff: cutoff,
      rowsCount: sorted.length,
    };
  }

  if (myRank && myRank > 1) {
    const nextAbove = sorted.find(r => Number(r.rank) === myRank - 1)
      || sorted.filter(r => Number(r.rank) < myRank).pop();
    const targetRank = nextAbove ? Number(nextAbove.rank) : myRank - 1;
    const targetScore = nextAbove ? Number(nextAbove.score) : myScore + 1;
    const delta = Math.max(1, targetScore - myScore + 1);
    return {
      mode,
      status: myRank <= 3 ? 'top3' : myRank <= cutoff ? 'top10' : 'ranked',
      myRank,
      myScore,
      targetRank,
      targetScore,
      delta,
      leadOverSecond: 0,
      prizeCutoff: cutoff,
      rowsCount: sorted.length,
    };
  }

  // User has not joined yet
  if (sorted.length < cutoff) {
    return {
      mode,
      status: 'unranked_open_top10',
      myRank: null,
      myScore: 0,
      targetRank: sorted.length + 1,
      targetScore: 1,
      delta: 1,
      leadOverSecond: 0,
      prizeCutoff: cutoff,
      rowsCount: sorted.length,
    };
  }

  const cutRow = sorted[cutoff - 1] || sorted[sorted.length - 1];
  const targetScore = Number(cutRow?.score || 0);
  return {
    mode,
    status: 'unranked_top10_cut',
    myRank: null,
    myScore: 0,
    targetRank: Number(cutRow?.rank || cutoff),
    targetScore,
    delta: Math.max(1, targetScore + 1),
    leadOverSecond: 0,
    prizeCutoff: cutoff,
    rowsCount: sorted.length,
  };
}

export function topPrizeHighlights(competition) {
  const tiers = Array.isArray(competition?.reward_tiers) ? competition.reward_tiers : [];
  const primaryTier = tiers.find(t => t.mode === 'sender' && Number(t.rank_from) === 1)
    || tiers.find(t => Number(t.rank_from) === 1)
    || tiers[0];

  let maxCoins = 0;
  let maxVipTier = 0;
  let maxVipDays = 0;
  let cosmeticsCount = 0;
  const seenItems = new Set();

  for (const tier of tiers) {
    for (const r of tier?.rewards || []) {
      if (r.kind === 'coins') {
        maxCoins = Math.max(maxCoins, Number(r.amount || 0));
      } else if (r.kind === 'vip') {
        if (Number(r.tier || 0) >= maxVipTier) {
          maxVipTier = Number(r.tier || 0);
          maxVipDays = Math.max(maxVipDays, Number(r.days || 0));
        }
      } else if (r.item_id) {
        seenItems.add(r.item_id);
      }
    }
  }
  cosmeticsCount = seenItems.size;

  const firstPlaceCoins = (primaryTier?.rewards || [])
    .filter(r => r.kind === 'coins')
    .reduce((acc, r) => acc + Number(r.amount || 0), 0);

  return {
    firstPlaceCoins: firstPlaceCoins || maxCoins,
    maxCoins,
    maxVipTier,
    maxVipDays,
    cosmeticsCount,
    tiersCount: tiers.length,
    firstPlaceRewards: primaryTier?.rewards || [],
  };
}

export function competitionVolumeStats(competition) {
  return {
    giftsCount: Number(competition?.accepted_gift_quantity || 0),
    coinVolume: Number(competition?.accepted_coin_volume || 0),
    participantsCount: Number(competition?.participants_count || 0),
  };
}
