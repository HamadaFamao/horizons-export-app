import { isSeatSlapGift } from './giftPresentation.js';

export const calculateRewardLevel = (cost) => {
  if (cost < 10) return 1;
  if (cost < 50) return Math.ceil(cost / 10);
  if (cost < 100) return Math.ceil(cost / 20) + 2;
  return Math.ceil(cost / 50) + 4;
};

export function isBagGiftRecord(giftOrForm = {}) {
  return Boolean(giftOrForm?.bag_only || giftOrForm?.category === 'slot');
}

export function detectSuggestedAlphaLayout(fileOrUrl = '') {
  const target = String(fileOrUrl || '').trim();
  return /(?:^|[-_/])rgb[-_]?alpha\.(mp4|webm)([?#]|$)/i.test(target)
    ? 'sbs_rgb_alpha'
    : 'none';
}

function normalizeAlphaLayout(value) {
  if (typeof value !== 'string') return 'none';
  const normalized = value.trim().toLowerCase().replace(/-/g, '_');
  return normalized === 'sbs_rgb_alpha' || normalized === 'rgb_alpha_sbs'
    ? 'sbs_rgb_alpha'
    : 'none';
}

function normalizeStageMode(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'cinematic_stage' ? 'cinematic_stage' : 'standard';
}

function resolveDefaultRepeatSound(gift = {}) {
  const explicit = gift?.metadata?.presentation?.repeat_sound;
  if (typeof explicit === 'boolean') return explicit;
  return isSeatSlapGift(gift);
}

export function detectAnimationAssetType(fileOrUrl = '', explicitMime = '') {
  const mime = String(explicitMime || '').toLowerCase().trim();
  const target = String(fileOrUrl || '').toLowerCase();
  if (mime === 'video/mp4' || /\.mp4([?#]|$)/i.test(target)) return 'video/mp4';
  if (mime === 'video/webm' || /\.webm([?#]|$)/i.test(target)) return 'video/webm';
  if (mime === 'image/gif' || /\.gif([?#]|$)/i.test(target)) return 'image/gif';
  if (mime === 'application/json' || /\.json([?#]|$)/i.test(target)) return 'application/json';
  if (/lottie/.test(mime) || /\.lottie([?#]|$)/i.test(target)) return 'application/lottie+json';
  if (mime === 'image/webp' || /\.webp([?#]|$)/i.test(target)) return 'image/webp';
  if (mime === 'image/png' || /\.png([?#]|$)/i.test(target)) return 'image/png';
  if (mime === 'image/jpeg' || /\.(jpe?g)([?#]|$)/i.test(target)) return 'image/jpeg';
  if (mime === 'image/svg+xml' || /\.svg([?#]|$)/i.test(target)) return 'image/svg+xml';
  return mime || '';
}

function cloneJsonObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return JSON.parse(JSON.stringify(value));
}

function stableSortJson(value) {
  if (Array.isArray(value)) return value.map(stableSortJson);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = stableSortJson(value[key]);
    }
    return sorted;
  }
  return value;
}

function jsonEqual(a, b) {
  return JSON.stringify(stableSortJson(a || {})) === JSON.stringify(stableSortJson(b || {}));
}

function normalizeNullableText(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

function normalizeInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function parseTimestampMs(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function normalizeIsoTimestamp(value) {
  const ms = parseTimestampMs(value);
  return ms === null ? null : new Date(ms).toISOString();
}

function timestampsEqual(a, b) {
  return parseTimestampMs(a) === parseTimestampMs(b);
}

export function toDateTimeLocalValue(value) {
  const ms = parseTimestampMs(value);
  if (ms === null) return '';
  const d = new Date(ms);
  const year = String(d.getFullYear()).padStart(4, '0');
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDateTimeLocalValue(value) {
  return normalizeIsoTimestamp(value);
}

export function giftToFormState(gift = {}) {
  const liveAr = gift.metadata?.live_ar || {};
  return {
    code: gift.code ?? '',
    name_en: gift.name_en ?? '',
    name_ar: gift.name_ar ?? '',
    category: gift.category || 'general',
    is_vip_only: Boolean(gift.is_vip_only),
    is_lucky: Boolean(gift.is_lucky),
    is_exclusive: Boolean(gift.is_exclusive),
    exclusive_user_id: gift.exclusive_user_id ?? null,
    exclusive_valid_until: gift.exclusive_valid_until ?? null,
    bag_only: Boolean(gift.bag_only),
    cost: gift.cost ?? 0,
    gems_awarded: gift.gems_awarded ?? 0,
    reward_level: gift.reward_level ?? 0,
    icon_url: gift.icon_url ?? '',
    animation_asset_url: gift.animation_asset_url ?? '',
    animation_type: gift.animation_type || 'floating',
    animation_asset_type: gift.animation_asset_type ?? '',
    animation_duration_ms: gift.animation_duration_ms ?? 3000,
    effect_level: gift.effect_level || 'small',
    show_in_room_overlay: gift.show_in_room_overlay !== false,
    show_in_room_chat: gift.show_in_room_chat !== false,
    show_in_global_ticker: Boolean(gift.show_in_global_ticker),
    overlay_image_url: gift.overlay_image_url ?? '',
    ticker_image_url: gift.ticker_image_url ?? '',
    sound_key: gift.sound_key ?? '',
    repeat_sound: resolveDefaultRepeatSound(gift),
    blend_mode: gift.metadata?.presentation?.blend_mode === 'normal' ? 'normal' : 'screen',
    alpha_layout: normalizeAlphaLayout(
      gift.metadata?.presentation?.alpha_layout || gift.video_alpha_layout
    ),
    stage_mode:
      gift.metadata?.presentation?.stage_mode === 'cinematic_stage' ||
      (gift.metadata?.presentation?.blend_mode === 'normal' &&
        normalizeAlphaLayout(gift.metadata?.presentation?.alpha_layout || gift.video_alpha_layout) === 'none' &&
        /mp4|webm|video/i.test(String(gift.animation_asset_type || gift.animation_asset_url || '')))
        ? 'cinematic_stage'
        : 'standard',
    is_room_gift_enabled: gift.is_room_gift_enabled !== false,
    is_profile_gift_enabled: gift.is_profile_gift_enabled !== false,
    is_active: gift.is_active !== false,
    sort_order: gift.sort_order ?? 0,
    chat_unlock_hours: gift.chat_unlock_hours ?? 0,
    is_seasonal: Boolean(gift.is_seasonal),
    season_label_en: gift.season_label_en ?? '',
    season_label_ar: gift.season_label_ar ?? '',
    season_starts_at: gift.season_starts_at ?? null,
    season_ends_at: gift.season_ends_at ?? null,
    season_manual_active: Boolean(gift.season_manual_active),
    pin_priority: gift.pin_priority ?? 0,
    live_ar_enabled: Boolean(liveAr.enabled),
    live_ar_preset: liveAr.preset || 'royal_crown',
    live_ar_duration_ms: liveAr.durationMs ?? gift.animation_duration_ms ?? 8000,
    existingMetadata: cloneJsonObject(gift.metadata),
  };
}

export function buildGiftCreatePayload(form = {}) {
  const isBag = isBagGiftRecord(form);
  const rawCost = normalizeInt(form.cost, isBag ? 0 : 1);
  const cost = isBag ? Math.max(0, rawCost) : Math.max(1, rawCost || 1);
  const gems_awarded = Math.max(0, normalizeInt(form.gems_awarded, cost));
  const defaultRewardLevel = isBag && cost === 0 ? 0 : calculateRewardLevel(cost);
  const reward_level = Math.max(0, normalizeInt(form.reward_level, defaultRewardLevel));
  const isExclusive = Boolean(form.is_exclusive);
  const isSeasonal = Boolean(form.is_seasonal);

  const baseMeta = cloneJsonObject(form.existingMetadata);
  const nextStageMode = normalizeStageMode(form.stage_mode);
  const nextAlphaLayout =
    nextStageMode === 'cinematic_stage' ? 'none' : normalizeAlphaLayout(form.alpha_layout);
  baseMeta.presentation = {
    ...(baseMeta.presentation || {}),
    blend_mode: nextStageMode === 'cinematic_stage' ? 'normal' : form.blend_mode === 'normal' ? 'normal' : 'screen',
  };
  if (nextStageMode === 'cinematic_stage') {
    baseMeta.presentation.stage_mode = 'cinematic_stage';
    delete baseMeta.presentation.alpha_layout;
  } else {
    delete baseMeta.presentation.stage_mode;
    if (nextAlphaLayout === 'sbs_rgb_alpha') {
      baseMeta.presentation.alpha_layout = 'sbs_rgb_alpha';
    } else {
      delete baseMeta.presentation.alpha_layout;
    }
  }
  if (typeof form.repeat_sound === 'boolean') {
    baseMeta.presentation.repeat_sound = form.repeat_sound;
  }

  if (form.live_ar_enabled) {
    baseMeta.live_ar = {
      ...(baseMeta.live_ar || {}),
      enabled: true,
      preset: form.live_ar_preset || 'royal_crown',
      durationMs: Math.max(1000, normalizeInt(form.live_ar_duration_ms, 8000)),
    };
    baseMeta.tier_group = 'live_ar';
  } else {
    delete baseMeta.live_ar;
    if (!baseMeta.tier_group) {
      baseMeta.tier_group = cost < 100 ? 'small' : cost < 1000 ? 'medium' : 'grand';
    }
  }

  return {
    code: String(form.code ?? '').trim(),
    name_en: String(form.name_en ?? '').trim(),
    name_ar: normalizeNullableText(form.name_ar),
    cost,
    gems_awarded,
    sort_order: normalizeInt(form.sort_order, 0),
    reward_level,
    is_active: form.is_active !== false,
    is_room_gift_enabled: form.is_room_gift_enabled !== false,
    is_profile_gift_enabled: form.is_profile_gift_enabled !== false,
    icon_url: normalizeNullableText(form.icon_url),
    animation_type: form.animation_type || 'floating',
    animation_asset_url: normalizeNullableText(form.animation_asset_url),
    animation_asset_type: normalizeNullableText(form.animation_asset_type),
    animation_duration_ms: Math.max(
      1000,
      normalizeInt(form.live_ar_enabled ? form.live_ar_duration_ms : form.animation_duration_ms, 3000)
    ),
    effect_level: form.effect_level || 'small',
    overlay_image_url: normalizeNullableText(form.overlay_image_url),
    ticker_image_url: normalizeNullableText(form.ticker_image_url),
    sound_key: normalizeNullableText(form.sound_key),
    show_in_room_chat: form.show_in_room_chat !== false,
    show_in_room_overlay: form.show_in_room_overlay !== false,
    show_in_global_ticker: Boolean(form.show_in_global_ticker),
    category: form.category || 'general',
    is_vip_only: Boolean(form.is_vip_only),
    is_lucky: Boolean(form.is_lucky),
    is_exclusive: isExclusive,
    exclusive_user_id: isExclusive ? normalizeNullableText(form.exclusive_user_id) : null,
    exclusive_valid_until: isExclusive ? normalizeIsoTimestamp(form.exclusive_valid_until) : null,
    bag_only: Boolean(form.bag_only),
    chat_unlock_hours: Math.max(0, normalizeInt(form.chat_unlock_hours, 0)),
    is_seasonal: isSeasonal,
    season_label_en: isSeasonal ? normalizeNullableText(form.season_label_en) : null,
    season_label_ar: isSeasonal ? normalizeNullableText(form.season_label_ar) : null,
    season_starts_at: isSeasonal ? normalizeIsoTimestamp(form.season_starts_at) : null,
    season_ends_at: isSeasonal ? normalizeIsoTimestamp(form.season_ends_at) : null,
    season_manual_active: Boolean(isSeasonal && form.season_manual_active),
    pin_priority: normalizeInt(form.pin_priority, 0),
    metadata: baseMeta,
  };
}

export function buildGiftUpdatePatch(originalGift = {}, form = {}) {
  const patch = {};

  const origCode = String(originalGift.code ?? '').trim();
  const nextCode = String(form.code ?? '').trim();
  if (nextCode !== origCode) patch.code = nextCode;

  const origNameEn = String(originalGift.name_en ?? '').trim();
  const nextNameEn = String(form.name_en ?? '').trim();
  if (nextNameEn !== origNameEn) patch.name_en = nextNameEn;

  const nullableTextFields = [
    'name_ar',
    'icon_url',
    'animation_asset_url',
    'animation_asset_type',
    'overlay_image_url',
    'ticker_image_url',
    'sound_key',
  ];
  for (const field of nullableTextFields) {
    const origVal = normalizeNullableText(originalGift[field]);
    const nextVal = normalizeNullableText(form[field]);
    if (nextVal !== origVal) patch[field] = nextVal;
  }

  const defaultedTextFields = [
    ['category', 'general'],
    ['animation_type', 'floating'],
    ['effect_level', 'small'],
  ];
  for (const [field, fallback] of defaultedTextFields) {
    const origVal = originalGift[field] || fallback;
    const nextVal = form[field] || fallback;
    if (nextVal !== origVal) patch[field] = nextVal;
  }

  const isBag = isBagGiftRecord(form) || isBagGiftRecord(originalGift);
  const origCost = normalizeInt(originalGift.cost, 0);
  const rawNextCost = normalizeInt(form.cost, origCost);
  const nextCost = rawNextCost === origCost ? origCost : Math.max(isBag ? 0 : 1, rawNextCost);
  if (nextCost !== origCost) patch.cost = nextCost;

  const origGems = normalizeInt(originalGift.gems_awarded, 0);
  const nextGems = Math.max(0, normalizeInt(form.gems_awarded, origGems));
  if (nextGems !== origGems) patch.gems_awarded = nextGems;

  const origRewardLevel = normalizeInt(originalGift.reward_level, 0);
  const nextRewardLevel = Math.max(0, normalizeInt(form.reward_level, origRewardLevel));
  if (nextRewardLevel !== origRewardLevel) patch.reward_level = nextRewardLevel;

  const origSortOrder = normalizeInt(originalGift.sort_order, 0);
  const nextSortOrder = normalizeInt(form.sort_order, origSortOrder);
  if (nextSortOrder !== origSortOrder) patch.sort_order = nextSortOrder;

  const origChatUnlock = normalizeInt(originalGift.chat_unlock_hours, 0);
  const nextChatUnlock = Math.max(0, normalizeInt(form.chat_unlock_hours, origChatUnlock));
  if (nextChatUnlock !== origChatUnlock) patch.chat_unlock_hours = nextChatUnlock;

  const origDuration = normalizeInt(originalGift.animation_duration_ms, 3000);
  const nextDuration = Math.max(
    1000,
    normalizeInt(
      form.live_ar_enabled ? form.live_ar_duration_ms : form.animation_duration_ms,
      origDuration
    )
  );
  if (nextDuration !== origDuration) patch.animation_duration_ms = nextDuration;

  const defaultTrueBooleans = [
    'is_active',
    'is_room_gift_enabled',
    'is_profile_gift_enabled',
    'show_in_room_chat',
    'show_in_room_overlay',
  ];
  for (const field of defaultTrueBooleans) {
    const origVal = originalGift[field] !== false;
    const nextVal = form[field] !== false;
    if (nextVal !== origVal) patch[field] = nextVal;
  }

  const defaultFalseBooleans = [
    'show_in_global_ticker',
    'is_vip_only',
    'is_lucky',
    'is_exclusive',
    'bag_only',
    'is_seasonal',
  ];
  for (const field of defaultFalseBooleans) {
    const origVal = Boolean(originalGift[field]);
    const nextVal = Boolean(form[field]);
    if (nextVal !== origVal) patch[field] = nextVal;
  }

  const nextIsExclusive = Boolean(form.is_exclusive);
  const origExclusiveUserId = normalizeNullableText(originalGift.exclusive_user_id);
  const nextExclusiveUserId = nextIsExclusive ? normalizeNullableText(form.exclusive_user_id) : null;
  if (nextExclusiveUserId !== origExclusiveUserId) {
    patch.exclusive_user_id = nextExclusiveUserId;
  }

  const nextExclusiveValidUntil = nextIsExclusive ? normalizeIsoTimestamp(form.exclusive_valid_until) : null;
  if (!timestampsEqual(originalGift.exclusive_valid_until, nextExclusiveValidUntil)) {
    patch.exclusive_valid_until = nextExclusiveValidUntil;
  }

  const nextIsSeasonal = Boolean(form.is_seasonal);
  const origSeasonLabelEn = normalizeNullableText(originalGift.season_label_en);
  const nextSeasonLabelEn = nextIsSeasonal ? normalizeNullableText(form.season_label_en) : null;
  if (nextSeasonLabelEn !== origSeasonLabelEn) {
    patch.season_label_en = nextSeasonLabelEn;
  }

  const origSeasonLabelAr = normalizeNullableText(originalGift.season_label_ar);
  const nextSeasonLabelAr = nextIsSeasonal ? normalizeNullableText(form.season_label_ar) : null;
  if (nextSeasonLabelAr !== origSeasonLabelAr) {
    patch.season_label_ar = nextSeasonLabelAr;
  }

  const nextSeasonStartsAt = nextIsSeasonal ? normalizeIsoTimestamp(form.season_starts_at) : null;
  if (!timestampsEqual(originalGift.season_starts_at, nextSeasonStartsAt)) {
    patch.season_starts_at = nextSeasonStartsAt;
  }

  const nextSeasonEndsAt = nextIsSeasonal ? normalizeIsoTimestamp(form.season_ends_at) : null;
  if (!timestampsEqual(originalGift.season_ends_at, nextSeasonEndsAt)) {
    patch.season_ends_at = nextSeasonEndsAt;
  }

  const origSeasonManualActive = Boolean(originalGift.season_manual_active);
  const nextSeasonManualActive = Boolean(nextIsSeasonal && form.season_manual_active);
  if (nextSeasonManualActive !== origSeasonManualActive) {
    patch.season_manual_active = nextSeasonManualActive;
  }

  const origPinPriority = normalizeInt(originalGift.pin_priority, 0);
  const nextPinPriority = normalizeInt(form.pin_priority, origPinPriority);
  if (nextPinPriority !== origPinPriority) {
    patch.pin_priority = nextPinPriority;
  }

  const origMeta = cloneJsonObject(originalGift.metadata);
  const nextMeta = cloneJsonObject(originalGift.metadata);

  const origStageMode = normalizeStageMode(origMeta.presentation?.stage_mode);
  const nextStageMode =
    form.stage_mode === undefined ? origStageMode : normalizeStageMode(form.stage_mode);
  const origBlend = origMeta.presentation?.blend_mode === 'normal' ? 'normal' : 'screen';
  const nextBlend =
    nextStageMode === 'cinematic_stage'
      ? 'normal'
      : form.blend_mode === 'normal'
        ? 'normal'
        : 'screen';
  const origAlpha = normalizeAlphaLayout(
    origMeta.presentation?.alpha_layout || originalGift.video_alpha_layout
  );
  const nextAlpha =
    nextStageMode === 'cinematic_stage'
      ? 'none'
      : form.alpha_layout === undefined
        ? origAlpha
        : normalizeAlphaLayout(form.alpha_layout);
  const origRepeat = resolveDefaultRepeatSound(originalGift);
  const nextRepeat =
    typeof form.repeat_sound === 'boolean' ? form.repeat_sound : origRepeat;
  if (
    nextStageMode !== origStageMode ||
    nextBlend !== origBlend ||
    nextAlpha !== origAlpha ||
    nextRepeat !== origRepeat ||
    origMeta.presentation
  ) {
    nextMeta.presentation = {
      ...(nextMeta.presentation || {}),
      blend_mode: nextBlend,
    };
    if (nextStageMode === 'cinematic_stage') {
      nextMeta.presentation.stage_mode = 'cinematic_stage';
      delete nextMeta.presentation.alpha_layout;
    } else {
      delete nextMeta.presentation.stage_mode;
      if (nextAlpha === 'sbs_rgb_alpha') {
        nextMeta.presentation.alpha_layout = 'sbs_rgb_alpha';
      } else if (nextAlpha !== origAlpha) {
        delete nextMeta.presentation.alpha_layout;
      }
    }
    if (nextRepeat !== origRepeat) {
      nextMeta.presentation.repeat_sound = nextRepeat;
    }
  }

  if (form.live_ar_enabled) {
    nextMeta.live_ar = {
      ...(origMeta.live_ar || {}),
      enabled: true,
      preset: form.live_ar_preset || 'royal_crown',
      durationMs: Math.max(1000, normalizeInt(form.live_ar_duration_ms, 8000)),
    };
    nextMeta.tier_group = 'live_ar';
  } else if (origMeta.live_ar) {
    delete nextMeta.live_ar;
    if (nextMeta.tier_group === 'live_ar') {
      nextMeta.tier_group = nextCost < 100 ? 'small' : nextCost < 1000 ? 'medium' : 'grand';
    }
  }

  if (!jsonEqual(nextMeta, origMeta)) {
    patch.metadata = nextMeta;
  }

  return patch;
}
