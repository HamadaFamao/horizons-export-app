export const WATERMARK_BAKE_MAX_SECONDS = 90;

function triggerBrowserDownload(blobOrUrl, filename) {
  const isBlob = blobOrUrl instanceof Blob;
  const href = isBlob ? URL.createObjectURL(blobOrUrl) : String(blobOrUrl || '');
  if (!href) return;
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (isBlob) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(href);
      } catch {
        /* ignore */
      }
    }, 3000);
  }
}

function drawFamoWatermark(ctx, width, height, handleText, logoImg = null) {
  const pad = Math.max(14, Math.round(Math.min(width, height) * 0.025));
  const label = handleText ? `FAMO • ${handleText}` : 'FAMO';
  const fontSize = Math.max(13, Math.round(Math.min(width, height) * 0.024));
  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const textWidth = ctx.measureText(label).width;
  const iconSize = logoImg ? Math.round(fontSize * 1.25) : 0;
  const boxW = textWidth + (logoImg ? iconSize + 8 : 0) + 22;
  const boxH = fontSize + 14;
  const x = width - boxW - pad;
  const y = height - boxH - pad;

  ctx.fillStyle = 'rgba(10, 12, 22, 0.56)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, boxW, boxH, boxH / 2);
  } else {
    ctx.rect(x, y, boxW, boxH);
  }
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();

  let textX = x + 11;
  if (logoImg) {
    ctx.drawImage(logoImg, x + 9, y + (boxH - iconSize) / 2, iconSize, iconSize);
    textX += iconSize + 6;
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, textX, y + boxH / 2);
  ctx.restore();
}

function loadWatermarkLogo() {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/branding/famo-mark-approved-transparent.png';
  });
}

async function bakeWatermarkedShortVideo({ videoUrl, creatorHandle, onProgress }) {
  const recorderMime =
    typeof MediaRecorder !== 'undefined' &&
    ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) =>
      MediaRecorder.isTypeSupported(m)
    );
  const canCapture =
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    Boolean(recorderMime);
  if (!canCapture) return null;

  const response = await fetch(videoUrl, { mode: 'cors' });
  if (!response.ok) return null;
  const srcBlob = await response.blob();
  const srcObjUrl = URL.createObjectURL(srcBlob);
  const logoImg = await loadWatermarkLogo();

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.muted = false;
  video.preload = 'auto';
  video.src = srcObjUrl;

  let audioCtx = null;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('video_load_timeout')), 15000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error('video_decode_error'));
      };
    });

    const dur = Number(video.duration || 0);
    if (!Number.isFinite(dur) || dur <= 0 || dur > WATERMARK_BAKE_MAX_SECONDS) {
      return null;
    }

    const rawW = video.videoWidth || 720;
    const rawH = video.videoHeight || 1280;
    const scale = Math.min(1, 1080 / Math.max(rawW, rawH));
    const width = Math.max(2, Math.round((rawW * scale) / 2) * 2);
    const height = Math.max(2, Math.round((rawH * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const canvasStream = canvas.captureStream(30);

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try {
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest);
        dest.stream.getAudioTracks().forEach((tr) => canvasStream.addTrack(tr));
      } catch {
        video.muted = true;
      }
    } else {
      video.muted = true;
    }

    const handleText = creatorHandle ? `@${String(creatorHandle).replace(/^@/, '')}` : '';
    const chunks = [];
    const recorder = new MediaRecorder(canvasStream, {
      mimeType: recorderMime,
      videoBitsPerSecond: 2_500_000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: recorderMime.split(';')[0] }));
      };
    });

    let rafId = 0;
    const paint = () => {
      if (video.paused || video.ended) return;
      ctx.drawImage(video, 0, 0, width, height);
      drawFamoWatermark(ctx, width, height, handleText, logoImg);
      if (onProgress && dur > 0) {
        onProgress(Math.min(0.95, Math.max(0.05, video.currentTime / dur)));
      }
      rafId = requestAnimationFrame(paint);
    };

    ctx.drawImage(video, 0, 0, width, height);
    drawFamoWatermark(ctx, width, height, handleText, logoImg);

    recorder.start(250);
    await video.play();
    rafId = requestAnimationFrame(paint);

    await new Promise((resolve) => {
      video.onended = () => resolve();
      setTimeout(resolve, Math.ceil((dur + 3) * 1000));
    });

    cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const outBlob = await donePromise;
    onProgress?.(1);
    const ext = recorderMime.includes('mp4') ? 'mp4' : 'webm';
    return { blob: outBlob, ext };
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* ignore */
    }
    try {
      URL.revokeObjectURL(srcObjUrl);
    } catch {
      /* ignore */
    }
    if (audioCtx) {
      try {
        await audioCtx.close();
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Downloads a Famo video to the user's device. For short clips (<= 90s), attempts
 * to bake the FAMO + `@creator` watermark directly into the exported file when the
 * browser supports MediaRecorder canvas capture, falling back cleanly to direct download
 * for long episodes or unsupported mobile browsers.
 */
export async function downloadVideoWithFamoWatermark({
  videoUrl,
  creatorHandle = '',
  postId = 'video',
  durationSeconds = 0,
  onProgress,
}) {
  if (!videoUrl) {
    throw new Error('video_url_required');
  }

  const dur = Number(durationSeconds || 0);
  const canTryBake = dur === 0 || dur <= WATERMARK_BAKE_MAX_SECONDS;
  if (canTryBake) {
    try {
      const baked = await bakeWatermarkedShortVideo({
        videoUrl,
        creatorHandle,
        onProgress,
      });
      if (baked?.blob && baked.blob.size > 0) {
        triggerBrowserDownload(baked.blob, `famo-${postId}-watermark.${baked.ext}`);
        return { watermarked: true, mode: 'baked' };
      }
    } catch {
      /* Fallback to direct download cleanly */
    }
  }

  onProgress?.(0.35);
  try {
    const res = await fetch(videoUrl, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      onProgress?.(1);
      triggerBrowserDownload(blob, `famo-${postId}.mp4`);
      return { watermarked: false, mode: 'direct' };
    }
  } catch {
    /* Fallback to link click */
  }
  onProgress?.(1);
  triggerBrowserDownload(videoUrl, `famo-${postId}.mp4`);
  return { watermarked: false, mode: 'direct_url' };
}
