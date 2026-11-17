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
  return Math.max(8000, Math.min(15000, Number(reviewedMs) + 5000 || 8000));
}
export function giftPresentation(gift = {}) {
  const url = gift.animation_asset_url || gift.animation_url || gift.overlay_image_url || gift.icon_url || '';
  const duration = Number(gift.animation_duration_ms);
  return { url, fallback: gift.icon_url || '', kind: giftMediaKind(url, gift.animation_asset_type),
    animated: !!(gift.animation_asset_url || gift.animation_url) || /\.(gif|webp|mp4|webm|json|lottie)([?#]|$)/i.test(url),
    durationMs: Number.isFinite(duration) && duration > 0 ? Math.min(10000, Math.max(1000, duration)) : 3000 };
}
export function giftFrame(width, height, animated, surface = 'room', aspect = 1, profile = aspect < .75 ? 'PORTRAIT' : 'STANDARD', bottomInset = 0) {
  const w = Math.max(0, width), h = Math.max(0, height);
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
  if (animated && profile === 'PORTRAIT') {
    const ratio = aspect > 0 ? aspect : 1;
    frameHeight = Math.min(460, availableHeight, availableWidth / ratio);
    frameWidth = frameHeight * ratio;
  }
  return { size: Math.min(frameWidth, frameHeight), width: frameWidth, height: frameHeight,
    left: w / 2, top: surface === 'broadcast' ? h - bottom - frameHeight / 2
      : safeTop + availableHeight / 2, safeTop, safeBottom: h - bottom };
}
