import { supabase } from '@/lib/supabaseClient';
import { buildLocalAiEventDesign } from '@/lib/creatorEventsTemplates';

function buildEventRpcError(code, message, payload = null) {
  const err = new Error(message || code || 'events_rpc_failed');
  err.code = code || 'events_rpc_failed';
  if (payload && typeof payload === 'object') {
    err.payload = payload;
  }
  return err;
}

async function callEventRpc(fnName, params) {
  const { data, error } =
    params === undefined
      ? await supabase.rpc(fnName)
      : await supabase.rpc(fnName, params);

  if (error) {
    throw buildEventRpcError(error.code || fnName, error.message);
  }
  if (data && !Array.isArray(data) && data.success === false) {
    throw buildEventRpcError(data.error || fnName, data.message || data.error, data);
  }
  return data;
}

export async function getCreatorEventsPublicFeed({
  category = 'all',
  onlyReminded = false,
  search = '',
} = {}) {
  return callEventRpc('get_creator_events_public_feed', {
    p_category: category || 'all',
    p_only_reminded: Boolean(onlyReminded),
    p_search: search?.trim() ? search.trim() : null,
  });
}

export async function getMyCreatorEventsStudio() {
  return callEventRpc('get_my_creator_events_studio');
}

export async function submitCreatorEvent(payload) {
  return callEventRpc('submit_creator_event', { p_payload: payload });
}

export async function toggleCreatorEventReminder(eventId) {
  return callEventRpc('toggle_creator_event_reminder', { p_event_id: eventId });
}

export async function creatorMarkEventLive(eventId) {
  return callEventRpc('creator_mark_event_live', { p_event_id: eventId });
}

export async function creatorCancelPendingEvent(eventId) {
  return callEventRpc('creator_cancel_pending_event', { p_event_id: eventId });
}

export async function adminListCreatorEventsQueue({
  status = 'all',
  divisionId = null,
  staffId = null,
  language = null,
} = {}) {
  return callEventRpc('admin_list_creator_events_queue', {
    p_status: status || 'all',
    p_division_id: divisionId || null,
    p_staff_id: staffId || null,
    p_language: language || null,
  });
}

export async function adminAssignCreatorEvent({ eventId, divisionId = null, staffId = null, note = '' }) {
  return callEventRpc('admin_assign_creator_event', {
    p_event_id: eventId,
    p_division_id: divisionId || null,
    p_staff_id: staffId || null,
    p_note: note?.trim() ? note.trim() : null,
  });
}

export async function reviewCreatorEvent({ eventId, decision, note = '' }) {
  return callEventRpc('review_creator_event', {
    p_event_id: eventId,
    p_decision: decision,
    p_note: note?.trim() ? note.trim() : null,
  });
}

export async function adminGrantCreatorEventPass({ recipientLookup, displayFormat, durationDays = 3, reason = '' }) {
  return callEventRpc('admin_grant_creator_event_pass', {
    p_recipient_lookup: String(recipientLookup || '').trim(),
    p_display_format: displayFormat,
    p_duration_days: Number(durationDays || 3),
    p_reason: reason?.trim() ? reason.trim() : null,
  });
}

export async function adminRevokeCreatorEventPass(passId) {
  return callEventRpc('admin_revoke_creator_event_pass', { p_pass_id: passId });
}

export async function adminUpdateCreatorEventSettings({
  cardDaily,
  stripDaily,
  heroDaily,
  aiArtworkEnabled = null,
}) {
  return callEventRpc('admin_update_creator_event_settings', {
    p_card_daily: Number(cardDaily),
    p_strip_daily: Number(stripDaily),
    p_hero_daily: Number(heroDaily),
    p_ai_artwork_enabled:
      aiArtworkEnabled === null || aiArtworkEnabled === undefined
        ? null
        : Boolean(aiArtworkEnabled),
  });
}

export async function adminCreateOfficialEvent(payload) {
  return callEventRpc('admin_create_official_event', { p_payload: payload });
}

export async function regionalDivisionListAssignedEvents(status = 'all') {
  return callEventRpc('regional_division_list_assigned_events', {
    p_status: status || 'all',
  });
}

export async function listMyCreatorEventNotifications(limit = 40) {
  return callEventRpc('list_my_creator_event_notifications', {
    p_limit: Number(limit || 40),
  });
}

export async function markMyCreatorEventNotificationsRead(ids = null) {
  return callEventRpc('mark_my_creator_event_notifications_read', {
    p_ids: Array.isArray(ids) && ids.length > 0 ? ids : null,
  });
}

export async function generateAiEventDesign(payload = {}) {
  try {
    const { data, error } = await supabase.functions.invoke('event-ai-designer', {
      body: payload,
    });
    if (!error && data?.success && data?.design) {
      return data.design;
    }
  } catch {
    // Graceful local heuristic fallback
  }
  return buildLocalAiEventDesign(payload);
}

/**
 * Vendor-agnostic AI background artwork generator.
 * Never returns or exposes external provider names to the UI.
 */
export async function generateAiEventBackground(payload = {}) {
  const { data, error } = await supabase.functions.invoke('event-ai-background', {
    body: payload,
  });
  if (error) {
    return { success: false, code: 'service_unavailable' };
  }
  return data || { success: false, code: 'generation_failed' };
}

export async function uploadCreatorEventArtwork(userId, file) {
  if (!userId) throw new Error('not_authenticated');
  if (!file) throw new Error('file_required');

  const mime = String(file.type || '').toLowerCase();
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowed.includes(mime)) {
    throw new Error('Please upload a JPG, PNG, WebP, or GIF image.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image size must be 8 MB or smaller.');
  }

  const ext = mime.includes('png')
    ? 'png'
    : mime.includes('webp')
      ? 'webp'
      : mime.includes('gif')
        ? 'gif'
        : 'jpg';
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${userId}/events/${Date.now()}-${rand}.${ext}`;

  const { error } = await supabase.storage
    .from('event-media')
    .upload(path, file, {
      contentType: mime || 'image/jpeg',
      upsert: false,
    });
  if (error) throw error;

  const { data: pub } = supabase.storage.from('event-media').getPublicUrl(path);
  return { path, publicUrl: pub?.publicUrl || '' };
}
