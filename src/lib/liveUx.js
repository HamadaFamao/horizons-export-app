export const HOST_NAVIGATION_GRACE_MS = 3 * 60 * 1000;
export function liveClock(b, now) {
 const away = !!b?.host_away;
 const end = away ? Date.parse(b.away_deadline) : Date.parse(b?.ended_at || new Date(now).toISOString());
 const start = away ? now : Date.parse(b?.started_at);
 const seconds = Number.isFinite(end-start) ? Math.max(0, Math.floor((end-start)/1000)) : 0;
 return {seconds, text: `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`, away};
}
// Rank only server-returned presence. Optional future support values must also
// originate from the server; absence is zero, never inferred from local UI.
export function rankedAudience(people=[]) {
 return [...people].sort((a,b)=>Number(a.competition_excluded === true)-Number(b.competition_excluded === true)
  ||(a.competition_excluded === true && b.competition_excluded === true ? 0 : (Number(b.interaction_score)||0)-(Number(a.interaction_score)||0))
  ||(a.competition_excluded === true && b.competition_excluded === true ? 0 : (Number(b.confirmed_gift_value)||0)-(Number(a.confirmed_gift_value)||0))
  ||(a.competition_excluded === true && b.competition_excluded === true ? 0 : (Number(b.level)||0)-(Number(a.level)||0))
  ||Date.parse(a.joined_at||a.first_seen_at||0)-Date.parse(b.joined_at||b.first_seen_at||0)
  ||String(a.user_id).localeCompare(String(b.user_id)));
}
