/**
 * FAMO Pro AR Studio Engine — Provider-Agnostic Architecture
 * Primary driver: DeepAR Web SDK (GPU 3D Face Mesh, Beauty/Makeup, Hair, 3D PBR Accessories, GPU Backgrounds)
 * Secondary adapter: Snap Camera Kit Web (ready for head-to-head comparison once approved)
 *
 * Activation env vars:
 *   VITE_DEEPAR_LICENSE_KEY  — DeepAR Web SDK license key bound to getfamo.com / localhost
 *   VITE_PRO_AR_PROVIDER     — 'deepar' | 'snap' (defaults to 'deepar' when key is set)
 *   VITE_PRO_AR_ENABLED      — optional '1' override to expose Pro AR UI during local testing
 */

export function getDeepArLicenseKey() {
  return String(import.meta.env?.VITE_DEEPAR_LICENSE_KEY || '').trim();
}

export function getActiveArProvider() {
  const configured = String(import.meta.env?.VITE_PRO_AR_PROVIDER || '').trim().toLowerCase();
  if (configured === 'snap' || configured === 'deepar') return configured;
  return getDeepArLicenseKey() ? 'deepar' : 'none';
}

export function isProArStudioEnabled() {
  return Boolean(getDeepArLicenseKey() || import.meta.env?.VITE_PRO_AR_ENABLED === '1');
}

/**
 * Per-element Beauty & Makeup control schema (mapped directly to @deepar/beauty or equivalent).
 */
export const PRO_BEAUTY_SCHEMA = {
  skin: {
    smoothing: { min: 0, max: 100, default: 0 },
    blemishRemoval: { min: 0, max: 100, default: 0 },
    glow: { min: 0, max: 100, default: 0 },
  },
  lips: {
    color: { type: 'hex', default: '#c83e5b' },
    opacity: { min: 0, max: 100, default: 0 },
    gloss: { min: 0, max: 100, default: 30 },
  },
  eyes: {
    eyeshadowColor: { type: 'hex', default: '#8b5e66' },
    eyeshadowOpacity: { min: 0, max: 100, default: 0 },
    eyelinerOpacity: { min: 0, max: 100, default: 0 },
    eyelashesOpacity: { min: 0, max: 100, default: 0 },
    eyeSize: { min: -30, max: 50, default: 0 },
  },
  brows: {
    color: { type: 'hex', default: '#3b2b23' },
    opacity: { min: 0, max: 100, default: 0 },
  },
  cheeks: {
    blushColor: { type: 'hex', default: '#e07a8a' },
    blushOpacity: { min: 0, max: 100, default: 0 },
    contourOpacity: { min: 0, max: 100, default: 0 },
  },
  sculpt: {
    faceSlim: { min: -40, max: 50, default: 0 },
    noseWidth: { min: -40, max: 40, default: 0 },
    jawline: { min: -40, max: 50, default: 0 },
  },
  hair: {
    enabled: { type: 'boolean', default: false },
    color: { type: 'hex', default: '#4a2c2a' },
    opacity: { min: 0, max: 100, default: 0 },
  },
};

export function createDefaultProBeautyState() {
  return {
    skin: { smoothing: 0, blemishRemoval: 0, glow: 0 },
    lips: { color: '#c83e5b', opacity: 0, gloss: 30 },
    eyes: {
      eyeshadowColor: '#8b5e66',
      eyeshadowOpacity: 0,
      eyelinerOpacity: 0,
      eyelashesOpacity: 0,
      eyeSize: 0,
    },
    brows: { color: '#3b2b23', opacity: 0 },
    cheeks: { blushColor: '#e07a8a', blushOpacity: 0, contourOpacity: 0 },
    sculpt: { faceSlim: 0, noseWidth: 0, jawline: 0 },
    hair: { enabled: false, color: '#4a2c2a', opacity: 0 },
  };
}

/**
 * Slot-based 3D Accessories catalog — add hosted .deepar URLs or Snap Lens IDs here.
 */
export const PRO_ACCESSORY_CATALOG = [
  { id: 'none', category: 'all', slot: 'accessory', label: 'None', labelAr: 'بدون', deeparUrl: null, snapLensId: null },
  { id: 'aviators_3d', category: 'realistic', slot: 'accessory', label: '3D Aviators', labelAr: 'نظارات 3D', deeparUrl: 'https://cdn.jsdelivr.net/npm/deepar/effects/aviators', snapLensId: null },
  { id: 'royal_crown_3d', category: 'realistic', slot: 'accessory', label: 'Royal Crown 3D', labelAr: 'تاج ملكي 3D', deeparUrl: null, snapLensId: null },
  { id: 'cat_mask_3d', category: 'cartoon', slot: 'accessory', label: '3D Cat Mask', labelAr: 'قناع قطة 3D', deeparUrl: null, snapLensId: null },
];

/**
 * Slot-based Full-Face / 3D / Cartoon Style catalog.
 */
export const PRO_STYLE_CATALOG = [
  { id: 'none', slot: 'style', label: 'Natural', labelAr: 'طبيعي', deeparUrl: null, snapLensId: null },
  { id: 'cartoon_3d', slot: 'style', label: '3D Cartoon', labelAr: 'كرتون 3D', deeparUrl: null, snapLensId: null },
  { id: 'anime_3d', slot: 'style', label: 'Anime Studio', labelAr: 'أنمي 3D', deeparUrl: null, snapLensId: null },
  { id: 'golden_glam', slot: 'style', label: 'Golden Studio', labelAr: 'تألق ذهبي', deeparUrl: null, snapLensId: null },
];

/**
 * DeepAR Web SDK Driver (lazy-loads `deepar` so zero bytes are added until activated).
 */
export async function createDeepArDriver({
  licenseKey = getDeepArLicenseKey(),
  previewElement,
  canvas,
  effect = null,
  additionalOptions = {},
} = {}) {
  if (!licenseKey) {
    throw new Error('deepar_license_key_missing');
  }
  const deepar = await import('deepar');
  const instance = await deepar.initialize({
    licenseKey,
    ...(previewElement ? { previewElement } : {}),
    ...(canvas ? { canvas } : {}),
    ...(effect ? { effect } : {}),
    additionalOptions: {
      cameraConfig: { facingMode: 'user' },
      ...additionalOptions,
    },
  });

  return {
    provider: 'deepar',
    raw: instance,
    async switchEffect(effectUrl, { slot = 'DEFAULT_SLOT', face = 0 } = {}) {
      if (!effectUrl) {
        await instance.clearEffect?.(slot);
        return;
      }
      await instance.switchEffect(effectUrl, { slot, face });
    },
    async clearEffect(slot = undefined) {
      await instance.clearEffect?.(slot);
    },
    async setBackground({ mode = 'none', imageUrl = null, blurStrength = 7 } = {}) {
      if (mode === 'blur' && typeof instance.backgroundBlur === 'function') {
        await instance.backgroundReplacement?.(false);
        await instance.backgroundBlur(true, blurStrength);
        return;
      }
      if (mode === 'replace' && imageUrl && typeof instance.backgroundReplacement === 'function') {
        await instance.backgroundBlur?.(false);
        await instance.backgroundReplacement(true, imageUrl);
        return;
      }
      await instance.backgroundBlur?.(false);
      await instance.backgroundReplacement?.(false);
    },
    async startRecording() {
      return instance.startVideoRecording?.();
    },
    async stopRecording() {
      return instance.finishVideoRecording?.();
    },
    async takeScreenshot() {
      return instance.takeScreenshot?.();
    },
    async destroy() {
      await instance.shutdown?.();
    },
  };
}

/**
 * Snap Camera Kit Web Driver placeholder (implemented once Snap approves getfamo.com).
 */
export async function createSnapCameraKitDriver() {
  throw new Error('snap_camera_kit_not_configured');
}

/**
 * Unified factory — switches cleanly between DeepAR and Snap Camera Kit.
 */
export async function createProArEngine(options = {}) {
  const provider = options.provider || getActiveArProvider();
  if (provider === 'snap') {
    return createSnapCameraKitDriver(options);
  }
  if (provider === 'deepar') {
    return createDeepArDriver(options);
  }
  throw new Error('pro_ar_provider_not_configured');
}
