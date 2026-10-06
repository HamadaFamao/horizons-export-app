// Presentation only: no price, wallet, category or execution-class decisions.
export function giftMediaKind(url, type = '') {
  const hint = String(type).toLowerCase();
  if (/^(video\/)?(mp4|webm)$/.test(hint) || /\.(mp4|webm)([?#]|$)/i.test(url || '')) return 'video';
  if (/\.(json|lottie)([?#]|$)/i.test(url || '')) return 'legacy';
  return 'image';
}
export function giftPresentation(gift = {}) {
  const url = gift.animation_asset_url || gift.animation_url || gift.overlay_image_url || gift.icon_url || '';
  const duration = Number(gift.animation_duration_ms);
  return { url, fallback: gift.icon_url || '', kind: giftMediaKind(url, gift.animation_asset_type),
    animated: !!(gift.animation_asset_url || gift.animation_url) || /\.(gif|webp|mp4|webm)([?#]|$)/i.test(url),
    durationMs: Number.isFinite(duration) && duration > 0 ? Math.min(8000, Math.max(1000, duration)) : 3000 };
}
export function giftFrame(width, height, animated, surface = 'room', aspect = 1) {
  const w = Math.max(0, width), h = Math.max(0, height);
  // Keep art out of top identity/chrome and bottom chat/controls. On landscape
  // these insets shrink, rather than forcing overflow or cropping the artwork.
  const top = Math.min(surface === 'broadcast' ? 112 : 88, h * .18);
  const bottom = Math.min(surface === 'broadcast' ? 180 : 128, h * .25);
  const size = Math.max(0, Math.min(animated ? 320 : 192, w - 32, h - top - bottom));
  // Portrait art can use more vertical space without widening across seats.
  const tall = animated && aspect > 0 && aspect < .75;
  const frameHeight = tall ? Math.max(0, Math.min(420, h - top - bottom, (w - 32) / aspect)) : size;
  const frameWidth = tall ? frameHeight * aspect : size;
  return { size, width: frameWidth, height: frameHeight, left: w / 2, top: top + (h - top - bottom) / 2 };
}
