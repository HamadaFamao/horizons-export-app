// Voice Room chat is protected by current trusted admission and session-entry floor.
// No payload is rendered directly and stale asynchronous results cannot repopulate it.
export function createRoomMessageReader({ client, roomId, onMessages, intervalMs = 5000, sinceIso = null }) {
  let generation = 0;
  let stopped = false;
  let channel = null;
  let timer = null;
  let pending = null;
  const parsedSinceMs = sinceIso ? Date.parse(sinceIso) : NaN;
  const sinceFloorMs = Number.isFinite(parsedSinceMs) ? parsedSinceMs : null;

  const retire = () => {
    if (timer) clearInterval(timer);
    timer = null;
    if (channel) {
      void client.removeChannel(channel);
      channel = null;
    }
  };

  const stop = () => {
    stopped = true;
    generation++;
    retire();
    onMessages([]);
  };

  const refresh = () => {
    if (stopped) return Promise.resolve();
    if (pending) return pending;
    const epoch = generation;
    pending = (async () => {
      try {
        const admission = await client.rpc('room_admission_access', { p_room_id: roomId });
        if (stopped || generation !== epoch) return;
        if (admission.error || admission.data !== true) {
          stop();
          return;
        }
        let query = client
          .from('v_live_room_messages')
          .select('*')
          .eq('room_id', roomId)
          .is('deleted_at', null);
        if (sinceIso && typeof query.gte === 'function') {
          query = query.gte('created_at', sinceIso);
        }
        const response = await query
          .order('created_at', { ascending: true })
          .limit(200);
        if (stopped || generation !== epoch) return;
        if (response.error) {
          stop();
          return;
        }
        // Admission may have retired while the request was in flight.
        const current = await client.rpc('room_admission_access', { p_room_id: roomId });
        if (stopped || generation !== epoch) return;
        if (current.error || current.data !== true) {
          stop();
          return;
        }
        const rows = (response.data || [])
          .filter((row) => {
            if (!row || row.deleted_at != null) return false;
            if (sinceFloorMs !== null && row.created_at) {
              const rowMs = Date.parse(row.created_at);
              if (Number.isFinite(rowMs) && rowMs < sinceFloorMs) return false;
            }
            return true;
          })
          .sort((a, b) => {
            const ta = a?.created_at ? Date.parse(a.created_at) : 0;
            const tb = b?.created_at ? Date.parse(b.created_at) : 0;
            return ta - tb;
          })
          .map((row) => ({
            ...row,
            sender_avatar: row.sender_avatar_url,
          }));
        onMessages(rows);
      } catch {
        if (!stopped && generation === epoch) stop();
      } finally {
        pending = null;
      }
    })();
    return pending;
  };

  const start = async () => {
    await refresh();
    if (stopped) return;
    channel = client
      .channel('admitted-room-messages-' + roomId)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'live_room_messages',
          filter: 'room_id=eq.' + roomId,
        },
        () => {
          void refresh();
        }
      )
      .subscribe();
    timer = setInterval(() => {
      void refresh();
    }, intervalMs);
    // Close the initial-read/subscription gap without trusting notification payloads.
    await refresh();
  };

  return { start, refresh, stop };
}
