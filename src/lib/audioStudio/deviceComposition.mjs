import { normalizeMix } from './contracts.mjs';
import { VIDEO_MAX_BYTES, videoSizeAllowed } from './videoLimits.mjs';

export const COMPOSITION_SECONDS = 60;

export function fitInside(width, height, targetWidth, targetHeight) {
  const scale = Math.min(targetWidth / width, targetHeight / height);
  return {
    x: (targetWidth - width * scale) / 2,
    y: (targetHeight - height * scale) / 2,
    width: width * scale,
    height: height * scale,
  };
}

export function fitCover(width, height, targetWidth, targetHeight) {
  const scale = Math.max(targetWidth / width, targetHeight / height);
  return {
    x: (targetWidth - width * scale) / 2,
    y: (targetHeight - height * scale) / 2,
    width: width * scale,
    height: height * scale,
  };
}

export function compositionMime(Recorder = globalThis.MediaRecorder) {
  return (
    ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) =>
      Recorder?.isTypeSupported(t)
    ) || null
  );
}

export function deviceCompositionSupported() {
  return Boolean(
    globalThis.AudioContext &&
      globalThis.MediaStream &&
      globalThis.HTMLCanvasElement?.prototype.captureStream &&
      compositionMime()
  );
}

export function validatePhotos(photos, seconds) {
  if (!Array.isArray(photos) || !photos.length || photos.length > 12) {
    throw Error('Choose 1–12 photos.');
  }
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 10 || photos.length * seconds > COMPOSITION_SECONDS) {
    throw Error('Use 1–10 seconds per photo, up to 60 seconds total.');
  }
  if (
    photos.some(
      (p) =>
        !(p instanceof Blob) ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(p.type) ||
        p.size > 10_000_000
    ) ||
    photos.reduce((n, p) => n + p.size, 0) > 50_000_000
  ) {
    throw Error('Use JPG, PNG or WebP: 10 MB per photo, 50 MB total.');
  }
}

export function photoTimeline(photos, segments, seconds = 3, offset = 0) {
  validatePhotos(photos, 1);
  let cursor = 0;
  const timeline = photos.map((_, i) => {
    const duration = segments?.[i]?.duration ?? seconds;
    const audioStart = segments?.[i]?.audioStart ?? offset + cursor;
    if (!Number.isFinite(duration) || duration < 1 || duration > 10 || !Number.isFinite(audioStart) || audioStart < 0) {
      throw Error('Each photo needs 1–10 seconds and a valid music start.');
    }
    const item = { start: cursor, duration, audioStart };
    cursor += duration;
    return item;
  });
  if (cursor > COMPOSITION_SECONDS + 0.05) throw Error('Keep the photo video within 60 seconds.');
  return timeline;
}

const abortError = () =>
  Error('Preparation stopped. Your original and draft are preserved. Retry when ready.');

function waitMedia(element, event, signal) {
  return new Promise((resolve, reject) => {
    const done = (error) => {
      clearTimeout(timer);
      element.removeEventListener(event, ok);
      element.removeEventListener('error', bad);
      signal?.removeEventListener('abort', cancel);
      error ? reject(error) : resolve();
    };
    const ok = () => done();
    const bad = () => done(Error('This file cannot be decoded on this device.'));
    const cancel = () => done(abortError());
    const timer = setTimeout(() => done(Error('Media loading timed out. Try another file.')), 15000);
    element.addEventListener(event, ok, { once: true });
    element.addEventListener('error', bad, { once: true });
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}

/**
 * Draws a single slideshow slide onto a 9:16 portrait canvas with ambient blurred backdrop
 * and smooth Ken Burns subtle motion. Exported so Live Preview and Final Recorder share 100% identical visuals.
 */
export function drawSlideshowSlideFrame(painter, image, canvasWidth, canvasHeight, slideProgress = 0, fitMode = 'contain_blur') {
  if (!painter || !image) return;
  const iw = image.naturalWidth || image.width || 1;
  const ih = image.naturalHeight || image.height || 1;

  painter.fillStyle = '#090d16';
  painter.fillRect(0, 0, canvasWidth, canvasHeight);

  if (fitMode === 'cover') {
    const zoom = 1 + Math.min(1, Math.max(0, slideProgress)) * 0.05;
    const cov = fitCover(iw, ih, canvasWidth * zoom, canvasHeight * zoom);
    const dx = (canvasWidth - cov.width) / 2;
    const dy = (canvasHeight - cov.height) / 2;
    painter.drawImage(image, dx, dy, cov.width, cov.height);
    return;
  }

  // Ambient blurred background fill + crisp foreground slide with subtle Ken Burns zoom
  painter.save();
  const bgRect = fitCover(iw, ih, canvasWidth * 1.12, canvasHeight * 1.12);
  painter.globalAlpha = 0.42;
  try {
    painter.filter = 'blur(22px) brightness(0.68)';
  } catch {
    /* Safari fallback */
  }
  painter.drawImage(
    image,
    (canvasWidth - bgRect.width) / 2,
    (canvasHeight - bgRect.height) / 2,
    bgRect.width,
    bgRect.height
  );
  painter.restore();

  const zoom = 1 + Math.min(1, Math.max(0, slideProgress)) * 0.04;
  const fg = fitInside(iw, ih, canvasWidth * zoom, canvasHeight * zoom);
  const fx = (canvasWidth - fg.width) / 2;
  const fy = (canvasHeight - fg.height) / 2;
  painter.drawImage(image, fx, fy, fg.width, fg.height);
}

// Real-time browser rendering. No server, uploads or hidden background continuation.
export async function composeOnDevice({
  videoFile,
  photos = [],
  photoSegments,
  secondsPerPhoto = 3,
  soundFile = null,
  mix = { original: 0, added: 0.8, offset: 0 },
  fitMode = 'contain_blur',
  onDrawOverlay = null,
  signal,
  onProgress = () => {},
  canvas = document.createElement('canvas'),
}) {
  if (!deviceCompositionSupported()) {
    throw Error('Video preparation is unavailable in this browser. Your draft is preserved.');
  }
  if (videoFile && !videoSizeAllowed(videoFile)) throw Error('Video must be 50 MB or smaller.');
  const timeline = videoFile ? null : photoTimeline(photos, photoSegments, secondsPerPhoto, mix?.offset || 0);
  if (soundFile && (!(soundFile instanceof Blob) || soundFile.size > 25 * 1024 * 1024)) {
    throw Error('Choose a sound up to 25 MiB.');
  }

  const context = new AudioContext();
  const urls = [];
  const nodes = [];
  const images = [];
  let video;
  let capture;
  let recorder;
  let source;
  let destination;
  let frame;
  let timer;
  let watchdog;
  let settle;
  let ended = false;

  const url = (file) => {
    const value = URL.createObjectURL(file);
    urls.push(value);
    return value;
  };
  const check = () => {
    if (signal?.aborted) throw abortError();
  };
  const halt = (error) => {
    if (ended) return;
    ended = true;
    settle?.(error);
  };
  const cancel = () => halt(abortError());

  try {
    check();
    await context.resume();
    if (context.state !== 'running') throw Error('Audio is blocked. Tap Prepare again.');

    let audio = null;
    if (soundFile instanceof Blob) {
      audio = await context.decodeAudioData(await soundFile.arrayBuffer());
      check();
      if (audio.duration > 600) throw Error('Choose a sound up to 10 minutes.');
    }

    const settings = audio
      ? normalizeMix({ ...mix, sound: true }, audio.duration)
      : { original: Number(mix?.original) || 0, added: 0, offset: 0 };

    let duration;
    let width;
    let height;
    if (videoFile) {
      video = document.createElement('video');
      video.playsInline = true;
      video.preload = 'auto';
      video.src = url(videoFile);
      await waitMedia(video, 'loadeddata', signal);
      check();
      duration = video.duration;
      width = video.videoWidth;
      height = video.videoHeight;
      if (!Number.isFinite(duration) || duration <= 0 || duration > COMPOSITION_SECONDS) {
        throw Error('This preview supports videos with a readable duration up to 60 seconds.');
      }
    } else {
      for (const file of photos) {
        const image = new Image();
        image.src = url(file);
        await waitMedia(image, 'load', signal);
        check();
        if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 40_000_000) {
          throw Error('Photo resolution is too large for this preview.');
        }
        images.push(image);
      }
      duration = timeline.reduce((sum, item) => sum + item.duration, 0);
      width = 720;
      height = 1280;
    }

    const scale = videoFile ? Math.min(1, 1280 / Math.max(width, height), 720 / Math.min(width, height)) : 1;
    canvas.width = Math.max(2, Math.round((width * scale) / 2) * 2);
    canvas.height = Math.max(2, Math.round((height * scale) / 2) * 2);
    const painter = canvas.getContext('2d', { alpha: false });
    if (!painter) throw Error('Video drawing is unavailable.');

    destination = context.createMediaStreamDestination();
    const silent = context.createGain();
    silent.gain.value = 0;
    silent.connect(context.destination);
    nodes.push(silent);

    let gain = null;
    if (audio) {
      gain = context.createGain();
      gain.gain.value = settings.added;
      gain.connect(destination);
      gain.connect(silent);
      nodes.push(gain);
      if (video) {
        source = context.createBufferSource();
        source.buffer = audio;
        source.loop = true;
        source.connect(gain);
        nodes.push(source);
      }
    }

    if (video) {
      const original = context.createMediaElementSource(video);
      const originalGain = context.createGain();
      originalGain.gain.value = settings.original;
      original.connect(originalGain);
      originalGain.connect(destination);
      originalGain.connect(silent);
      nodes.push(original, originalGain);
    }

    const draw = (time) => {
      if (video) {
        const rect = fitInside(width, height, canvas.width, canvas.height);
        painter.fillStyle = '#10151b';
        painter.fillRect(0, 0, canvas.width, canvas.height);
        painter.drawImage(video, rect.x, rect.y, rect.width, rect.height);
      } else {
        const idx = Math.max(0, timeline.findLastIndex((item) => time >= item.start));
        const seg = timeline[idx] || timeline[0];
        const slideProg = seg ? (time - seg.start) / Math.max(0.1, seg.duration) : 0;
        drawSlideshowSlideFrame(painter, images[idx], canvas.width, canvas.height, slideProg, fitMode);
      }
      if (typeof onDrawOverlay === 'function') {
        onDrawOverlay(painter, canvas.width, canvas.height, time);
      }
    };

    draw(0);
    capture = canvas.captureStream(30);
    const stream = new MediaStream([
      ...capture.getVideoTracks(),
      ...destination.stream.getAudioTracks(),
    ]);
    const mime = compositionMime();
    recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 3_000_000,
      audioBitsPerSecond: 128000,
    });
    const chunks = [];
    let bytes = 0;
    let startTime = 0;
    let lastTime = 0;
    let lastAdvance = performance.now();

    const result = await new Promise((resolve, reject) => {
      let failure = null;
      let stopping = false;
      settle = (error) => {
        failure = error || failure;
        if (stopping) return;
        stopping = true;
        clearTimeout(timer);
        clearTimeout(watchdog);
        cancelAnimationFrame(frame);
        video?.pause();
        try {
          source?.stop();
        } catch {
          /* ignore */
        }
        if (recorder.state !== 'inactive') recorder.stop();
        else reject(failure || Error('Recording did not start.'));
      };
      recorder.ondataavailable = (e) => {
        if (e.data.size) {
          bytes += e.data.size;
          chunks.push(e.data);
          if (bytes > VIDEO_MAX_BYTES) halt(Error('Prepared video exceeds 50 MB. Original preserved.'));
        }
      };
      recorder.onerror = () => halt(Error('Video preparation failed. Original preserved.'));
      recorder.onstop = () => {
        if (failure) return reject(failure);
        const output = new File(
          chunks,
          `famo-slideshow-${Date.now()}.${mime.includes('mp4') ? 'mp4' : 'webm'}`,
          { type: mime }
        );
        if (!videoSizeAllowed(output)) return reject(Error('Prepared video is empty or exceeds 50 MB.'));
        onProgress(1);
        return resolve(output);
      };
      const tick = () => {
        if (stopping) return;
        try {
          check();
          const elapsed = video ? video.currentTime : context.currentTime - startTime;
          if (elapsed > lastTime) {
            lastTime = elapsed;
            lastAdvance = performance.now();
          } else if (performance.now() - lastAdvance > 3500) {
            throw Error('Playback stalled. Retry preparation; source preserved.');
          }
          draw(elapsed);
          onProgress(Math.min(0.99, elapsed / duration));
          if (!video && elapsed >= duration) {
            halt();
            return;
          }
          frame = requestAnimationFrame(tick);
        } catch (error) {
          halt(error);
        }
      };
      const begin = async () => {
        try {
          check();
          await context.resume();
          if (context.state !== 'running') throw Error('Audio preview paused. Retry preparation.');
          if (video) {
            await Promise.race([
              video.play(),
              new Promise((_, rej) =>
                setTimeout(() => rej(Error('Video playback did not start. Retry.')), 10000)
              ),
            ]);
          }
          check();
          recorder.start(250);
          startTime = context.currentTime - (video?.currentTime || 0);
          if (audio && gain) {
            if (video && source) {
              source.start(context.currentTime, (settings.offset + video.currentTime) % Math.max(0.1, audio.duration));
            } else if (timeline) {
              const isContiguous = timeline.every(
                (item) => Math.abs(item.audioStart - ((settings.offset || 0) + item.start)) < 0.05
              );
              if (isContiguous) {
                const part = context.createBufferSource();
                part.buffer = audio;
                part.loop = true;
                part.connect(gain);
                const safeStart = (settings.offset || 0) % Math.max(0.1, audio.duration);
                part.start(startTime, safeStart, duration);
                nodes.push(part);
              } else {
                for (const item of timeline) {
                  const part = context.createBufferSource();
                  part.buffer = audio;
                  part.loop = true;
                  part.connect(gain);
                  const safeStart = item.audioStart % Math.max(0.1, audio.duration);
                  part.start(startTime + item.start, safeStart, item.duration);
                  nodes.push(part);
                }
              }
            }
          }
          lastAdvance = performance.now();
          tick();
          if (video) {
            video.onended = () => halt();
            video.onerror = () => halt(Error('Video playback failed during preparation.'));
          }
        } catch (error) {
          halt(error);
        }
      };
      signal?.addEventListener('abort', cancel, { once: true });
      watchdog = setTimeout(() => halt(Error('Preparation timed out. Original preserved.')), duration * 1000 + 20000);
      draw(0);
      void begin();
    });
    return result;
  } finally {
    signal?.removeEventListener('abort', cancel);
    clearTimeout(timer);
    clearTimeout(watchdog);
    cancelAnimationFrame(frame);
    video?.pause();
    if (recorder?.state === 'recording') recorder.stop();
    try {
      source?.stop();
    } catch {
      /* ignore */
    }
    for (const node of nodes) {
      try {
        if (node instanceof AudioBufferSourceNode) {
          try {
            node.stop();
          } catch {
            /* ignore */
          }
        }
        node.disconnect();
      } catch {
        /* ignore */
      }
    }
    capture?.getTracks().forEach((t) => t.stop());
    destination?.stream.getTracks().forEach((t) => t.stop());
    if (context.state !== 'closed') await context.close();
    for (const value of urls) URL.revokeObjectURL(value);
  }
}
