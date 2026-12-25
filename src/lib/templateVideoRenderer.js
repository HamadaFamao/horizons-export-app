import { getFilterCss } from '@/lib/postFilters';
import { pickRecorderMime } from '@/lib/aiVideoRenderer';
import { drawTextOverlaysOnCanvas } from '@/lib/studioLayersEngine';
import { ASPECT_RATIO_DIMENSIONS, normalizeTemplateRecipe } from '@/lib/studioTemplates';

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

  // Subtle ambient cinematic orb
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

function drawCoverMedia(ctx, media, destW, destH, motion = 'zoom_in', slotProgress = 0) {
  const srcW = media.videoWidth || media.naturalWidth || media.width || 0;
  const srcH = media.videoHeight || media.naturalHeight || media.height || 0;
  if (!srcW || !srcH) return;

  const p = Math.min(1, Math.max(0, slotProgress));
  let scale = 1.04;
  let tx = 0;
  let ty = 0;

  switch (motion) {
    case 'zoom_out':
      scale = 1.18 - p * 0.14;
      break;
    case 'pan_up':
      scale = 1.14;
      ty = (0.5 - p) * destH * 0.06;
      break;
    case 'pan_right':
      scale = 1.14;
      tx = (p - 0.5) * destW * 0.06;
      break;
    case 'pulse':
      scale = 1.06 + Math.abs(Math.sin(p * Math.PI * 2)) * 0.06;
      break;
    case 'slide_zoom':
      scale = 1.08 + p * 0.08;
      tx = (0.5 - p) * destW * 0.05;
      break;
    case 'zoom_in':
    default:
      scale = 1.03 + p * 0.14;
      break;
  }

  const coverRatio = Math.max(destW / srcW, destH / srcH) * scale;
  const drawW = srcW * coverRatio;
  const drawH = srcH * coverRatio;
  const dx = (destW - drawW) / 2 + tx;
  const dy = (destH - drawH) / 2 + ty;
  ctx.drawImage(media, dx, dy, drawW, drawH);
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

  const transitionDur = Math.min(0.45, slotDur * 0.22);
  const cssFilter = getFilterCss(recipe.filter_preset, { forCanvas: true });

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Backdrop gradient (visible on empty slots or during slides/transitions)
  drawGradientBackdrop(ctx, width, height, recipe.gradient, clampedTime);

  const validMedia = Array.isArray(mediaItems) ? mediaItems : [];
  const currentMedia = validMedia[activeIdx] || (validMedia.length ? validMedia[activeIdx % validMedia.length] : null);
  const prevIdx = activeIdx > 0 ? activeIdx - 1 : slotCount - 1;
  const prevMedia =
    activeIdx > 0 && validMedia.length
      ? validMedia[prevIdx] || validMedia[prevIdx % validMedia.length]
      : null;

  if (currentMedia) {
    ctx.save();
    ctx.filter = cssFilter !== 'none' ? cssFilter : 'none';

    const inTransition = activeIdx > 0 && slotTime < transitionDur;
    const trProgress = inTransition ? slotTime / transitionDur : 1;

    if (inTransition && recipe.transition === 'slide_left') {
      if (prevMedia) {
        ctx.save();
        ctx.translate(-trProgress * width, 0);
        drawCoverMedia(ctx, prevMedia, width, height, recipe.motion, 1);
        ctx.restore();
      }
      ctx.save();
      ctx.translate((1 - trProgress) * width, 0);
      drawCoverMedia(ctx, currentMedia, width, height, recipe.motion, slotProgress);
      ctx.restore();
    } else if (inTransition && recipe.transition === 'fade') {
      if (prevMedia) {
        ctx.save();
        ctx.globalAlpha = 1;
        drawCoverMedia(ctx, prevMedia, width, height, recipe.motion, 1);
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = trProgress;
      drawCoverMedia(ctx, currentMedia, width, height, recipe.motion, slotProgress);
      ctx.restore();
    } else {
      drawCoverMedia(ctx, currentMedia, width, height, recipe.motion, slotProgress);
    }

    ctx.restore();

    if (inTransition && recipe.transition === 'flash') {
      ctx.save();
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 0.72 * (1 - trProgress))})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  } else {
    // Elegant placeholder silhouette for preview cards before user adds media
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
    ctx.fillText(`SLOT ${activeIdx + 1} / ${slotCount}`, width / 2, height / 2);
    ctx.restore();
  }

  // Slight contrast scrim for crisp readability
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(0,0,0,0.22)');
  scrim.addColorStop(0.5, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Frame overlay
  drawFrameOverlay(ctx, recipe.frame_style, width, height, recipe.gradient);

  // Timed Arabic/English text layers (using existing studioLayersEngine helper!)
  const activeOverlays = (recipe.text_layers || [])
    .filter((layer) => clampedTime >= (layer.start_sec ?? 0) && clampedTime <= (layer.end_sec ?? durationSec))
    .map((layer) => ({
      ...layer,
      text: Object.prototype.hasOwnProperty.call(textOverrides, layer.id)
        ? textOverrides[layer.id]
        : layer.text,
    }))
    .filter((layer) => String(layer.text || '').trim().length > 0);

  if (activeOverlays.length) {
    drawTextOverlaysOnCanvas(ctx, activeOverlays, width, height);
  }

  // Subtle top progress bar indicator when previewing multi-slot templates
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

  // Load media items safely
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

    // Prepare video elements for playback during export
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

    // Optional licensed background audio mixing via Web Audio API
    if (audioTrack?.audio_url) {
      try {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (AudioContextCtor) {
          audioCtx = new AudioContextCtor();
          audioEl = new Audio();
          audioEl.crossOrigin = 'anonymous';
          audioEl.src = audioTrack.audio_url;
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

    // Draw first frame immediately for thumbnail capture
    renderTemplatePreviewFrame({
      ctx,
      width,
      height,
      template,
      mediaItems: mediaEls,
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
