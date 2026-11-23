import i18n from '@/i18n';
import { giftRequest } from '@/lib/giftRequest';
import { supabase } from '@/lib/supabaseClient';

export async function sendLiveRoomGift({
  roomId,
  receiverId,
  giftId,
  message = '',
  quantity = 1,
}) {
  if (!roomId) throw new Error('missing_room_id');
  if (!receiverId) throw new Error('missing_receiver_id');
  if (!giftId) throw new Error('missing_gift_id');

  const { data, error } = await giftRequest(supabase, null, 'frontend_send_live_room_gift', {
    p_room_id: roomId,
    p_receiver_id: receiverId,
    p_gift_id: giftId,
    p_message: message || null,
    p_quantity: quantity || 1,
  });

  if (error) {
    throw error;
  }

  if (!data || data.success === false || data.status === 'error') {
    throw new Error(
      data?.error ||
        data?.error_code ||
        data?.error_message ||
        'gift_failed'
    );
  }

  return data;
}

export async function fetchLiveRoomGiftEventFull(eventId) {
  const { data, error } = await supabase
    .from('v_live_room_gift_events_full')
    .select('*')
    .eq('id', eventId)
    .single();

  if (error) throw error;
  return data;
}

export function buildLiveRoomGiftEffect(eventRow, language) {
  if (!eventRow) return null;

  const lng =
    typeof language === 'string' && language.trim()
      ? language.trim()
      : i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = lng.toLowerCase().startsWith('ar');

  const giftName = isAr
    ? eventRow.gift_name_ar || eventRow.gift_name_en || i18n.t('s2.libs.defaultGiftName', { lng })
    : eventRow.gift_name_en || eventRow.gift_name_ar || i18n.t('s2.libs.defaultGiftName', { lng });

  const defaultUser = i18n.t('s2.libs.defaultUserName', { lng });

  return {
    id: `room-gift-${eventRow.id}`,
    event_id: eventRow.id,
    room_id: eventRow.room_id,
    gift_id: eventRow.gift_id,
    gift_code: eventRow.gift_code || null,
    gift_name: giftName,

    sender_id: eventRow.sender_id,
    sender_name: eventRow.sender_name || defaultUser,
    sender_avatar: eventRow.sender_avatar || null,

    receiver_id: eventRow.receiver_id,
    receiver_name: eventRow.receiver_name || defaultUser,
    receiver_avatar: eventRow.receiver_avatar || null,

    created_at: eventRow.created_at,
    quantity: Math.max(1, Number(eventRow.quantity || 1) || 1),
    cost: Number(eventRow.gift_cost ?? eventRow.cost ?? eventRow.coins_spent ?? 0) || 0,
    category: eventRow.gift_category || eventRow.category || null,
    bag_only: Boolean(eventRow.bag_only),
    is_vip_only: Boolean(eventRow.is_vip_only),
    is_lucky: Boolean(eventRow.is_lucky),
    metadata: eventRow.metadata || null,

    icon_url: eventRow.icon_url || null,
    animation_type: eventRow.animation_type || 'floating',
    animation_asset_url: eventRow.animation_asset_url || null,
    animation_asset_type: (eventRow.animation_asset_type || '').toString().trim().toLowerCase(),
    animation_duration_ms: Number(eventRow.animation_duration_ms || 3000),
    effect_level: eventRow.effect_level || 'small',
    display_size: eventRow.display_size || 'small',

    show_in_room_overlay: eventRow.show_in_room_overlay !== false,
    show_in_room_chat: eventRow.show_in_room_chat !== false,
    show_in_global_ticker: !!eventRow.show_in_global_ticker,

    overlay_image_url: eventRow.overlay_image_url || null,
    ticker_image_url: eventRow.ticker_image_url || null,
    sound_key: eventRow.sound_key || null,

    coins_spent: Number(eventRow.coins_spent || 0),
    gems_awarded: Number(eventRow.gems_awarded || 0),
  };
}
