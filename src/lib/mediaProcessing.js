/**
 * Client-side media helpers for the Studio: validation, metadata probing,
 * image resize/compress, and video poster-frame capture (all via canvas).
 */

export const MB = 1024 * 1024;
export const MAX_VIDEO_BYTES = 200 * MB;
export const MAX_IMAGE_BYTES = 15 * MB;
export const MAX_VIDEO_SECONDS = 180;

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const VIDEO_MIME_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const ACCEPT_ATTRIBUTE = 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov';

const EXT_TO_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

function extensionOf(name) {
  const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
}

/** Resolve a trustworthy mime type (some browsers give '' for .mov). */
export function resolveMimeType(file) {
  const declared = String(file?.type || '').toLowerCase();
  if (IMAGE_MIME_TYPES.includes(declared) || VIDEO_MIME_TYPES.includes(declared)) return declared;
  if (declared === 'video/mov' || declared === 'video/x-quicktime') return 'video/quicktime';
  if (declared === 'image/jpg') return 'image/jpeg';
  if (!declared || declared === 'application/octet-stream') {
    return EXT_TO_MIME[extensionOf(file?.name)] || declared;
  }
  return declared;
}

export function extensionForMime(mime) {
  return MIME_TO_EXT[mime] || 'bin';
}

export function mediaKindFromMime(mime) {
  if (IMAGE_MIME_TYPES.includes(mime)) return 'image';
  if (VIDEO_MIME_TYPES.includes(mime)) return 'video';
  return null;
}

/**
 * Static validation (type + size). Duration is validated after probing.
 * @returns {{ok: true, kind: 'image'|'video', mime: string} | {ok: false, code: string, params?: object}}
 */
export function validateMediaFile(file) {
  if (!file) return { ok: false, code: 'no_file' };
  const mime = resolveMimeType(file);
  const kind = mediaKindFromMime(mime);
  if (!kind) return { ok: false, code: 'unsupported_type' };
  if (!file.size) return { ok: false, code: 'empty_file' };
  if (kind === 'image' && file.size > MAX_IMAGE_BYTES) {
    return { ok: false, code: 'image_too_large', params: { max: Math.round(MAX_IMAGE_BYTES / MB) } };
  }
  if (kind === 'video' && file.size > MAX_VIDEO_BYTES) {
    return { ok: false, code: 'video_too_large', params: { max: Math.round(MAX_VIDEO_BYTES / MB) } };
  }
  return { ok: true, kind, mime };
}

export function validateVideoDuration(durationSec) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return { ok: false, code: 'unreadable_media' };
  if (durationSec > MAX_VIDEO_SECONDS + 0.5) {
    return { ok: false, code: 'video_too_long', params: { max: MAX_VIDEO_SECONDS } };
  }
  return { ok: true };
}

/** Probe a video object URL. Resolves {duration,width,height}; rejects on unreadable media. */
export function probeVideo(objectUrl, { timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    let settled = false;
    let timer = 0;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      fn(value);
    };
    timer = window.setTimeout(() => finish(reject, new Error('probe_timeout')), timeoutMs);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      finish(resolve, {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
      });
    };
    video.onerror = () => finish(reject, new Error('unreadable_media'));
    video.src = objectUrl;
  });
}

/** Probe an image object URL. Resolves {width,height}. */
export function probeImage(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('unreadable_media'));
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('canvas_encode_failed'))),
      type,
      quality
    );
  });
}

function fitSize(width, height, maxDim) {
  const longest = Math.max(width, height);
  if (!longest || longest <= maxDim) return { width, height };
  const scale = maxDim / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function loadImageElement(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('unreadable_media'));
    img.src = objectUrl;
  });
}

/**
 * Resize + compress an image via canvas. Returns a Blob (webp when supported,
 * otherwise jpeg). Small images are re-encoded only when they shrink.
 */
export async function compressImage(file, { maxDim = 2048, quality = 0.86 } = {}) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, maxDim);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas_unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    const resized = width !== img.naturalWidth || height !== img.naturalHeight;
    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    if (blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (!resized && blob.size >= file.size) return { blob: file, width, height, mime: resolveMimeType(file) };
    return { blob, width, height, mime: blob.type };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Make a small JPEG thumbnail from an image file. */
export async function makeImageThumbnail(file, { maxDim = 640, quality = 0.8 } = {}) {
  const { blob } = await compressImage(file, { maxDim, quality });
  return blob;
}

function seekVideo(video, timeSec) {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('seek_failed'));
    };
    function cleanup() {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    }
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = timeSec;
  });
}

function loadVideoElement(objectUrl) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new Error('unreadable_media'));
    video.src = objectUrl;
  });
}

/**
 * Capture a poster frame from a video object URL at `timeSec`.
 * @returns {Promise<Blob>} JPEG blob
 */
export async function captureVideoFrame(objectUrl, timeSec = 0, { maxDim = 720, quality = 0.82 } = {}) {
  const video = await loadVideoElement(objectUrl);
  try {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const target = Math.min(Math.max(0, Number(timeSec) || 0), Math.max(0, duration - 0.05));
    await seekVideo(video, target);
    const { width, height } = fitSize(video.videoWidth, video.videoHeight, maxDim);
    const canvas = document.createElement('canvas');
    canvas.width = width || 1;
    canvas.height = height || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas_unavailable');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await canvasToBlob(canvas, 'image/jpeg', quality);
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

export function formatDuration(totalSeconds) {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= MB) return `${(value / MB).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(value / 1024))} KB`;
}
