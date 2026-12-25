/**
 * Real-time On-Device AI Person Segmentation for Video, Photo & Live Camera Studio.
 * Uses MediaPipe Tasks Vision WASM runtime and Selfie Segmenter model from media storage.
 */
import {
  MEETING_WASM_BASE_URL,
  MEETING_SELFIE_SEGMENTER_URL,
} from '@/lib/mediaStorageAssets';
import {
  CHROMA_KEY_PRESETS,
  compositeWebGlChromaKey,
} from '@/lib/webglChromaKey';
import { isProArStudioEnabled } from '@/lib/proArEngine';

let segmenterInstance = null;
let segmenterInitPromise = null;
let segmenterFailed = false;
let lastTimestampMs = 0;

// Reusable offscreen scratch buffers to avoid per-frame allocations
let segInputCanvas = null;
let segInputCtx = null;
let maskCanvas = null;
let maskCtx = null;
let maskImageData = null;
let personCanvas = null;
let personCtx = null;

// Temporal & spatial stabilization buffers so background colors never ripple onto the presenter's face
let hasValidMask = false;
let emptyMaskStreak = 0;
let lastSegmentedSource = null;
let lastSegmentedVideoTime = -1;
let lastInferenceAt = 0;
let lastMaskRegion = { x: 0, y: 0, w: 256, h: 256 };
let temporalMaskBuf = null;
let spatialScratchBuf = null;
let temporalMaskLen = 0;

const SEG_SIZE = 256;
const CHROMA_STORAGE_KEY = 'famo_bg_key_config';
const VALID_CUTOUT_MODES = ['ai', 'chroma_green', 'chroma_blue', 'chroma_custom'];
export const DEFAULT_CHROMA_CONFIG = {
  mode: 'chroma_green',
  keyHex: '#00b140',
  sensitivity: 0.42,
  smoothness: 0.14,
  spill: 0.72,
};

let chromaConfigCache = null;
const chromaListeners = new Set();
let chromaCanvas = null;
let chromaCtx = null;

function sanitizeHexColor(hex, fallback = '#00b140') {
  const s = String(hex || '').trim();
  return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(s) ? s.toLowerCase() : fallback;
}

export function getChromaKeyConfig() {
  if (chromaConfigCache) return chromaConfigCache;
  const defaultMode = isProArStudioEnabled() ? 'ai' : 'chroma_green';
  let next = { ...DEFAULT_CHROMA_CONFIG, mode: defaultMode };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CHROMA_STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const parsedMode = VALID_CUTOUT_MODES.includes(parsed.mode) ? parsed.mode : defaultMode;
        next = {
          mode: !isProArStudioEnabled() && parsedMode === 'ai' ? 'chroma_green' : parsedMode,
          keyHex: sanitizeHexColor(parsed.keyHex, DEFAULT_CHROMA_CONFIG.keyHex),
          sensitivity: Math.min(0.8, Math.max(0.15, Number(parsed.sensitivity ?? 0.42))),
          smoothness: Math.min(0.35, Math.max(0.05, Number(parsed.smoothness ?? 0.14))),
          spill: Math.min(1, Math.max(0, Number(parsed.spill ?? 0.72))),
        };
      }
    }
  } catch {
    // Ignore storage read failure
  }
  chromaConfigCache = next;
  return chromaConfigCache;
}

export function setChromaKeyConfig(patch) {
  const prev = getChromaKeyConfig();
  const next = {
    ...prev,
    ...(patch || {}),
  };
  next.mode = VALID_CUTOUT_MODES.includes(next.mode) ? next.mode : 'chroma_green';
  next.keyHex = sanitizeHexColor(next.keyHex, prev.keyHex || DEFAULT_CHROMA_CONFIG.keyHex);
  next.sensitivity = Math.min(0.8, Math.max(0.15, Number(next.sensitivity ?? 0.42)));
  next.smoothness = Math.min(0.35, Math.max(0.05, Number(next.smoothness ?? 0.14)));
  next.spill = Math.min(1, Math.max(0, Number(next.spill ?? 0.72)));
  chromaConfigCache = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CHROMA_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage write failure
  }
  for (const fn of chromaListeners) {
    try {
      fn(next);
    } catch {
      // Ignore listener error
    }
  }
  return next;
}

export function subscribeChromaKeyConfig(listener) {
  if (typeof listener !== 'function') return () => {};
  chromaListeners.add(listener);
  return () => chromaListeners.delete(listener);
}

function createCanvas2D(w, h, willReadFrequently = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined);
  return { canvas: c, ctx };
}

function ensureScratchCanvases(dstW, dstH) {
  if (!segInputCanvas) {
    const seg = createCanvas2D(SEG_SIZE, SEG_SIZE, false);
    segInputCanvas = seg.canvas;
    segInputCtx = seg.ctx;
  }
  if (!personCanvas || personCanvas.width !== dstW || personCanvas.height !== dstH) {
    const p = createCanvas2D(dstW, dstH, false);
    personCanvas = p.canvas;
    personCtx = p.ctx;
  }
}

function ensureMaskCanvas(mw, mh) {
  const neededLen = mw * mh;
  if (!maskCanvas || maskCanvas.width !== mw || maskCanvas.height !== mh) {
    const m = createCanvas2D(mw, mh, false);
    maskCanvas = m.canvas;
    maskCtx = m.ctx;
    maskImageData = maskCtx.createImageData(mw, mh);
  }
  if (!temporalMaskBuf || temporalMaskLen !== neededLen) {
    temporalMaskBuf = new Float32Array(neededLen);
    spatialScratchBuf = new Float32Array(neededLen);
    temporalMaskLen = neededLen;
  }
}

function nextMonotonicMs() {
  const now = Math.floor(typeof performance !== 'undefined' ? performance.now() : Date.now());
  lastTimestampMs = now > lastTimestampMs ? now : lastTimestampMs + 1;
  return lastTimestampMs;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Lazily loads and initializes the singleton MediaPipe ImageSegmenter
 * with continuous confidence masks enabled for rock-solid temporal stabilization.
 */
export function ensurePersonSegmenter() {
  if (segmenterInstance) return Promise.resolve(segmenterInstance);
  if (segmenterFailed || typeof document === 'undefined') return Promise.resolve(null);
  if (segmenterInitPromise) return segmenterInitPromise;

  segmenterInitPromise = (async () => {
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(MEETING_WASM_BASE_URL);
      let segmenter = null;
      try {
        segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEETING_SELFIE_SEGMENTER_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: true,
          outputConfidenceMasks: true,
        });
      } catch {
        segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEETING_SELFIE_SEGMENTER_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      }
      segmenterInstance = segmenter;
      return segmenter;
    } catch (err) {
      console.warn('[VirtualBackgroundSegmenter] Falling back to studio backdrop mode:', err);
      segmenterFailed = true;
      return null;
    } finally {
      segmenterInitPromise = null;
    }
  })();

  return segmenterInitPromise;
}

export function isPersonSegmenterReady() {
  return Boolean(segmenterInstance);
}

/**
 * Extracts per-pixel person foreground probability [0..1] from MediaPipe result,
 * auto-calibrating confidence mask channel polarity against `categoryMask === 0`.
 */
function extractPersonConfidence(result) {
  const catMask = result?.categoryMask;
  const confMasks = result?.confidenceMasks;
  let catRaw = null;
  if (catMask && typeof catMask.getAsUint8Array === 'function') {
    try {
      if (typeof catMask.hasUint8Array !== 'function' || catMask.hasUint8Array()) {
        catRaw = catMask.getAsUint8Array();
      }
    } catch {
      catRaw = null;
    }
  }

  if (Array.isArray(confMasks) && confMasks.length > 0) {
    const m0 = confMasks[0];
    if (m0 && typeof m0.getAsFloat32Array === 'function') {
      let f0 = null;
      let f1 = null;
      try {
        if (typeof m0.hasFloat32Array !== 'function' || m0.hasFloat32Array()) {
          f0 = m0.getAsFloat32Array();
        }
      } catch {
        f0 = null;
      }
      const m1 = confMasks.length > 1 ? confMasks[1] : null;
      if (m1 && typeof m1.getAsFloat32Array === 'function') {
        try {
          if (typeof m1.hasFloat32Array !== 'function' || m1.hasFloat32Array()) {
            f1 = m1.getAsFloat32Array();
          }
        } catch {
          f1 = null;
        }
      }
      const mw = m0.width;
      const mh = m0.height;

      if (f0 && f0.length === mw * mh) {
        // Calibrate polarity against categoryMask (where category 0 === person)
        let invert0 = false;
        let prefer1 = false;
        if (catRaw && catRaw.length === f0.length) {
          let sum0Person = 0;
          let sum0Bg = 0;
          let cntPerson = 0;
          let cntBg = 0;
          const step = Math.max(1, Math.floor(f0.length / 512));
          for (let i = 0; i < f0.length; i += step) {
            if (catRaw[i] === 0) {
              sum0Person += f0[i];
              cntPerson += 1;
            } else {
              sum0Bg += f0[i];
              cntBg += 1;
            }
          }
          if (cntPerson > 4 && cntBg > 4) {
            const avgP = sum0Person / cntPerson;
            const avgB = sum0Bg / cntBg;
            if (avgB > avgP) {
              if (f1 && f1.length === f0.length) {
                prefer1 = true;
              } else {
                invert0 = true;
              }
            }
          }
        }
        return {
          mw,
          mh,
          floatArr: prefer1 ? f1 : f0,
          invert: invert0,
          catRaw,
        };
      }
    }
  }

  if (catRaw && catRaw.length) {
    return {
      mw: catMask.width,
      mh: catMask.height,
      floatArr: null,
      invert: false,
      catRaw,
    };
  }

  return null;
}

export function compositeChromaKeyPerson(
  targetCtx,
  mediaEl,
  srcW,
  srcH,
  dstW,
  dstH,
  {
    mirror = false,
    filterCss = 'none',
    keyColor = 'green',
    sensitivity = 0.42,
    smoothness = 0.14,
    spill = 0.72,
  } = {}
) {
  if (!mediaEl || !srcW || !srcH || !dstW || !dstH) return false;
  if (typeof HTMLVideoElement !== 'undefined' && mediaEl instanceof HTMLVideoElement) {
    if (mediaEl.readyState < 2) return false;
  }

  const maxW = Math.min(dstW, 640);
  const ratio = maxW / dstW;
  const kw = Math.max(64, Math.round(dstW * ratio));
  const kh = Math.max(64, Math.round(dstH * ratio));

  if (!chromaCanvas || chromaCanvas.width !== kw || chromaCanvas.height !== kh) {
    const c = createCanvas2D(kw, kh, true);
    chromaCanvas = c.canvas;
    chromaCtx = c.ctx;
  }
  if (!chromaCtx) return false;

  const scale = Math.max(kw / srcW, kh / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const dx = (kw - drawW) / 2;
  const dy = (kh - drawH) / 2;

  chromaCtx.save();
  chromaCtx.globalCompositeOperation = 'source-over';
  chromaCtx.clearRect(0, 0, kw, kh);
  chromaCtx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';
  if (mirror) {
    chromaCtx.translate(kw, 0);
    chromaCtx.scale(-1, 1);
    chromaCtx.drawImage(mediaEl, kw - dx - drawW, dy, drawW, drawH);
  } else {
    chromaCtx.drawImage(mediaEl, dx, dy, drawW, drawH);
  }
  chromaCtx.restore();

  const imgData = chromaCtx.getImageData(0, 0, kw, kh);
  const data = imgData.data;
  const threshold = Math.max(0.06, 0.52 - sensitivity * 0.65);
  const edgeEnd = threshold + smoothness;
  const isBlue = keyColor === 'blue';

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const dominant = isBlue ? b : g;
    const otherMax = isBlue ? Math.max(r, g) : Math.max(r, b);
    const avgOther = (isBlue ? r + g : r + b) * 0.5;
    const chromaDiff = (dominant - otherMax) / 255;

    let alpha = 1;
    if (dominant > 42 && chromaDiff > threshold) {
      alpha = 1 - smoothstep(threshold, edgeEnd, chromaDiff);
    }

    if (alpha <= 0.02) {
      data[i + 3] = 0;
      continue;
    }

    if (spill > 0 && dominant > avgOther) {
      const cleaned = dominant - (dominant - avgOther) * spill;
      if (isBlue) {
        data[i + 2] = Math.max(0, Math.min(255, Math.round(cleaned)));
      } else {
        data[i + 1] = Math.max(0, Math.min(255, Math.round(cleaned)));
      }
    }

    if (alpha < 1) {
      data[i + 3] = Math.round(alpha * data[i + 3]);
    }
  }

  chromaCtx.putImageData(imgData, 0, 0);

  targetCtx.save();
  targetCtx.filter = 'none';
  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.drawImage(chromaCanvas, 0, 0, dstW, dstH);
  targetCtx.restore();
  return true;
}

/**
 * Draws `mediaEl` onto `personCanvas` (cover-cropped to `dstW x dstH` with optional mirror & filter),
 * runs temporally stabilized person segmentation with interior hole-filling so background colors
 * never ripple or bleed onto the presenter's face, and composites onto `targetCtx`.
 */
export function compositeSegmentedPerson(
  targetCtx,
  mediaEl,
  srcW,
  srcH,
  dstW,
  dstH,
  options = {}
) {
  const { mirror = false, filterCss = 'none' } = options;
  const cfg = getChromaKeyConfig();
  const effectiveMode = options.keyMode || cfg.mode;
  if (
    effectiveMode === 'chroma_green' ||
    effectiveMode === 'chroma_blue' ||
    effectiveMode === 'chroma_custom'
  ) {
    const keyHex =
      effectiveMode === 'chroma_blue'
        ? CHROMA_KEY_PRESETS.chroma_blue
        : effectiveMode === 'chroma_custom'
          ? options.keyHex || cfg.keyHex || CHROMA_KEY_PRESETS.chroma_green
          : CHROMA_KEY_PRESETS.chroma_green;
    const sensitivity = options.sensitivity ?? cfg.sensitivity;
    const smoothness = options.smoothness ?? cfg.smoothness;
    const spill = options.spill ?? cfg.spill;

    // 1. Hardware-accelerated 60fps WebGL GPU YCbCr shader first
    const gpuOk = compositeWebGlChromaKey(targetCtx, mediaEl, srcW, srcH, dstW, dstH, {
      mirror,
      filterCss,
      keyHex,
      sensitivity,
      smoothness,
      spill,
    });
    if (gpuOk) return true;

    // 2. Fallback to CPU chroma key only if WebGL is unavailable
    return compositeChromaKeyPerson(targetCtx, mediaEl, srcW, srcH, dstW, dstH, {
      mirror,
      filterCss,
      keyColor: effectiveMode === 'chroma_blue' ? 'blue' : 'green',
      sensitivity,
      smoothness,
      spill,
    });
  }

  if (!segmenterInstance || !srcW || !srcH || !dstW || !dstH) {
    void ensurePersonSegmenter();
    return false;
  }

  if (typeof HTMLVideoElement !== 'undefined' && mediaEl instanceof HTMLVideoElement) {
    if (mediaEl.readyState < 2) return false;
  }

  ensureScratchCanvases(dstW, dstH);
  if (!personCtx || !segInputCtx) return false;

  // 1. Draw cover-cropped subject frame onto personCanvas (full resolution)
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const dx = (dstW - drawW) / 2;
  const dy = (dstH - drawH) / 2;

  personCtx.save();
  personCtx.globalCompositeOperation = 'source-over';
  personCtx.clearRect(0, 0, dstW, dstH);
  personCtx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';
  if (mirror) {
    personCtx.translate(dstW, 0);
    personCtx.scale(-1, 1);
    personCtx.drawImage(mediaEl, dstW - dx - drawW, dy, drawW, drawH);
  } else {
    personCtx.drawImage(mediaEl, dx, dy, drawW, drawH);
  }
  personCtx.restore();

  // 2. Run MediaPipe segmentation when frame advances (supports HTMLVideoElement & live HTMLCanvasElement)
  const isVideo = typeof HTMLVideoElement !== 'undefined' && mediaEl instanceof HTMLVideoElement;
  const isCanvas = typeof HTMLCanvasElement !== 'undefined' && mediaEl instanceof HTMLCanvasElement;
  const currentVideoTime = isVideo ? mediaEl.currentTime : -1;
  const isLiveStream = isVideo && Boolean(mediaEl.srcObject);
  const isDynamicFrame = isLiveStream || isCanvas || Boolean(options.liveFrame);
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const shouldRunInference =
    mediaEl !== lastSegmentedSource ||
    !hasValidMask ||
    (isDynamicFrame && nowMs - lastInferenceAt >= 45) ||
    (isVideo && !isLiveStream && Math.abs(currentVideoTime - lastSegmentedVideoTime) > 0.012);

  if (shouldRunInference) {
    const isFreshSource = mediaEl !== lastSegmentedSource || !hasValidMask;
    if (mediaEl !== lastSegmentedSource) {
      hasValidMask = false;
      emptyMaskStreak = 0;
      lastSegmentedSource = mediaEl;
      lastMaskRegion = { x: 0, y: 0, w: SEG_SIZE, h: SEG_SIZE };
      if (temporalMaskBuf) temporalMaskBuf.fill(0);
    }
    lastSegmentedVideoTime = currentVideoTime;
    lastInferenceAt = nowMs;

    const segScale = Math.min(SEG_SIZE / dstW, SEG_SIZE / dstH);
    const segW = Math.max(1, Math.round(dstW * segScale));
    const segH = Math.max(1, Math.round(dstH * segScale));
    const segX = Math.floor((SEG_SIZE - segW) / 2);
    const segY = Math.floor((SEG_SIZE - segH) / 2);
    lastMaskRegion = { x: segX, y: segY, w: segW, h: segH };

    segInputCtx.fillStyle = '#000000';
    segInputCtx.fillRect(0, 0, SEG_SIZE, SEG_SIZE);
    segInputCtx.drawImage(personCanvas, 0, 0, dstW, dstH, segX, segY, segW, segH);

    try {
      segmenterInstance.segmentForVideo(segInputCanvas, nextMonotonicMs(), (result) => {
        try {
          const parsed = extractPersonConfidence(result);
          if (!parsed) return;
          const { mw, mh, floatArr, invert, catRaw } = parsed;
          const len = mw * mh;
          if (!len) return;

          ensureMaskCanvas(mw, mh);

          // Step A: Build spatially stabilized raw foreground confidence into spatialScratchBuf
          for (let i = 0; i < len; i += 1) {
            let conf = 0;
            if (floatArr) {
              conf = invert ? 1 - floatArr[i] : floatArr[i];
              if (catRaw && catRaw[i] === 0 && conf < 0.62) {
                conf = Math.max(conf, 0.62);
              }
            } else if (catRaw) {
              conf = catRaw[i] === 0 ? 1 : 0;
            }
            spatialScratchBuf[i] = conf;
          }

          // Step B: 3x3 morphological hole-fill + interior solidification so skin/face highlights
          // inside the silhouette NEVER dip transparent or shimmer with background colors
          const rgba = maskImageData.data;
          let personCount = 0;

          for (let y = 0; y < mh; y += 1) {
            const yPrev = y > 0 ? (y - 1) * mw : y * mw;
            const yCurr = y * mw;
            const yNext = y < mh - 1 ? (y + 1) * mw : y * mw;

            for (let x = 0; x < mw; x += 1) {
              const xPrev = x > 0 ? x - 1 : x;
              const xNext = x < mw - 1 ? x + 1 : x;
              const idx = yCurr + x;

              const cCenter = spatialScratchBuf[idx];
              const cTop = spatialScratchBuf[yPrev + x];
              const cBot = spatialScratchBuf[yNext + x];
              const cLeft = spatialScratchBuf[yCurr + xPrev];
              const cRight = spatialScratchBuf[yCurr + xNext];
              const cTL = spatialScratchBuf[yPrev + xPrev];
              const cTR = spatialScratchBuf[yPrev + xNext];
              const cBL = spatialScratchBuf[yNext + xPrev];
              const cBR = spatialScratchBuf[yNext + xNext];

              // Weighted neighborhood average + local max dilation to seal micro-holes on face
              const neighborAvg =
                (cCenter * 4 + (cTop + cBot + cLeft + cRight) * 2 + cTL + cTR + cBL + cBR) / 16;
              const strongNeighbors =
                (cTop > 0.48 ? 1 : 0) +
                (cBot > 0.48 ? 1 : 0) +
                (cLeft > 0.48 ? 1 : 0) +
                (cRight > 0.48 ? 1 : 0);

              let targetConf = strongNeighbors >= 3 ? Math.max(cCenter, neighborAvg, 0.85) : neighborAvg;

              // Asymmetric temporal EMA hysteresis:
              // - Fast lock-on when presenter enters pixel
              // - Slow, damped release on interior foreground so face/cheeks never flicker
              const prev = isFreshSource ? targetConf : temporalMaskBuf[idx];
              const delta = Math.abs(targetConf - prev);
              let blendRate;
              if (isFreshSource || delta > 0.55) {
                blendRate = 0.72;
              } else if (targetConf >= prev) {
                blendRate = 0.52;
              } else if (prev > 0.65 && targetConf > 0.24) {
                // Hold solid interior presenter pixels steady against lighting noise
                blendRate = 0.14;
              } else {
                blendRate = 0.28;
              }

              const smoothed = prev + (targetConf - prev) * blendRate;
              temporalMaskBuf[idx] = smoothed;

              // Hard opaque clamp at >= 0.35 guarantees 100% solid presenter face (zero color bleed)
              let alphaByte = 0;
              if (smoothed >= 0.35) {
                alphaByte = 255;
                personCount += 1;
              } else if (smoothed > 0.17) {
                alphaByte = Math.round(smoothstep(0.17, 0.35, smoothed) * 255);
                if (alphaByte >= 128) personCount += 1;
              }

              const p = idx * 4;
              rgba[p] = 255;
              rgba[p + 1] = 255;
              rgba[p + 2] = 255;
              rgba[p + 3] = alphaByte;
            }
          }

          const personRatio = personCount / len;
          if (personRatio >= 0.008) {
            maskCtx.putImageData(maskImageData, 0, 0);
            hasValidMask = true;
            emptyMaskStreak = 0;
          } else {
            emptyMaskStreak += 1;
            if (emptyMaskStreak > 12) {
              hasValidMask = false;
            }
          }
        } finally {
          result?.close?.();
        }
      });
    } catch {
      return false;
    }
  }

  if (!hasValidMask || !maskCanvas) {
    return false;
  }

  // 3. Apply tight anti-aliased edge mask matched to letterboxed region (zero aspect distortion)
  const sx = (lastMaskRegion.x / SEG_SIZE) * maskCanvas.width;
  const sy = (lastMaskRegion.y / SEG_SIZE) * maskCanvas.height;
  const sw = Math.max(1, (lastMaskRegion.w / SEG_SIZE) * maskCanvas.width);
  const sh = Math.max(1, (lastMaskRegion.h / SEG_SIZE) * maskCanvas.height);

  personCtx.save();
  personCtx.globalCompositeOperation = 'destination-in';
  personCtx.filter = 'blur(2px)';
  personCtx.drawImage(maskCanvas, sx, sy, sw, sh, 0, 0, dstW, dstH);
  personCtx.restore();

  targetCtx.save();
  targetCtx.filter = 'none';
  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.drawImage(personCanvas, 0, 0, dstW, dstH);
  targetCtx.restore();

  return true;
}
