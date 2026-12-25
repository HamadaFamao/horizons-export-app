import { getFilterCss } from '@/lib/postFilters';
import { pickRecorderMime } from '@/lib/aiVideoRenderer';
import { drawTextOverlaysOnCanvas } from '@/lib/studioLayersEngine';
import {
  ASPECT_RATIO_DIMENSIONS,
  clampMotionSpeed,
  getTemplatePreviewImages,
  normalizeTemplateRecipe,
  resolveSlotRecipe,
} from '@/lib/studioTemplates';

// In-memory cache for same-origin default preview images
const previewImageCache = new Map();

export function loadPreviewImageCached(url) {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  if (previewImageCache.has(url)) return previewImageCache.get(url);

  const promise = new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(url)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

  previewImageCache.set(url, promise);
  return promise;
}

export async function preloadTemplatePreviewImages(template) {
  const urls = getTemplatePreviewImages(template);
  const loaded = await Promise.all(urls.map((u) => loadPreviewImageCached(u)));
  return loaded.filter(Boolean);
}

function extractGradientStops(gradientCss) {
  const matches = String(gradientCss || '').match(/#[0-9a-fA-F]{3,8}/g);
  if (matches && matches.length >= 2) return matches.slice(0, 4);
  return ['#0f172a', '#312e81', '#db2777'];
}

function drawGradientBackdrop(ctx, width, height, gradientCss, timeSec = 0) {
  const stops = extractGradientStops(gradientCss);
  const shift = Math.sin(timeSec * 0.5) * width * 0.08;
  const grad = ctx.createLinearGradient(shift, 0, width - shift, height);
  stops.forEach((color, idx) => {
    grad.addColorStop(stops.length === 1 ? 0 : idx / (stops.length - 1), color);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const orbX = width * (0.5 + Math.sin(timeSec * 0.7) * 0.16);
  const orbY = height * (0.34 + Math.cos(timeSec * 0.5) * 0.08);
  const orbR = Math.min(width, height) * 0.42;
  const radial = ctx.createRadialGradient(orbX, orbY, orbR * 0.08, orbX, orbY, orbR);
  radial.addColorStop(0, 'rgba(255,255,255,0.18)');
  radial.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  radial.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);
}

function easeOutCubic(x) {
  const t = Math.min(1, Math.max(0, x));
  return 1 - (1 - t) ** 3;
}

function easeInOutQuad(x) {
  const t = Math.min(1, Math.max(0, x));
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function deterministicSeed(row, col) {
  const v = Math.sin(row * 127.1 + col * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function computeCoverCrop(media, destW, destH) {
  const srcW = media.videoWidth || media.naturalWidth || media.width || 0;
  const srcH = media.videoHeight || media.naturalHeight || media.height || 0;
  if (!srcW || !srcH) return null;

  const srcRatio = srcW / srcH;
  const destRatio = destW / destH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > destRatio) {
    sw = srcH * destRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / destRatio;
    sy = (srcH - sh) / 2;
  }
  return { sx, sy, sw, sh, srcW, srcH };
}

function drawShatteredMedia(ctx, media, destW, destH, progress, mode = 'scatter') {
  const crop = computeCoverCrop(media, destW, destH);
  if (!crop) return;

  const cols = 4;
  const rows = 6;
  const tileW = destW / cols;
  const tileH = destH / rows;
  const srcTileW = crop.sw / cols;
  const srcTileH = crop.sh / rows;

  const p = Math.min(1, Math.max(0, progress));
  const spread = mode === 'assemble' ? 1 - easeOutCubic(p) : easeInOutQuad(p);

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const randA = deterministicSeed(r, c);
      const randB = deterministicSeed(r + 17, c + 31);
      const randC = deterministicSeed(r + 43, c + 7);

      const dirX = (c + 0.5) / cols - 0.5;
      const dirY = (r + 0.5) / rows - 0.5;
      const pushDist = Math.hypot(destW, destH) * (0.28 + randA * 0.42) * spread;
      const offsetX = dirX * pushDist * 1.9 + (randB - 0.5) * destW * 0.25 * spread;
      const offsetY = dirY * pushDist * 1.6 + (randC - 0.5) * destH * 0.25 * spread;
      const rot = (randA - 0.5) * Math.PI * 1.45 * spread;
      const tileScale = Math.max(0.15, 1 - spread * (mode === 'assemble' ? 0.38 : 0.45));
      const alpha = mode === 'assemble' ? Math.min(1, 0.25 + p * 1.1) : Math.max(0, 1 - p * 1.08);

      if (alpha <= 0.01) continue;

      const cx = (c + 0.5) * tileW + offsetX;
      const cy = (r + 0.5) * tileH + offsetY;

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.scale(tileScale, tileScale);
      ctx.drawImage(
        media,
        crop.sx + c * srcTileW,
        crop.sy + r * srcTileH,
        srcTileW,
        srcTileH,
        -tileW / 2 - 0.7,
        -tileH / 2 - 0.7,
        tileW + 1.4,
        tileH + 1.4
      );
      ctx.restore();
    }
  }
}

export function drawCoverMedia(
  ctx,
  media,
  destW,
  destH,
  motion = 'zoom_in',
  slotProgress = 0,
  motionSpeed = 1
) {
  const srcW = media.videoWidth || media.naturalWidth || media.width || 0;
  const srcH = media.videoHeight || media.naturalHeight || media.height || 0;
  if (!srcW || !srcH) return;

  const p = Math.min(1, Math.max(0, slotProgress));
  const speed = clampMotionSpeed(motionSpeed, 1);

  if (motion === 'shatter_assemble') {
    const assembleWindow = Math.min(0.65, 0.38 / Math.sqrt(speed));
    if (p < assembleWindow) {
      drawShatteredMedia(ctx, media, destW, destH, p / assembleWindow, 'assemble');
      return;
    }
    const settleP = (p - assembleWindow) / Math.max(0.01, 1 - assembleWindow);
    const scale = 1.03 + settleP * 0.08 * Math.min(1.5, speed);
    const coverRatio = Math.max(destW / srcW, destH / srcH) * scale;
    const drawW = srcW * coverRatio;
    const drawH = srcH * coverRatio;
    ctx.drawImage(media, (destW - drawW) / 2, (destH - drawH) / 2, drawW, drawH);
    return;
  }

  let scale = 1.04;
  let tx = 0;
  let ty = 0;
  let rotationRad = 0;

  switch (motion) {
    case 'zoom_out':
      scale = 1.2 + Math.min(0.18, 0.06 * speed) - p * Math.min(0.24, 0.14 * speed);
      break;
    case 'pan_up':
      scale = 1.16;
      ty = (0.5 - p) * destH * Math.min(0.14, 0.07 * speed);
      break;
    case 'pan_right':
      scale = 1.16;
      tx = (p - 0.5) * destW * Math.min(0.14, 0.07 * speed);
      break;
    case 'pulse':
      scale = 1.06 + Math.abs(Math.sin(p * Math.PI * 2 * speed)) * 0.08;
      break;
    case 'slide_zoom':
      scale = 1.08 + p * Math.min(0.16, 0.09 * speed);
      tx = (0.5 - p) * destW * Math.min(0.12, 0.06 * speed);
      break;
    case 'rotate_cw': {
      const deg = -8 + p * Math.min(34, 18 * speed);
      rotationRad = (deg * Math.PI) / 180;
      scale = 1.38 + p * 0.06;
      break;
    }
    case 'rotate_360': {
      const spinEnd = Math.min(0.7, 0.45 / Math.sqrt(speed));
      if (p < spinEnd) {
        const sp = easeOutCubic(p / spinEnd);
        rotationRad = sp * Math.PI * 2;
        scale = 1.48 - sp * 0.4;
      } else {
        scale = 1.08 + ((p - spinEnd) / Math.max(0.01, 1 - spinEnd)) * 0.08;
      }
      break;
    }
    case 'tilt_sway': {
      const deg = Math.sin(p * Math.PI * 2 * speed) * 7.5;
      rotationRad = (deg * Math.PI) / 180;
      ty = Math.cos(p * Math.PI * 2 * speed) * destH * 0.025;
      scale = 1.3;
      break;
    }
    case 'shake_beat': {
      const freq = 9 * speed;
      const amp = 0.018 * Math.min(1.6, speed);
      tx = Math.sin(p * Math.PI * freq) * destW * amp;
      ty = Math.cos(p * Math.PI * freq * 1.25) * destH * amp * 0.7;
      rotationRad = Math.sin(p * Math.PI * freq * 0.5) * 0.03;
      scale = 1.12 + Math.abs(Math.sin(p * Math.PI * 4 * speed)) * 0.05;
      break;
    }
    case 'ken_burns':
      scale = 1.12 + p * Math.min(0.22, 0.14 * speed);
      tx = (p - 0.5) * destW * Math.min(0.12, 0.07 * speed);
      ty = (0.5 - p) * destH * Math.min(0.1, 0.06 * speed);
      break;
    case 'zoom_in':
    default:
      scale = 1.03 + p * Math.min(0.28, 0.15 * speed);
      break;
  }

  const coverRatio = Math.max(destW / srcW, destH / srcH) * Math.max(1, scale);
  const drawW = srcW * coverRatio;
  const drawH = srcH * coverRatio;

  ctx.save();
  ctx.translate(destW / 2 + tx, destH / 2 + ty);
  if (rotationRad !== 0) {
    ctx.rotate(rotationRad);
  }
  ctx.drawImage(media, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawFrameOverlay(ctx, frameStyle, width, height, gradientCss) {
  ctx.save();
  switch (frameStyle) {
    case 'cinema_bars': {
      const barH = Math.round(height * 0.11);
      ctx.fillStyle = 'rgba(0,0,0,0.92)';
      ctx.fillRect(0, 0, width, barH);
      ctx.fillRect(0, height - barH, width, barH);
      ctx.fillStyle = 'rgba(251,191,36,0.38)';
      ctx.fillRect(0, barH, width, 2);
      ctx.fillRect(0, height - barH - 2, width, 2);
      break;
    }
    case 'royal_gold': {
      const pad = Math.round(Math.min(width, height) * 0.032);
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(0.4, '#d97706');
      grad.addColorStop(0.75, '#fde047');
      grad.addColorStop(1, '#92400e');
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(4, Math.round(width * 0.011));
      ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
      ctx.lineWidth = Math.max(1.5, Math.round(width * 0.003));
      ctx.strokeRect(pad + 10, pad + 10, width - (pad + 10) * 2, height - (pad + 10) * 2);
      break;
    }
    case 'neon_glow': {
      const pad = Math.round(Math.min(width, height) * 0.025);
      ctx.shadowColor = '#ec4899';
      ctx.shadowBlur = Math.round(width * 0.04);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(4, Math.round(width * 0.009));
      ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
      break;
    }
    case 'polaroid': {
      const side = Math.round(width * 0.055);
      const top = Math.round(height * 0.055);
      const bottom = Math.round(height * 0.19);
      ctx.fillStyle = '#fafaf9';
      ctx.fillRect(0, 0, width, top);
      ctx.fillRect(0, 0, side, height);
      ctx.fillRect(width - side, 0, side, height);
      ctx.fillRect(0, height - bottom, width, bottom);
      ctx.strokeStyle = 'rgba(0,0,0,0.09)';
      ctx.lineWidth = 2;
      ctx.strokeRect(side, top, width - side * 2, height - top - bottom);
      break;
    }
    case 'magazine': {
      const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.24);
      topGrad.addColorStop(0, 'rgba(0,0,0,0.82)');
      topGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, width, height * 0.24);
      const botGrad = ctx.createLinearGradient(0, height * 0.72, 0, height);
      botGrad.addColorStop(0, 'rgba(0,0,0,0)');
      botGrad.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, height * 0.72, width, height * 0.28);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 18, width - 36, height - 36);
      break;
    }
    case 'minimal_border': {
      const pad = Math.round(Math.min(width, height) * 0.03);
      ctx.strokeStyle = 'rgba(255,255,255,0.58)';
      ctx.lineWidth = Math.max(2, Math.round(width * 0.004));
      ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
      break;
    }
    case 'soft_frame': {
      const vg = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.28,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.68
      );
      const stops = extractGradientStops(gradientCss);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `${stops[0]}bb`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'none':
    default:
      break;
  }
  ctx.restore();
}

export function renderTemplatePreviewFrame({
  ctx,
  width,
  height,
  template,
  mediaItems = [],
  fallbackImages = [],
  textOverrides = {},
  timeSec = 0,
}) {
  if (!ctx || !width || !height || !template) return;

  const recipe = normalizeTemplateRecipe(template.recipe);
  const durationSec = Math.max(4, Number(template.duration_sec) || 12);
  const slotCount = Math.max(1, Number(template.slot_count) || 1);
  const clampedTime = ((timeSec % durationSec) + durationSec) % durationSec;
  const slotDur = durationSec / slotCount;
  const activeIdx = Math.min(slotCount - 1, Math.floor(clampedTime / slotDur));
  const slotTime = clampedTime - activeIdx * slotDur;
  const slotProgress = Math.min(1, Math.max(0, slotTime / slotDur));

  const slotCfg = resolveSlotRecipe(recipe, activeIdx);
  const prevIdx = activeIdx > 0 ? activeIdx - 1 : slotCount - 1;
  const prevSlotCfg = resolveSlotRecipe(recipe, prevIdx);

  const transitionDur = Math.min(
    slotDur * 0.42,
    Math.max(0.22, 0.48 / Math.sqrt(slotCfg.motion_speed || 1))
  );
  const cssFilter = getFilterCss(slotCfg.filter_preset, { forCanvas: true });
  const prevCssFilter = getFilterCss(prevSlotCfg.filter_preset, { forCanvas: true });

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  drawGradientBackdrop(ctx, width, height, recipe.gradient, clampedTime);

  const userMedia = Array.isArray(mediaItems) ? mediaItems.filter(Boolean) : [];
  const defaultMedia = Array.isArray(fallbackImages) ? fallbackImages.filter(Boolean) : [];

  // Fill slots with user media first, then fallback default preview images
  const pickSlotMedia = (idx) => {
    if (userMedia[idx]) return userMedia[idx];
    if (userMedia.length > 0 && defaultMedia.length === 0) return userMedia[idx % userMedia.length];
    if (defaultMedia.length > 0) return defaultMedia[idx % defaultMedia.length];
    if (userMedia.length > 0) return userMedia[idx % userMedia.length];
    return null;
  };

  const currentMedia = pickSlotMedia(activeIdx);
  const prevMedia = activeIdx > 0 ? pickSlotMedia(prevIdx) : null;

  if (currentMedia) {
    const inTransition = activeIdx > 0 && slotTime < transitionDur && Boolean(prevMedia);
    const trProgress = inTransition ? Math.min(1, slotTime / transitionDur) : 1;
    const trType = slotCfg.transition;

    if (inTransition && trType === 'shatter') {
      ctx.save();
      ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
      drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
      ctx.restore();

      ctx.save();
      ctx.filter = prevCssFilter !== 'none' ? prevCssFilter : 'none';
      drawShatteredMedia(ctx, prevMedia, width, height, trProgress, 'scatter');
      ctx.restore();
    } else if (inTransition && trType === 'spin_whip') {
      const eased = easeInOutQuad(trProgress);
      if (eased < 0.5) {
        const sub = eased * 2;
        ctx.save();
        ctx.filter = prevCssFilter !== 'none' ? prevCssFilter : 'none';
        ctx.translate(width / 2, height / 2);
        ctx.rotate(sub * Math.PI * 0.65);
        ctx.scale(1.15 - sub * 0.45, 1.15 - sub * 0.45);
        ctx.globalAlpha = 1 - sub * 0.5;
        ctx.translate(-width / 2, -height / 2);
        drawCoverMedia(ctx, prevMedia, width, height, prevSlotCfg.motion, 1, prevSlotCfg.motion_speed);
        ctx.restore();
      } else {
        const sub = (eased - 0.5) * 2;
        ctx.save();
        ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
        ctx.translate(width / 2, height / 2);
        ctx.rotate(-(1 - sub) * Math.PI * 0.65);
        ctx.scale(0.75 + sub * 0.25, 0.75 + sub * 0.25);
        ctx.globalAlpha = 0.5 + sub * 0.5;
        ctx.translate(-width / 2, -height / 2);
        drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
        ctx.restore();
      }
    } else if (inTransition && trType === 'zoom_burst') {
      const eased = easeOutCubic(trProgress);
      ctx.save();
      ctx.filter = prevCssFilter !== 'none' ? prevCssFilter : 'none';
      ctx.globalAlpha = Math.max(0, 1 - eased);
      ctx.translate(width / 2, height / 2);
      ctx.scale(1 + eased * 0.55, 1 + eased * 0.55);
      ctx.translate(-width / 2, -height / 2);
      drawCoverMedia(ctx, prevMedia, width, height, prevSlotCfg.motion, 1, prevSlotCfg.motion_speed);
      ctx.restore();

      ctx.save();
      ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
      ctx.globalAlpha = eased;
      ctx.translate(width / 2, height / 2);
      ctx.scale(1.3 - eased * 0.3, 1.3 - eased * 0.3);
      ctx.translate(-width / 2, -height / 2);
      drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
      ctx.restore();
    } else if (inTransition && trType === 'split_curtain') {
      const eased = easeInOutQuad(trProgress);
      ctx.save();
      ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
      drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
      ctx.restore();

      const halfW = width / 2;
      const slide = eased * halfW;
      ctx.save();
      ctx.filter = prevCssFilter !== 'none' ? prevCssFilter : 'none';
      // Left curtain
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, halfW - slide, height);
      ctx.clip();
      ctx.translate(-slide, 0);
      drawCoverMedia(ctx, prevMedia, width, height, prevSlotCfg.motion, 1, prevSlotCfg.motion_speed);
      ctx.restore();
      // Right curtain
      ctx.save();
      ctx.beginPath();
      ctx.rect(halfW + slide, 0, halfW - slide, height);
      ctx.clip();
      ctx.translate(slide, 0);
      drawCoverMedia(ctx, prevMedia, width, height, prevSlotCfg.motion, 1, prevSlotCfg.motion_speed);
      ctx.restore();
      ctx.restore();
    } else if (inTransition && trType === 'flip_card') {
      const eased = easeInOutQuad(trProgress);
      if (eased < 0.5) {
        const sx = Math.max(0.02, 1 - eased * 2);
        ctx.save();
        ctx.filter = prevCssFilter !== 'none' ? prevCssFilter : 'none';
        ctx.translate(width / 2, height / 2);
        ctx.scale(sx, 1);
        ctx.translate(-width / 2, -height / 2);
        drawCoverMedia(ctx, prevMedia, width, height, prevSlotCfg.motion, 1, prevSlotCfg.motion_speed);
        ctx.restore();
      } else {
        const sx = Math.max(0.02, (eased - 0.5) * 2);
        ctx.save();
        ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
        ctx.translate(width / 2, height / 2);
        ctx.scale(sx, 1);
        ctx.translate(-width / 2, -height / 2);
        drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
        ctx.restore();
      }
    } else if (inTransition && trType === 'slide_left') {
      ctx.save();
      ctx.filter = prevCssFilter !== 'none' ? prevCssFilter : 'none';
      ctx.translate(-trProgress * width, 0);
      drawCoverMedia(ctx, prevMedia, width, height, prevSlotCfg.motion, 1, prevSlotCfg.motion_speed);
      ctx.restore();

      ctx.save();
      ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
      ctx.translate((1 - trProgress) * width, 0);
      drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
      ctx.restore();
    } else if (inTransition && trType === 'fade') {
      ctx.save();
      ctx.filter = prevCssFilter !== 'none' ? prevCssFilter : 'none';
      drawCoverMedia(ctx, prevMedia, width, height, prevSlotCfg.motion, 1, prevSlotCfg.motion_speed);
      ctx.restore();

      ctx.save();
      ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
      ctx.globalAlpha = trProgress;
      drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
      ctx.restore();
    } else {
      ctx.save();
      ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';
      drawCoverMedia(ctx, currentMedia, width, height, slotCfg.motion, slotProgress, slotCfg.motion_speed);
      ctx.restore();

      if (inTransition && trType === 'flash') {
        ctx.save();
        ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 0.78 * (1 - trProgress))})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  } else {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    const badgeW = width * 0.44;
    const badgeH = height * 0.14;
    ctx.beginPath();
    ctx.roundRect((width - badgeW) / 2, (height - badgeH) / 2, badgeW, badgeH, 24);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = `700 ${Math.round(width * 0.044)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`CLIP ${activeIdx + 1} / ${slotCount}`, width / 2, height / 2);
    ctx.restore();
  }

  // Contrast scrim for readable overlays
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(0,0,0,0.22)');
  scrim.addColorStop(0.5, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  drawFrameOverlay(ctx, recipe.frame_style, width, height, recipe.gradient);

  const activeOverlays = (recipe.text_layers || [])
    .filter((layer) => clampedTime >= (layer.start_sec ?? 0) && clampedTime <= (layer.end_sec ?? durationSec))
    .map((layer) => ({
      ...layer,
      text: Object.prototype.hasOwnProperty.call(textOverrides, layer.id)
        ? textOverrides[layer.id]
        : layer.text_en ?? layer.text,
    }))
    .filter((layer) => String(layer.text || '').trim().length > 0);

  if (activeOverlays.length) {
    drawTextOverlaysOnCanvas(ctx, activeOverlays, width, height);
  }

  if (slotCount > 1) {
    const gap = Math.max(4, Math.round(width * 0.01));
    const margin = Math.round(width * 0.04);
    const barW = (width - margin * 2 - gap * (slotCount - 1)) / slotCount;
    const barY = Math.round(height * 0.018);
    const barH = Math.max(3, Math.round(height * 0.004));
    for (let i = 0; i < slotCount; i += 1) {
      const bx = margin + i * (barW + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(bx, barY, barW, barH);
      const fillRatio = i < activeIdx ? 1 : i === activeIdx ? slotProgress : 0;
      if (fillRatio > 0) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx, barY, barW * fillRatio, barH);
      }
    }
  }

  ctx.restore();
}

export function loadSlotMediaElement(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('missing_file'));
      return;
    }
    const url = URL.createObjectURL(file);
    const isVideo = String(file.type || '').startsWith('video/');

    if (isVideo) {
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      video.loop = true;
      video.crossOrigin = 'anonymous';
      video.preload = 'auto';
      const cleanup = () => {
        video.pause();
        URL.revokeObjectURL(url);
      };
      video.onloadeddata = () => resolve({ el: video, isVideo: true, url, cleanup });
      video.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('video_load_failed'));
      };
    } else {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () =>
        resolve({
          el: img,
          isVideo: false,
          url,
          cleanup: () => URL.revokeObjectURL(url),
        });
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('image_load_failed'));
      };
      img.src = url;
    }
  });
}

async function captureThumbnailBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || null), 'image/jpeg', 0.85);
  });
}

export async function exportTemplateVideo({
  template,
  slotFiles = [],
  textOverrides = {},
  audioTrack = null,
  customAudioUrl = null,
  onProgress,
  signal,
}) {
  if (!template) throw new Error('Template is required');
  const dims = ASPECT_RATIO_DIMENSIONS[template.aspect_ratio] || ASPECT_RATIO_DIMENSIONS['9:16'];
  const { width, height } = dims;
  const durationSec = Math.min(60, Math.max(4, Number(template.duration_sec) || 12));
  const fps = 30;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const loadedItems = [];
  let audioCtx = null;
  let audioSource = null;
  let audioEl = null;

  try {
    for (const f of slotFiles) {
      if (f) {
        loadedItems.push(await loadSlotMediaElement(f));
      }
    }
    const mediaEls = loadedItems.map((i) => i.el);
    const fallbackImages = await preloadTemplatePreviewImages(template);

    for (const item of loadedItems) {
      if (item.isVideo) {
        try {
          item.el.currentTime = 0;
          await item.el.play();
        } catch {
          // Ignore autoplay restriction inside export flow
        }
      }
    }

    const canvasStream = canvas.captureStream(fps);
    const tracks = [...canvasStream.getVideoTracks()];

    const audioSrc = customAudioUrl || audioTrack?.audio_url || null;
    if (audioSrc) {
      try {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (AudioContextCtor) {
          audioCtx = new AudioContextCtor();
          audioEl = new Audio();
          if (!String(audioSrc).startsWith('blob:')) {
            audioEl.crossOrigin = 'anonymous';
          }
          audioEl.src = audioSrc;
          audioEl.loop = true;
          audioEl.volume = 0.9;
          await audioEl.play();
          audioSource = audioCtx.createMediaElementSource(audioEl);
          const dest = audioCtx.createMediaStreamDestination();
          audioSource.connect(dest);
          const audioTracks = dest.stream.getAudioTracks();
          if (audioTracks.length) tracks.push(...audioTracks);
        }
      } catch (audioErr) {
        console.warn('[templateVideoRenderer] Optional audio mix skipped:', audioErr?.message);
      }
    }

    const combinedStream = new MediaStream(tracks);
    const mimeType = pickRecorderMime();
    if (mimeType === null) {
      throw new Error('Video recording is not supported on this browser.');
    }

    const recorder = new MediaRecorder(
      combinedStream,
      mimeType
        ? { mimeType, videoBitsPerSecond: 3_500_000 }
        : { videoBitsPerSecond: 3_500_000 }
    );
    const chunks = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const stopPromise = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = (ev) => reject(ev?.error || new Error('MediaRecorder error'));
    });

    renderTemplatePreviewFrame({
      ctx,
      width,
      height,
      template,
      mediaItems: mediaEls,
      fallbackImages,
      textOverrides,
      timeSec: Math.min(0.6, durationSec * 0.1),
    });
    const thumbnailBlob = await captureThumbnailBlob(canvas);

    recorder.start(250);
    const startMs = performance.now();
    const totalMs = durationSec * 1000;

    await new Promise((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) {
          try {
            recorder.stop();
          } catch {}
          reject(new Error('export_cancelled'));
          return;
        }
        const elapsedMs = performance.now() - startMs;
        const timeSec = Math.min(durationSec, elapsedMs / 1000);
        renderTemplatePreviewFrame({
          ctx,
          width,
          height,
          template,
          mediaItems: mediaEls,
          fallbackImages,
          textOverrides,
          timeSec,
        });
        onProgress?.(Math.min(99, Math.round((elapsedMs / totalMs) * 100)));

        if (elapsedMs >= totalMs) {
          try {
            recorder.stop();
          } catch {}
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    await stopPromise;
    onProgress?.(100);

    const outType = recorder.mimeType || mimeType || 'video/webm';
    const ext = outType.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type: outType });
    const fileName = `famo-template-${template.slug || template.id.slice(0, 8)}-${Date.now()}.${ext}`;
    const file = new File([blob], fileName, { type: outType });

    return {
      file,
      durationSeconds: durationSec,
      thumbnailBlob,
      width,
      height,
    };
  } finally {
    loadedItems.forEach((item) => item.cleanup());
    if (audioEl) {
      audioEl.pause();
      audioEl.src = '';
    }
    if (audioSource) {
      try {
        audioSource.disconnect();
      } catch {}
    }
    if (audioCtx) {
      try {
        await audioCtx.close();
      } catch {}
    }
  }
}
