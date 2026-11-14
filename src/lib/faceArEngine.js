/**
 * Real-Time 478-Landmark Face AR, Precision Makeup, Wearable Accessories & Presenter Style Engine.
 * Powered 100% locally on-device by MediaPipe Tasks Vision (`FaceLandmarker`) bundled at
 * `/meeting-backgrounds/wasm` + `/meeting-backgrounds/face_landmarker.task` — zero external API latency or cost.
 */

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
    lipColor: 'rgba(225, 78, 130, 0.52)',
    lipGloss: true,
    blushColor: 'rgba(244, 114, 152, 0.24)',
    eyeshadowColor: 'rgba(192, 132, 151, 0.24)',
    linerColor: 'rgba(42, 26, 31, 0.62)',
    linerWing: 0.12,
    highlight: 0.25,
  },
  {
    id: 'ruby_queen',
    icon: '💄',
    labelKey: 'studio_ai.ar.makeup_ruby_queen',
    defaultLabel: 'Ruby Red',
    swatch: '#dc2626',
    lipColor: 'rgba(190, 18, 48, 0.72)',
    lipGloss: true,
    blushColor: 'rgba(225, 65, 95, 0.26)',
    eyeshadowColor: 'rgba(180, 110, 100, 0.25)',
    linerColor: 'rgba(18, 12, 16, 0.85)',
    linerWing: 0.24,
    highlight: 0.3,
  },
  {
    id: 'barbie_doll',
    icon: '🎀',
    labelKey: 'studio_ai.ar.makeup_barbie_doll',
    defaultLabel: 'Barbie Glam',
    swatch: '#ec4899',
    lipColor: 'rgba(236, 56, 152, 0.68)',
    lipGloss: true,
    blushColor: 'rgba(249, 108, 182, 0.30)',
    eyeshadowColor: 'rgba(217, 70, 239, 0.30)',
    linerColor: 'rgba(30, 15, 38, 0.78)',
    linerWing: 0.22,
    highlight: 0.35,
  },
  {
    id: 'arabian_kohl',
    icon: '🌙',
    labelKey: 'studio_ai.ar.makeup_arabian_kohl',
    defaultLabel: 'Arabian Kohl',
    swatch: '#7c2d12',
    lipColor: 'rgba(148, 42, 74, 0.65)',
    lipGloss: false,
    blushColor: 'rgba(194, 92, 72, 0.24)',
    eyeshadowColor: 'rgba(92, 58, 48, 0.34)',
    linerColor: 'rgba(10, 10, 14, 0.92)',
    linerWing: 0.3,
    kohlLower: true,
    highlight: 0.28,
  },
  {
    id: 'nude_velvet',
    icon: '🤎',
    labelKey: 'studio_ai.ar.makeup_nude_velvet',
    defaultLabel: 'Nude Velvet',
    swatch: '#b45309',
    lipColor: 'rgba(162, 82, 68, 0.56)',
    lipGloss: false,
    blushColor: 'rgba(205, 112, 84, 0.22)',
    eyeshadowColor: 'rgba(146, 94, 72, 0.24)',
    linerColor: 'rgba(52, 32, 24, 0.68)',
    linerWing: 0.14,
    highlight: 0.22,
  },
  {
    id: 'porcelain_glow',
    icon: '💎',
    labelKey: 'studio_ai.ar.makeup_porcelain_glow',
    defaultLabel: 'Glass Skin',
    swatch: '#fb7185',
    lipColor: 'rgba(244, 92, 112, 0.48)',
    lipGloss: true,
    blushColor: 'rgba(251, 133, 148, 0.22)',
    eyeshadowColor: 'rgba(253, 186, 164, 0.22)',
    linerColor: 'rgba(58, 38, 40, 0.48)',
    linerWing: 0.08,
    highlight: 0.48,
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
const LEFT_EYESHADOW = [33, 246, 161, 160, 159, 158, 157, 173, 133, 190, 56, 28, 27, 29, 30, 247];
const RIGHT_EYESHADOW = [362, 398, 384, 385, 386, 387, 388, 466, 263, 467, 260, 259, 257, 258, 286, 414];

let landmarkerInstance = null;
let landmarkerInitPromise = null;
let landmarkerFailed = false;
let lastFaceTsMs = 0;

// Temporal smoothing & expression particles state
let smoothedFaces = [];
let expressionParticles = [];
let lastParticleSpawnMs = 0;

// Offscreen scratch canvases for makeup feathering & fast cel-shading outlines
let makeupCanvas = null;
let makeupCtx = null;
let edgeCanvas = null;
let edgeCtx = null;
let edgeOutImageData = null;

function nextFaceTimestampMs() {
  const now = Math.floor(typeof performance !== 'undefined' ? performance.now() : Date.now());
  lastFaceTsMs = now > lastFaceTsMs ? now : lastFaceTsMs + 1;
  return lastFaceTsMs;
}

function ensureMakeupScratch(w, h) {
  if (!makeupCanvas || makeupCanvas.width !== w || makeupCanvas.height !== h) {
    makeupCanvas = document.createElement('canvas');
    makeupCanvas.width = w;
    makeupCanvas.height = h;
    makeupCtx = makeupCanvas.getContext('2d');
  }
}

function ensureEdgeScratch(w, h) {
  const ew = Math.max(120, Math.min(240, Math.round(w * 0.36)));
  const eh = Math.max(120, Math.min(360, Math.round(h * 0.36)));
  if (!edgeCanvas || edgeCanvas.width !== ew || edgeCanvas.height !== eh) {
    edgeCanvas = document.createElement('canvas');
    edgeCanvas.width = ew;
    edgeCanvas.height = eh;
    edgeCtx = edgeCanvas.getContext('2d', { willReadFrequently: true });
    edgeOutImageData = edgeCtx.createImageData(ew, eh);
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
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks('/meeting-backgrounds/wasm');
      let lm = null;
      try {
        lm = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/meeting-backgrounds/face_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 2,
          outputFaceBlendshapes: true,
        });
      } catch {
        lm = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/meeting-backgrounds/face_landmarker.task',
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
  const alpha = 0.64;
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

function applyPresenterStylePass(ctx, width, height, styleEffect) {
  if (!styleEffect || styleEffect === 'none') return;

  if (styleEffect === 'golden_glam') {
    ctx.save();
    const g = ctx.createRadialGradient(width * 0.5, height * 0.36, width * 0.08, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    g.addColorStop(0, 'rgba(255, 224, 150, 0.20)');
    g.addColorStop(0.55, 'rgba(251, 146, 60, 0.09)');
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

  // Draw current composited canvas down to fast luma/color analysis buffer
  edgeCtx.clearRect(0, 0, ew, eh);
  edgeCtx.drawImage(ctx.canvas, 0, 0, ew, eh);
  const src = edgeCtx.getImageData(0, 0, ew, eh).data;
  const dst = edgeOutImageData.data;

  const isNeon = styleEffect === 'neon_cyber';
  const isSketch = styleEffect === 'sketch_ink';
  const isComic = styleEffect === 'comic_pop';
  const isAnime = styleEffect === 'anime_studio';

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
        const glow = grad > 26 ? Math.min(255, (grad - 26) * 3.4) : 0;
        const cyanMix = (x + y) % 2 === 0;
        dst[idx] = cyanMix ? 34 : 236;
        dst[idx + 1] = cyanMix ? 211 : 72;
        dst[idx + 2] = cyanMix ? 238 : 199;
        dst[idx + 3] = glow;
      } else if (isSketch) {
        const lC = src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114;
        const paper = Math.min(255, 232 + lC * 0.09);
        const stroke = grad > 22 ? Math.min(225, (grad - 22) * 3.6) : 0;
        const val = Math.max(22, paper - stroke);
        dst[idx] = val;
        dst[idx + 1] = val - 3;
        dst[idx + 2] = val - 8;
        dst[idx + 3] = 215;
      } else {
        // Cartoon 3D / Comic Pop / Anime Cel: crisp posterized color + ink outline
        const levels = isComic ? 5 : isAnime ? 8 : 6;
        const step = 255 / levels;
        const qR = Math.min(255, Math.round(src[idx] / step) * step * 1.06);
        const qG = Math.min(255, Math.round(src[idx + 1] / step) * step * 1.04);
        const qB = Math.min(255, Math.round(src[idx + 2] / step) * step * (isAnime ? 1.1 : 1.04));

        const edgeThresh = isComic ? 28 : isAnime ? 38 : 32;
        const inkStrength = grad > edgeThresh ? Math.min(0.88, ((grad - edgeThresh) / 95) * (isComic ? 1.15 : 0.85)) : 0;
        const keep = 1 - inkStrength;

        // Subtle comic halftone dot pattern on shadows
        let dotBoost = 1;
        if (isComic && (x % 3 === 0) && (y % 3 === 0) && (qR + qG + qB) < 340) {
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

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if (isNeon) {
    // Deep cyber mood tint + glowing contour overlay
    ctx.fillStyle = 'rgba(12, 8, 34, 0.24)';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'blur(1.2px)';
    ctx.drawImage(edgeCanvas, 0, 0, width, height);
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(edgeCanvas, 0, 0, width, height);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 2. Precision 478-Point Landmark Makeup Renderer
// ---------------------------------------------------------------------------

function traceLandmarkPath(ctx, pts, indices, width, height, close = true) {
  if (!indices.length) return;
  const first = pts[indices[0]];
  if (!first) return;
  ctx.moveTo(first.x * width, first.y * height);
  for (let i = 1; i < indices.length; i += 1) {
    const p = pts[indices[i]];
    if (p) ctx.lineTo(p.x * width, p.y * height);
  }
  if (close) ctx.closePath();
}

function renderFaceMakeup(ctx, pts, width, height, preset, intensityPct = 78) {
  if (!preset || preset.id === 'none') return;
  const amount = Math.max(0.1, Math.min(1, (Number(intensityPct) || 78) / 100));

  ensureMakeupScratch(width, height);
  if (!makeupCtx) return;

  const eyeDist = Math.hypot(
    (pts[263].x - pts[33].x) * width,
    (pts[263].y - pts[33].y) * height
  );
  if (eyeDist < 14) return;

  makeupCtx.save();
  makeupCtx.clearRect(0, 0, width, height);

  // A) Cheek Blush (Left landmark 50/205, Right landmark 280/425)
  if (preset.blushColor) {
    const blushRadius = eyeDist * 0.42;
    const cheeks = [
      { x: ((pts[50].x + pts[205].x) * 0.5) * width, y: ((pts[50].y + pts[205].y) * 0.5) * height },
      { x: ((pts[280].x + pts[425].x) * 0.5) * width, y: ((pts[280].y + pts[425].y) * 0.5) * height },
    ];
    cheeks.forEach((ck) => {
      const grad = makeupCtx.createRadialGradient(ck.x, ck.y, blushRadius * 0.08, ck.x, ck.y, blushRadius);
      grad.addColorStop(0, preset.blushColor);
      grad.addColorStop(1, 'rgba(255, 120, 150, 0)');
      makeupCtx.fillStyle = grad;
      makeupCtx.beginPath();
      makeupCtx.arc(ck.x, ck.y, blushRadius, 0, Math.PI * 2);
      makeupCtx.fill();
    });
  }

  // B) Eyeshadow Wash above upper lids
  if (preset.eyeshadowColor) {
    makeupCtx.save();
    makeupCtx.filter = `blur(${Math.max(2, eyeDist * 0.055).toFixed(1)}px)`;
    makeupCtx.fillStyle = preset.eyeshadowColor;
    [LEFT_EYESHADOW, RIGHT_EYESHADOW].forEach((poly) => {
      makeupCtx.beginPath();
      traceLandmarkPath(makeupCtx, pts, poly, width, height, true);
      makeupCtx.fill();
    });
    makeupCtx.restore();
  }

  // C) Lipstick Polygon (Outer lips minus Inner mouth opening via evenodd!)
  if (preset.lipColor) {
    makeupCtx.save();
    makeupCtx.filter = `blur(${Math.max(1.2, eyeDist * 0.022).toFixed(1)}px)`;
    makeupCtx.fillStyle = preset.lipColor;
    makeupCtx.beginPath();
    traceLandmarkPath(makeupCtx, pts, OUTER_LIPS, width, height, true);
    traceLandmarkPath(makeupCtx, pts, INNER_LIPS, width, height, true);
    makeupCtx.fill('evenodd');

    // Gloss specular sheen on lower lip cushion (landmarks 17 & 14)
    if (preset.lipGloss) {
      const lipCx = ((pts[14].x + pts[17].x) * 0.5) * width;
      const lipCy = (pts[14].y * 0.42 + pts[17].y * 0.58) * height;
      const glossW = eyeDist * 0.22;
      const glossH = eyeDist * 0.055;
      makeupCtx.filter = `blur(${Math.max(1, eyeDist * 0.018).toFixed(1)}px)`;
      makeupCtx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      makeupCtx.beginPath();
      makeupCtx.ellipse(lipCx, lipCy, glossW, glossH, 0, 0, Math.PI * 2);
      makeupCtx.fill();
    }
    makeupCtx.restore();
  }

  // D) Dewy Nose Bridge & Cheekbone Highlighter
  if (preset.highlight) {
    makeupCtx.save();
    makeupCtx.filter = `blur(${Math.max(2.5, eyeDist * 0.045).toFixed(1)}px)`;
    makeupCtx.strokeStyle = `rgba(255, 250, 242, ${(preset.highlight * 0.55).toFixed(2)})`;
    makeupCtx.lineWidth = Math.max(2, eyeDist * 0.045);
    makeupCtx.lineCap = 'round';
    makeupCtx.beginPath();
    makeupCtx.moveTo(pts[168].x * width, pts[168].y * height);
    makeupCtx.lineTo(pts[195].x * width, pts[195].y * height);
    makeupCtx.lineTo(pts[4].x * width, pts[4].y * height);
    makeupCtx.stroke();
    makeupCtx.restore();
  }

  // E) Crisp Winged Eyeliner along upper eyelid lash-line
  if (preset.linerColor) {
    makeupCtx.save();
    makeupCtx.strokeStyle = preset.linerColor;
    makeupCtx.lineWidth = Math.max(1.5, eyeDist * 0.028);
    makeupCtx.lineCap = 'round';
    makeupCtx.lineJoin = 'round';

    const wingLen = eyeDist * (preset.linerWing || 0.14);

    // Left eye (outer corner is landmark 33, inner is 133)
    const leftAngle = Math.atan2(
      (pts[33].y - pts[133].y) * height,
      (pts[33].x - pts[133].x) * width
    );
    makeupCtx.beginPath();
    traceLandmarkPath(makeupCtx, pts, LEFT_UPPER_LID, width, height, false);
    makeupCtx.moveTo(pts[33].x * width, pts[33].y * height);
    makeupCtx.lineTo(
      pts[33].x * width + Math.cos(leftAngle - 0.35) * wingLen,
      pts[33].y * height + Math.sin(leftAngle - 0.35) * wingLen
    );
    makeupCtx.stroke();

    // Right eye (inner is 362, outer corner is 263)
    const rightAngle = Math.atan2(
      (pts[263].y - pts[362].y) * height,
      (pts[263].x - pts[362].x) * width
    );
    makeupCtx.beginPath();
    traceLandmarkPath(makeupCtx, pts, RIGHT_UPPER_LID, width, height, false);
    makeupCtx.moveTo(pts[263].x * width, pts[263].y * height);
    makeupCtx.lineTo(
      pts[263].x * width + Math.cos(rightAngle + 0.35) * wingLen,
      pts[263].y * height + Math.sin(rightAngle + 0.35) * wingLen
    );
    makeupCtx.stroke();

    if (preset.kohlLower) {
      makeupCtx.lineWidth = Math.max(1.1, eyeDist * 0.019);
      makeupCtx.globalAlpha = 0.65;
      makeupCtx.beginPath();
      traceLandmarkPath(makeupCtx, pts, LEFT_LOWER_LID, width, height, false);
      makeupCtx.stroke();
      makeupCtx.beginPath();
      traceLandmarkPath(makeupCtx, pts, RIGHT_LOWER_LID, width, height, false);
      makeupCtx.stroke();
    }
    makeupCtx.restore();
  }

  makeupCtx.restore();

  // Composite makeup layer smoothly onto main frame
  ctx.save();
  ctx.globalAlpha = amount;
  ctx.drawImage(makeupCanvas, 0, 0, width, height);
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
  if (!ctx || !width || !height || !hasActiveArEffects(arConfig)) return;

  // 1. Stylize presenter / scene (Cartoon 3D, Comic Pop, Anime Cel, Neon Aura, Sketch, 24K Glow)
  if (arConfig.styleEffect && arConfig.styleEffect !== 'none') {
    applyPresenterStylePass(ctx, width, height, arConfig.styleEffect);
  }

  // 2. Landmark-tracked Makeup + Wearable AR Accessories + Expression Sparkles
  if (!needsFaceLandmarker(arConfig)) return;

  if (!landmarkerInstance) {
    void ensureFaceLandmarker();
    return;
  }

  let detection = null;
  try {
    detection = landmarkerInstance.detectForVideo(ctx.canvas, nextFaceTimestampMs());
  } catch {
    detection = null;
  }

  const rawLandmarks = detection?.faceLandmarks || [];
  const faces = stabilizeLandmarks(rawLandmarks);
  if (!faces.length) return;

  const makeupPresetObj =
    arConfig.makeupPreset && arConfig.makeupPreset !== 'none'
      ? MAKEUP_PRESETS.find((m) => m.id === arConfig.makeupPreset) || null
      : null;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

  faces.forEach((pts, idx) => {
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
        detection?.faceBlendshapes?.[idx],
        width,
        height,
        nowMs
      );
    }
  });
}
