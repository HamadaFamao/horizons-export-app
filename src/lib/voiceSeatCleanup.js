// Compatibility gate only. PostgreSQL revalidates admission on every cleanup RPC.
// A mutable gate lets existing polling callbacks observe admission without stale closures.
export function createVoiceSeatCleanupGate({ now = () => Date.now(), intervalMs = 15000 } = {}) {
  let context = null;
  let epoch = 0;
  let admitted = false;
  let pending = null;
  let lastSuccessAt = null;
  const key = (roomId, userId) => roomId && userId ? `${roomId}:${userId}` : null;
  const reset = () => { epoch += 1; admitted = false; pending = null; lastSuccessAt = null; };
  return {
    setContext(roomId, userId) {
      const next = key(roomId, userId);
      if (next !== context) { context = next; reset(); }
    },
    begin(roomId, userId) {
      if (!context || context !== key(roomId, userId)) return null;
      reset();
      return epoch;
    },
    accept(ticket) { if (ticket !== null && ticket === epoch) admitted = true; },
    reject(ticket) { if (ticket !== null && ticket === epoch) reset(); },
    leave(roomId, userId) { if (context === key(roomId, userId)) reset(); },
    async cleanup(client, roomId, userId) {
      if (!admitted || !context || context !== key(roomId, userId)) return false;
      if (pending) return pending;
      // Seat events remain immediate reads. Orphan cleanup is a separate,
      // bounded maintenance call rather than a write on every read/event.
      if (lastSuccessAt !== null && now() - lastSuccessAt < intervalMs) return true;
      const ticket = epoch;
      const operation = (async () => {
        try {
          const { error } = await client.rpc('release_stale_live_room_mic_seats', { p_room_id: roomId });
          // A revoked admission should not generate a denial on every existing poll.
          if (error?.code === '42501' && ticket === epoch) admitted = false;
          if (!error && ticket === epoch) lastSuccessAt = now();
          return !error;
        } catch {
          // Cleanup failure must never block ordinary seat reads. No retry loop here.
          return false;
        }
      })();
      pending = operation;
      try { return await operation; }
      finally { if (ticket === epoch) pending = null; }
    },
  };
}

/**
 * Fires keepalive RPC requests during `beforeunload` / `pagehide` so tab close
 * cleanly invokes `leave_live_room` (evicting presence, participant row, and mic seat).
 */
export function sendLeaveRoomKeepalive({
  supabaseUrl,
  anonKey,
  accessToken,
  roomId,
  ludoSessionId = null,
  userId = null,
  fetchImpl = typeof fetch === 'function' ? fetch : null,
} = {}) {
  if (!fetchImpl || !supabaseUrl || !anonKey || !accessToken || !roomId) return false;
  const baseUrl = String(supabaseUrl).replace(/\/+$/, '');
  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  if (ludoSessionId && userId) {
    try {
      void fetchImpl(`${baseUrl}/rest/v1/rpc/resign_ludo_game`, {
        method: 'POST',
        keepalive: true,
        headers,
        body: JSON.stringify({
          p_session_id: ludoSessionId,
          p_user_id: userId,
        }),
      }).catch(() => {});
    } catch {}
  }

  try {
    void fetchImpl(`${baseUrl}/rest/v1/rpc/leave_live_room`, {
      method: 'POST',
      keepalive: true,
      headers,
      body: JSON.stringify({
        p_room_id: roomId,
      }),
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/**
 * Cooperates with DB single-room cleanup and `closeAndExitRoom()` by synchronously
 * retiring the seat cleanup gate and calling `leave_live_room` (with direct table fallback).
 */
export async function exitRoomPresenceCleanly({ client, roomId, userId, gate = null } = {}) {
  if (gate && typeof gate.leave === 'function') {
    gate.leave(roomId, userId);
  }
  if (!client || !roomId || !userId) return false;

  try {
    const { error: rpcErr } = await client.rpc('leave_live_room', { p_room_id: roomId });
    if (rpcErr) {
      const nowIso = new Date().toISOString();
      await Promise.allSettled([
        client
          .from('live_room_participants')
          .update({ left_at: nowIso, last_seen_at: nowIso })
          .eq('room_id', roomId)
          .eq('user_id', userId),
        client
          .from('live_room_presence')
          .delete()
          .eq('user_id', userId)
          .eq('room_id', roomId),
      ]);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

