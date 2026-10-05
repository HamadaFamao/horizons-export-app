// Compatibility gate only. PostgreSQL revalidates admission on every cleanup RPC.
// A mutable gate lets existing polling callbacks observe admission without stale closures.
export function createVoiceSeatCleanupGate() {
  let context = null;
  let epoch = 0;
  let admitted = false;
  let pending = null;
  const key = (roomId, userId) => roomId && userId ? `${roomId}:${userId}` : null;
  const reset = () => { epoch += 1; admitted = false; pending = null; };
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
      const ticket = epoch;
      const operation = (async () => {
        try {
          const { error } = await client.rpc('release_stale_live_room_mic_seats', { p_room_id: roomId });
          // A revoked admission should not generate a denial on every existing poll.
          if (error?.code === '42501' && ticket === epoch) admitted = false;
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
