import { createPublicCompetitionRPC } from './public-rpc-api';

export const SERIES_CODE_MAP = {
  'weekly-gift': 'weekly_gift',
  weekly_gift: 'weekly_gift',
  'grand-gifts': 'weekly_all_gifts',
  weekly_all_gifts: 'weekly_all_gifts',
  'voice-rooms': 'daily_voice_rooms',
  daily_voice_rooms: 'daily_voice_rooms',
  broadcasters: 'broadcaster_daily',
  'broadcaster-daily': 'broadcaster_daily',
  broadcaster_daily: 'broadcaster_daily',
  'broadcaster-weekly': 'broadcaster_weekly',
  broadcaster_weekly: 'broadcaster_weekly',
  'broadcaster-monthly': 'broadcaster_monthly',
  broadcaster_monthly: 'broadcaster_monthly',
  'broadcaster-yearly': 'broadcaster_yearly',
  broadcaster_yearly: 'broadcaster_yearly',
  creators: 'video_creator_daily',
  'video-creators': 'video_creator_daily',
  'creator-daily': 'video_creator_daily',
  'creator-weekly': 'video_creator_weekly',
  'creator-monthly': 'video_creator_monthly',
  'creator-yearly': 'video_creator_yearly',
  'video-creator-daily': 'video_creator_daily',
  video_creator_daily: 'video_creator_daily',
  'video-creator-weekly': 'video_creator_weekly',
  video_creator_weekly: 'video_creator_weekly',
  'video-creator-monthly': 'video_creator_monthly',
  video_creator_monthly: 'video_creator_monthly',
  'video-creator-yearly': 'video_creator_yearly',
  video_creator_yearly: 'video_creator_yearly',
};

const BROADCASTER_HORIZON_BY_SERIES = {
  broadcaster_daily: 'daily',
  broadcaster_weekly: 'weekly',
  broadcaster_monthly: 'monthly',
  broadcaster_yearly: 'yearly',
};

const BROADCASTER_SERIES_CODES = Object.keys(BROADCASTER_HORIZON_BY_SERIES);

export const CREATOR_HORIZON_BY_SERIES = {
  video_creator_daily: 'daily',
  video_creator_weekly: 'weekly',
  video_creator_monthly: 'monthly',
  video_creator_yearly: 'yearly',
};

export const CREATOR_SERIES_CODES = Object.keys(CREATOR_HORIZON_BY_SERIES);

const ROOM_RULE_NUMERIC_KEYS = [
  'min_qualified_speakers',
  'min_unmuted_seconds',
  'visitor_points',
  'visitor_cap',
  'speaker_points',
  'speaker_cap',
  'chatter_points',
  'chatter_cap',
];

const BROADCAST_RULE_NUMERIC_KEYS = [
  'min_broadcast_minutes',
  'min_unique_viewers',
  'min_viewer_seconds',
  'viewer_points',
  'viewer_cap_per_broadcast',
  'chatter_points',
  'chatter_cap_per_broadcast',
  'emoji_points',
  'emoji_cap_per_broadcast',
  'follower_points',
  'follower_cap_per_cycle',
  'pk_win_points',
  'pk_win_cap_per_cycle',
  'gift_coin_weight_pct',
  'gift_points_cap_per_cycle',
];

export const CREATOR_RULE_NUMERIC_KEYS = [
  'min_videos_count',
  'min_unique_engagers',
  'completed_view_points',
  'view_points',
  'like_points',
  'comment_points',
  'save_points',
  'share_points',
  'gift_coin_weight_pct',
  'gift_points_cap_per_cycle',
];

export function normalizeSeriesCode(seriesCode) {
  if (!seriesCode) return undefined;
  const raw = String(seriesCode).trim();
  return SERIES_CODE_MAP[raw] || raw;
}

export function allowedModesForSeries(seriesCode) {
  const normalized = normalizeSeriesCode(seriesCode);
  if (normalized === 'daily_voice_rooms') return ['room'];
  if (BROADCASTER_SERIES_CODES.includes(normalized)) return ['broadcaster'];
  if (CREATOR_SERIES_CODES.includes(normalized)) return ['creator'];
  if (normalized === 'weekly_gift' || normalized === 'weekly_all_gifts') {
    return ['sender', 'receiver'];
  }
  return ['sender', 'receiver', 'room', 'broadcaster', 'creator'];
}

function normalizeNumericRuleMap(rules, numericKeys) {
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) {
    return undefined;
  }
  const normalized = {};
  for (const [key, value] of Object.entries(rules)) {
    if (value === undefined) continue;
    if (numericKeys.includes(key) && value !== null && value !== '') {
      const parsed = Number(value);
      normalized[key] = Number.isFinite(parsed) ? Math.trunc(parsed) : value;
    } else {
      normalized[key] = value;
    }
  }
  return normalized;
}

export function normalizeRoomRules(roomRules) {
  return normalizeNumericRuleMap(roomRules, ROOM_RULE_NUMERIC_KEYS);
}

export function normalizeBroadcastRules(broadcastRules) {
  return normalizeNumericRuleMap(broadcastRules, BROADCAST_RULE_NUMERIC_KEYS);
}

export function normalizeCreatorRules(creatorRules) {
  return normalizeNumericRuleMap(creatorRules, CREATOR_RULE_NUMERIC_KEYS);
}

function normalizeRewardItem(reward, normalizedSeries) {
  if (!reward || typeof reward !== 'object') return reward;
  if (reward.kind === 'honor_stars') {
    const parsedStars = Number(reward.stars);
    const stars =
      reward.stars !== null && reward.stars !== '' && Number.isFinite(parsedStars)
        ? Math.trunc(parsedStars)
        : reward.stars;
    const isCreator = CREATOR_SERIES_CODES.includes(normalizedSeries);
    return {
      kind: 'honor_stars',
      stars,
      horizon:
        reward.horizon ||
        BROADCASTER_HORIZON_BY_SERIES[normalizedSeries] ||
        CREATOR_HORIZON_BY_SERIES[normalizedSeries] ||
        'daily',
      track: reward.track || (isCreator ? 'video_creator' : 'broadcaster'),
    };
  }
  if (reward.kind === 'coins') {
    const parsedAmount = Number(reward.amount);
    const amount =
      reward.amount !== null && reward.amount !== '' && Number.isFinite(parsedAmount)
        ? Math.trunc(parsedAmount)
        : reward.amount;
    return { kind: 'coins', amount };
  }
  return structuredClone(reward);
}

function normalizeDraftPayload(draft, normalizedSeries) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
    return draft;
  }
  const effectiveSeries = normalizedSeries || normalizeSeriesCode(draft.competition_type);
  const modes = allowedModesForSeries(effectiveSeries);
  const next = { ...draft };
  if (Array.isArray(draft.reward_tiers)) {
    next.reward_tiers = draft.reward_tiers
      .filter(tier => tier && modes.includes(tier.mode))
      .map(tier => ({
        ...tier,
        rewards: Array.isArray(tier.rewards)
          ? tier.rewards.map(reward => normalizeRewardItem(reward, effectiveSeries))
          : [],
      }));
  }
  if (
    draft.room_rules &&
    typeof draft.room_rules === 'object' &&
    !Array.isArray(draft.room_rules) &&
    (!effectiveSeries || effectiveSeries === 'daily_voice_rooms')
  ) {
    next.room_rules = normalizeRoomRules(draft.room_rules);
  }
  if (
    draft.broadcast_rules &&
    typeof draft.broadcast_rules === 'object' &&
    !Array.isArray(draft.broadcast_rules) &&
    (!effectiveSeries || BROADCASTER_SERIES_CODES.includes(effectiveSeries))
  ) {
    next.broadcast_rules = normalizeBroadcastRules(draft.broadcast_rules);
  }
  if (
    draft.creator_rules &&
    typeof draft.creator_rules === 'object' &&
    !Array.isArray(draft.creator_rules) &&
    (!effectiveSeries || CREATOR_SERIES_CODES.includes(effectiveSeries))
  ) {
    next.creator_rules = normalizeCreatorRules(draft.creator_rules);
  }
  return next;
}

export function normalizeConfiguration(configuration, seriesCode) {
  if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) {
    return configuration;
  }
  const normalizedSeries = normalizeSeriesCode(seriesCode);
  const modes = allowedModesForSeries(normalizedSeries);
  const next = {};

  if ('title' in configuration) next.title = configuration.title;
  if ('eligibility_text' in configuration) next.eligibility_text = configuration.eligibility_text;
  if ('banner' in configuration && configuration.banner && typeof configuration.banner === 'object') {
    next.banner = {
      image_url: configuration.banner.image_url ?? '',
      alt: configuration.banner.alt ?? '',
    };
  }
  if ('leaderboard_display_limit' in configuration) {
    next.leaderboard_display_limit = configuration.leaderboard_display_limit;
  }
  if (Array.isArray(configuration.reward_tiers)) {
    next.reward_tiers = configuration.reward_tiers
      .filter(tier => tier && modes.includes(tier.mode))
      .map(({ mode, rank_from, rank_to, rewards }) => ({
        mode,
        rank_from,
        rank_to,
        rewards: Array.isArray(rewards)
          ? rewards.map(reward => normalizeRewardItem(reward, normalizedSeries))
          : [],
      }));
  }
  if (
    configuration.room_rules &&
    typeof configuration.room_rules === 'object' &&
    !Array.isArray(configuration.room_rules) &&
    (!normalizedSeries || normalizedSeries === 'daily_voice_rooms')
  ) {
    next.room_rules = normalizeRoomRules(configuration.room_rules);
  }
  if (
    configuration.broadcast_rules &&
    typeof configuration.broadcast_rules === 'object' &&
    !Array.isArray(configuration.broadcast_rules) &&
    (!normalizedSeries || BROADCASTER_SERIES_CODES.includes(normalizedSeries))
  ) {
    next.broadcast_rules = normalizeBroadcastRules(configuration.broadcast_rules);
  }
  if (
    configuration.creator_rules &&
    typeof configuration.creator_rules === 'object' &&
    !Array.isArray(configuration.creator_rules) &&
    (!normalizedSeries || CREATOR_SERIES_CODES.includes(normalizedSeries))
  ) {
    next.creator_rules = normalizeCreatorRules(configuration.creator_rules);
  }

  return next;
}

// Immutable token per adapter: refresh/account switch creates a new adapter,
// so delayed responses cannot acquire the next account's authority.
export function createSettingsRPCAPI({
  accessToken,
  userId,
  onDenied = () => {},
  identitySource = null,
  url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_ANON_KEY,
}) {
  const target = new URL(url);
  const local = import.meta.env.DEV && target.hostname === '127.0.0.1' && target.protocol === 'http:';
  if (!local && (target.origin !== 'https://wymywyrdahtahkfxxkkt.supabase.co' || target.pathname !== '/')) {
    throw Error('Competition service configuration unavailable.');
  }

  async function request(op, input = {}, signal, rpc = 'competition_admin_settings') {
    const response = await fetch(target.origin + '/rest/v1/rpc/' + rpc, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(rpc === 'competition_trial_stop' ? { p_input: input } : { p_op: op, p_input: input }),
      signal,
      cache: 'no-store',
      credentials: 'omit',
    });
    const value = await response.json();
    if (!response.ok) {
      const status = value.code === '28000' ? 401 : value.code === '42501' ? 403 : ['40001', '40P01', '55P03'].includes(value.code) ? 409 : response.status;
      if ([401, 403].includes(status)) onDenied(status);
      const messages = {
        401: 'Your session is no longer valid. Sign in again.',
        403: 'Championships & Rewards permission is no longer available.',
        409: 'The configuration changed or is busy. Refresh before retrying.',
      };
      const reason =
        value.message === 'competition_busy_retry' || ['40P01', '55P03'].includes(value.code)
          ? 'competition_busy_retry'
          : value.message === 'competition_oslo_week_required'
            ? value.message
            : value.message || null;
      throw Object.assign(new Error(messages[status] || 'The request was rejected. Check the configuration and try again.'), { status, reason });
    }
    if (value.user_id && value.user_id !== userId) {
      onDenied(401);
      throw Error('Session identity changed.');
    }
    return value;
  }

  const saveDefaults = (input = {}) => {
    const mappedSeries = normalizeSeriesCode(input?.seriesCode);
    const payload = {
      ...input,
      ...(mappedSeries ? { seriesCode: mappedSeries } : {}),
      ...(input?.configuration
        ? { configuration: normalizeConfiguration(input.configuration, mappedSeries || input?.seriesCode) }
        : {}),
    };
    return request('defaults', payload);
  };

  return Object.freeze({
    ...createPublicCompetitionRPC({ accessToken, userId, onDenied, identitySource, url, key }),
    kind: 'authenticated-settings',
    async getPermissions({ signal } = {}) {
      const value = await request('permissions', {}, signal);
      const flags = value.permissions;
      if (
        value.user_id !== userId ||
        !/^[0-9a-f-]{36}$/i.test(value.session_id || '') ||
        !flags ||
        ['can_view_competitions', 'can_manage_competitions', 'can_publish_competitions', 'can_review_competition_results'].some(
          k => typeof flags[k] !== 'boolean'
        )
      ) {
        throw Error('Competition access unavailable.');
      }
      return value;
    },
    getDraftWorkspace: ({ signal, seriesCode } = {}) => {
      const mappedSeries = normalizeSeriesCode(seriesCode);
      return request('workspace', mappedSeries ? { seriesCode: mappedSeries } : {}, signal);
    },
    startTrial: input => request('start', input, undefined, 'competition_trial_admin'),
    stopTrial: input => request('stop', input, undefined, 'competition_trial_stop'),
    saveWeeklyDefaults: saveDefaults,
    saveDefaults,
    createWeeklyDraft: (input = {}) => {
      const mappedSeries = normalizeSeriesCode(input?.seriesCode);
      return request('drafts', mappedSeries ? { ...input, seriesCode: mappedSeries } : input);
    },
    saveDraft: (draft, { expectedRevision, expectedPool, seriesCode } = {}) => {
      const mappedSeries = normalizeSeriesCode(seriesCode || draft?.competition_type);
      return request('save', {
        draft: normalizeDraftPayload(draft, mappedSeries),
        expectedRevision,
        expectedPool,
        ...(mappedSeries ? { seriesCode: mappedSeries } : {}),
      });
    },
    updateCycleRewards: (input = {}) => {
      const mappedSeries = normalizeSeriesCode(input?.seriesCode);
      const effectiveSeries = mappedSeries || input?.seriesCode;
      const modes = allowedModesForSeries(effectiveSeries);
      const payload = {
        ...input,
        ...(mappedSeries ? { seriesCode: mappedSeries } : {}),
        ...(Array.isArray(input?.reward_tiers)
          ? {
              reward_tiers: input.reward_tiers
                .filter(tier => tier && modes.includes(tier.mode))
                .map(tier => ({
                  ...tier,
                  rewards: Array.isArray(tier.rewards)
                    ? tier.rewards.map(reward => normalizeRewardItem(reward, effectiveSeries))
                    : [],
                })),
            }
          : {}),
      };
      return request('update_rewards', payload);
    },
    toggleLaunch: (enabled, seriesCode) => {
      const mappedSeries = normalizeSeriesCode(seriesCode);
      return request('toggle_launch', {
        enabled: Boolean(enabled),
        ...(mappedSeries ? { seriesCode: mappedSeries } : {}),
      });
    },
    syncGeneralPool: (maxCost = 999, seriesCode) => {
      const mappedSeries = normalizeSeriesCode(seriesCode);
      return request('sync_general_pool', {
        maxCost: Number(maxCost) || 999,
        ...(mappedSeries ? { seriesCode: mappedSeries } : {}),
      });
    },
    getOperations: (competitionId, { signal } = {}) =>
      request('status', { competitionId }, signal, 'competition_admin_operations'),
    executeOperation: (opOrInput, input = {}) => {
      if (typeof opOrInput === 'object' && opOrInput !== null) {
        const { operation, ...rest } = opOrInput;
        return request(operation || 'status', rest, undefined, 'competition_admin_operations');
      }
      return request(opOrInput, input, undefined, 'competition_admin_operations');
    },
    runAutomation: () => request('run_automation', {}, undefined, 'competition_admin_operations'),
  });
}
