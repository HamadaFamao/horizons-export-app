import { createPublicCompetitionRPC } from './public-rpc-api';

const SERIES_CODE_MAP = {
  'weekly-gift': 'weekly_gift',
  weekly_gift: 'weekly_gift',
  'grand-gifts': 'weekly_all_gifts',
  weekly_all_gifts: 'weekly_all_gifts',
  'voice-rooms': 'daily_voice_rooms',
  daily_voice_rooms: 'daily_voice_rooms',
};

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

export function normalizeSeriesCode(seriesCode) {
  if (!seriesCode) return undefined;
  const raw = String(seriesCode).trim();
  return SERIES_CODE_MAP[raw] || raw;
}

export function allowedModesForSeries(seriesCode) {
  const normalized = normalizeSeriesCode(seriesCode);
  if (normalized === 'daily_voice_rooms') return ['room'];
  if (normalized === 'weekly_gift' || normalized === 'weekly_all_gifts') {
    return ['sender', 'receiver'];
  }
  return ['sender', 'receiver', 'room'];
}

export function normalizeRoomRules(roomRules) {
  if (!roomRules || typeof roomRules !== 'object' || Array.isArray(roomRules)) {
    return undefined;
  }
  const normalized = {};
  for (const [key, value] of Object.entries(roomRules)) {
    if (value === undefined) continue;
    if (ROOM_RULE_NUMERIC_KEYS.includes(key) && value !== null && value !== '') {
      const parsed = Number(value);
      normalized[key] = Number.isFinite(parsed) ? Math.trunc(parsed) : value;
    } else {
      normalized[key] = value;
    }
  }
  return normalized;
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
        rewards: structuredClone(rewards || []),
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
        draft,
        expectedRevision,
        expectedPool,
        ...(mappedSeries ? { seriesCode: mappedSeries } : {}),
      });
    },
    updateCycleRewards: (input = {}) => {
      const mappedSeries = normalizeSeriesCode(input?.seriesCode);
      return request('update_rewards', mappedSeries ? { ...input, seriesCode: mappedSeries } : input);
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
