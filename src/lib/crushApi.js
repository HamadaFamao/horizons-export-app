import { supabase } from '@/lib/supabaseClient';

const BUCKET = 'dating-game-photos';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

function extractErrorCode(err) {
  if (!err) return 'unknown_error';
  const msg = String(err.message || err.details || err.hint || err.error || '');
  if (msg.includes('min_one_photo_required')) return 'min_one_photo_required';
  return msg || 'unknown_error';
}

async function compressGamePhoto(file) {
  if (!file) throw new Error('invalid_file');
  const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  if (file.type && !validTypes.includes(file.type.toLowerCase()) && !file.type.startsWith('image/')) {
    throw new Error('invalid_photo_format');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('photo_too_large');
  }

  // Client-side Canvas normalization to max 1080px WebP/JPEG (never leaks original EXIF metadata!)
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1080;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width || 1, bitmap.height || 1));
    const width = Math.max(1, Math.round((bitmap.width || 800) * scale));
    const height = Math.max(1, Math.round((bitmap.height || 800) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(bitmap, 0, 0, width, height);
    }
    bitmap.close();

    const blob = await new Promise((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b) return resolve(b);
          canvas.toBlob((fb) => resolve(fb), 'image/jpeg', 0.86);
        },
        'image/webp',
        0.86
      );
    });

    if (blob) {
      const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
      return { blob, ext, contentType: blob.type || 'image/jpeg' };
    }
  } catch {
    // Fallback if createImageBitmap fails on exotic format
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  return { blob: file, ext, contentType: file.type || 'image/jpeg' };
}

export async function uploadGamePhoto(playerId, file) {
  if (!playerId) throw new Error('missing_player_id');
  const { blob, ext, contentType } = await compressGamePhoto(file);
  const rand =
    typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  // Storage path uses isolated dating player_id ONLY (NEVER user_id!)
  const storagePath = `cards/${playerId}/${rand}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(storagePath, blob, {
    contentType,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    throw new Error(extractErrorCode(error));
  }

  const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${storagePath}`;
  return { photo_url: publicUrl, storage_path: storagePath };
}

export async function getCrushState() {
  const { data, error } = await supabase.rpc('dating_get_my_state');
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function prepareCrushOnboarding() {
  const { data, error } = await supabase.rpc('dating_prepare_onboarding');
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function upsertCrushProfile(payload) {
  const { data, error } = await supabase.rpc('dating_upsert_my_profile', {
    p_payload: payload,
  });
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) throw new Error(data.error || 'save_failed');
  return data;
}

export async function manageCrushPhoto(action, { photoId = null, photoUrl = null, storagePath = null } = {}) {
  const { data, error } = await supabase.rpc('dating_manage_photo', {
    p_action: action,
    p_photo_id: photoId,
    p_photo_url: photoUrl,
    p_storage_path: storagePath,
  });
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) throw new Error(data.error || 'photo_action_failed');
  return data;
}

export async function discoverCrushCards(filters = {}) {
  const raw = filters && typeof filters === 'object' ? { ...filters } : {};
  if (Array.isArray(raw.exclude_ids)) {
    const cleanIds = [...new Set(raw.exclude_ids.map((id) => String(id || '').trim()).filter(Boolean))];
    if (cleanIds.length > 0) {
      raw.exclude_ids = cleanIds;
    } else {
      delete raw.exclude_ids;
    }
  }
  const { data, error } = await supabase.rpc('dating_discover_cards', {
    p_filters: raw,
  });
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) throw new Error(data.error || 'discover_failed');
  return data;
}

export async function searchCrushCards(filters = {}, limit = 24, offset = 0) {
  const cleanFilters = filters && typeof filters === 'object' ? { ...filters } : {};
  const safeLimit = Math.min(Math.max(Math.trunc(Number(limit) || 24), 1), 60);
  const safeOffset = Math.max(Math.trunc(Number(offset) || 0), 0);

  const { data, error } = await supabase.rpc('dating_search_cards', {
    p_filters: cleanFilters,
    p_limit: safeLimit,
    p_offset: safeOffset,
  });
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) throw new Error(data.error || 'search_failed');
  return data;
}

export async function shareCrushMainProfile(matchId, confirm = true) {
  if (!matchId) throw new Error('missing_match_id');
  const { data, error } = await supabase.rpc('dating_share_main_profile', {
    p_match_id: matchId,
    p_confirm: Boolean(confirm),
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export function parseCrushProfileShareBody(body) {
  if (typeof body !== 'string') return null;
  const trimmed = body.trim();
  if (!trimmed || !trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object') return null;
    const rawId = parsed.profile_id;
    if (rawId === null || rawId === undefined || String(rawId).trim() === '') {
      return null;
    }
    return {
      profile_id: rawId,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      avatar_url: typeof parsed.avatar_url === 'string' ? parsed.avatar_url : null,
      verified: Boolean(parsed.verified),
    };
  } catch {
    return null;
  }
}

export async function swipeCrushCard(targetPlayerId, direction) {
  const { data, error } = await supabase.rpc('dating_swipe_card', {
    p_target_player_id: targetPlayerId,
    p_direction: direction,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function rewindCrushPass() {
  const { data, error } = await supabase.rpc('dating_rewind_last_pass');
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function resetCrushPassedCards() {
  const { data, error } = await supabase.rpc('dating_reset_passed_cards');
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function listCrushMatchesAndLikes() {
  const { data, error } = await supabase.rpc('dating_list_matches_and_likes');
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) throw new Error(data.error || 'matches_failed');
  return data;
}

export async function getCrushMessages(matchId) {
  const { data, error } = await supabase.rpc('dating_get_messages', {
    p_match_id: matchId,
  });
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) throw new Error(data.error || 'messages_failed');
  return data;
}

export async function sendCrushMessage(matchId, body, kind = 'text') {
  const { data, error } = await supabase.rpc('dating_send_message', {
    p_match_id: matchId,
    p_body: body,
    p_kind: kind,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function unlockCrushFeature(feature, matchId = null) {
  const { data, error } = await supabase.rpc('dating_unlock_feature', {
    p_feature: feature,
    p_match_id: matchId,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function subscribeCrushPlan(planCode) {
  const { data, error } = await supabase.rpc('dating_subscribe', {
    p_plan_code: planCode,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function toggleCrushFavorite(targetPlayerId) {
  const { data, error } = await supabase.rpc('dating_toggle_favorite', {
    p_target_player_id: targetPlayerId,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function openCrushChatThread(targetPlayerId) {
  const { data, error } = await supabase.rpc('dating_open_chat_thread', {
    p_target_player_id: targetPlayerId,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function adminUpdateCrushEconomy(patch = {}) {
  const { data, error } = await supabase.rpc('admin_update_crush_economy', {
    p_patch: patch,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function setCrushPersonPhotoPermission(targetPlayerId, accessState) {
  const { data, error } = await supabase.rpc('dating_set_person_photo_permission', {
    p_target_player_id: targetPlayerId,
    p_access_state: accessState,
  });
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) throw new Error(data.error || 'permission_failed');
  return data;
}

export async function blockOrReportCrushPlayer(targetPlayerId, action, reason = '', details = '') {
  const { data, error } = await supabase.rpc('dating_block_or_report', {
    p_target_player_id: targetPlayerId,
    p_action: action,
    p_reason: reason,
    p_details: details,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function pauseOrDeleteCrushCard(action) {
  const { data, error } = await supabase.rpc('dating_pause_or_delete', {
    p_action: action,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function adminManageCrushGame(action, payload = {}) {
  const { data, error } = await supabase.rpc('admin_dating_game_manage', {
    p_action: action,
    p_payload: payload,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export const CRUSH_UNREAD_EVENT = 'famo-crush-unread-changed';

export function emitCrushUnreadChanged(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CRUSH_UNREAD_EVENT, { detail }));
  }
}

export async function getCrushUnreadSummary() {
  const { data, error } = await supabase.rpc('dating_get_unread_summary');
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function setCrushNotificationsEnabled(enabled) {
  const nextVal = Boolean(enabled);
  const { data, error } = await supabase.rpc('dating_set_notifications_enabled', {
    p_enabled: nextVal,
  });
  if (error) throw new Error(extractErrorCode(error));
  if (data && data.success === false) {
    throw new Error(data.error || 'update_notifications_failed');
  }
  emitCrushUnreadChanged({ notificationsEnabled: nextVal });
  return data;
}

export async function requestCrushAiReply(matchId, locale = 'ar') {
  if (!matchId) return { ok: false, skipped: 'missing_match_id' };
  const { data, error } = await supabase.functions.invoke('crush-ai-reply', {
    body: { matchId, locale },
  });
  if (error) {
    throw new Error(extractErrorCode(error));
  }
  return data;
}

export async function fetchCrushPreviewShowcase(limit = 16) {
  const safeLimit = Math.max(1, Math.min(20, Number(limit) || 16));
  const { data, error } = await supabase.rpc('dating_home_showcase', {
    p_limit: safeLimit,
  });
  if (error) throw new Error(extractErrorCode(error));
  return Array.isArray(data) ? data : [];
}

export async function getSharedCrushCard(playerId) {
  if (!playerId) throw new Error('card_not_found');
  const { data, error } = await supabase.rpc('dating_get_shared_card', {
    p_player_id: playerId,
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function adminListDatingBannedWords() {
  const { data, error } = await supabase.rpc('admin_list_dating_banned_words');
  if (error) throw new Error(extractErrorCode(error));
  return Array.isArray(data) ? data : [];
}

export async function adminAddDatingBannedWords(words = [], category = 'general') {
  const list = Array.isArray(words)
    ? words
    : String(words || '')
        .split(/[\n,;،]+/)
        .map((w) => w.trim())
        .filter(Boolean);
  const { data, error } = await supabase.rpc('admin_add_dating_banned_words', {
    p_words: list,
    p_category: category || 'general',
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}

export async function adminDeleteDatingBannedWord(id) {
  const { data, error } = await supabase.rpc('admin_delete_dating_banned_word', {
    p_id: Number(id),
  });
  if (error) throw new Error(extractErrorCode(error));
  return data;
}
