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

export async function readCanonicalChat(client, roomId) {
  const admission = await client.rpc('room_admission_access', { p_room_id: roomId });
  if (admission.error || admission.data !== true) throw new Error('Chat admission denied');
  const room = await client.from('live_rooms').select('id,chat_disabled,gift_counters_reset_at').eq('id', roomId).single();
  if (room.error || String(room.data?.id) !== String(roomId)) throw new Error('Chat state unavailable');
  let query = client.from('v_live_room_gift_events_full').select('*').eq('room_id', roomId)
    .order('created_at', { ascending: false }).limit(200);
  if (room.data.gift_counters_reset_at) query = query.gte('created_at', room.data.gift_counters_reset_at);
  const gifts = await query;
  if (gifts.error) throw new Error('Gift history unavailable');
  const current = await client.rpc('room_admission_access', { p_room_id: roomId });
  if (current.error || current.data !== true) throw new Error('Chat admission retired');
  return { chat_disabled: room.data.chat_disabled, gifts: gifts.data || [] };
}
