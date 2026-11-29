// Voice Room read contract: never hydrate credentials or arbitrary metadata.
export const VOICE_ROOM_PUBLIC_FIELDS = Object.freeze(["id","owner_user_id","title","avatar_url","is_locked","max_mics","mic_plan_seats","mic_plan_expires_at","is_active","created_at","updated_at","mic_mode","gift_counters_reset_at","public_room_id","background_url","welcome_message","chat_locked","lock_expires_at","room_level","room_xp","chat_disabled","topic","description","category","status","visibility"]);
export const VOICE_ROOM_PUBLIC_SELECT = VOICE_ROOM_PUBLIC_FIELDS.join(',');
export function publicVoiceRoomFields(row) {
  return Object.fromEntries(VOICE_ROOM_PUBLIC_FIELDS.filter(key => Object.hasOwn(row || {}, key)).map(key => [key, row[key]]));
}

// A heartbeat may resume existing server admission; it cannot create admission.
export async function admitVoiceRoom(client, roomId, candidatePin = null) {
  if (!candidatePin) {
    const {data, error} = await client.rpc('room_admission_access', {p_room_id: roomId});
    if (!error && data === true) {
      const resumed = await client.rpc('touch_live_room_presence', {p_room_id: roomId});
      if (!resumed.error && resumed.data?.success === true) return resumed;
    }
  }
  return client.rpc('join_live_room', {p_room_id: roomId, p_pin: candidatePin || null});
}
