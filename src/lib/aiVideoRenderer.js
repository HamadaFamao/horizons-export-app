import i18n from '@/i18n';
import { supabase } from '@/lib/supabaseClient';
import { getFilterCss } from '@/lib/postFilters';
import {
  drawCanvasWithBackground,
  getVirtualBackgroundDef,
} from '@/components/studio/VirtualBackgroundPicker';
import { ensurePersonSegmenter } from '@/lib/virtualBackgroundSegmenter';
import {
  ensureFaceLandmarker,
  getStyleEffectCssFilter,
  hasActiveArEffects,
  renderArEffectsOnCanvas,
} from '@/lib/faceArEngine';
import {
  drawReplyCommentStickerOnCanvas,
  drawSourceVideoComposition,
} from '@/lib/videoComposition';
import { drawImageLayersOnCanvas } from '@/lib/studioLayersEngine';

export const AI_VIDEO_STYLES = [
  { id: 'cinematic', labelKey: 'studio_ai.ai.style_cinematic', icon: '🎬', accent: 'from-amber-500 to-rose-600' },
  { id: 'anime', labelKey: 'studio_ai.ai.style_anime', icon: '🌸', accent: 'from-pink-500 to-violet-600' },
  { id: 'neon-cyber', labelKey: 'studio_ai.ai.style_neon_cyber', icon: '⚡', accent: 'from-cyan-500 to-fuchsia-600' },
  { id: 'realistic', labelKey: 'studio_ai.ai.style_realistic', icon: '📷', accent: 'from-emerald-500 to-teal-700' },
  { id: 'storytelling', labelKey: 'studio_ai.ai.style_storytelling', icon: '📖', accent: 'from-indigo-500 to-purple-700' },
];

export const AI_ASPECT_RATIOS = [
  { id: '9:16', labelKey: 'studio_ai.ai.ratio_vertical', width: 720, height: 1280 },
  { id: '16:9', labelKey: 'studio_ai.ai.ratio_landscape', width: 1280, height: 720 },
  { id: '1:1', labelKey: 'studio_ai.ai.ratio_square', width: 720, height: 720 },
];

export const AI_VIDEO_DURATIONS = [6, 9, 12];

export function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function getDimensionsForRatio(aspectRatio) {
  const match = AI_ASPECT_RATIOS.find((r) => r.id === aspectRatio);
  return match ? { width: match.width, height: match.height } : { width: 720, height: 1280 };
}

function dataUrlToArrayBuffer(dataUrl) {
  const str = String(dataUrl || '');
  const commaIdx = str.indexOf(',');
  const base64 = commaIdx >= 0 ? str.slice(commaIdx + 1) : str;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function loadImageSafe(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    const timer = setTimeout(() => resolve(null), 15000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * Math.min(1, Math.max(0, t))) - 1) / 2;
}

function drawFallbackSceneArt(ctx, width, height, index, style, progress = 0) {
  const palettes = {
    cinematic: ['#090d16', '#1e293b', '#c2410c', '#fbbf24'],
    anime: ['#1e1b4b', '#6d28d9', '#db2777', '#f9a8d4'],
    'neon-cyber': ['#050816', '#3b0764', '#0891b2', '#22d3ee'],
    realistic: ['#042f2e', '#0f766e', '#0284c7', '#fde68a'],
    storytelling: ['#17153b', '#4338ca', '#9333ea', '#f5d0fe'],
  };
  const [c0, c1, c2, c3] = palettes[style] || palettes.cinematic;
  const eased = easeInOutSine(progress);

  const grad = ctx.createLinearGradient(0, 0, width * 0.35, height);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.54, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Parallax glowing celestial orb
  const orbX = width * (0.3 + index * 0.2 + (eased - 0.5) * 0.08);
  const orbY = height * (0.33 - (index % 2) * 0.05 + (0.5 - eased) * 0.04);
  const orbR = Math.min(width, height) * 0.2;

  const glow = ctx.createRadialGradient(orbX, orbY, orbR * 0.1, orbX, orbY, orbR * 2.4);
  glow.addColorStop(0, c3);
  glow.addColorStop(0.42, `${c2}88`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR * 0.55, 0, Math.PI * 2);
  ctx.fillStyle = c3;
  ctx.fill();
  ctx.restore();

  // Animated bokeh / starlight particles
  ctx.save();
  for (let p = 0; p < 22; p += 1) {
    const seed = (p * 73 + index * 31) % 100;
    const px = ((seed / 100) * width + eased * (p % 2 === 0 ? 28 : -24) + width) % width;
    const py = (((p * 41 + index * 19) % 62) / 100) * height;
    const pr = 1.5 + (p % 4) * 1.1;
    ctx.globalAlpha = 0.3 + ((p % 5) * 0.12);
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fillStyle = p % 3 === 0 ? c3 : '#ffffff';
    ctx.fill();
  }
  ctx.restore();

  // Layered parallax horizon silhouette
  const horizonY = height * 0.66;
  const shift1 = (eased - 0.5) * width * 0.05;
  ctx.save();
  ctx.fillStyle = c1;
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.moveTo(-40, height);
  ctx.lineTo(-40, horizonY);
  ctx.quadraticCurveTo(width * 0.28 + shift1, horizonY - 95, width * 0.54 + shift1, horizonY - 22);
  ctx.quadraticCurveTo(width * 0.82 + shift1, horizonY + 35, width + 40, horizonY - 58);
  ctx.lineTo(width + 40, height);
  ctx.closePath();
  ctx.fill();

  const shift2 = (0.5 - eased) * width * 0.08;
  ctx.fillStyle = c0;
  ctx.globalAlpha = 0.86;
  ctx.beginPath();
  ctx.moveTo(-40, height);
  ctx.lineTo(-40, horizonY + 55);
  ctx.quadraticCurveTo(width * 0.36 + shift2, horizonY - 12, width * 0.68 + shift2, horizonY + 42);
  ctx.quadraticCurveTo(width * 0.88 + shift2, horizonY + 68, width + 40, horizonY + 18);
  ctx.lineTo(width + 40, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSceneWithKenBurns(ctx, img, width, height, motion, progress, index, style) {
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    drawFallbackSceneArt(ctx, width, height, index, style, progress);
    return;
  }

  const eased = easeInOutSine(progress);
  let zoom = 1.06;
  let panX = 0;
  let panY = 0;

  switch (motion) {
    case 'zoom-out':
      zoom = 1.16 - 0.14 * eased;
      break;
    case 'pan-left':
      zoom = 1.14;
      panX = (0.5 - eased) * 0.08 * width;
      break;
    case 'pan-right':
      zoom = 1.14;
      panX = (eased - 0.5) * 0.08 * width;
      break;
    case 'zoom-in':
    default:
      zoom = 1.02 + 0.14 * eased;
      panY = (0.5 - eased) * 0.03 * height;
      break;
  }

  const baseScale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
  const scale = baseScale * zoom;
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = (width - drawW) / 2 + panX;
  const dy = (height - drawH) / 2 + panY;

  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function wrapCaptionLines(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, 3);
}

function drawCaptionOverlay(ctx, caption, width, height, localProgress, isRtl) {
  const clean = String(caption || '').trim();
  if (!clean) return;

  // Subtle bottom cinematic scrim
  const scrim = ctx.createLinearGradient(0, height * 0.62, 0, height);
  scrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
  scrim.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, height * 0.62, width, height * 0.38);

  const fadeIn = Math.min(1, localProgress / 0.14);
  const fadeOut = Math.min(1, (1 - localProgress) / 0.12);
  const alpha = Math.max(0, Math.min(1, fadeIn, fadeOut));
  const slideOffset = (1 - easeInOutSine(fadeIn)) * 16;

  const fontSize = Math.round(Math.min(width, height) * 0.042);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  const maxBoxW = width * 0.84;
  const lines = wrapCaptionLines(ctx, clean, maxBoxW - 36);
  if (!lines.length) {
    ctx.restore();
    return;
  }

  const lineHeight = Math.round(fontSize * 1.38);
  const boxPaddingY = 16;
  const boxPaddingX = 24;
  const widestLine = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const pillW = Math.min(maxBoxW, widestLine + boxPaddingX * 2);
  const pillH = lines.length * lineHeight + boxPaddingY * 2;
  const pillX = (width - pillW) / 2;
  const pillY = height - pillH - Math.round(height * 0.085) + slideOffset;

  // Rounded dark glass caption pill
  const r = 18;
  ctx.beginPath();
  ctx.moveTo(pillX + r, pillY);
  ctx.arcTo(pillX + pillW, pillY, pillX + pillW, pillY + pillH, r);
  ctx.arcTo(pillX + pillW, pillY + pillH, pillX, pillY + pillH, r);
  ctx.arcTo(pillX, pillY + pillH, pillX, pillY, r);
  ctx.arcTo(pillX, pillY, pillX + pillW, pillY, r);
  ctx.closePath();
  ctx.fillStyle = 'rgba(12, 16, 26, 0.74)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 6;
  lines.forEach((line, idx) => {
    const ly = pillY + boxPaddingY + lineHeight * (idx + 0.5);
    ctx.fillText(line, width / 2, ly);
  });

  ctx.restore();
}

function scheduleAmbientPad(audioCtx, destination, totalDurationSec, hasVoiceover) {
  const nodes = [];
  const master = audioCtx.createGain();
  const peakGain = hasVoiceover ? 0.035 : 0.095;
  master.gain.setValueAtTime(0.0001, audioCtx.currentTime);
  master.gain.linearRampToValueAtTime(peakGain, audioCtx.currentTime + 0.5);
  master.gain.setValueAtTime(peakGain, Math.max(audioCtx.currentTime + 0.6, audioCtx.currentTime + totalDurationSec - 0.6));
  master.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + totalDurationSec);

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(920, audioCtx.currentTime);
  filter.connect(master);
  master.connect(destination);
  nodes.push(filter, master);

  const chordFreqs = [220, 277.18, 329.63, 440];
  chordFreqs.forEach((freq, i) => {
    const osc = audioCtx.createOscillator();
    osc.type = i % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    const g = audioCtx.createGain();
    g.gain.value = 0.22;
    osc.connect(g);
    g.connect(filter);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + totalDurationSec + 0.1);
    nodes.push(osc, g);
  });

  return nodes;
}

/**
 * Generates an AI Video end-to-end by calling the `ai-video-studio` Edge Function
 * and synthesizing the multi-scene Ken Burns video + AI voiceover on HTML5 Canvas + WebAudio.
 */
export async function generateAiVideo({
  prompt,
  style = 'cinematic',
  aspectRatio = '9:16',
  durationSec = 9,
  language = 'en',
  includeVoiceover = true,
  adminContext = false,
  preferCoins = false,
  onStep,
  onProgress,
  signal,
}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error(i18n.t('studio_ai.ai.err_empty_prompt'));
  }

  const AudioCtx = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined' || !AudioCtx) {
    throw new Error(i18n.t('studio_ai.ai.err_browser_unsupported'));
  }

  if (signal?.aborted) throw new Error(i18n.t('studio_ai.ai.err_cancelled'));

  onStep?.('storyboard');
  onProgress?.(0.08);

  let stepAdvanceTimer = setTimeout(() => {
    onStep?.('scenes');
    onProgress?.(0.28);
  }, 2600);

  const buildBillingError = (code, requiredCoins = 300, walletCoins = 0) => {
    const msg =
      code === 'insufficient_coins'
        ? i18n.t('studio_ai.ai.err_insufficient_coins', {
            coins: requiredCoins,
            balance: walletCoins,
            defaultValue: `رصيدك غير كافٍ (${walletCoins} كوينز). يتطلب إنشاء الفيديو بالذكاء الاصطناعي ${requiredCoins} كوينز أو اشتراك VIP متاح.`,
          })
        : i18n.t('studio_ai.ai.err_auth_required', {
            defaultValue: 'يرجى تسجيل الدخول لاستخدام استوديو الذكاء الاصطناعي.',
          });
    const err = new Error(msg);
    err.code = code;
    err.requiredCoins = requiredCoins;
    err.walletCoins = walletCoins;
    return err;
  };

  const waitAbortable = (ms) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error(i18n.t('studio_ai.ai.err_cancelled')));
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new Error(i18n.t('studio_ai.ai.err_cancelled')));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });

  const buildStudioError = (code, detail = '') => {
    let msg;
    if (code === 'gemini_not_configured') {
      msg = i18n.t('studio_ai.ai.err_gemini_not_configured', {
        defaultValue:
          'مفتاح Google Gemini API (GEMINI_API_KEY) غير مفعّل بعد في إعدادات السيرفر. لم يتم خصم أي كوينز أو رصيد من باقتك.',
      });
    } else {
      msg = i18n.t('studio_ai.ai.err_gemini_failed_no_charge', {
        defaultValue:
          'تعذّر توليد المشاهد المصورة من Google Gemini حالياً. اطمئن: لم يتم خصم أي كوينز أو رصيد من اشتراكك.',
      });
    }
    const err = new Error(msg);
    err.code = code;
    err.detail = detail;
    return err;
  };

  let payload;
  try {
    const { data, error } = await supabase.functions.invoke('ai-video-studio', {
      body: {
        action: 'start',
        prompt: cleanPrompt,
        style,
        aspectRatio,
        durationSec: Number(durationSec) || 9,
        language: String(language || 'en').split('-')[0],
        includeVoiceover: Boolean(includeVoiceover),
        adminContext: Boolean(adminContext),
        preferCoins: Boolean(preferCoins),
      },
    });
    clearTimeout(stepAdvanceTimer);
    stepAdvanceTimer = null;

    if (data?.error === 'insufficient_coins' || data?.error === 'authentication_required') {
      throw buildBillingError(data.error, data.requiredCoins || 300, data.walletCoins ?? 0);
    }

    if (data?.error === 'gemini_not_configured') {
      throw buildStudioError('gemini_not_configured');
    }

    if (error || !data || data.ok === false) {
      throw buildStudioError(
        data?.error || 'gemini_generation_failed',
        data?.detail || error?.message || ''
      );
    }

    // Google Veo async full-motion video polling
    if (data.status === 'processing' && data.operationName) {
      onStep?.('scenes');
      onProgress?.(0.24);
      let completedData = null;
      const maxPolls = 36; // Up to ~3 minutes for HD Veo video generation

      for (let attemptIdx = 0; attemptIdx < maxPolls; attemptIdx += 1) {
        await waitAbortable(5000);
        onProgress?.(Math.min(0.86, 0.26 + ((attemptIdx + 1) / maxPolls) * 0.6));

        const { data: pollRes, error: pollErr } = await supabase.functions.invoke(
          'ai-video-studio',
          {
            body: {
              action: 'poll',
              operationName: data.operationName,
              prompt: cleanPrompt,
              style,
              adminContext: Boolean(adminContext),
              preferCoins: Boolean(preferCoins),
            },
          }
        );

        if (pollRes?.error === 'insufficient_coins' || pollRes?.error === 'authentication_required') {
          throw buildBillingError(
            pollRes.error,
            pollRes.requiredCoins || 300,
            pollRes.walletCoins ?? 0
          );
        }

        if (pollErr || !pollRes || pollRes.ok === false) {
          throw buildStudioError(
            pollRes?.error || 'gemini_generation_failed',
            pollRes?.detail || pollErr?.message || ''
          );
        }

        if (pollRes.status === 'completed') {
          completedData = {
            ...data,
            ...pollRes,
          };
          break;
        }
      }

      if (!completedData) {
        throw buildStudioError('gemini_generation_failed', 'Veo generation timed out');
      }
      payload = completedData;
    } else {
      payload = data;
    }
  } catch (err) {
    if (stepAdvanceTimer) clearTimeout(stepAdvanceTimer);
    throw err;
  }

  if (signal?.aborted) throw new Error(i18n.t('studio_ai.ai.err_cancelled'));

  // Direct MP4 fast-path returned by Google Veo
  if (payload.videoDataUrl || payload.videoUrl) {
    onStep?.('render');
    onProgress?.(0.9);
    const resp = await fetch(payload.videoDataUrl || payload.videoUrl);
    if (!resp.ok) {
      throw buildStudioError('gemini_generation_failed', `Video fetch HTTP ${resp.status}`);
    }
    const blob = await resp.blob();
    const mime = blob.type && blob.type.startsWith('video/') ? blob.type : 'video/mp4';
    const ext = mime.includes('webm') ? 'webm' : 'mp4';
    const file = new File([blob], `famo-gemini-veo-${Date.now()}.${ext}`, { type: mime });
    const tags = (payload.hashtags || [])
      .map((tag) => `#${String(tag).replace(/^#+/, '').trim()}`)
      .filter((tag) => tag.length > 1);
    const suggestedCaption = [payload.title, tags.join(' ')].filter(Boolean).join('\n');
    onProgress?.(1);
    return {
      file,
      title: payload.title || '',
      hashtags: payload.hashtags || [],
      suggestedCaption,
      durationSec: Number(durationSec) || 8,
      aspectRatio,
      engine: payload.engine || 'gemini_veo',
      billing: payload.billing || null,
    };
  }

  const rawScenes = Array.isArray(payload.scenes) ? payload.scenes.filter((s) => s?.imageDataUrl || s?.imageUrl) : [];
  if (rawScenes.length === 0) {
    throw buildStudioError('gemini_generation_failed', 'No AI scene images returned');
  }

  onStep?.('render');
  onProgress?.(0.52);

  // Preload all real AI scene images in parallel
  const loadedImages = await Promise.all(rawScenes.map((s) => loadImageSafe(s.imageDataUrl || s.imageUrl)));
  if (loadedImages.filter(Boolean).length === 0) {
    throw buildStudioError('gemini_generation_failed', 'Failed to decode AI scene images');
  }
  if (signal?.aborted) throw new Error(i18n.t('studio_ai.ai.err_cancelled'));

  const audioCtx = new AudioCtx();
  const destination = audioCtx.createMediaStreamDestination();
  const cleanupNodes = [];
  let voiceBuffer = null;

  try {
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    if (includeVoiceover && payload.voiceoverDataUrl) {
      try {
        const ab = dataUrlToArrayBuffer(payload.voiceoverDataUrl);
        voiceBuffer = await audioCtx.decodeAudioData(ab.slice(0));
      } catch {
        voiceBuffer = null;
      }
    }

    const rawTotalSec = rawScenes.reduce((acc, s) => acc + (Number(s.durationSec) || 3), 0);
    const targetDurationSec = Math.max(
      4,
      Math.min(24, voiceBuffer ? Math.max(rawTotalSec, voiceBuffer.duration + 0.35) : rawTotalSec || Number(durationSec) || 9)
    );

    const scaleFactor = targetDurationSec / Math.max(0.1, rawTotalSec);
    let cursor = 0;
    const timeline = rawScenes.map((scene, idx) => {
      const segDur = (Number(scene.durationSec) || 3) * scaleFactor;
      const entry = {
        index: idx,
        image: loadedImages[idx],
        caption: scene.caption || '',
        motion: scene.motion || (idx % 2 === 0 ? 'zoom-in' : 'pan-right'),
        start: cursor,
        duration: segDur,
        end: cursor + segDur,
      };
      cursor += segDur;
      return entry;
    });

    const { width, height } = getDimensionsForRatio(aspectRatio);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error(i18n.t('studio_ai.ai.err_browser_unsupported'));

    const isRtl = /^(ar|fa|ur|he)\b/i.test(language || i18n.language || '');
    const crossfadeSec = 0.45;

    const renderAt = (elapsedSec) => {
      const clamped = Math.max(0, Math.min(targetDurationSec, elapsedSec));
      let activeIdx = timeline.findIndex((seg) => clamped < seg.end);
      if (activeIdx < 0) activeIdx = timeline.length - 1;
      const seg = timeline[activeIdx];
      const localProgress = Math.min(1, Math.max(0, (clamped - seg.start) / Math.max(0.1, seg.duration)));

      ctx.globalAlpha = 1;
      drawSceneWithKenBurns(ctx, seg.image, width, height, seg.motion, localProgress, seg.index, style);

      // Smooth crossfade into next scene
      const timeRemaining = seg.end - clamped;
      if (activeIdx < timeline.length - 1 && timeRemaining < crossfadeSec) {
        const nextSeg = timeline[activeIdx + 1];
        const blendAlpha = 1 - Math.max(0, timeRemaining / crossfadeSec);
        ctx.save();
        ctx.globalAlpha = easeInOutSine(blendAlpha);
        drawSceneWithKenBurns(ctx, nextSeg.image, width, height, nextSeg.motion, 0, nextSeg.index, style);
        ctx.restore();
      }

      drawCaptionOverlay(ctx, seg.caption, width, height, localProgress, isRtl);
    };

    renderAt(0);

    const canvasStream = canvas.captureStream(30);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...destination.stream.getAudioTracks(),
    ]);

    const mime = pickRecorderMime();
    const recorder = new MediaRecorder(combinedStream, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 3_200_000,
      audioBitsPerSecond: 128_000,
    });

    const padNodes = scheduleAmbientPad(audioCtx, destination, targetDurationSec, Boolean(voiceBuffer));
    cleanupNodes.push(...padNodes);

    let voiceSource = null;
    if (voiceBuffer) {
      voiceSource = audioCtx.createBufferSource();
      voiceSource.buffer = voiceBuffer;
      const voiceGain = audioCtx.createGain();
      voiceGain.gain.value = 0.95;
      voiceSource.connect(voiceGain);
      voiceGain.connect(destination);
      cleanupNodes.push(voiceSource, voiceGain);
    }

    const recordedFile = await new Promise((resolve, reject) => {
      const chunks = [];
      let settled = false;
      let intervalId = null;
      let rafId = null;

      const finish = (err, out) => {
        if (settled) return;
        settled = true;
        if (intervalId) clearInterval(intervalId);
        if (rafId) cancelAnimationFrame(rafId);
        signal?.removeEventListener('abort', onAbort);
        if (err) reject(err);
        else resolve(out);
      };

      const onAbort = () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          /* ignore */
        }
        finish(new Error(i18n.t('studio_ai.ai.err_cancelled')));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => finish(new Error(i18n.t('studio_ai.ai.err_generation_failed')));
      recorder.onstop = () => {
        if (settled) return;
        const effectiveMime = recorder.mimeType || mime || 'video/webm';
        const ext = effectiveMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunks, { type: effectiveMime });
        if (!blob.size) {
          finish(new Error(i18n.t('studio_ai.ai.err_generation_failed')));
          return;
        }
        finish(null, new File([blob], `ai-video-${Date.now()}.${ext}`, { type: effectiveMime }));
      };

      const startWall = performance.now();
      recorder.start(200);
      if (voiceSource) {
        try {
          voiceSource.start(audioCtx.currentTime + 0.08);
        } catch {
          /* ignore */
        }
      }

      const stepFrame = () => {
        if (settled) return;
        const elapsed = (performance.now() - startWall) / 1000;
        renderAt(elapsed);
        onProgress?.(Math.min(0.99, 0.55 + (elapsed / targetDurationSec) * 0.44));
        if (elapsed >= targetDurationSec) {
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch (stopErr) {
            finish(stopErr);
          }
          return;
        }
        rafId = requestAnimationFrame(stepFrame);
      };

      // Hybrid interval + rAF keeps canvas frames flowing at 30fps even when tab focus shifts
      intervalId = setInterval(() => {
        if (settled) return;
        const elapsed = (performance.now() - startWall) / 1000;
        renderAt(elapsed);
        if (elapsed >= targetDurationSec && recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            /* ignore */
          }
        }
      }, 33);

      rafId = requestAnimationFrame(stepFrame);
    });

    canvasStream.getTracks().forEach((t) => t.stop());

    const cleanTags = (Array.isArray(payload.hashtags) ? payload.hashtags : [])
      .map((tag) => `#${String(tag).replace(/^#+/, '').trim()}`)
      .filter((tag) => tag.length > 1);
    const suggestedCaption = [payload.title, cleanTags.join(' ')].filter(Boolean).join('\n');

    onProgress?.(1);
    return {
      file: recordedFile,
      title: payload.title || '',
      hashtags: Array.isArray(payload.hashtags) ? payload.hashtags : [],
      suggestedCaption,
      durationSec: Math.round(targetDurationSec),
      aspectRatio,
      billing: payload.billing || null,
    };
  } finally {
    cleanupNodes.forEach((n) => {
      try {
        if (typeof n.stop === 'function') n.stop();
      } catch {
        /* ignore */
      }
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    });
    destination.stream.getTracks().forEach((t) => t.stop());
    if (audioCtx.state !== 'closed') {
      await audioCtx.close().catch(() => {});
    }
  }
}

/**
 * Renders an uploaded photo or video clip onto an HTML5 canvas with a Virtual Background,
 * optional color filter, AR makeup/accessories/style effects, and optional Video Comment / Comment Reply composition.
 */
export async function bakeMediaWithStudioBackground({
  file,
  kind = 'video',
  bgPreset = 'none',
  customBgUrl = '',
  filterPreset = 'none',
  arEffects = null,
  sourcePost = null,
  compositionConfig = null,
  customVideoOverlay = null,
  imageLayers = [],
  replyCommentSticker = null,
  playbackSpeed = 1,
  trimStart = 0,
  trimEnd = null,
  aspectRatio = '9:16',
  onProgress,
  signal,
}) {
  const { width, height } = getDimensionsForRatio(aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error(i18n.t('studio_ai.ai.err_browser_unsupported'));

  if (bgPreset && bgPreset !== 'none') {
    await ensurePersonSegmenter();
  }
  if (hasActiveArEffects(arEffects)) {
    await ensureFaceLandmarker().catch(() => null);
  }

  const bgDef = getVirtualBackgroundDef(bgPreset);
  const customImg =
    bgPreset === 'custom' && customBgUrl
      ? await loadImageSafe(customBgUrl)
      : bgDef?.sceneUrl
        ? await loadImageSafe(bgDef.sceneUrl)
        : null;

  const baseFilterCss = getFilterCss(filterPreset);
  const styleFilterCss = getStyleEffectCssFilter(arEffects?.styleEffect);
  const filterCss = [
    baseFilterCss && baseFilterCss !== 'none' ? baseFilterCss : '',
    styleFilterCss || '',
  ]
    .filter(Boolean)
    .join(' ') || 'none';

  const sourceThumbImg = sourcePost?.thumbnail_url ? await loadImageSafe(sourcePost.thumbnail_url) : null;
  const replyAvatarImg = replyCommentSticker?.authorAvatar
    ? await loadImageSafe(replyCommentSticker.authorAvatar)
    : null;

  const loadedImgMap = new Map();
  if (Array.isArray(imageLayers) && imageLayers.length > 0) {
    await Promise.all(
      imageLayers
        .filter((l) => l && l.url && l.visible !== false)
        .map(async (layer) => {
          const loaded = await loadImageSafe(layer.url);
          if (loaded) {
            if (layer.id) loadedImgMap.set(layer.id, loaded);
            loadedImgMap.set(layer.url, loaded);
          }
        })
    );
  }

  const hasCustomVid = Boolean(customVideoOverlay?.url && customVideoOverlay.visible !== false);
  const activeOverlayUrl = hasCustomVid ? customVideoOverlay.url : sourcePost?.media_url || '';
  const activeComp = hasCustomVid ? customVideoOverlay : compositionConfig;
  const activeAuthorName = hasCustomVid
    ? ''
    : sourcePost?.author?.name || sourcePost?.author_name || '';

  if (kind === 'photo' || file.type.startsWith('image/')) {
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await loadImageSafe(objUrl);
      if (!img) throw new Error(i18n.t('studio_ai.service.err_unsupported_audio'));
      drawCanvasWithBackground(ctx, img, width, height, bgPreset, customImg, filterCss, { timeSec: 0 });
      if (hasActiveArEffects(arEffects)) {
        renderArEffectsOnCanvas(ctx, width, height, arEffects, { timeSec: 0 });
      }
      if (sourcePost && compositionConfig) {
        drawSourceVideoComposition(ctx, null, sourceThumbImg, width, height, compositionConfig, {
          authorName: activeAuthorName,
        });
      }
      if (loadedImgMap.size > 0) {
        drawImageLayersOnCanvas(ctx, imageLayers, loadedImgMap, width, height);
      }
      if (replyCommentSticker) {
        drawReplyCommentStickerOnCanvas(ctx, replyCommentSticker, replyAvatarImg, width, height);
      }
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
      onProgress?.(1);
      return new File([blob], `famo-studio-${Date.now()}.jpg`, { type: 'image/jpeg' });
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const videoUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;

  let sourceVideoEl = null;
  if (activeOverlayUrl && (hasCustomVid || Boolean(sourcePost))) {
    sourceVideoEl = document.createElement('video');
    if (/^https?:/i.test(activeOverlayUrl)) {
      sourceVideoEl.crossOrigin = 'anonymous';
    }
    sourceVideoEl.playsInline = true;
    sourceVideoEl.preload = 'auto';
    sourceVideoEl.loop = hasCustomVid ? customVideoOverlay.loop !== false : true;
    sourceVideoEl.muted = Boolean(activeComp?.sourceMuted);
    sourceVideoEl.src = activeOverlayUrl;
  }

  let audioCtx = null;
  let canvasStream = null;
  let dest = null;

  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 15000);
      video.onloadeddata = () => {
        clearTimeout(t);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(t);
        reject(new Error('decode_error'));
      };
    });

    if (sourceVideoEl) {
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 3500);
        sourceVideoEl.onloadeddata = () => {
          clearTimeout(t);
          resolve();
        };
        sourceVideoEl.onerror = () => {
          clearTimeout(t);
          resolve();
        };
      });
    }

    const safeSpeed = Math.max(0.5, Math.min(2, Number(playbackSpeed) || 1));
    const rawDuration = Math.max(0.5, Number(video.duration) || 10);
    const startSec = Math.max(0, Math.min(rawDuration - 0.25, Number(trimStart) || 0));
    const rawEnd =
      trimEnd != null && Number(trimEnd) > startSec + 0.2 ? Number(trimEnd) : rawDuration;
    const endSec = Math.min(startSec + 180, Math.max(startSec + 0.3, Math.min(rawDuration, rawEnd)));
    const spanSec = Math.max(0.3, endSec - startSec);

    if (startSec > 0.02) {
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 1500);
        const onSeeked = () => {
          clearTimeout(t);
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        try {
          video.currentTime = startSec;
        } catch {
          clearTimeout(t);
          video.removeEventListener('seeked', onSeeked);
          resolve();
        }
      });
    }

    video.playbackRate = safeSpeed;

    const paintFrame = (tSec) => {
      drawCanvasWithBackground(ctx, video, width, height, bgPreset, customImg, filterCss, { timeSec: tSec });
      if (hasActiveArEffects(arEffects)) {
        renderArEffectsOnCanvas(ctx, width, height, arEffects, { timeSec: tSec });
      }
      if ((hasCustomVid || sourcePost) && activeComp) {
        drawSourceVideoComposition(
          ctx,
          sourceVideoEl,
          hasCustomVid ? null : sourceThumbImg,
          width,
          height,
          activeComp,
          { authorName: activeAuthorName }
        );
      }
      if (loadedImgMap.size > 0) {
        drawImageLayersOnCanvas(ctx, imageLayers, loadedImgMap, width, height);
      }
      if (replyCommentSticker) {
        drawReplyCommentStickerOnCanvas(ctx, replyCommentSticker, replyAvatarImg, width, height);
      }
    };

    paintFrame(startSec);

    canvasStream = canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      dest = audioCtx.createMediaStreamDestination();
      const srcNode = audioCtx.createMediaElementSource(video);
      srcNode.connect(dest);
      if (sourceVideoEl && !activeComp?.sourceMuted) {
        try {
          const importedAudio = audioCtx.createMediaElementSource(sourceVideoEl);
          const importedGain = audioCtx.createGain();
          importedGain.gain.value = 0.65;
          importedAudio.connect(importedGain);
          importedGain.connect(dest);
        } catch {
          /* CORS fallback keeps main clip audio */
        }
      }
      tracks.push(...dest.stream.getAudioTracks());
    }

    const mime = pickRecorderMime();
    const recorder = new MediaRecorder(new MediaStream(tracks), {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 3_200_000,
    });

    return await new Promise((resolve, reject) => {
      const chunks = [];
      let done = false;
      let raf = null;

      const finish = (err, out) => {
        if (done) return;
        done = true;
        if (raf) cancelAnimationFrame(raf);
        video.pause();
        sourceVideoEl?.pause?.();
        signal?.removeEventListener('abort', onCancel);
        if (err) reject(err);
        else resolve(out);
      };

      const onCancel = () => {
        if (recorder.state !== 'inactive') recorder.stop();
        finish(new Error(i18n.t('studio_ai.ai.err_cancelled')));
      };
      signal?.addEventListener('abort', onCancel, { once: true });

      recorder.ondataavailable = (e) => {
        if (e.data?.size) chunks.push(e.data);
      };
      recorder.onerror = () => finish(new Error(i18n.t('studio_ai.ai.err_generation_failed')));
      recorder.onstop = () => {
        if (done) return;
        const outMime = recorder.mimeType || mime || 'video/webm';
        const ext = outMime.includes('mp4') ? 'mp4' : 'webm';
        finish(null, new File(chunks, `famo-studio-${Date.now()}.${ext}`, { type: outMime }));
      };

      video.onended = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };

      recorder.start(250);
      if (sourceVideoEl) {
        try {
          sourceVideoEl.currentTime = Math.max(0, Number(customVideoOverlay?.startOffset) || 0);
        } catch {
          /* ignore seek error */
        }
        sourceVideoEl.play().catch(() => {});
      }
      video.playbackRate = safeSpeed;
      video.play().catch((err) => finish(err));

      const loop = () => {
        if (done) return;
        paintFrame(video.currentTime);
        const rel = Math.max(0, video.currentTime - startSec);
        onProgress?.(Math.min(0.99, rel / spanSec));
        if (video.currentTime >= endSec - 0.03 && recorder.state !== 'inactive') {
          recorder.stop();
          return;
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });
  } finally {
    URL.revokeObjectURL(videoUrl);
    if (sourceVideoEl) {
      sourceVideoEl.pause();
      sourceVideoEl.removeAttribute('src');
      sourceVideoEl.load();
    }
    canvasStream?.getTracks().forEach((t) => t.stop());
    dest?.stream.getTracks().forEach((t) => t.stop());
    if (audioCtx && audioCtx.state !== 'closed') {
      await audioCtx.close().catch(() => {});
    }
  }
}
