// Per-provider, memory-only editor continuity. This never grants access or saves to the server.
// A token transition suspends all old handles; only fresh server verification can restore data.
export function createDraftContinuity() {
  let owner = null, scope = null, snapshot = null, handle = null;
  const erase = () => { scope = null; snapshot = null; handle = null; };
  return Object.freeze({
    transition(next) {
      if (next === owner) return;
      if (!next?.token || !next?.userId || !next?.endpoint ||
          next.userId !== owner?.userId || next.endpoint !== owner?.endpoint) erase();
      owner = next;
      handle = null;
    },
    suspend(candidate) { if (candidate === owner) handle = null; },
    deny(candidate) { if (candidate === owner) erase(); },
    accept(candidate, sessionId, permissions) {
      if (candidate !== owner) return null;
      if (!sessionId || permissions.can_view_competitions !== true || permissions.can_manage_competitions !== true) {
        erase(); return null;
      }
      const nextScope = JSON.stringify([owner.userId, owner.endpoint, sessionId,
        permissions.can_view_competitions, permissions.can_manage_competitions,
        permissions.can_publish_competitions, permissions.can_review_competition_results]);
      if (nextScope !== scope) { erase(); scope = nextScope; }
      if (!handle) {
        const lease = Object.freeze({
          read: () => handle === lease && snapshot ? structuredClone(snapshot) : null,
          write(value) { if (handle === lease) snapshot = structuredClone(value); },
          discard() { if (handle === lease) erase(); },
        });
        handle = lease;
      }
      return handle;
    },
  });
}
