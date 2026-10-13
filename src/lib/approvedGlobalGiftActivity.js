// Server-approved public events only. No approved source exists in this local
// composition yet. An unavailable feed must not fall back to client Broadcast.
// The future Security adapter owns provenance, public eligibility and identity.
export const approvedGlobalGiftActivity = Object.freeze({
  status: 'unavailable',
  subscribe() { return () => {}; },
});
