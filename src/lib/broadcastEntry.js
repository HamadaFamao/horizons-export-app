// Entry orchestration uses existing authorized actions. No role is inferred locally.
export function shouldAutoWatch(state, isHost) {
  return !!state && (isHost ? ['preparing', 'live', 'reconnecting'] : ['live', 'reconnecting']).includes(state.broadcast?.state);
}
export async function joinForInteraction({joined, act, next}) {
  if (!joined) {
    const result = await act('join_audience');
    if (!result?.self?.joined_at) return false;
  }
  if (next) return !!(await next());
  return true;
}
export function liveArtwork(item) { return item.cover_url || item.avatar_url || '/branding/famo-mark-approved-transparent.png'; }
export function homeLiveDestination(item, fallback, qaLive=false) { return item.key === 'live' ? (qaLive ? '/live' : null) : fallback; }
