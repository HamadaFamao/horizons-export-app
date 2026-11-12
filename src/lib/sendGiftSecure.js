
import { supabase } from "./supabaseClient";
import { giftRequest } from './giftRequest';

export async function sendGiftSecure({ senderId, recipientId, giftId, roomId, message }) {
  if (!roomId) {
    throw new Error('roomId is required for send_live_room_gift');
  }

  const { data, error } = await giftRequest(supabase, senderId, 'send_live_room_gift', {
    p_room_id: roomId,
    p_receiver_id: recipientId,
    p_gift_id: giftId,
    p_message: message || null
  });

  if (error) {
    // An uncertain response must not trigger a second, differently shaped purchase.
    return { status: "error", error_message: error.message };
  }

  if (data && data.success === false) {
    return { status: "error", error_message: data.error || "Failed" };
  }

  return { status: "ok", ...data };
}
