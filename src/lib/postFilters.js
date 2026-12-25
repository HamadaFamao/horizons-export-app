/**
 * Shared styling & AI/Beauty filter helpers for Studio preview, Canvas baking, and Feed playback.
 */

let svgFiltersMounted = false;

export function ensureStudioSvgFilters() {
  if (svgFiltersMounted || typeof document === 'undefined' || !document.body) return;
  if (document.getElementById('famo-studio-svg-filters')) {
    svgFiltersMounted = true;
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.id = 'famo-studio-svg-filters';
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.cssText =
    'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;opacity:0;z-index:-1;';
  wrapper.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0">
    <defs>
      <!-- AI Cartoon: Cel-shaded discrete posterization + crisp comic edge pop -->
      <filter id="famo-svg-cartoon" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.65" result="smooth"/>
        <feComponentTransfer in="smooth" result="cel">
          <feFuncR type="discrete" tableValues="0.08 0.26 0.46 0.66 0.84 0.98"/>
          <feFuncG type="discrete" tableValues="0.08 0.26 0.46 0.66 0.84 0.98"/>
          <feFuncB type="discrete" tableValues="0.10 0.28 0.48 0.68 0.86 0.99"/>
        </feComponentTransfer>
        <feConvolveMatrix in="smooth" order="3" kernelMatrix="-1 -1 -1 -1 9 -1 -1 -1 -1" preserveAlpha="true" result="sharp"/>
        <feBlend in="cel" in2="sharp" mode="multiply"/>
      </filter>

      <!-- AI Anime: Vivid cel-luminance + luminous sakura sky tint -->
      <filter id="famo-svg-anime" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.45" result="soft"/>
        <feComponentTransfer in="soft" result="toned">
          <feFuncR type="table" tableValues="0.05 0.24 0.52 0.78 0.96 1.0"/>
          <feFuncG type="table" tableValues="0.04 0.22 0.49 0.75 0.93 0.99"/>
          <feFuncB type="table" tableValues="0.08 0.28 0.56 0.82 0.98 1.0"/>
        </feComponentTransfer>
        <feColorMatrix in="toned" type="saturate" values="1.45"/>
      </filter>

      <!-- Barbie Glam: Pastel rose-magenta studio grade + luminous skin highlights -->
      <filter id="famo-svg-barbie" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.55" result="silk"/>
        <feBlend in="SourceGraphic" in2="silk" mode="lighten" result="glow"/>
        <feColorMatrix in="glow" type="matrix" values="
          1.14 0.04 0.08 0 0.02
          0.01 0.98 0.05 0 0.01
          0.07 0.04 1.12 0 0.03
          0    0    0    1 0"/>
      </filter>

      <!-- AI Smooth Beauty: Soft-focus skin diffusion while preserving eye/hair detail -->
      <filter id="famo-svg-beauty" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="1.15" result="blurSkin"/>
        <feBlend in="SourceGraphic" in2="blurSkin" mode="screen" result="softGlow"/>
        <feComponentTransfer in="softGlow" result="balanced">
          <feFuncR type="gamma" amplitude="1" exponent="1.08" offset="0"/>
          <feFuncG type="gamma" amplitude="1" exponent="1.10" offset="0"/>
          <feFuncB type="gamma" amplitude="1" exponent="1.10" offset="0"/>
        </feComponentTransfer>
        <feComposite in="balanced" in2="SourceGraphic" operator="arithmetic" k1="0" k2="0.46" k3="0.54" k4="0"/>
      </filter>

      <!-- Glam Makeup: Rosy lip/cheek warmth + crisp lash contrast + silky complexion -->
      <filter id="famo-svg-makeup" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.75" result="velvet"/>
        <feComposite in="SourceGraphic" in2="velvet" operator="arithmetic" k1="0" k2="0.62" k3="0.38" k4="0" result="smoothBase"/>
        <feColorMatrix in="smoothBase" type="matrix" values="
          1.12 0.03 0.03 0 0.015
          0.00 1.00 0.02 0 0.005
          0.03 0.02 1.05 0 0.010
          0    0    0    1 0"/>
      </filter>
    </defs>
  </svg>`;
  document.body.appendChild(wrapper);
  svgFiltersMounted = true;
}

export const FILTER_PRESETS = [
  {
    id: 'none',
    group: 'all',
    css: 'none',
    canvasCss: 'none',
    labelKey: 'studio.filters.none',
    fallbackLabel: 'Original',
    swatch: 'linear-gradient(135deg,#94a3b8,#e2e8f0)',
  },
  // ✨ AI Style & Beauty/Makeup Filters
  {
    id: 'ai_beauty',
    group: 'ai',
    badge: '✨',
    css: 'url(#famo-svg-beauty) brightness(1.04) saturate(1.12)',
    canvasCss: 'brightness(1.07) contrast(0.95) saturate(1.14)',
    labelKey: 'studio.filters.ai_beauty',
    fallbackLabel: 'AI Beauty',
    swatch: 'linear-gradient(135deg,#fbcfe8,#fde68a,#fff1f2)',
  },
  {
    id: 'ai_makeup',
    group: 'ai',
    badge: '💄',
    css: 'url(#famo-svg-makeup) saturate(1.24) contrast(1.06)',
    canvasCss: 'saturate(1.28) contrast(1.07) brightness(1.04) hue-rotate(-4deg)',
    labelKey: 'studio.filters.ai_makeup',
    fallbackLabel: 'Makeup',
    swatch: 'linear-gradient(135deg,#fb7185,#f43f5e,#fda4af)',
  },
  {
    id: 'ai_porcelain',
    group: 'ai',
    badge: '🌸',
    css: 'brightness(1.09) contrast(0.94) saturate(1.08) hue-rotate(-4deg)',
    canvasCss: 'brightness(1.09) contrast(0.94) saturate(1.08) hue-rotate(-4deg)',
    labelKey: 'studio.filters.ai_porcelain',
    fallbackLabel: 'Porcelain',
    swatch: 'linear-gradient(135deg,#fdf2f8,#e0e7ff,#fce7f3)',
  },
  {
    id: 'ai_barbie',
    group: 'ai',
    badge: '💖',
    css: 'url(#famo-svg-barbie) saturate(1.48) hue-rotate(-12deg) brightness(1.05)',
    canvasCss: 'saturate(1.58) hue-rotate(-14deg) brightness(1.07) contrast(1.06)',
    labelKey: 'studio.filters.ai_barbie',
    fallbackLabel: 'Barbie',
    swatch: 'linear-gradient(135deg,#ec4899,#f472b6,#c084fc)',
  },
  {
    id: 'ai_cartoon',
    group: 'ai',
    badge: '🎨',
    css: 'url(#famo-svg-cartoon) saturate(1.65) contrast(1.18)',
    canvasCss: 'saturate(1.95) contrast(1.38) brightness(1.04)',
    labelKey: 'studio.filters.ai_cartoon',
    fallbackLabel: 'Cartoon',
    swatch: 'linear-gradient(135deg,#facc15,#f97316,#ec4899,#3b82f6)',
  },
  {
    id: 'ai_anime',
    group: 'ai',
    badge: '⚡',
    css: 'url(#famo-svg-anime) contrast(1.12) brightness(1.04)',
    canvasCss: 'saturate(1.72) contrast(1.18) brightness(1.05) hue-rotate(-6deg)',
    labelKey: 'studio.filters.ai_anime',
    fallbackLabel: 'Anime',
    swatch: 'linear-gradient(135deg,#8b5cf6,#ec4899,#38bdf8)',
  },
  // 🎬 Classic Color Grading Filters
  { id: 'warm', group: 'classic', css: 'sepia(0.25) saturate(1.3) hue-rotate(-10deg) brightness(1.04)', labelKey: 'studio.filters.warm', fallbackLabel: 'Warm', swatch: 'linear-gradient(135deg,#f59e0b,#fde68a)' },
  { id: 'cool', group: 'classic', css: 'saturate(1.1) hue-rotate(15deg) brightness(1.02) contrast(1.05)', labelKey: 'studio.filters.cool', fallbackLabel: 'Cool', swatch: 'linear-gradient(135deg,#38bdf8,#c7d2fe)' },
  { id: 'vivid', group: 'classic', css: 'saturate(1.7) contrast(1.1)', labelKey: 'studio.filters.vivid', fallbackLabel: 'Vivid', swatch: 'linear-gradient(135deg,#ec4899,#f97316)' },
  { id: 'vintage', group: 'classic', css: 'sepia(0.5) contrast(0.95) brightness(1.05) saturate(0.85)', labelKey: 'studio.filters.vintage', fallbackLabel: 'Vintage', swatch: 'linear-gradient(135deg,#a16207,#e7d5b3)' },
  { id: 'fade', group: 'classic', css: 'contrast(0.85) brightness(1.1) saturate(0.8)', labelKey: 'studio.filters.fade', fallbackLabel: 'Fade', swatch: 'linear-gradient(135deg,#cbd5e1,#f1f5f9)' },
  { id: 'bw', group: 'classic', css: 'grayscale(1) contrast(1.1)', labelKey: 'studio.filters.bw', fallbackLabel: 'B&W', swatch: 'linear-gradient(135deg,#111827,#9ca3af)' },
  { id: 'noir', group: 'classic', css: 'grayscale(1) contrast(1.4) brightness(0.9)', labelKey: 'studio.filters.noir', fallbackLabel: 'Noir', swatch: 'linear-gradient(135deg,#000000,#4b5563)' },
  { id: 'dramatic', group: 'classic', css: 'contrast(1.35) saturate(1.2) brightness(0.92)', labelKey: 'studio.filters.dramatic', fallbackLabel: 'Dramatic', swatch: 'linear-gradient(135deg,#7f1d1d,#1e293b)' },
  { id: 'dreamy', group: 'classic', css: 'brightness(1.1) saturate(1.2) contrast(0.9) blur(0.4px)', labelKey: 'studio.filters.dreamy', fallbackLabel: 'Dreamy', swatch: 'linear-gradient(135deg,#f0abfc,#bae6fd)' },
  { id: 'sunset', group: 'classic', css: 'sepia(0.3) saturate(1.6) hue-rotate(-20deg) contrast(1.05)', labelKey: 'studio.filters.sunset', fallbackLabel: 'Sunset', swatch: 'linear-gradient(135deg,#f43f5e,#fb923c)' },
  { id: 'mint', group: 'classic', css: 'saturate(1.2) hue-rotate(60deg) brightness(1.05)', labelKey: 'studio.filters.mint', fallbackLabel: 'Mint', swatch: 'linear-gradient(135deg,#34d399,#a7f3d0)' },
  // 🎥 Pro Cinema LUT Color Grading Filters
  { id: 'cinema_teal_orange', group: 'cinema', badge: '🎬', css: 'contrast(1.18) saturate(1.28) sepia(0.18) hue-rotate(-14deg) brightness(1.02)', canvasCss: 'contrast(1.18) saturate(1.28) sepia(0.18) hue-rotate(-14deg) brightness(1.02)', labelKey: 'studio.filters.cinema_teal_orange', fallbackLabel: 'Teal & Orange', swatch: 'linear-gradient(135deg,#0e7490,#0f172a,#f97316)' },
  { id: 'cinema_golden_hour', group: 'cinema', badge: '🌅', css: 'sepia(0.34) saturate(1.42) brightness(1.07) contrast(1.06) hue-rotate(-10deg)', canvasCss: 'sepia(0.34) saturate(1.42) brightness(1.07) contrast(1.06) hue-rotate(-10deg)', labelKey: 'studio.filters.cinema_golden_hour', fallbackLabel: 'Golden Hour', swatch: 'linear-gradient(135deg,#78350f,#f59e0b,#fef08a)' },
  { id: 'cinema_cyber_neon', group: 'cinema', badge: '⚡', css: 'contrast(1.25) saturate(1.65) hue-rotate(28deg) brightness(1.03)', canvasCss: 'contrast(1.25) saturate(1.65) hue-rotate(28deg) brightness(1.03)', labelKey: 'studio.filters.cinema_cyber_neon', fallbackLabel: 'Cyber Neon', swatch: 'linear-gradient(135deg,#06b6d4,#7c3aed,#ec4899)' },
  { id: 'cinema_film_35mm', group: 'cinema', badge: '🎞️', css: 'contrast(0.96) sepia(0.22) saturate(0.92) brightness(1.03)', canvasCss: 'contrast(0.96) sepia(0.22) saturate(0.92) brightness(1.03)', labelKey: 'studio.filters.cinema_film_35mm', fallbackLabel: '35mm Film', swatch: 'linear-gradient(135deg,#292524,#78716c,#e7e5e4)' },
  { id: 'cinema_arctic', group: 'cinema', badge: '❄️', css: 'saturate(0.86) brightness(1.08) contrast(1.12) hue-rotate(170deg)', canvasCss: 'saturate(0.86) brightness(1.08) contrast(1.12) hue-rotate(170deg)', labelKey: 'studio.filters.cinema_arctic', fallbackLabel: 'Arctic Frost', swatch: 'linear-gradient(135deg,#0c4a6e,#38bdf8,#e0f2fe)' },
  { id: 'cinema_velvet_rose', group: 'cinema', badge: '🌹', css: 'sepia(0.16) saturate(1.36) hue-rotate(-24deg) contrast(1.08) brightness(1.03)', canvasCss: 'sepia(0.16) saturate(1.36) hue-rotate(-24deg) contrast(1.08) brightness(1.03)', labelKey: 'studio.filters.cinema_velvet_rose', fallbackLabel: 'Velvet Rose', swatch: 'linear-gradient(135deg,#4c0519,#be123c,#fda4af)' },
];

const FILTER_MAP = new Map(FILTER_PRESETS.map((preset) => [preset.id, preset]));

/**
 * @param {string|null|undefined} presetId
 * @param {{ forCanvas?: boolean }} [options]
 * @returns {string} CSS `filter` value (`none` for unknown ids)
 */
export function getFilterCss(presetId, options = {}) {
  const preset = FILTER_MAP.get(String(presetId || 'none'));
  if (!preset) return 'none';
  if (options?.forCanvas) {
    return preset.canvasCss || preset.css || 'none';
  }
  if (typeof preset.css === 'string' && preset.css.includes('url(#')) {
    ensureStudioSvgFilters();
  }
  return preset.css || 'none';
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
