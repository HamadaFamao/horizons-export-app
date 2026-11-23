// Closed by default. There is no Supabase client, credential, permission spoof or mock fallback here.
// Inject an owner-approved implementation through CompetitionProvider when authority is available.
const unavailable = async () => ({ available: false, server_time: null, reason: 'authority_unavailable' });
const denied = async () => { throw new Error('Competition draft authority is not connected.'); };
export const unavailableCompetitionAdapter = Object.freeze({
  kind: 'unavailable',
  listCompetitions: unavailable,
  getCompetition: unavailable,
  getHallOfFame: unavailable,
  getLeaderboard: unavailable,
  getDraftWorkspace: unavailable,
  saveDraft: denied,
});
