import {createRoomEventChannel,removeRoomEventChannel} from './approvedRoomEvents.js';
// Voice Room chat is protected by current trusted admission, including after INSERT.
// No payload is rendered directly and stale asynchronous results cannot repopulate it.
export function createRoomMessageReader({ client, roomId, onMessages, intervalMs = 5000 }) {
  let generation = 0, stopped = false, channel = null, timer = null, pending = null;
  const retire = () => {
    if (timer) clearInterval(timer);
    timer = null;
    if (channel) { void removeRoomEventChannel(client,channel); channel = null; }
  };
  const stop = () => { stopped = true; generation++; retire(); onMessages([]); };
  const refresh = () => {
    if (stopped) return Promise.resolve();
    if (pending) return pending;
    const epoch = generation;
    pending = (async () => {
      try {
        const admission = await client.rpc('room_admission_access', { p_room_id: roomId });
        if (stopped || generation !== epoch) return;
        if (admission.error || admission.data !== true) { stop(); return; }
        const response = await client.from('v_live_room_messages').select('*')
          .eq('room_id', roomId).is('deleted_at', null)
          .order('created_at', { ascending: true }).limit(200);
        if (stopped || generation !== epoch) return;
        if (response.error) { stop(); return; }
        // Admission may have retired while the request was in flight.
        const current = await client.rpc('room_admission_access', { p_room_id: roomId });
        if (stopped || generation !== epoch) return;
        if (current.error || current.data !== true) { stop(); return; }
        onMessages((response.data || []).map(row => ({ ...row, sender_avatar: row.sender_avatar_url })));
      } catch { if (!stopped && generation === epoch) stop(); }
      finally { pending = null; }
    })();
    return pending;
  };
  const start = async () => {
    await refresh();
    if (stopped) return;
    channel = createRoomEventChannel(client,roomId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_room_messages', filter: 'room_id=eq.' + roomId }, () => { void refresh(); })
      .subscribe();
    timer = setInterval(() => { void refresh(); }, intervalMs);
    // Close the initial-read/subscription gap without trusting notification payloads.
    await refresh();
  };
  return { start, refresh, stop };
}
