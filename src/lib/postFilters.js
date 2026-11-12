/**
 * Shared, dependency-free styling helpers for posts (Studio preview + Feed playback).
 * Keep this file tiny: it is imported by both the Studio and the feed players.
 */

export const FILTER_PRESETS = [
  { id: 'none', css: 'none', labelKey: 'studio.filters.none', fallbackLabel: 'Original', swatch: 'linear-gradient(135deg,#94a3b8,#e2e8f0)' },
  { id: 'warm', css: 'sepia(0.25) saturate(1.3) hue-rotate(-10deg) brightness(1.04)', labelKey: 'studio.filters.warm', fallbackLabel: 'Warm', swatch: 'linear-gradient(135deg,#f59e0b,#fde68a)' },
  { id: 'cool', css: 'saturate(1.1) hue-rotate(15deg) brightness(1.02) contrast(1.05)', labelKey: 'studio.filters.cool', fallbackLabel: 'Cool', swatch: 'linear-gradient(135deg,#38bdf8,#c7d2fe)' },
  { id: 'vivid', css: 'saturate(1.7) contrast(1.1)', labelKey: 'studio.filters.vivid', fallbackLabel: 'Vivid', swatch: 'linear-gradient(135deg,#ec4899,#f97316)' },
  { id: 'vintage', css: 'sepia(0.5) contrast(0.95) brightness(1.05) saturate(0.85)', labelKey: 'studio.filters.vintage', fallbackLabel: 'Vintage', swatch: 'linear-gradient(135deg,#a16207,#e7d5b3)' },
  { id: 'fade', css: 'contrast(0.85) brightness(1.1) saturate(0.8)', labelKey: 'studio.filters.fade', fallbackLabel: 'Fade', swatch: 'linear-gradient(135deg,#cbd5e1,#f1f5f9)' },
  { id: 'bw', css: 'grayscale(1) contrast(1.1)', labelKey: 'studio.filters.bw', fallbackLabel: 'B&W', swatch: 'linear-gradient(135deg,#111827,#9ca3af)' },
  { id: 'noir', css: 'grayscale(1) contrast(1.4) brightness(0.9)', labelKey: 'studio.filters.noir', fallbackLabel: 'Noir', swatch: 'linear-gradient(135deg,#000000,#4b5563)' },
  { id: 'dramatic', css: 'contrast(1.35) saturate(1.2) brightness(0.92)', labelKey: 'studio.filters.dramatic', fallbackLabel: 'Dramatic', swatch: 'linear-gradient(135deg,#7f1d1d,#1e293b)' },
  { id: 'dreamy', css: 'brightness(1.1) saturate(1.2) contrast(0.9) blur(0.4px)', labelKey: 'studio.filters.dreamy', fallbackLabel: 'Dreamy', swatch: 'linear-gradient(135deg,#f0abfc,#bae6fd)' },
  { id: 'sunset', css: 'sepia(0.3) saturate(1.6) hue-rotate(-20deg) contrast(1.05)', labelKey: 'studio.filters.sunset', fallbackLabel: 'Sunset', swatch: 'linear-gradient(135deg,#f43f5e,#fb923c)' },
  { id: 'mint', css: 'saturate(1.2) hue-rotate(60deg) brightness(1.05)', labelKey: 'studio.filters.mint', fallbackLabel: 'Mint', swatch: 'linear-gradient(135deg,#34d399,#a7f3d0)' },
];

const FILTER_MAP = new Map(FILTER_PRESETS.map((preset) => [preset.id, preset]));

/**
 * @param {string|null|undefined} presetId
 * @returns {string} CSS `filter` value (`none` for unknown ids)
 */
export function getFilterCss(presetId) {
  return FILTER_MAP.get(String(presetId || 'none'))?.css || 'none';
}

export function isKnownFilterPreset(presetId) {
  return FILTER_MAP.has(String(presetId || ''));
}

/**
 * Overlay font size in pixels for a given container width.
 * `overlay.size` is a fraction (0..1) of the container width.
 */
export function overlayFontPx(overlay, containerWidthPx) {
  const size = Number(overlay?.size);
  const width = Number(containerWidthPx);
  if (!Number.isFinite(size) || !Number.isFinite(width) || width <= 0) return 16;
  return Math.max(8, Math.round(size * width));
}

export const OVERLAY_COLORS = ['#ffffff', '#000000', '#facc15', '#f43f5e', '#38bdf8', '#34d399', '#a78bfa'];
