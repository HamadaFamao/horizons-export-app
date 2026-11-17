// Broadcasts invalidate; only authorized reads may replace protected state.
const protectedFields = new Set(['id', 'owner_user_id', 'chat_disabled', 'chat_locked',
  'messages', 'message_state', 'messages_cleared', 'chat_cleared', 'chat_state',
  'roomGiftMessages', 'gift_messages', 'gift_message_state', 'gift_counters_reset_at']);
export function roomBroadcastFields(payload) {
  return Object.fromEntries(Object.entries(payload || {}).filter(([key]) => !protectedFields.has(key)));
}

export function createChatInvalidator({ roomId, read, apply, isCurrent }) {
  let stopped = false, pending = null;
  const hint = payload => {
    if (stopped || !isCurrent() || String(payload?.room_id) !== String(roomId)) return Promise.resolve();
    if (pending) return pending;
    pending = Promise.resolve().then(read).then(value => {
      if (!stopped && isCurrent()) apply(value);
    }).catch(() => { /* Keep the last trusted state on failed/denied reads. */ })
      .finally(() => { pending = null; });
    return pending;
  };
  return { hint, stop: () => { stopped = true; } };
}

export async function readCanonicalChat(client, roomId, sinceIso = null) {
  const admission = await client.rpc('room_admission_access', { p_room_id: roomId });
  if (admission.error || admission.data !== true) throw new Error('Chat admission denied');
  const room = await client.from('live_rooms').select('id,chat_disabled,gift_counters_reset_at').eq('id', roomId).single();
  if (room.error || String(room.data?.id) !== String(roomId)) throw new Error('Chat state unavailable');
  const resetIso = room.data.gift_counters_reset_at || null;
  const resetMs = resetIso ? Date.parse(resetIso) : NaN;
  const sinceMs = sinceIso ? Date.parse(sinceIso) : NaN;
  let effectiveFloorIso = null;
  let effectiveFloorMs = null;
  if (Number.isFinite(resetMs) && Number.isFinite(sinceMs)) {
    effectiveFloorMs = Math.max(resetMs, sinceMs);
    effectiveFloorIso = resetMs >= sinceMs ? resetIso : sinceIso;
  } else if (Number.isFinite(resetMs)) {
    effectiveFloorMs = resetMs;
    effectiveFloorIso = resetIso;
  } else if (Number.isFinite(sinceMs)) {
    effectiveFloorMs = sinceMs;
    effectiveFloorIso = sinceIso;
  }
  let query = client.from('v_live_room_gift_events_full').select('*').eq('room_id', roomId);
  if (effectiveFloorIso && typeof query.gte === 'function') {
    query = query.gte('created_at', effectiveFloorIso);
  }
  const gifts = await query.order('created_at', { ascending: false }).limit(200);
  if (gifts.error) throw new Error('Gift history unavailable');
  const current = await client.rpc('room_admission_access', { p_room_id: roomId });
  if (current.error || current.data !== true) throw new Error('Chat admission retired');
  const filteredGifts = (gifts.data || []).filter((g) => {
    if (effectiveFloorMs === null || !g?.created_at) return true;
    const ms = Date.parse(g.created_at);
    return !Number.isFinite(ms) || ms >= effectiveFloorMs;
  });
  return { chat_disabled: room.data.chat_disabled, gifts: filteredGifts };
}
