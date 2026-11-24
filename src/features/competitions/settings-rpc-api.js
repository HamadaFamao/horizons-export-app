import { createPublicCompetitionRPC } from './public-rpc-api';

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
    getDraftWorkspace: ({ signal, seriesCode } = {}) =>
      request('workspace', seriesCode ? { seriesCode } : {}, signal),
    startTrial: input => request('start', input, undefined, 'competition_trial_admin'),
    stopTrial: input => request('stop', input, undefined, 'competition_trial_stop'),
    saveWeeklyDefaults: input => request('defaults', input),
    createWeeklyDraft: input => request('drafts', input),
    saveDraft: (draft, { expectedRevision, expectedPool, seriesCode }) =>
      request('save', { draft, expectedRevision, expectedPool, ...(seriesCode ? { seriesCode } : {}) }),
    updateCycleRewards: input => request('update_rewards', input),
    toggleLaunch: (enabled, seriesCode) =>
      request('toggle_launch', { enabled: Boolean(enabled), ...(seriesCode ? { seriesCode } : {}) }),
    syncGeneralPool: (maxCost = 999, seriesCode) =>
      request('sync_general_pool', { maxCost: Number(maxCost) || 999, ...(seriesCode ? { seriesCode } : {}) }),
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
