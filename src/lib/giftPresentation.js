// Presentation only: no price, wallet, category or execution-class decisions.
export function giftMediaKind(url, type = '') {
  const hint = String(type).toLowerCase();
  if (/^(video\/)?(mp4|webm)$/.test(hint) || /\.(mp4|webm)([?#]|$)/i.test(url || '')) return 'video';
  if (
    hint === 'application/json' ||
    /^(application\/)?(x-)?lottie(\+json)?$/.test(hint) ||
    /\.(json|lottie)([?#]|$)/i.test(url || '')
  ) {
    return 'legacy';
  }
  return 'image';
}
const SEAT_SLAP_GIFT_CODES = new Set(['FAMO_FLYING_SLIPPER', 'FAMO_OLD_SNEAKER']);
const SEAT_SLAP_GIFT_IDS = new Set([140, 141]);

export function isSeatSlapGift(gift = {}) {
  if (!gift || typeof gift !== 'object') return false;
  const code = String(gift.gift_code || gift.code || '').trim().toUpperCase();
  if (code && SEAT_SLAP_GIFT_CODES.has(code)) return true;
  const id = Number(gift.gift_id ?? gift.id);
  if (Number.isFinite(id) && SEAT_SLAP_GIFT_IDS.has(id)) return true;
  return false;
}

export function shouldPlayGiftRepeatSound(giftOrPayload = {}) {
  if (!giftOrPayload || typeof giftOrPayload !== 'object') return false;
  const explicit =
    giftOrPayload?.repeat_sound ?? giftOrPayload?.metadata?.presentation?.repeat_sound;
  if (typeof explicit === 'boolean') return explicit;
  return isSeatSlapGift(giftOrPayload);
}

// Existing metadata may opt in; legacy size/effect tiers are intentionally ignored.
// WEARABLE is reserved: unsupported profiles safely use ordinary presentation.
const catalogProfiles = { FIREWORK_BLOOM: 'EFFECT', GOLDEN_SPARK_FOUNTAIN: 'EFFECT',
  ROYAL_GOLDEN_LION: 'PORTRAIT', 'العاب ناريه': 'EFFECT' };
const legacyProfiles = { 5: 'PORTRAIT', 77: 'EFFECT', 84: 'EFFECT', 85: 'EFFECT' };
export function giftProfile(gift = {}, aspect = 1) {
  const explicit = String(gift.metadata?.presentation?.profile || '').toUpperCase();
  if (['STANDARD', 'EFFECT', 'PORTRAIT'].includes(explicit)) return explicit;
  return catalogProfiles[gift.gift_code || gift.code] || legacyProfiles[gift.gift_id || gift.id]
    || (aspect > 0 && aspect < .75 ? 'PORTRAIT' : 'STANDARD');
}
export function videoStallLimit(reviewedMs) {
  return Math.max(10000, Math.min(24000, Number(reviewedMs) + 6000 || 10000));
}

export function resolveVideoAlphaLayout(item = {}) {
  const raw =
    item?.video_alpha_layout ??
    item?.alpha_layout ??
    item?.alphaLayout ??
    item?.metadata?.presentation?.alpha_layout ??
    item?.metadata?.presentation?.alphaLayout ??
    item?.metadata?.alpha_layout ??
    item?.metadata?.alphaLayout;
  if (typeof raw !== 'string') return 'none';
  const normalized = raw.trim().toLowerCase().replace(/-/g, '_');
  if (normalized === 'sbs_rgb_alpha' || normalized === 'rgb_alpha_sbs') {
    return 'sbs_rgb_alpha';
  }
  return 'none';
}

export function resolveGiftStageMode(gift = {}) {
  const explicit = String(
    gift?.metadata?.presentation?.stage_mode ?? gift?.stage_mode ?? ''
  )
    .trim()
    .toLowerCase();
  if (explicit === 'cinematic_stage') return 'cinematic_stage';
  if (explicit === 'standard') return 'standard';

  const url =
    gift?.animation_asset_url || gift?.animation_url || gift?.overlay_image_url || gift?.icon_url || '';
  const kind = giftMediaKind(url, gift?.animation_asset_type);
  const alphaLayout = resolveVideoAlphaLayout(gift);
  const blendMode = String(
    gift?.metadata?.presentation?.blend_mode ?? gift?.metadata?.blend_mode ?? ''
  )
    .trim()
    .toLowerCase();
  if (kind === 'video' && alphaLayout === 'none' && blendMode === 'normal') {
    return 'cinematic_stage';
  }
  return 'standard';
}

export function giftPresentation(gift = {}) {
  const url = gift.animation_asset_url || gift.animation_url || gift.overlay_image_url || gift.icon_url || '';
  const duration = Number(gift.animation_duration_ms);
  return { url, fallback: gift.icon_url || '', kind: giftMediaKind(url, gift.animation_asset_type),
    animated: !!(gift.animation_asset_url || gift.animation_url) || /\.(gif|webp|mp4|webm|json|lottie)([?#]|$)/i.test(url),
    durationMs: Number.isFinite(duration) && duration > 0 ? Math.min(22000, Math.max(1000, duration)) : 3000 };
}

/**
 * Computes anchored cinema-theater dimensions for full-scene MP4/WebM gifts
 * (keeps Room mics & controls unobstructed while giving Royal/Large gifts dramatic scale).
 */
export function cinematicStageFrame(
  width,
  height,
  surface = 'room',
  aspect = 16 / 9,
  roomTier = 'large',
  chatBounds = null
) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;

  if (surface === 'broadcast') {
    const safeTop = Math.max(112, h * 0.34);
    const safeBottom = h - Math.min(168, h * 0.2);
    const availH = Math.max(120, safeBottom - safeTop);
    const availW = Math.max(180, w - 24);
    const maxW = Math.min(roomTier === 'royal' ? 760 : 620, availW * 0.96);
    const maxH = Math.min(roomTier === 'royal' ? 460 : 380, availH * 0.94);
    let frameWidth = maxW;
    let frameHeight = frameWidth / ratio;
    if (frameHeight > maxH) {
      frameHeight = maxH;
      frameWidth = frameHeight * ratio;
    }
    return {
      size: Math.min(frameWidth, frameHeight),
      width: frameWidth,
      height: frameHeight,
      left: w / 2,
      top: safeTop + availH * 0.5,
      safeTop,
      safeBottom,
    };
  }

  const safeTop = Math.min(88, h * 0.14);
  const safeBottom = h - Math.min(92, h * 0.14);
  const hasChat =
    chatBounds &&
    Number(chatBounds.height) >= 140 &&
    Number(chatBounds.width) >= 200;

  if (hasChat) {
    const cbW = Number(chatBounds.width);
    const cbH = Number(chatBounds.height);
    const cbLeft = Number(chatBounds.left) || 0;
    const cbTop = Number(chatBounds.top) || 0;
    const isRoyal = roomTier === 'royal';
    const maxW = isRoyal
      ? Math.min(780, Math.max(cbW * 0.96, w * 0.92), Math.max(200, w - 16))
      : Math.min(640, cbW * 0.94, Math.max(200, w - 16));
    const maxH = isRoyal
      ? Math.min(520, Math.max(cbH * 1.15, h * 0.56), Math.max(160, safeBottom - safeTop))
      : Math.min(420, cbH * 0.92, Math.max(140, safeBottom - safeTop));
    let frameWidth = maxW;
    let frameHeight = frameWidth / ratio;
    if (frameHeight > maxH) {
      frameHeight = maxH;
      frameWidth = frameHeight * ratio;
    }
    const desiredCenterY = isRoyal
      ? Math.min(safeBottom - frameHeight / 2, cbTop + cbH * 0.42)
      : cbTop + cbH / 2;
    const minTop = safeTop + frameHeight / 2;
    const maxTop = Math.max(minTop, safeBottom - frameHeight / 2);
    const clampedTop = Math.min(maxTop, Math.max(minTop, desiredCenterY));
    const desiredLeft = cbLeft + cbW / 2;
    const minLeft = frameWidth / 2 + 8;
    const maxLeft = Math.max(minLeft, w - frameWidth / 2 - 8);
    return {
      size: Math.min(frameWidth, frameHeight),
      width: frameWidth,
      height: frameHeight,
      left: Math.min(maxLeft, Math.max(minLeft, desiredLeft)),
      top: clampedTop,
      safeTop,
      safeBottom,
    };
  }

  const fallbackTop = h * 0.24;
  const fallbackBottom = h - Math.min(104, h * 0.15);
  const availH = Math.max(140, fallbackBottom - fallbackTop);
  const availW = Math.max(200, w - 20);
  const maxW = Math.min(roomTier === 'royal' ? 780 : 640, availW * 0.94);
  const maxH = Math.min(roomTier === 'royal' ? 480 : 400, availH * 0.9);
  let frameWidth = maxW;
  let frameHeight = frameWidth / ratio;
  if (frameHeight > maxH) {
    frameHeight = maxH;
    frameWidth = frameHeight * ratio;
  }
  return {
    size: Math.min(frameWidth, frameHeight),
    width: frameWidth,
    height: frameHeight,
    left: w / 2,
    top: fallbackTop + availH * 0.5,
    safeTop: fallbackTop,
    safeBottom: fallbackBottom,
  };
}
const ROOM_TIER_BOUNDS = {
  small: { maxWCap: 320, wRatio: 0.60, maxHCap: 320, hRatio: 0.46, yRatio: 0.54 },
  medium: { maxWCap: 480, wRatio: 0.78, maxHCap: 480, hRatio: 0.64, yRatio: 0.51 },
  large: { maxWCap: 660, wRatio: 0.92, maxHCap: 660, hRatio: 0.84, yRatio: 0.50 },
  royal: { maxWCap: 820, wRatio: 0.99, maxHCap: 840, hRatio: 0.96, yRatio: 0.50 },
};

export function resolveRoomGiftTier(gift = {}) {
  const g = gift || {};
  const cost = Number(g.cost || g.gift_cost || 0);
  if (
    g.display_size === 'fullscreen' ||
    g.effect_level === 'global' ||
    g.animation_type === 'fullscreen' ||
    cost >= 8000
  ) {
    return 'royal';
  }
  if (g.display_size === 'large' || g.effect_level === 'large' || cost >= 1000) {
    return 'large';
  }
  if (g.display_size === 'medium' || g.effect_level === 'medium' || cost >= 150) {
    return 'medium';
  }
  return 'small';
}

export function giftFrame(
  width,
  height,
  animated,
  surface = 'room',
  aspect = 1,
  profile = aspect < .75 ? 'PORTRAIT' : 'STANDARD',
  bottomInset = 0,
  roomTier = null
) {
  const w = Math.max(0, width), h = Math.max(0, height);
  if (surface === 'room' && roomTier && ROOM_TIER_BOUNDS[roomTier]) {
    const tier = ROOM_TIER_BOUNDS[roomTier];
    const safeTop = Math.min(84, h * 0.14);
    const safeBottom = h - Math.min(110, h * 0.18);
    const availH = Math.max(0, safeBottom - safeTop);
    const availW = Math.max(0, w - 16);
    const rawMaxW = Math.min(tier.maxWCap, availW * tier.wRatio);
    const maxW = !animated ? Math.min(rawMaxW, 240) : rawMaxW;
    const maxH = Math.min(tier.maxHCap, availH * tier.hRatio);
    const centerY = safeTop + availH * tier.yRatio;
    const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    let frameWidth = maxW;
    let frameHeight = frameWidth / ratio;
    if (frameHeight > maxH) {
      frameHeight = maxH;
      frameWidth = frameHeight * ratio;
    }
    const minTop = safeTop + frameHeight / 2;
    const maxTop = Math.max(minTop, safeBottom - frameHeight / 2);
    const clampedTop = Math.min(maxTop, Math.max(minTop, centerY));
    return {
      size: Math.min(frameWidth, frameHeight),
      width: frameWidth,
      height: frameHeight,
      left: w / 2,
      top: clampedTop,
      safeTop,
      safeBottom,
    };
  }
  const top = Math.min(surface === 'broadcast' ? 112 : 88, h * .18);
  const bottom = surface === 'broadcast'
    ? Math.min(h, Math.max(Math.min(180, Math.max(104, h * .20)), bottomInset))
    : Math.min(128, h * .25);
  // Live leaves the upper 40 percent to the broadcaster. Short surfaces shrink art,
  // not the control inset. Room keeps its centered safe-area placement.
  const safeTop = surface === 'broadcast' ? Math.max(top, h * .4) : top;
  const availableHeight = Math.max(0, h - bottom - safeTop);
  const availableWidth = Math.max(0, w - 32);
  const cap = !animated ? 192 : profile === 'EFFECT' ? 420 : 240;
  let frameWidth = Math.min(cap, availableWidth, availableHeight);
  let frameHeight = frameWidth;
  if (animated && profile === 'PORTRAIT' && aspect < 1.2) {
    const ratio = aspect > 0 ? aspect : 1;
    frameHeight = Math.min(460, availableHeight, availableWidth / ratio);
    frameWidth = frameHeight * ratio;
  } else if (animated && aspect >= 1.2) {
    frameWidth = Math.min(cap, availableWidth, availableHeight * aspect);
    frameHeight = frameWidth / aspect;
  }
  return { size: Math.min(frameWidth, frameHeight), width: frameWidth, height: frameHeight,
    left: w / 2, top: surface === 'broadcast' ? h - bottom - frameHeight / 2
      : safeTop + availableHeight / 2, safeTop, safeBottom: h - bottom };
}
