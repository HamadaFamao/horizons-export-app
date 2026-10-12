// Transport only: token possession is not permission. Every endpoint checks on the server.
export function createCompetitionAdminAPI({ endpoint, accessToken, userId, onDenied = () => {} }) {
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
        409: 'This draft changed. Reload the workspace before saving again.', 503: 'Competition service is unavailable.' };
      throw Object.assign(new Error(messages[response.status] || 'The request was rejected. Check the draft.'), { status: response.status });
    }
    const value = await response.json();
    if (value.user_id && value.user_id !== userId) { onDenied(401); throw Error('Session identity changed.'); }
    return value;
  }
  const unavailable = async () => ({ available: false, reason: 'authority_unavailable' });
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
    createWeeklyDraft: input => request('/drafts', { body: input }),
    saveDraft: (draft, { expectedRevision, expectedPool }) => request('/save', { body: { draft, expectedRevision, expectedPool } }),
    listCompetitions: unavailable, getCompetition: unavailable, getLeaderboard: unavailable,
  });
}
