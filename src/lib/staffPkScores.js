// Existing admitted-room RPC remains the source of competitive scores.
// Never fall back to cached/broadcast totals on a policy read failure.
export async function withCanonicalPkScores(client, session) {
  if (!session || session.status !== 'live') return session;
  const { data, error } = await client.rpc('get_live_room_pk_score', { p_pk_session_id: session.id });
  if (error) throw error;
  if (data?.success !== true || data.pk_session_id !== session.id ||
      !Number.isFinite(Number(data.score_a)) || !Number.isFinite(Number(data.score_b)) ||
      data.score_a == null || data.score_b == null) {
    throw new Error('pk_score_unavailable');
  }
  return { ...session, score_a: Number(data.score_a), score_b: Number(data.score_b) };
}

// Shared by poll, gift and broadcast refreshes; scope is room + authenticated user.
export function createPkReadFence() {
  let scope, revision = 0;
  return {
    setScope(next) { if (scope !== next) { scope = next; revision++; } },
    begin() { const ticket = ++revision, owner = scope; return () => ticket === revision && owner === scope; },
    invalidate() { revision++; },
  };
}
