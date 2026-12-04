/**
 * Real-Time 478-Landmark Face AR, Precision Makeup, Wearable Accessories & Presenter Style Engine.
 * Powered by MediaPipe Tasks Vision (`FaceLandmarker`) served from external static media storage.
 */
import {
  MEETING_WASM_BASE_URL,
  MEETING_FACE_LANDMARKER_URL,
} from '@/lib/mediaStorageAssets';

export const STYLE_EFFECT_PRESETS = [
  { id: 'none', icon: '🎥', labelKey: 'studio_ai.ar.style_none', defaultLabel: 'Natural' },
  { id: 'cartoon_3d', icon: '🎨', labelKey: 'studio_ai.ar.style_cartoon_3d', defaultLabel: '3D Cartoon' },
  { id: 'comic_pop', icon: '💥', labelKey: 'studio_ai.ar.style_comic_pop', defaultLabel: 'Comic Pop' },
  { id: 'anime_studio', icon: '🌸', labelKey: 'studio_ai.ar.style_anime_studio', defaultLabel: 'Anime Cel' },
  { id: 'neon_cyber', icon: '⚡', labelKey: 'studio_ai.ar.style_neon_cyber', defaultLabel: 'Neon Aura' },
  { id: 'sketch_ink', icon: '✏️', labelKey: 'studio_ai.ar.style_sketch_ink', defaultLabel: 'Ink Sketch' },
  { id: 'golden_glam', icon: '✨', labelKey: 'studio_ai.ar.style_golden_glam', defaultLabel: '24K Glow' },
];

export const MAKEUP_PRESETS = [
  {
    id: 'none',
    icon: '🚫',
    labelKey: 'studio_ai.ar.makeup_none',
    defaultLabel: 'No Makeup',
    swatch: '#e2e8f0',
  },
  {
    id: 'soft_glam',
    icon: '🌷',
    labelKey: 'studio_ai.ar.makeup_soft_glam',
    defaultLabel: 'Soft Glam',
    swatch: '#f472b6',
    liveClean: true,
    lipColor: 'rgba(210, 82, 122, 0.44)',
    lipGloss: true,
    blushColor: 'rgba(235, 118, 146, 0.19)',
    eyeshadowColor: 'rgba(182, 128, 142, 0.16)',
    linerColor: 'rgba(38, 24, 28, 0.52)',
    linerWing: 0.08,
    highlight: 0.18,
  },
  {
    id: 'ruby_queen',
    icon: '💄',
    labelKey: 'studio_ai.ar.makeup_ruby_queen',
    defaultLabel: 'Ruby Red',
    swatch: '#dc2626',
    liveClean: true,
    lipColor: 'rgba(176, 26, 52, 0.52)',
    lipGloss: true,
    blushColor: 'rgba(218, 76, 98, 0.20)',
    eyeshadowColor: 'rgba(165, 108, 96, 0.18)',
    linerColor: 'rgba(22, 16, 20, 0.65)',
    linerWing: 0.14,
    highlight: 0.20,
  },
  {
    id: 'barbie_doll',
    icon: '🎀',
    labelKey: 'studio_ai.ar.makeup_barbie_doll',
    defaultLabel: 'Barbie Glam',
    swatch: '#ec4899',
    lipColor: 'rgba(220, 66, 142, 0.48)',
    lipGloss: true,
    blushColor: 'rgba(242, 114, 174, 0.22)',
    eyeshadowColor: 'rgba(202, 88, 212, 0.20)',
    linerColor: 'rgba(30, 18, 36, 0.62)',
    linerWing: 0.14,
    highlight: 0.22,
  },
  {
    id: 'arabian_kohl',
    icon: '🌙',
    labelKey: 'studio_ai.ar.makeup_arabian_kohl',
    defaultLabel: 'Arabian Kohl',
    swatch: '#7c2d12',
    lipColor: 'rgba(142, 52, 76, 0.48)',
    lipGloss: false,
    blushColor: 'rgba(188, 96, 78, 0.18)',
    eyeshadowColor: 'rgba(98, 66, 54, 0.20)',
    linerColor: 'rgba(18, 16, 20, 0.68)',
    linerWing: 0.16,
    kohlLower: false,
    highlight: 0.16,
  },
  {
    id: 'nude_velvet',
    icon: '🤎',
    labelKey: 'studio_ai.ar.makeup_nude_velvet',
    defaultLabel: 'Nude Velvet',
    swatch: '#b45309',
    liveClean: true,
    lipColor: 'rgba(158, 86, 72, 0.44)',
    lipGloss: false,
    blushColor: 'rgba(196, 114, 86, 0.17)',
    eyeshadowColor: 'rgba(142, 98, 78, 0.17)',
    linerColor: 'rgba(46, 30, 24, 0.54)',
    linerWing: 0.09,
    highlight: 0.15,
  },
  {
    id: 'porcelain_glow',
    icon: '💎',
    labelKey: 'studio_ai.ar.makeup_porcelain_glow',
    defaultLabel: 'Glass Skin',
    swatch: '#fb7185',
    liveClean: true,
    lipColor: 'rgba(225, 96, 114, 0.38)',
    lipGloss: true,
    blushColor: 'rgba(238, 134, 146, 0.17)',
    eyeshadowColor: 'rgba(232, 174, 156, 0.14)',
    linerColor: 'rgba(54, 36, 38, 0.45)',
    linerWing: 0.06,
    highlight: 0.24,
  },
];

export const AR_ACCESSORY_PRESETS = [
  { id: 'none', icon: '🚫', labelKey: 'studio_ai.ar.acc_none', defaultLabel: 'None' },
  { id: 'royal_crown', icon: '👑', labelKey: 'studio_ai.ar.acc_royal_crown', defaultLabel: 'Royal Crown' },
  { id: 'aviator_gold', icon: '🕶️', labelKey: 'studio_ai.ar.acc_aviator_gold', defaultLabel: 'Luxury Shades' },
  { id: 'heart_glasses', icon: '💖', labelKey: 'studio_ai.ar.acc_heart_glasses', defaultLabel: 'Heart Glasses' },
  { id: 'cyber_visor', icon: '🥽', labelKey: 'studio_ai.ar.acc_cyber_visor', defaultLabel: 'Cyber Visor' },
  { id: 'cat_ears', icon: '🐱', labelKey: 'studio_ai.ar.acc_cat_ears', defaultLabel: 'Cat Ears' },
  { id: 'butterfly_halo', icon: '🦋', labelKey: 'studio_ai.ar.acc_butterfly_halo', defaultLabel: 'Butterfly Halo' },
  { id: 'masquerade', icon: '🎭', labelKey: 'studio_ai.ar.acc_masquerade', defaultLabel: 'Gold Mask' },
  { id: 'starlight_tiara', icon: '✨', labelKey: 'studio_ai.ar.acc_starlight_tiara', defaultLabel: 'Star Tiara' },
  { id: 'shoulder_dragon', icon: '🐉', labelKey: 'phase8.ar.acc_shoulder_dragon', defaultLabel: 'Guardian Dragon' },
  { id: 'royal_mantle', icon: '👑', labelKey: 'phase8.ar.acc_royal_mantle', defaultLabel: 'Royal Cape' },
];

export const DEFAULT_AR_EFFECTS = Object.freeze({
  styleEffect: 'none',
  makeupPreset: 'none',
  makeupIntensity: 78,
  accessory: 'none',
  interactiveExpressions: true,
});

export function hasActiveArEffects(arConfig) {
  if (!arConfig) return false;
  return Boolean(
    (arConfig.styleEffect && arConfig.styleEffect !== 'none') ||
      (arConfig.makeupPreset && arConfig.makeupPreset !== 'none') ||
      (arConfig.accessory && arConfig.accessory !== 'none')
  );
}

export function needsFaceLandmarker(arConfig) {
  if (!arConfig) return false;
  return Boolean(
    (arConfig.makeupPreset && arConfig.makeupPreset !== 'none') ||
      (arConfig.accessory && arConfig.accessory !== 'none')
  );
}

export function getStyleEffectCssFilter(styleEffect) {
  switch (styleEffect) {
    case 'cartoon_3d':
      return 'saturate(1.42) contrast(1.12) brightness(1.04)';
    case 'comic_pop':
      return 'saturate(1.62) contrast(1.24) brightness(1.03)';
    case 'anime_studio':
      return 'saturate(1.38) contrast(1.08) brightness(1.06) hue-rotate(-4deg)';
    case 'neon_cyber':
      return 'saturate(1.45) contrast(1.18) brightness(0.96) hue-rotate(8deg)';
    case 'sketch_ink':
      return 'grayscale(0.88) contrast(1.28) brightness(1.08)';
    case 'golden_glam':
      return 'saturate(1.22) contrast(1.06) brightness(1.05) sepia(0.18)';
    default:
      return '';
  }
}

// MediaPipe FaceMesh 478 canonical landmark indices
const OUTER_LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const INNER_LIPS = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
const LEFT_UPPER_LID = [33, 246, 161, 160, 159, 158, 157, 173, 133];
const RIGHT_UPPER_LID = [362, 398, 384, 385, 386, 387, 388, 466, 263];
const LEFT_LOWER_LID = [33, 7, 163, 144, 145, 153, 154, 155, 133];
const RIGHT_LOWER_LID = [362, 382, 381, 380, 374, 373, 390, 249, 263];

let landmarkerInstance = null;
let landmarkerInitPromise = null;
let landmarkerFailed = false;
let lastFaceTsMs = 0;
const landmarkerListeners = new Set();

// Temporal smoothing, frame-paced detection & expression particles state
let smoothedFaces = [];
let lastBlendshapes = [];
let lastDetectWallMs = 0;
let lastDetectSignature = '';
let expressionParticles = [];
let lastParticleSpawnMs = 0;

// Lightweight offscreen scratch buffers (256px face-detect input + 160px fast cel-shading buffer)
let detectCanvas = null;
let detectCtx = null;
let edgeCanvas = null;
let edgeCtx = null;
let edgeOutImageData = null;
let lastStyleComputeMs = 0;
let lastStyleEffectCached = '';

const DETECT_MAX_DIM = 160;
const MIN_DETECT_INTERVAL_MS = 100; // ~10fps neural inference, smooth interpolated landmark rendering
const MIN_STYLE_INTERVAL_MS = 32; // ~30fps cel-edge refresh, 60fps GPU bilinear composite

function notifyLandmarkerListeners() {
  landmarkerListeners.forEach((fn) => {
    try {
      fn({
        ready: Boolean(landmarkerInstance),
        loading: Boolean(landmarkerInitPromise),
        failed: Boolean(landmarkerFailed),
      });
    } catch {
      /* ignore listener errors */
    }
  });
}

export function isFaceLandmarkerReady() {
  return Boolean(landmarkerInstance);
}

export function isFaceLandmarkerLoading() {
  return Boolean(landmarkerInitPromise);
}

export function subscribeFaceLandmarker(listener) {
  if (typeof listener !== 'function') return () => {};
  landmarkerListeners.add(listener);
  return () => {
    landmarkerListeners.delete(listener);
  };
}

export function resetFaceArState() {
  smoothedFaces = [];
  lastBlendshapes = [];
  lastDetectWallMs = 0;
  lastDetectSignature = '';
  expressionParticles = [];
  lastStyleComputeMs = 0;
  lastStyleEffectCached = '';
}

export function preloadFaceLandmarkerIdle() {
  if (landmarkerInstance || landmarkerInitPromise || landmarkerFailed || typeof window === 'undefined') {
    return;
  }
  const trigger = () => {
    void ensureFaceLandmarker().catch(() => {});
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(trigger, { timeout: 900 });
  } else {
    window.setTimeout(trigger, 220);
  }
}

function nextFaceTimestampMs() {
  const now = Math.floor(typeof performance !== 'undefined' ? performance.now() : Date.now());
  lastFaceTsMs = now > lastFaceTsMs ? now : lastFaceTsMs + 1;
  return lastFaceTsMs;
}

function ensureDetectScratch(srcW, srcH) {
  const scale = Math.min(1, DETECT_MAX_DIM / Math.max(1, Math.max(srcW, srcH)));
  const dw = Math.max(96, Math.round(srcW * scale));
  const dh = Math.max(96, Math.round(srcH * scale));
  if (!detectCanvas || detectCanvas.width !== dw || detectCanvas.height !== dh) {
    detectCanvas = document.createElement('canvas');
    detectCanvas.width = dw;
    detectCanvas.height = dh;
    detectCtx = detectCanvas.getContext('2d', { alpha: false });
  }
}

function ensureEdgeScratch(w, h) {
  const scale = Math.min(1, 240 / Math.max(1, Math.max(w, h)));
  const ew = Math.max(96, Math.min(180, Math.round(w * scale)));
  const eh = Math.max(96, Math.min(260, Math.round(h * scale)));
  if (!edgeCanvas || edgeCanvas.width !== ew || edgeCanvas.height !== eh) {
    edgeCanvas = document.createElement('canvas');
    edgeCanvas.width = ew;
    edgeCanvas.height = eh;
    edgeCtx = edgeCanvas.getContext('2d', { willReadFrequently: true });
    edgeOutImageData = edgeCtx.createImageData(ew, eh);
    lastStyleEffectCached = '';
  }
}

/**
 * Lazily initializes the singleton MediaPipe FaceLandmarker (`runningMode: 'VIDEO'`).
 */
export function ensureFaceLandmarker() {
  if (landmarkerInstance) return Promise.resolve(landmarkerInstance);
  if (landmarkerFailed || typeof document === 'undefined') return Promise.resolve(null);
  if (landmarkerInitPromise) return landmarkerInitPromise;

  landmarkerInitPromise = (async () => {
    notifyLandmarkerListeners();
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(MEETING_WASM_BASE_URL);
      let lm = null;
      try {
        lm = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEETING_FACE_LANDMARKER_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
      } catch {
        lm = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEETING_FACE_LANDMARKER_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
      }
      landmarkerInstance = lm;
      return lm;
    } catch (err) {
      console.warn('[FaceArEngine] FaceLandmarker unavailable:', err);
      landmarkerFailed = true;
      return null;
    } finally {
      landmarkerInitPromise = null;
      notifyLandmarkerListeners();
    }
  })();

  return landmarkerInitPromise;
}

function getBlendshapeScore(blendshapes, categoryName) {
  const cats = blendshapes?.categories;
  if (!Array.isArray(cats)) return 0;
  for (let i = 0; i < cats.length; i += 1) {
    if (cats[i].categoryName === categoryName) return Number(cats[i].score) || 0;
  }
  return 0;
}

function stabilizeLandmarks(rawFaces) {
  if (!Array.isArray(rawFaces) || rawFaces.length === 0) {
    smoothedFaces = [];
    return [];
  }
  const alpha = 0.56;
  const next = rawFaces.map((pts, fIdx) => {
    const prev = smoothedFaces[fIdx];
    if (!prev || prev.length !== pts.length) {
      return pts.map((p) => ({ x: p.x, y: p.y, z: p.z || 0 }));
    }
    return pts.map((p, i) => ({
      x: prev[i].x + (p.x - prev[i].x) * alpha,
      y: prev[i].y + (p.y - prev[i].y) * alpha,
      z: (prev[i].z || 0) + ((p.z || 0) - (prev[i].z || 0)) * alpha,
    }));
  });
  smoothedFaces = next;
  return next;
}

// ---------------------------------------------------------------------------
// 1. Presenter Cartoon / Stylized Canvas Passes (Fast 60fps Cel-Shading & Glow)
// ---------------------------------------------------------------------------

function applyPresenterStylePass(ctx, width, height, styleEffect, nowMs = 0) {
  if (!styleEffect || styleEffect === 'none') {
    lastStyleEffectCached = '';
    return;
  }

  if (styleEffect === 'golden_glam') {
    ctx.save();
    const g = ctx.createRadialGradient(
      width * 0.5,
      height * 0.36,
      width * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    g.addColorStop(0, 'rgba(255, 224, 150, 0.22)');
    g.addColorStop(0.55, 'rgba(251, 146, 60, 0.10)');
    g.addColorStop(1, 'rgba(15, 23, 42, 0.24)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return;
  }

  ensureEdgeScratch(width, height);
  if (!edgeCtx || !edgeOutImageData) return;

  const ew = edgeCanvas.width;
  const eh = edgeCanvas.height;
  const isNeon = styleEffect === 'neon_cyber';
  const isSketch = styleEffect === 'sketch_ink';
  const isComic = styleEffect === 'comic_pop';
  const isAnime = styleEffect === 'anime_studio';

  const shouldRecompute =
    lastStyleEffectCached !== styleEffect ||
    !nowMs ||
    nowMs - lastStyleComputeMs >= MIN_STYLE_INTERVAL_MS;

  if (shouldRecompute) {
    lastStyleEffectCached = styleEffect;
    lastStyleComputeMs = nowMs;

    edgeCtx.clearRect(0, 0, ew, eh);
    edgeCtx.drawImage(ctx.canvas, 0, 0, ew, eh);
    const src = edgeCtx.getImageData(0, 0, ew, eh).data;
    const dst = edgeOutImageData.data;

    for (let y = 1; y < eh - 1; y += 1) {
      const rowOff = y * ew;
      for (let x = 1; x < ew - 1; x += 1) {
        const idx = (rowOff + x) * 4;
        const idxL = idx - 4;
        const idxR = idx + 4;
        const idxU = idx - ew * 4;
        const idxD = idx + ew * 4;

        const lL = src[idxL] * 0.299 + src[idxL + 1] * 0.587 + src[idxL + 2] * 0.114;
        const lR = src[idxR] * 0.299 + src[idxR + 1] * 0.587 + src[idxR + 2] * 0.114;
        const lU = src[idxU] * 0.299 + src[idxU + 1] * 0.587 + src[idxU + 2] * 0.114;
        const lD = src[idxD] * 0.299 + src[idxD + 1] * 0.587 + src[idxD + 2] * 0.114;

        const grad = Math.abs(lR - lL) + Math.abs(lD - lU);

        if (isNeon) {
          const glow = grad > 24 ? Math.min(255, (grad - 24) * 3.6) : 0;
          const cyanMix = (x + y) % 2 === 0;
          dst[idx] = cyanMix ? 34 : 236;
          dst[idx + 1] = cyanMix ? 211 : 72;
          dst[idx + 2] = cyanMix ? 238 : 199;
          dst[idx + 3] = glow;
        } else if (isSketch) {
          const lC = src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114;
          const paper = Math.min(255, 232 + lC * 0.09);
          const stroke = grad > 20 ? Math.min(225, (grad - 20) * 3.6) : 0;
          const val = Math.max(22, paper - stroke);
          dst[idx] = val;
          dst[idx + 1] = val - 3;
          dst[idx + 2] = val - 8;
          dst[idx + 3] = 215;
        } else {
          const levels = isComic ? 5 : isAnime ? 8 : 6;
          const step = 255 / levels;
          const qR = Math.min(255, Math.round(src[idx] / step) * step * 1.06);
          const qG = Math.min(255, Math.round(src[idx + 1] / step) * step * 1.04);
          const qB = Math.min(255, Math.round(src[idx + 2] / step) * step * (isAnime ? 1.1 : 1.04));

          const edgeThresh = isComic ? 26 : isAnime ? 36 : 30;
          const inkStrength =
            grad > edgeThresh
              ? Math.min(0.88, ((grad - edgeThresh) / 90) * (isComic ? 1.15 : 0.85))
              : 0;
          const keep = 1 - inkStrength;

          let dotBoost = 1;
          if (isComic && x % 3 === 0 && y % 3 === 0 && qR + qG + qB < 340) {
            dotBoost = 0.72;
          }

          dst[idx] = qR * keep * dotBoost;
          dst[idx + 1] = qG * keep * dotBoost;
          dst[idx + 2] = qB * keep * dotBoost;
          dst[idx + 3] = isAnime ? 172 : 196;
        }
      }
    }

    edgeCtx.putImageData(edgeOutImageData, 0, 0);
  }

  // Zero-blur GPU bilinear composite (0.1ms on mobile!)
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if (isNeon) {
    ctx.fillStyle = 'rgba(12, 8, 34, 0.24)';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(edgeCanvas, 0, 0, width, height);
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(edgeCanvas, 0, 0, width, height);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 2. Precision 478-Point Landmark Makeup Renderer (Zero CPU Blur, Direct GPU Gradients)
// ---------------------------------------------------------------------------

function traceSmoothLandmarkPath(ctx, pts, indices, width, height, close = true) {
  if (!indices.length) return;
  const resolved = [];
  for (let i = 0; i < indices.length; i += 1) {
    const p = pts[indices[i]];
    if (p) resolved.push({ x: p.x * width, y: p.y * height });
  }
  if (resolved.length < 2) return;
  if (close) {
    const last = resolved[resolved.length - 1];
    const first = resolved[0];
    ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
    for (let i = 0; i < resolved.length; i += 1) {
      const curr = resolved[i];
      const next = resolved[(i + 1) % resolved.length];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(resolved[0].x, resolved[0].y);
    for (let i = 1; i < resolved.length - 1; i += 1) {
      const curr = resolved[i];
      const next = resolved[i + 1];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    const end = resolved[resolved.length - 1];
    ctx.lineTo(end.x, end.y);
  }
}

function renderFaceMakeup(ctx, pts, width, height, preset, intensityPct = 78) {
  if (!preset || preset.id === 'none') return;
  const amount = Math.max(0.12, Math.min(1, (Number(intensityPct) || 72) / 100));

  const eyeDist = Math.hypot(
    (pts[263].x - pts[33].x) * width,
    (pts[263].y - pts[33].y) * height
  );
  if (eyeDist < 14) return;

  const roll = Math.atan2(
    (pts[263].y - pts[33].y) * height,
    (pts[263].x - pts[33].x) * width
  );

  ctx.save();

  // A) Cheek Blush via soft elliptical cheekbone gradient blended with soft-light
  if (preset.blushColor) {
    const blushRadius = eyeDist * 0.38;
    const cheeks = [
      { x: (pts[50].x * 0.6 + pts[205].x * 0.4) * width, y: (pts[50].y * 0.65 + pts[205].y * 0.35) * height },
      { x: (pts[280].x * 0.6 + pts[425].x * 0.4) * width, y: (pts[280].y * 0.65 + pts[425].y * 0.35) * height },
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = amount * 0.85;
    cheeks.forEach((ck) => {
      ctx.save();
      ctx.translate(ck.x, ck.y);
      ctx.rotate(roll);
      ctx.scale(1.18, 0.72);
      const grad = ctx.createRadialGradient(0, 0, blushRadius * 0.04, 0, 0, blushRadius);
      grad.addColorStop(0, preset.blushColor);
      grad.addColorStop(0.6, preset.blushColor);
      grad.addColorStop(1, 'rgba(255, 120, 150, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, blushRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }

  // B) Upper-Eyelid Eyeshadow Crescent (clipped away from eyeball opening)
  if (preset.eyeshadowColor) {
    const eyes = [
      { upper: LEFT_UPPER_LID, lower: LEFT_LOWER_LID, lidPt: pts[159], outer: pts[33], inner: pts[133] },
      { upper: RIGHT_UPPER_LID, lower: RIGHT_LOWER_LID, lidPt: pts[386], outer: pts[263], inner: pts[362] },
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = amount * 0.85;
    eyes.forEach(({ upper, lower, lidPt, outer, inner }) => {
      const ew = Math.hypot((outer.x - inner.x) * width, (outer.y - inner.y) * height);
      const cx = (lidPt.x * 0.62 + outer.x * 0.38) * width;
      const cy = lidPt.y * height - ew * 0.16;
      const shadowR = Math.max(8, ew * 0.72);
      ctx.save();
      // Clip out the open eye socket so eyeshadow never paints onto sclera/iris
      ctx.beginPath();
      ctx.rect(cx - shadowR * 1.6, cy - shadowR * 1.6, shadowR * 3.2, shadowR * 3.2);
      traceSmoothLandmarkPath(ctx, pts, [...upper, ...lower.slice().reverse()], width, height, true);
      ctx.clip('evenodd');
      const sg = ctx.createRadialGradient(cx, cy, shadowR * 0.05, cx, cy, shadowR);
      sg.addColorStop(0, preset.eyeshadowColor);
      sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, shadowR * 1.15, shadowR * 0.62, roll, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }

  // C) Smooth Multiply Lipstick (preserves natural lip texture & crease lighting)
  if (preset.lipColor) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = amount * 0.88;
    ctx.fillStyle = preset.lipColor;
    ctx.beginPath();
    traceSmoothLandmarkPath(ctx, pts, OUTER_LIPS, width, height, true);
    traceSmoothLandmarkPath(ctx, pts, INNER_LIPS, width, height, true);
    ctx.fill('evenodd');

    ctx.globalAlpha = amount * 0.24;
    ctx.strokeStyle = preset.lipColor;
    ctx.lineWidth = Math.max(1.2, eyeDist * 0.022);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    traceSmoothLandmarkPath(ctx, pts, OUTER_LIPS, width, height, true);
    ctx.stroke();

    if (preset.lipGloss) {
      ctx.globalCompositeOperation = 'soft-light';
      const lipCx = (pts[14].x + pts[17].x) * 0.5 * width;
      const lipCy = (pts[14].y * 0.45 + pts[17].y * 0.55) * height;
      const glossW = eyeDist * 0.18;
      const glossH = eyeDist * 0.045;
      const gg = ctx.createRadialGradient(lipCx, lipCy, 0.5, lipCx, lipCy, glossW);
      gg.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
      gg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.globalAlpha = amount * 0.85;
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.ellipse(lipCx, lipCy, glossW, glossH, roll, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // D) Subtle Soft-Light Nose Bridge Luminance (no dot on nose tip)
  if (preset.highlight) {
    const bx = (pts[168].x + pts[195].x) * 0.5 * width;
    const by = (pts[168].y + pts[195].y) * 0.5 * height;
    const hiR = eyeDist * 0.14;
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = amount * 0.65;
    const hg = ctx.createRadialGradient(bx, by, 1, bx, by, hiR);
    hg.addColorStop(0, `rgba(255, 248, 240, ${(preset.highlight * 0.38).toFixed(2)})`);
    hg.addColorStop(1, 'rgba(255, 248, 240, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.ellipse(bx, by, hiR * 0.45, hiR * 1.1, roll, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // E) Smooth Tapered Upper Lash-Line Eyeliner
  if (preset.linerColor) {
    ctx.save();
    ctx.globalAlpha = amount * 0.82;
    ctx.strokeStyle = preset.linerColor;
    ctx.lineWidth = Math.max(1.1, eyeDist * 0.017);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const wingLen = eyeDist * (preset.linerWing || 0.08);
    const leftAngle = Math.atan2(
      (pts[33].y - pts[133].y) * height,
      (pts[33].x - pts[133].x) * width
    );
    ctx.beginPath();
    traceSmoothLandmarkPath(ctx, pts, LEFT_UPPER_LID, width, height, false);
    ctx.quadraticCurveTo(
      pts[33].x * width + Math.cos(leftAngle - 0.16) * wingLen * 0.5,
      pts[33].y * height + Math.sin(leftAngle - 0.16) * wingLen * 0.5,
      pts[33].x * width + Math.cos(leftAngle - 0.28) * wingLen,
      pts[33].y * height + Math.sin(leftAngle - 0.28) * wingLen
    );
    ctx.stroke();

    const rightAngle = Math.atan2(
      (pts[263].y - pts[362].y) * height,
      (pts[263].x - pts[362].x) * width
    );
    ctx.beginPath();
    traceSmoothLandmarkPath(ctx, pts, RIGHT_UPPER_LID, width, height, false);
    ctx.quadraticCurveTo(
      pts[263].x * width + Math.cos(rightAngle + 0.16) * wingLen * 0.5,
      pts[263].y * height + Math.sin(rightAngle + 0.16) * wingLen * 0.5,
      pts[263].x * width + Math.cos(rightAngle + 0.28) * wingLen,
      pts[263].y * height + Math.sin(rightAngle + 0.28) * wingLen
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3. 3D Head-Tracked Wearable AR Accessories & Expression Sparkles
// ---------------------------------------------------------------------------

function renderWearableAccessory(ctx, pts, width, height, accessory, timeSec = 0) {
  if (!accessory || accessory === 'none') return;

  // Compute eye centers, nose bridge, forehead, face scale, and head tilt (roll)
  const leftOuter = { x: pts[33].x * width, y: pts[33].y * height };
  const rightOuter = { x: pts[263].x * width, y: pts[263].y * height };
  const leftEyeCenter = {
    x: ((pts[33].x + pts[133].x) * 0.5) * width,
    y: ((pts[159].y + pts[145].y) * 0.5) * height,
  };
  const rightEyeCenter = {
    x: ((pts[362].x + pts[263].x) * 0.5) * width,
    y: ((pts[386].y + pts[374].y) * 0.5) * height,
  };
  const bridge = { x: pts[168].x * width, y: pts[168].y * height };
  const forehead = { x: pts[10].x * width, y: pts[10].y * height };
  const noseTip = { x: pts[4].x * width, y: pts[4].y * height };
  const chin = { x: pts[152].x * width, y: pts[152].y * height };

  const dx = rightOuter.x - leftOuter.x;
  const dy = rightOuter.y - leftOuter.y;
  const outerEyeSpan = Math.hypot(dx, dy);
  if (outerEyeSpan < 18) return;

  // Handle mirrored vs unmirrored landmark ordering so roll stays upright!
  const roll = dx >= 0 ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
  const faceHeight = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);

  ctx.save();

  if (accessory === 'royal_crown') {
    const crownW = outerEyeSpan * 1.48;
    const crownH = crownW * 0.56;
    const upX = Math.sin(roll) * (faceHeight * 0.34);
    const upY = -Math.cos(roll) * (faceHeight * 0.34);
    ctx.translate(forehead.x + upX, forehead.y + upY);
    ctx.rotate(roll);

    const goldGrad = ctx.createLinearGradient(-crownW / 2, -crownH, crownW / 2, crownH * 0.3);
    goldGrad.addColorStop(0, '#fde047');
    goldGrad.addColorStop(0.35, '#f59e0b');
    goldGrad.addColorStop(0.7, '#fef08a');
    goldGrad.addColorStop(1, '#b45309');

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;

    // 5-Point Royal Crown silhouette
    ctx.beginPath();
    ctx.moveTo(-crownW * 0.44, crownH * 0.28);
    ctx.lineTo(-crownW * 0.5, -crownH * 0.32);
    ctx.lineTo(-crownW * 0.27, -crownH * 0.02);
    ctx.lineTo(-crownW * 0.18, -crownH * 0.56);
    ctx.lineTo(-crownW * 0.05, -crownH * 0.08);
    ctx.lineTo(0, -crownH * 0.76);
    ctx.lineTo(crownW * 0.05, -crownH * 0.08);
    ctx.lineTo(crownW * 0.18, -crownH * 0.56);
    ctx.lineTo(crownW * 0.27, -crownH * 0.02);
    ctx.lineTo(crownW * 0.5, -crownH * 0.32);
    ctx.lineTo(crownW * 0.44, crownH * 0.28);
    ctx.closePath();
    ctx.fillStyle = goldGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, crownW * 0.018);
    ctx.strokeStyle = '#fef9c3';
    ctx.stroke();

    // Royal velvet base band
    ctx.fillStyle = '#9f1239';
    ctx.fillRect(-crownW * 0.43, crownH * 0.12, crownW * 0.86, crownH * 0.15);

    // Jewels + animated diamond glints
    const jewels = [
      { x: 0, y: -crownH * 0.22, r: crownW * 0.048, c: '#38bdf8' },
      { x: -crownW * 0.22, y: -crownH * 0.14, r: crownW * 0.034, c: '#f43f5e' },
      { x: crownW * 0.22, y: -crownH * 0.14, r: crownW * 0.034, c: '#f43f5e' },
      { x: 0, y: -crownH * 0.76, r: crownW * 0.035, c: '#ffffff' },
    ];
    jewels.forEach((j, idx) => {
      ctx.beginPath();
      ctx.arc(j.x, j.y, j.r, 0, Math.PI * 2);
      ctx.fillStyle = j.c;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Twinkle star
      const pulse = 0.65 + 0.35 * Math.sin(timeSec * 5 + idx * 1.7);
      ctx.fillStyle = `rgba(255, 255, 255, ${pulse.toFixed(2)})`;
      ctx.fillRect(j.x - j.r * 1.5 * pulse, j.y - 0.8, j.r * 3 * pulse, 1.6);
      ctx.fillRect(j.x - 0.8, j.y - j.r * 1.5 * pulse, 1.6, j.r * 3 * pulse);
    });
  } else if (accessory === 'starlight_tiara') {
    const tiaraW = outerEyeSpan * 1.42;
    const tiaraH = tiaraW * 0.44;
    const upX = Math.sin(roll) * (faceHeight * 0.28);
    const upY = -Math.cos(roll) * (faceHeight * 0.28);
    ctx.translate(forehead.x + upX, forehead.y + upY);
    ctx.rotate(roll);

    ctx.shadowColor = 'rgba(192, 132, 252, 0.75)';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = Math.max(2, tiaraW * 0.022);

    // Crystal Filigree Arch
    ctx.beginPath();
    ctx.moveTo(-tiaraW * 0.46, tiaraH * 0.25);
    ctx.quadraticCurveTo(0, -tiaraH * 0.85, tiaraW * 0.46, tiaraH * 0.25);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-tiaraW * 0.32, tiaraH * 0.2);
    ctx.quadraticCurveTo(0, -tiaraH * 0.45, tiaraW * 0.32, tiaraH * 0.2);
    ctx.stroke();

    // Central 4-point Star Gem
    const starR = tiaraW * 0.095;
    const sy = -tiaraH * 0.32;
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(0, sy - starR);
    ctx.quadraticCurveTo(starR * 0.22, sy - starR * 0.22, starR, sy);
    ctx.quadraticCurveTo(starR * 0.22, sy + starR * 0.22, 0, sy + starR);
    ctx.quadraticCurveTo(-starR * 0.22, sy + starR * 0.22, -starR, sy);
    ctx.quadraticCurveTo(-starR * 0.22, sy - starR * 0.22, 0, sy - starR);
    ctx.closePath();
    ctx.fill();
  } else if (accessory === 'aviator_gold') {
    const glassesW = outerEyeSpan * 1.54;
    const lensW = glassesW * 0.41;
    const lensH = lensW * 0.78;
    const cx = (leftEyeCenter.x + rightEyeCenter.x) * 0.5;
    const cy = (leftEyeCenter.y + rightEyeCenter.y) * 0.5 + lensH * 0.06;
    ctx.translate(cx, cy);
    ctx.rotate(roll);

    const drawAviatorLens = (offsetX) => {
      ctx.save();
      ctx.translate(offsetX, 0);
      ctx.beginPath();
      ctx.moveTo(-lensW * 0.48, -lensH * 0.36);
      ctx.quadraticCurveTo(0, -lensH * 0.46, lensW * 0.48, -lensH * 0.34);
      ctx.bezierCurveTo(lensW * 0.54, lensH * 0.18, lensW * 0.24, lensH * 0.54, 0, lensH * 0.52);
      ctx.bezierCurveTo(-lensW * 0.28, lensH * 0.52, -lensW * 0.52, lensH * 0.16, -lensW * 0.48, -lensH * 0.36);
      ctx.closePath();

      const lensGrad = ctx.createLinearGradient(0, -lensH * 0.45, 0, lensH * 0.52);
      lensGrad.addColorStop(0, 'rgba(15, 23, 42, 0.88)');
      lensGrad.addColorStop(0.55, 'rgba(30, 41, 59, 0.76)');
      lensGrad.addColorStop(1, 'rgba(120, 53, 15, 0.52)');
      ctx.fillStyle = lensGrad;
      ctx.fill();

      // Diagonal glass reflection
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = lensW * 0.12;
      ctx.beginPath();
      ctx.moveTo(-lensW * 0.25, -lensH * 0.26);
      ctx.lineTo(lensW * 0.16, lensH * 0.28);
      ctx.stroke();

      // 24K Gold rim
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(2, glassesW * 0.016);
      ctx.stroke();
      ctx.restore();
    };

    drawAviatorLens(-glassesW * 0.26);
    drawAviatorLens(glassesW * 0.26);

    // Double gold nose bridge bar
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(2, glassesW * 0.016);
    ctx.beginPath();
    ctx.moveTo(-glassesW * 0.07, -lensH * 0.32);
    ctx.lineTo(glassesW * 0.07, -lensH * 0.32);
    ctx.moveTo(-glassesW * 0.05, -lensH * 0.18);
    ctx.lineTo(glassesW * 0.05, -lensH * 0.18);
    ctx.stroke();
  } else if (accessory === 'heart_glasses') {
    const glassesW = outerEyeSpan * 1.55;
    const heartSize = glassesW * 0.23;
    const cx = (leftEyeCenter.x + rightEyeCenter.x) * 0.5;
    const cy = (leftEyeCenter.y + rightEyeCenter.y) * 0.5;
    ctx.translate(cx, cy);
    ctx.rotate(roll);

    const drawHeartLens = (ox) => {
      ctx.save();
      ctx.translate(ox, -heartSize * 0.12);
      ctx.beginPath();
      ctx.moveTo(0, heartSize * 0.35);
      ctx.bezierCurveTo(0, -heartSize * 0.25, -heartSize, -heartSize * 0.25, -heartSize, heartSize * 0.28);
      ctx.bezierCurveTo(-heartSize, heartSize * 0.78, -heartSize * 0.35, heartSize * 1.05, 0, heartSize * 1.32);
      ctx.bezierCurveTo(heartSize * 0.35, heartSize * 1.05, heartSize, heartSize * 0.78, heartSize, heartSize * 0.28);
      ctx.bezierCurveTo(heartSize, -heartSize * 0.25, 0, -heartSize * 0.25, 0, heartSize * 0.35);
      ctx.closePath();

      const g = ctx.createLinearGradient(-heartSize, 0, heartSize, heartSize);
      g.addColorStop(0, 'rgba(244, 63, 94, 0.76)');
      g.addColorStop(1, 'rgba(192, 38, 211, 0.68)');
      ctx.fillStyle = g;
      ctx.fill();

      ctx.lineWidth = Math.max(2.5, glassesW * 0.022);
      ctx.strokeStyle = '#fda4af';
      ctx.stroke();

      // Heart gloss highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.ellipse(-heartSize * 0.42, heartSize * 0.22, heartSize * 0.22, heartSize * 0.1, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawHeartLens(-glassesW * 0.26);
    drawHeartLens(glassesW * 0.26);

    ctx.strokeStyle = '#fda4af';
    ctx.lineWidth = Math.max(2.5, glassesW * 0.022);
    ctx.beginPath();
    ctx.arc(0, heartSize * 0.18, glassesW * 0.06, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (accessory === 'cyber_visor') {
    const visorW = outerEyeSpan * 1.62;
    const visorH = visorW * 0.28;
    const cx = (leftEyeCenter.x + rightEyeCenter.x) * 0.5;
    const cy = (leftEyeCenter.y + rightEyeCenter.y) * 0.5;
    ctx.translate(cx, cy);
    ctx.rotate(roll);

    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 16;

    ctx.beginPath();
    ctx.moveTo(-visorW * 0.5, -visorH * 0.42);
    ctx.lineTo(visorW * 0.5, -visorH * 0.42);
    ctx.lineTo(visorW * 0.44, visorH * 0.48);
    ctx.lineTo(visorW * 0.09, visorH * 0.48);
    ctx.lineTo(0, visorH * 0.12);
    ctx.lineTo(-visorW * 0.09, visorH * 0.48);
    ctx.lineTo(-visorW * 0.44, visorH * 0.48);
    ctx.closePath();

    const vg = ctx.createLinearGradient(-visorW * 0.5, 0, visorW * 0.5, 0);
    vg.addColorStop(0, 'rgba(6, 182, 212, 0.78)');
    vg.addColorStop(0.5, 'rgba(139, 92, 246, 0.72)');
    vg.addColorStop(1, 'rgba(236, 72, 153, 0.78)');
    ctx.fillStyle = vg;
    ctx.fill();

    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = Math.max(2, visorW * 0.016);
    ctx.stroke();

    // Animated HUD scanline
    const scanX = Math.sin(timeSec * 3.2) * (visorW * 0.36);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(scanX, -visorH * 0.34);
    ctx.lineTo(scanX - visorH * 0.2, visorH * 0.36);
    ctx.stroke();
  } else if (accessory === 'cat_ears') {
    // 1. Cat Ears above forehead
    ctx.save();
    const earSpan = outerEyeSpan * 1.45;
    const earH = outerEyeSpan * 0.68;
    const upX = Math.sin(roll) * (faceHeight * 0.25);
    const upY = -Math.cos(roll) * (faceHeight * 0.25);
    ctx.translate(forehead.x + upX, forehead.y + upY);
    ctx.rotate(roll);

    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(side * earSpan * 0.34, 0);
      ctx.rotate(side * 0.22);
      // Outer dark velvet ear
      ctx.beginPath();
      ctx.moveTo(-earH * 0.48, earH * 0.32);
      ctx.quadraticCurveTo(0, -earH * 0.95, earH * 0.48, earH * 0.32);
      ctx.closePath();
      ctx.fillStyle = '#1e1b4b';
      ctx.fill();
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner pink plush triangle
      ctx.beginPath();
      ctx.moveTo(-earH * 0.28, earH * 0.24);
      ctx.quadraticCurveTo(0, -earH * 0.56, earH * 0.28, earH * 0.24);
      ctx.closePath();
      ctx.fillStyle = '#f9a8d4';
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();

    // 2. Cute Pink Button Nose & Whiskers
    ctx.save();
    ctx.translate(noseTip.x, noseTip.y);
    ctx.rotate(roll);
    const nr = outerEyeSpan * 0.11;
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(-nr, -nr * 0.45);
    ctx.quadraticCurveTo(0, -nr * 0.85, nr, -nr * 0.45);
    ctx.quadraticCurveTo(0, nr * 0.95, -nr, -nr * 0.45);
    ctx.fill();

    // Whiskers
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(1.5, outerEyeSpan * 0.016);
    ctx.lineCap = 'round';
    [-1, 1].forEach((side) => {
      [-0.18, 0.05, 0.26].forEach((ang, idx) => {
        const startX = side * outerEyeSpan * 0.28;
        const startY = nr * 0.3 + (idx - 1) * nr * 0.55;
        const len = outerEyeSpan * 0.38;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(startX + side * Math.cos(ang) * len, startY + Math.sin(ang) * len);
        ctx.stroke();
      });
    });
    ctx.restore();
  } else if (accessory === 'butterfly_halo') {
    const haloW = outerEyeSpan * 1.65;
    const upX = Math.sin(roll) * (faceHeight * 0.36);
    const upY = -Math.cos(roll) * (faceHeight * 0.36);
    ctx.translate(forehead.x + upX, forehead.y + upY);
    ctx.rotate(roll);

    const butterflies = [
      { phase: 0, rx: haloW * 0.46, ry: haloW * 0.11, color1: '#38bdf8', color2: '#a855f7', scale: 1 },
      { phase: 2.1, rx: haloW * 0.42, ry: haloW * 0.12, color1: '#f472b6', color2: '#fbbf24', scale: 0.85 },
      { phase: 4.2, rx: haloW * 0.48, ry: haloW * 0.1, color1: '#c084fc', color2: '#22d3ee', scale: 0.92 },
    ];

    butterflies.forEach((b) => {
      const t = timeSec * 1.5 + b.phase;
      const bx = Math.cos(t) * b.rx;
      const by = Math.sin(t * 2) * b.ry;
      const flap = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 8.5 + b.phase));
      const wingS = outerEyeSpan * 0.17 * b.scale;

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.sin(t) * 0.25);
      ctx.shadowColor = b.color1;
      ctx.shadowBlur = 10;

      [-1, 1].forEach((side) => {
        ctx.save();
        ctx.scale(side * flap, 1);
        const wg = ctx.createRadialGradient(wingS * 0.4, 0, 1, wingS * 0.5, 0, wingS * 1.2);
        wg.addColorStop(0, '#ffffff');
        wg.addColorStop(0.45, b.color1);
        wg.addColorStop(1, b.color2);
        ctx.fillStyle = wg;

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(wingS * 0.9, -wingS * 1.1, wingS * 1.35, -wingS * 0.15, 0, wingS * 0.15);
        ctx.bezierCurveTo(wingS * 0.95, wingS * 0.35, wingS * 0.65, wingS * 1.05, 0, wingS * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();
    });
  } else if (accessory === 'masquerade') {
    const maskW = outerEyeSpan * 1.62;
    const maskH = maskW * 0.45;
    const cx = bridge.x;
    const cy = (leftEyeCenter.y + rightEyeCenter.y) * 0.5;
    ctx.translate(cx, cy);
    ctx.rotate(roll);

    const mg = ctx.createLinearGradient(-maskW * 0.5, -maskH * 0.5, maskW * 0.5, maskH * 0.5);
    mg.addColorStop(0, '#1e1b4b');
    mg.addColorStop(0.5, '#312e81');
    mg.addColorStop(1, '#4c1d95');

    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 8;

    // Mask silhouette with eye cutouts via evenodd
    ctx.beginPath();
    ctx.moveTo(0, -maskH * 0.52);
    ctx.bezierCurveTo(maskW * 0.22, -maskH * 0.68, maskW * 0.52, -maskH * 0.45, maskW * 0.5, 0);
    ctx.bezierCurveTo(maskW * 0.46, maskH * 0.44, maskW * 0.18, maskH * 0.42, 0, maskH * 0.22);
    ctx.bezierCurveTo(-maskW * 0.18, maskH * 0.42, -maskW * 0.46, maskH * 0.44, -maskW * 0.5, 0);
    ctx.bezierCurveTo(-maskW * 0.52, -maskH * 0.45, -maskW * 0.22, -maskH * 0.68, 0, -maskH * 0.52);
    ctx.closePath();

    // Eye cutouts
    const eyeCutW = maskW * 0.15;
    const eyeCutH = maskH * 0.24;
    ctx.moveTo(-maskW * 0.23 + eyeCutW, 0);
    ctx.ellipse(-maskW * 0.23, 0, eyeCutW, eyeCutH, -0.1, 0, Math.PI * 2);
    ctx.moveTo(maskW * 0.23 + eyeCutW, 0);
    ctx.ellipse(maskW * 0.23, 0, eyeCutW, eyeCutH, 0.1, 0, Math.PI * 2);

    ctx.fillStyle = mg;
    ctx.fill('evenodd');

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(2, maskW * 0.018);
    ctx.stroke();
  } else if (accessory === 'shoulder_dragon') {
    const flap = Math.sin(timeSec * 7.2);
    const sx = chin.x + outerEyeSpan * 1.05;
    const sy = chin.y + faceHeight * 0.36 + flap * 4;
    const sc = Math.max(24, outerEyeSpan * 0.62);
    ctx.translate(sx, sy);
    ctx.rotate(roll * 0.5);

    ctx.shadowColor = 'rgba(245, 158, 11, 0.72)';
    ctx.shadowBlur = 14;

    // Animated Dragon Wing
    ctx.save();
    ctx.rotate(-0.35 + flap * 0.38);
    const wingGrad = ctx.createLinearGradient(-sc * 0.9, -sc * 0.8, 0, sc * 0.2);
    wingGrad.addColorStop(0, '#ef4444');
    wingGrad.addColorStop(0.6, '#f59e0b');
    wingGrad.addColorStop(1, '#fef08a');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-sc * 0.9, -sc * 0.95, -sc * 1.15, -sc * 0.1, -sc * 0.65, sc * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Dragon Body & Perched Crest
    const bodyGrad = ctx.createLinearGradient(0, -sc * 0.5, sc * 0.4, sc * 0.6);
    bodyGrad.addColorStop(0, '#fde047');
    bodyGrad.addColorStop(0.5, '#f59e0b');
    bodyGrad.addColorStop(1, '#991b1b');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-sc * 0.28, sc * 0.42);
    ctx.quadraticCurveTo(-sc * 0.1, -sc * 0.18, sc * 0.12, -sc * 0.45);
    ctx.lineTo(sc * 0.42, -sc * 0.32);
    ctx.lineTo(sc * 0.24, -sc * 0.12);
    ctx.quadraticCurveTo(sc * 0.46, sc * 0.22, sc * 0.08, sc * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Cyan eye & tiny flame puff
    ctx.beginPath();
    ctx.arc(sc * 0.18, -sc * 0.3, Math.max(2, sc * 0.06), 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    const sparkPulse = 0.55 + 0.45 * Math.sin(timeSec * 9);
    ctx.fillStyle = `rgba(253, 224, 71, ${sparkPulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sc * 0.56 + sparkPulse * 6, -sc * 0.26 - sparkPulse * 5, sc * 0.11, 0, Math.PI * 2);
    ctx.fill();
  } else if (accessory === 'royal_mantle') {
    // 1. Imperial Crimson & 24K Gold Mantle draped below chin across shoulders
    ctx.save();
    const mantleW = outerEyeSpan * 3.1;
    const mantleH = faceHeight * 0.95;
    ctx.translate(chin.x, chin.y + faceHeight * 0.45);
    ctx.rotate(roll * 0.4);

    const capeGrad = ctx.createLinearGradient(0, -mantleH * 0.25, 0, mantleH * 0.65);
    capeGrad.addColorStop(0, 'rgba(153, 27, 27, 0.92)');
    capeGrad.addColorStop(1, 'rgba(69, 10, 10, 0.96)');
    ctx.fillStyle = capeGrad;
    ctx.beginPath();
    ctx.moveTo(-mantleW * 0.5, mantleH * 0.55);
    ctx.quadraticCurveTo(-mantleW * 0.38, -mantleH * 0.18, -mantleW * 0.16, -mantleH * 0.12);
    ctx.quadraticCurveTo(0, mantleH * 0.14, mantleW * 0.16, -mantleH * 0.12);
    ctx.quadraticCurveTo(mantleW * 0.38, -mantleH * 0.18, mantleW * 0.5, mantleH * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(2.5, outerEyeSpan * 0.032);
    ctx.stroke();

    // Central Sapphire Brooch
    ctx.beginPath();
    ctx.arc(0, mantleH * 0.08, Math.max(5, outerEyeSpan * 0.12), 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 2. Floating Imperial Crown above forehead
    const crownW = outerEyeSpan * 1.38;
    const crownH = crownW * 0.52;
    const upX = Math.sin(roll) * (faceHeight * 0.36);
    const upY = -Math.cos(roll) * (faceHeight * 0.36);
    ctx.translate(forehead.x + upX, forehead.y + upY);
    ctx.rotate(roll);
    const cg = ctx.createLinearGradient(-crownW * 0.4, -crownH, crownW * 0.4, 0);
    cg.addColorStop(0, '#fef08a');
    cg.addColorStop(0.5, '#f59e0b');
    cg.addColorStop(1, '#b45309');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(-crownW * 0.42, crownH * 0.22);
    ctx.lineTo(-crownW * 0.48, -crownH * 0.3);
    ctx.lineTo(-crownW * 0.2, 0);
    ctx.lineTo(0, -crownH * 0.72);
    ctx.lineTo(crownW * 0.2, 0);
    ctx.lineTo(crownW * 0.48, -crownH * 0.3);
    ctx.lineTo(crownW * 0.42, crownH * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  ctx.restore();
}

function updateAndRenderExpressionSparkles(ctx, pts, blendshapes, width, height, nowMs) {
  const smileScore =
    getBlendshapeScore(blendshapes, 'mouthSmileLeft') +
    getBlendshapeScore(blendshapes, 'mouthSmileRight');
  const winkDiff = Math.abs(
    getBlendshapeScore(blendshapes, 'eyeBlinkLeft') -
      getBlendshapeScore(blendshapes, 'eyeBlinkRight')
  );

  if ((smileScore > 0.95 || winkDiff > 0.48) && nowMs - lastParticleSpawnMs > 260 && expressionParticles.length < 18) {
    lastParticleSpawnMs = nowMs;
    const leftCheek = pts[205];
    const rightCheek = pts[425];
    const anchor = Math.random() > 0.5 ? leftCheek : rightCheek;
    if (anchor) {
      expressionParticles.push({
        x: anchor.x * width + (Math.random() - 0.5) * 24,
        y: anchor.y * height,
        vx: (Math.random() - 0.5) * 0.8,
        vy: -1.1 - Math.random() * 0.9,
        life: 1,
        symbol: smileScore > 0.95 ? (Math.random() > 0.4 ? '💖' : '✨') : '⭐',
        size: Math.max(14, Math.round(Math.min(width, height) * 0.042)),
      });
    }
  }

  if (!expressionParticles.length) return;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const alive = [];
  for (let i = 0; i < expressionParticles.length; i += 1) {
    const p = expressionParticles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= 0.025;
    if (p.life > 0) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.font = `${p.size}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.fillText(p.symbol, p.x, p.y);
      alive.push(p);
    }
  }
  expressionParticles = alive;
  ctx.restore();
}

/**
 * Main per-frame Face AR & Presenter Style entry point.
 * Draws onto `ctx` AFTER the base camera/video frame (and optional virtual background) is already on `ctx`.
 */
export function renderArEffectsOnCanvas(ctx, width, height, arConfig, { timeSec = 0 } = {}) {
  if (!ctx || !width || !height || !hasActiveArEffects(arConfig)) {
    resetFaceArState();
    return;
  }

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

  // 1. Stylize presenter / scene (Cartoon 3D, Comic Pop, Anime Cel, Neon Aura, Sketch, 24K Glow)
  if (arConfig.styleEffect && arConfig.styleEffect !== 'none') {
    applyPresenterStylePass(ctx, width, height, arConfig.styleEffect, nowMs);
  } else {
    lastStyleEffectCached = '';
  }

  // 2. Landmark-tracked Makeup + Wearable AR Accessories + Expression Sparkles
  if (!needsFaceLandmarker(arConfig)) {
    smoothedFaces = [];
    lastBlendshapes = [];
    expressionParticles = [];
    return;
  }

  if (!landmarkerInstance) {
    void ensureFaceLandmarker();
    return;
  }

  const sig = `${arConfig.makeupPreset || 'none'}:${arConfig.accessory || 'none'}:${width}x${height}`;
  const forceDetect = sig !== lastDetectSignature || smoothedFaces.length === 0;

  if (forceDetect || nowMs - lastDetectWallMs >= MIN_DETECT_INTERVAL_MS) {
    lastDetectSignature = sig;
    lastDetectWallMs = nowMs;

    ensureDetectScratch(width, height);
    if (detectCtx && detectCanvas) {
      detectCtx.drawImage(ctx.canvas, 0, 0, detectCanvas.width, detectCanvas.height);
      try {
        const detection = landmarkerInstance.detectForVideo(detectCanvas, nextFaceTimestampMs());
        const rawLandmarks = detection?.faceLandmarks || [];
        stabilizeLandmarks(rawLandmarks);
        lastBlendshapes = detection?.faceBlendshapes || [];
      } catch {
        /* keep previous stabilized frame on transient WebGL hiccup */
      }
    }
  }

  if (!smoothedFaces.length) return;

  const makeupPresetObj =
    arConfig.makeupPreset && arConfig.makeupPreset !== 'none'
      ? MAKEUP_PRESETS.find((m) => m.id === arConfig.makeupPreset) || null
      : null;

  smoothedFaces.forEach((pts, idx) => {
    if (makeupPresetObj) {
      renderFaceMakeup(ctx, pts, width, height, makeupPresetObj, arConfig.makeupIntensity ?? 78);
    }
    if (arConfig.accessory && arConfig.accessory !== 'none') {
      renderWearableAccessory(ctx, pts, width, height, arConfig.accessory, timeSec);
    }
    if (arConfig.interactiveExpressions !== false) {
      updateAndRenderExpressionSparkles(
        ctx,
        pts,
        lastBlendshapes?.[idx],
        width,
        height,
        nowMs
      );
    }
  });
}

function syntheticPortraitLandmarks(timeSec = 0) {
  const bobY = Math.sin(timeSec * 1.8) * 0.01;
  const swayX = Math.sin(timeSec * 1.1) * 0.008;
  const pts = [];
  for (let i = 0; i < 478; i += 1) {
    pts.push({ x: 0.5 + swayX, y: 0.42 + bobY, z: 0 });
  }
  const set = (idx, x, y) => {
    pts[idx] = { x: x + swayX, y: y + bobY, z: 0 };
  };
  // Eyes, bridge, forehead, nose tip, cheeks, chin, jaw width
  set(33, 0.37, 0.38);
  set(133, 0.44, 0.38);
  set(159, 0.405, 0.375);
  set(145, 0.405, 0.388);
  set(362, 0.56, 0.38);
  set(263, 0.63, 0.38);
  set(386, 0.595, 0.375);
  set(374, 0.595, 0.388);
  set(168, 0.5, 0.38);
  set(10, 0.5, 0.25);
  set(4, 0.5, 0.45);
  set(152, 0.5, 0.58);
  set(205, 0.39, 0.48);
  set(425, 0.61, 0.48);
  set(234, 0.31, 0.46);
  set(454, 0.69, 0.46);
  return pts;
}

/**
 * Renders a Live Face & Person-Interactive AR Gift overlay frame directly onto a transparent
 * canvas sitting atop a broadcaster's stage tile, tracking the live <video> element via
 * MediaPipe FaceLandmarker with graceful upper-body portrait fallback when camera is idle.
 */
export function renderLiveGiftArFrame(ctx, videoEl, width, height, presetId, { timeSec = 0 } = {}) {
  if (!ctx || !width || !height) return false;
  ctx.clearRect(0, 0, width, height);

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const hasVideoFrame =
    Boolean(videoEl) &&
    videoEl.readyState >= 2 &&
    Number(videoEl.videoWidth) > 0 &&
    Number(videoEl.videoHeight) > 0;

  let trackedFace = false;

  if (hasVideoFrame) {
    if (!landmarkerInstance) {
      void ensureFaceLandmarker();
    } else if (nowMs - lastDetectWallMs >= MIN_DETECT_INTERVAL_MS) {
      lastDetectWallMs = nowMs;
      ensureDetectScratch(videoEl.videoWidth, videoEl.videoHeight);
      if (detectCtx && detectCanvas) {
        detectCtx.drawImage(videoEl, 0, 0, detectCanvas.width, detectCanvas.height);
        try {
          const detection = landmarkerInstance.detectForVideo(detectCanvas, nextFaceTimestampMs());
          const rawLandmarks = detection?.faceLandmarks || [];
          if (rawLandmarks.length) {
            stabilizeLandmarks(rawLandmarks);
            lastBlendshapes = detection?.faceBlendshapes || [];
          }
        } catch {
          /* keep last smoothed pose or portrait fallback */
        }
      }
    }

    if (smoothedFaces.length) {
      trackedFace = true;
      smoothedFaces.forEach((pts, idx) => {
        renderWearableAccessory(ctx, pts, width, height, presetId || 'royal_crown', timeSec);
        updateAndRenderExpressionSparkles(ctx, pts, lastBlendshapes?.[idx], width, height, nowMs);
      });
    }
  }

  if (!trackedFace) {
    const fallbackPts = syntheticPortraitLandmarks(timeSec);
    renderWearableAccessory(ctx, fallbackPts, width, height, presetId || 'royal_crown', timeSec);
  }

  // Ambient festive sparkles orbiting the gift moment
  ctx.save();
  for (let i = 0; i < 6; i += 1) {
    const ang = timeSec * 1.4 + (i * Math.PI) / 3;
    const px = width * 0.5 + Math.cos(ang) * width * 0.34;
    const py = height * 0.32 + Math.sin(ang * 1.3) * height * 0.14;
    const alpha = 0.4 + 0.5 * Math.sin(timeSec * 4 + i);
    ctx.fillStyle = `rgba(253, 224, 71, ${Math.max(0.15, alpha).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, 3 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  return trackedFace;
}

