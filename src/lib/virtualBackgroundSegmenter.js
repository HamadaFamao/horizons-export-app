/**
 * Real-time On-Device AI Person Segmentation for Video, Photo & Live Camera Studio.
 * Uses the self-hosted MediaPipe Tasks Vision WASM runtime and Selfie Segmenter model
 * bundled under `/meeting-backgrounds/wasm` and `/meeting-backgrounds/selfie_segmenter.tflite`.
 */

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

// Temporal hold state so brief single-frame misses never flicker
let hasValidMask = false;
let emptyMaskStreak = 0;
let lastSegmentedSource = null;
let lastSegmentedVideoTime = -1;

const SEG_SIZE = 256;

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
  if (!maskCanvas || maskCanvas.width !== mw || maskCanvas.height !== mh) {
    const m = createCanvas2D(mw, mh, false);
    maskCanvas = m.canvas;
    maskCtx = m.ctx;
    maskImageData = maskCtx.createImageData(mw, mh);
  }
}

function nextMonotonicMs() {
  const now = Math.floor(typeof performance !== 'undefined' ? performance.now() : Date.now());
  lastTimestampMs = now > lastTimestampMs ? now : lastTimestampMs + 1;
  return lastTimestampMs;
}

/**
 * Lazily loads and initializes the singleton MediaPipe ImageSegmenter.
 */
export function ensurePersonSegmenter() {
  if (segmenterInstance) return Promise.resolve(segmenterInstance);
  if (segmenterFailed || typeof document === 'undefined') return Promise.resolve(null);
  if (segmenterInitPromise) return segmenterInitPromise;

  segmenterInitPromise = (async () => {
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks('/meeting-backgrounds/wasm');
      const segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: '/meeting-backgrounds/selfie_segmenter.tflite',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        outputCategoryMask: true,
        outputConfidenceMasks: false,
      });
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
 * Draws `mediaEl` onto `personCanvas` (cover-cropped to `dstW x dstH` with optional mirror & filter),
 * runs person segmentation on the `256x256` downsampled frame, and composites the feathered
 * foreground person onto `targetCtx` (which already contains the desired background).
 *
 * Returns `true` if segmented person compositing succeeded, or `false` if no person / segmenter unavailable
 * so the caller can render a fallback frame.
 */
export function compositeSegmentedPerson(
  targetCtx,
  mediaEl,
  srcW,
  srcH,
  dstW,
  dstH,
  { mirror = false, filterCss = 'none' } = {}
) {
  if (!segmenterInstance || !srcW || !srcH || !dstW || !dstH) {
    void ensurePersonSegmenter();
    return false;
  }

  // Ensure video has decoded frame pixels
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

  // 2. Run MediaPipe segmentation when frame advances (or on static images)
  const isVideo = typeof HTMLVideoElement !== 'undefined' && mediaEl instanceof HTMLVideoElement;
  const currentVideoTime = isVideo ? mediaEl.currentTime : -1;
  const isLiveStream = isVideo && Boolean(mediaEl.srcObject);
  const shouldRunInference =
    isLiveStream ||
    mediaEl !== lastSegmentedSource ||
    !hasValidMask ||
    (isVideo && Math.abs(currentVideoTime - lastSegmentedVideoTime) > 0.012);

  if (shouldRunInference) {
    if (mediaEl !== lastSegmentedSource) {
      hasValidMask = false;
      emptyMaskStreak = 0;
      lastSegmentedSource = mediaEl;
    }
    lastSegmentedVideoTime = currentVideoTime;

    segInputCtx.clearRect(0, 0, SEG_SIZE, SEG_SIZE);
    segInputCtx.drawImage(personCanvas, 0, 0, SEG_SIZE, SEG_SIZE);

    try {
      segmenterInstance.segmentForVideo(segInputCanvas, nextMonotonicMs(), (result) => {
        try {
          const catMask = result?.categoryMask;
          if (!catMask || !catMask.hasUint8Array()) return;
          const mw = catMask.width;
          const mh = catMask.height;
          const raw = catMask.getAsUint8Array();
          if (!raw || !raw.length) return;

          ensureMaskCanvas(mw, mh);
          const rgba = maskImageData.data;
          let personCount = 0;
          const len = raw.length;

          // In selfie_segmenter.tflite, category 0 = person (foreground), >0 = background
          for (let i = 0; i < len; i += 1) {
            const isPerson = raw[i] === 0;
            if (isPerson) personCount += 1;
            const p = i * 4;
            rgba[p] = 255;
            rgba[p + 1] = 255;
            rgba[p + 2] = 255;
            rgba[p + 3] = isPerson ? 255 : 0;
          }

          const personRatio = personCount / len;
          if (personRatio >= 0.008) {
            maskCtx.putImageData(maskImageData, 0, 0);
            hasValidMask = true;
            emptyMaskStreak = 0;
          } else {
            emptyMaskStreak += 1;
            if (emptyMaskStreak > 10) {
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

  // 3. Apply feathered alpha mask to isolate the person and composite over targetCtx
  personCtx.save();
  personCtx.globalCompositeOperation = 'destination-in';
  personCtx.filter = 'blur(4px)';
  personCtx.drawImage(maskCanvas, 0, 0, dstW, dstH);
  personCtx.restore();

  targetCtx.save();
  targetCtx.filter = 'none';
  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.drawImage(personCanvas, 0, 0, dstW, dstH);
  targetCtx.restore();

  return true;
}
