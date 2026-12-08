export const PK_PENALTY_PRESETS = [
  { id: 'sing', ar: 'غناء مقطع سريع 🎤', en: 'Sing a quick verse 🎤' },
  { id: 'dance', ar: 'رقصة سريعة أو حركة طريفة 💃', en: 'Quick fun dance 💃' },
  { id: 'shoutout', ar: 'تحية وشكر لأعلى الداعمين 👑', en: 'Shoutout top fans 👑' },
  { id: 'challenge', ar: 'تحدي صريح من الفائز 😂', en: 'Winner’s fun dare 😂' },
];

/**
 * Detects leader switches across battle ticks with a minimum cooldown so
 * rapid score updates do not spam lead-change banners.
 */
export function evaluateLeadChange({ previous, roundId, active, leaderKey, now = Date.now(), cooldownMs = 5000 }) {
  if (!active || !roundId) {
    return { nextState: { round: roundId || null, leader: null, announcedAt: 0 }, changed: false };
  }
  if (previous?.round === roundId && previous.leader !== null && previous.leader !== leaderKey && now - previous.announcedAt >= cooldownMs) {
    return { nextState: { round: roundId, leader: leaderKey, announcedAt: now }, changed: true };
  }
  return {
    nextState: { round: roundId, leader: leaderKey, announcedAt: previous?.round === roundId ? previous.announcedAt : 0 },
    changed: false,
  };
}
