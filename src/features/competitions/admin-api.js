import { createSettingsRPCAPI } from './settings-rpc-api';
import { createCompetitionReadAPI } from './read-api';
// Transport only: token possession is not permission. Every endpoint checks on the server.
export function createCompetitionAdminAPI({ endpoint, accessToken, userId, onDenied = () => {}, identitySource = null }) {
  if (endpoint === 'supabase-settings') return createSettingsRPCAPI({accessToken,userId,onDenied,identitySource});
  const url = new URL(endpoint, location.origin);
  if (location.hostname !== '127.0.0.1' || url.origin !== location.origin ||
      url.pathname !== '/__competition_local/api') throw Error('Local Competition endpoint required.');
  async function request(path, { signal, body } = {}) {
    const response = await fetch(url.href + path, { method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + accessToken, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body), signal, credentials: 'omit', cache: 'no-store' });
    if (!response.ok) {
      if ([401, 403].includes(response.status)) onDenied(response.status);
      const messages = { 401: 'Your session is no longer valid. Sign in again.', 403: 'Competition permission is no longer available.',
        409: 'The operation conflicted or is busy. Refresh the status before retrying.', 503: 'Competition service is unavailable.' };
      const failure = await response.json().catch(() => ({}));
      throw Object.assign(new Error(messages[response.status] || 'The request was rejected. Check the saved configuration.'), { status: response.status, reason: failure.reason });
    }
    const value = await response.json();
    if (value.user_id && value.user_id !== userId) { onDenied(401); throw Error('Session identity changed.'); }
    return value;
  }
  const reads = createCompetitionReadAPI({ endpoint, accessToken, userId, onDenied, identitySource });
  return Object.freeze({
    kind: 'local-authenticated',
    async getPermissions({ signal } = {}) {
      const value = await request('/permissions', { signal });
      const names = ['can_view_competitions','can_manage_competitions','can_publish_competitions','can_review_competition_results'];
      if (value.user_id !== userId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.session_id || '') ||
          !value.permissions || names.some(name => typeof value.permissions[name] !== 'boolean'))
        throw Error('Competition permissions are unavailable.');
      return value;
    },
    getDraftWorkspace: ({ signal } = {}) => request('/workspace', { signal }),
    getOperations: (competitionId, { signal } = {}) => request('/operations/' + encodeURIComponent(competitionId), { signal }),
    executeOperation: input => request('/operations', { body: input }),
    saveWeeklyDefaults: input => request('/defaults', { body: input }),
    createWeeklyDraft: input => request('/drafts', { body: input }),
    saveDraft: (draft, { expectedRevision, expectedPool }) => request('/save', { body: { draft, expectedRevision, expectedPool } }),
    listCompetitions: reads.listCompetitions, getCompetition: reads.getCompetition, getLeaderboard: reads.getLeaderboard,
    getLeaderboardScores: reads.getLeaderboardScores,
  });
}
