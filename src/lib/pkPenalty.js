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

/**
 * Returns true if the synced penalty payload is actively proposed or running.
 */
export function isPenaltyVisible(pkPenalty, now = Date.now()) {
  if (!pkPenalty || typeof pkPenalty !== 'object') return false;
  if (pkPenalty.status === 'proposed') {
    const exp = pkPenalty.proposal_expires_at ? Date.parse(pkPenalty.proposal_expires_at) : 0;
    return !Number.isFinite(exp) || exp > now;
  }
  const ends = pkPenalty.ends_at ? Date.parse(pkPenalty.ends_at) : 0;
  return Number.isFinite(ends) && ends > now;
}

/**
 * Suppresses the battle Result Card when an invitation is declined, expires,
 * or is cancelled before any battle actually started (`starts_at` is null).
 */
export function shouldShowPkResult(session) {
  if (!session?.result) return false;
  const reason = session.result?.reason || session.reason;
  if (session.state === 'cancelled' && !session.starts_at && ['decline', 'invitation_expired', 'cancel'].includes(reason)) {
    return false;
  }
  return true;
}

/**
 * Advances to the next unrejected preset penalty when the losing host rejects
 * a proposed challenge, wrapping around cleanly if every preset was rejected.
 */
export function nextPenaltyAfterReject(pkPenalty, isAr = true) {
  const labels = PK_PENALTY_PRESETS.map((p) => (isAr ? p.ar : p.en));
  const rejected = new Set([...(Array.isArray(pkPenalty?.rejected_titles) ? pkPenalty.rejected_titles : []), pkPenalty?.title].filter(Boolean));
  const currentIdx = Number.isInteger(pkPenalty?.preset_index) && pkPenalty.preset_index >= 0 ? pkPenalty.preset_index : -1;
  const start = (currentIdx + 1) % labels.length;
  for (let offset = 0; offset < labels.length; offset++) {
    const idx = (start + offset) % labels.length;
    if (!rejected.has(labels[idx])) {
      return { nextTitle: labels[idx], nextPresetIndex: idx };
    }
  }
  return { nextTitle: labels[start], nextPresetIndex: start };
}
