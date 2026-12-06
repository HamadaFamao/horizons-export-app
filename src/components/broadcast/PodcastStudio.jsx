import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveStageLayout } from '@/lib/broadcastStageLayout';
import { studioPlacements, studioPresentation, studioPresets } from '@/lib/liveStudioPresentation';
import { MEETING_WASM_BASE_URL, MEETING_SELFIE_SEGMENTER_URL } from '@/lib/mediaStorageAssets';
import { compositeChromaKeyPerson } from '@/lib/virtualBackgroundSegmenter';

const PODCAST_STAGE_STORAGE_KEY = 'famo_podcast_stage_cfg';

const STAGE_GRADES = {
  warm: {
    id: 'warm',
    labelAr: 'دافئ',
    labelEn: 'Warm',
    filter: 'contrast(1.06) saturate(1.12) sepia(0.08) brightness(1.02)',
    wash: 'rgba(245, 158, 11, 0.06)',
  },
  midnight: {
    id: 'midnight',
    labelAr: 'ليلي',
    labelEn: 'Midnight',
    filter: 'contrast(1.1) saturate(0.94) brightness(0.98)',
    wash: 'rgba(99, 102, 241, 0.09)',
  },
  broadcast: {
    id: 'broadcast',
    labelAr: 'إذاعي',
    labelEn: 'Studio',
    filter: 'contrast(1.08) saturate(1.06) brightness(1.04)',
    wash: 'rgba(14, 165, 233, 0.05)',
  },
  natural: {
    id: 'natural',
    labelAr: 'طبيعي',
    labelEn: 'Natural',
    filter: 'none',
    wash: null,
  },
};

const STAGE_MODES = [
  { id: 'cinema', labelAr: 'استوديو موحّد', labelEn: 'Unified Stage' },
  { id: 'chroma', labelAr: 'شاشة خضراء', labelEn: 'Green Screen' },
  { id: 'ai', labelAr: 'عزل ذكي', labelEn: 'Smart Cutout' },
];

function readStageConfig() {
  try {
    const raw = localStorage.getItem(PODCAST_STAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        stageMode: ['cinema', 'chroma', 'ai'].includes(parsed?.stageMode) ? parsed.stageMode : 'cinema',
        grade: STAGE_GRADES[parsed?.grade] ? parsed.grade : 'warm',
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return { stageMode: 'cinema', grade: 'warm' };
}

function drawRoundedClip(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverVideo(ctx, video, x, y, w, h, filterCss) {
  const vw = video.videoWidth || w;
  const vh = video.videoHeight || h;
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.save();
  ctx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';
  ctx.drawImage(video, dx, dy, dw, dh);
  ctx.restore();
}

// Receiver-local composition of authorized tracks only. Never captures, publishes,
// changes grants, calls the backend, or attaches remote audio a second time.
export default function PodcastStudio({ state, media, onSelect, onFallback }) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const canvas = useRef(null);
  const latest = useRef(null);
  const [noticeKey, setNoticeKey] = useState('preparing');
  const [stageCfg, setStageCfg] = useState(() => readStageConfig());

  const updateStageCfg = (patch) => {
    setStageCfg((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PODCAST_STAGE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage write error
      }
      return next;
    });
  };

  const people = resolveStageLayout(state).all;
  const presentation = studioPresentation(state.broadcast.stage_presentation);
  latest.current = { people, media, presentation, broadcast: state.broadcast, stageCfg };

  useEffect(() => {
    let stopped = false;
    let frame = 0;
    let segmenter = null;
    let segmenterRequested = false;
    let cursor = 0;
    let lastFrame = 0;
    let slow = 0;
    const attached = new Map();
    const assets = new Map();
    const assetTimers = new Set();
    const output = canvas.current;
    const ctx = output?.getContext('2d');
    if (!ctx) return undefined;

    const fail = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(frame);
      setNoticeKey('fallback');
      onFallback();
    };
    const deadline = setTimeout(fail, 12000);
    const detach = (e) => {
      e.track.detach(e.video);
      e.video.remove();
    };

    const image = (path) => {
      if (!path) return null;
      if (!assets.has(path)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const timer = setTimeout(fail, 12000);
        assetTimers.add(timer);
        const done = () => {
          clearTimeout(timer);
          assetTimers.delete(timer);
        };
        img.onload = done;
        img.onerror = () => {
          done();
          if (path.startsWith('/live-studios/')) fail();
        };
        img.src = path;
        assets.set(path, img);
      }
      return assets.get(path);
    };

    const ensureAiSegmenter = () => {
      if (segmenter || segmenterRequested || stopped) return;
      segmenterRequested = true;
      void (async () => {
        try {
          const vision = await import('@mediapipe/tasks-vision');
          if (stopped) return;
          const files = await vision.FilesetResolver.forVisionTasks(MEETING_WASM_BASE_URL);
          if (stopped) return;
          let model = null;
          try {
            model = await vision.ImageSegmenter.createFromOptions(files, {
              baseOptions: { modelAssetPath: MEETING_SELFIE_SEGMENTER_URL, delegate: 'GPU' },
              runningMode: 'VIDEO',
              outputCategoryMask: true,
              outputConfidenceMasks: true,
            });
          } catch {
            model = await vision.ImageSegmenter.createFromOptions(files, {
              baseOptions: { modelAssetPath: MEETING_SELFIE_SEGMENTER_URL, delegate: 'CPU' },
              runningMode: 'VIDEO',
              outputCategoryMask: true,
              outputConfidenceMasks: false,
            });
          }
          if (stopped) {
            model.close();
            return;
          }
          segmenter = model;
        } catch {
          // Keep cinema frame fallback silently if AI model fails
        }
      })();
    };

    const draw = (now) => {
      if (stopped) return;
      try {
        frame = requestAnimationFrame(draw);
        const s = latest.current;
        const targetMs = s.stageCfg.stageMode === 'cinema' ? 1000 / 24 : 1000 / 18;
        if (document.hidden || now - lastFrame < targetMs) return;
        lastFrame = now;

        const start = performance.now();
        const places = studioPlacements(
          s.people,
          s.presentation.shot,
          s.presentation.focusUserId || s.broadcast.main_stage_user_id
        );
        const preset = studioPresets.find((p) => p.id === s.presentation.preset) || studioPresets[0];
        const bg = image(preset.image);
        if (!bg?.complete || !bg.naturalWidth) {
          if (bg?.complete) fail();
          return;
        }
        clearTimeout(deadline);

        const grade = STAGE_GRADES[s.stageCfg.grade] || STAGE_GRADES.warm;
        const mode = s.stageCfg.stageMode;
        if (mode === 'ai') ensureAiSegmenter();

        ctx.save();
        ctx.filter = 'none';
        ctx.drawImage(bg, 0, 0, 960, 540);
        if (grade.wash) {
          ctx.fillStyle = grade.wash;
          ctx.fillRect(0, 0, 960, 540);
        }
        ctx.restore();

        const ids = new Set(places.map((p) => p.identity));
        for (const [id, e] of attached) {
          if (!ids.has(id)) {
            detach(e);
            attached.delete(id);
          }
        }

        for (const p of places) {
          const trk = s.media.tracks.find((item) => item.identity === p.identity);
          const paused = p.host && (s.broadcast.host_away || s.broadcast.state === 'reconnecting');
          let e = attached.get(p.identity);
          const usable = trk?.camera && trk.track && !paused;
          if (e && (!usable || e.track !== trk.track)) {
            detach(e);
            attached.delete(p.identity);
            e = null;
          }
          if (usable && !e) {
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            video.autoplay = true;
            video.className = 'live-podcast-source';
            video.setAttribute('aria-hidden', 'true');
            video.tabIndex = -1;
            output.parentElement.insertBefore(video, output);
            trk.track.attach(video);
            void video.play().catch(() => {});
            const input = document.createElement('canvas');
            input.width = 256;
            input.height = 256;
            const cut = document.createElement('canvas');
            cut.width = 256;
            cut.height = 256;
            e = {
              input,
              inputContext: input.getContext('2d'),
              video,
              track: trk.track,
              cut,
              context: cut.getContext('2d', { willReadFrequently: true }),
              mask: null,
              last: 0,
            };
            attached.set(p.identity, e);
          }
          p.entry = e;
          if (e) {
            Object.assign(e.video.style, {
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              width: `${p.width * 100}%`,
              height: `${p.height * 100}%`,
            });
          }
          if (mode === 'ai' && segmenter && e && e.video.readyState >= 2 && !e.video.paused) {
            e.inputContext.clearRect(0, 0, 256, 256);
            const scale = Math.min(256 / e.video.videoWidth, 256 / e.video.videoHeight);
            const iw = e.video.videoWidth * scale;
            const ih = e.video.videoHeight * scale;
            e.source = { x: (256 - iw) / 2, y: (256 - ih) / 2, w: iw, h: ih };
            e.inputContext.drawImage(e.video, e.source.x, e.source.y, iw, ih);
          }
        }

        if (mode === 'ai' && segmenter) {
          const eligible = places.filter((p) => p.entry && p.entry.video.readyState >= 2 && !p.entry.video.paused);
          if (eligible.length) {
            const p = eligible[cursor++ % eligible.length];
            const e = p.entry;
            if (now - e.last > 140) {
              segmenter.segmentForVideo(e.input, performance.now(), (result) => {
                const conf = result?.confidenceMasks?.[0];
                const mask = result?.categoryMask;
                if (conf && typeof conf.hasFloat32Array === 'function' && conf.hasFloat32Array()) {
                  e.mask = { floats: new Float32Array(conf.getAsFloat32Array()), w: conf.width, h: conf.height };
                } else if (mask) {
                  e.mask = { data: new Uint8Array(mask.getAsUint8Array()), w: mask.width, h: mask.height };
                }
                result?.close?.();
              });
              e.last = now;
            }
          }
        }

        for (const p of places) {
          const e = p.entry;
          const x = p.x * 960;
          const y = p.y * 540;
          const w = p.width * 960;
          const h = p.height * 540;
          const trk = s.media.tracks.find((item) => item.identity === p.identity);
          const micLive = Boolean(trk?.mic) && !p.mic_blocked;

          if (mode === 'chroma' && e?.video?.readyState >= 2 && !e.video.paused) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, w, h);
            ctx.clip();
            ctx.translate(x, y);
            compositeChromaKeyPerson(ctx, e.video, e.video.videoWidth || w, e.video.videoHeight || h, w, h, {
              filterCss: grade.filter,
              keyColor: 'green',
            });
            ctx.restore();
          } else if (mode === 'ai' && e?.mask && e.video.readyState >= 2 && !e.video.paused) {
            e.context.clearRect(0, 0, 256, 256);
            e.context.filter = grade.filter;
            e.context.drawImage(e.input, 0, 0);
            e.context.filter = 'none';
            const pixels = e.context.getImageData(0, 0, 256, 256);
            let left = 256;
            let top = 256;
            let right = 0;
            let bottom = 0;
            for (let yy = 0; yy < 256; yy++) {
              for (let xx = 0; xx < 256; xx++) {
                const insideSource =
                  xx >= e.source.x &&
                  xx < e.source.x + e.source.w &&
                  yy >= e.source.y &&
                  yy < e.source.y + e.source.h;
                let alpha = 0;
                if (insideSource) {
                  const mx = Math.floor((xx * e.mask.w) / 256);
                  const my = Math.floor((yy * e.mask.h) / 256);
                  const mIdx = my * e.mask.w + mx;
                  if (e.mask.floats) {
                    const c = e.mask.floats[mIdx];
                    alpha = c >= 0.48 ? 255 : c > 0.2 ? Math.round(((c - 0.2) / 0.28) * 255) : 0;
                  } else if (e.mask.data) {
                    alpha = e.mask.data[mIdx] === 0 ? 255 : 0;
                  }
                }
                pixels.data[(yy * 256 + xx) * 4 + 3] = alpha;
                if (alpha > 40) {
                  left = Math.min(left, xx);
                  top = Math.min(top, yy);
                  right = Math.max(right, xx + 1);
                  bottom = Math.max(bottom, yy + 1);
                }
              }
            }
            e.context.putImageData(pixels, 0, 0);
            if (right > left && bottom > top) {
              const factor = Math.min(w / (right - left), h / (bottom - top));
              const dw = (right - left) * factor;
              const dh = (bottom - top) * factor;
              ctx.save();
              ctx.filter = 'blur(0.6px)';
              ctx.drawImage(e.cut, left, top, right - left, bottom - top, x + (w - dw) / 2, y + h - dh, dw, dh);
              ctx.restore();
            }
          } else if (e?.video?.readyState >= 2 && !e.video.paused) {
            // Unified Studio Cinema Frame (cohesive lighting + shared color grade, zero face artifacts)
            const fx = x + 10;
            const fy = y + 14;
            const fw = Math.max(60, w - 20);
            const fh = Math.max(60, h - 22);
            ctx.save();
            ctx.shadowColor = micLive ? 'rgba(251, 191, 36, 0.45)' : 'rgba(2, 6, 23, 0.55)';
            ctx.shadowBlur = micLive ? 22 : 16;
            drawRoundedClip(ctx, fx, fy, fw, fh, 20);
            ctx.fillStyle = '#0f172a';
            ctx.fill();
            ctx.restore();

            ctx.save();
            drawRoundedClip(ctx, fx, fy, fw, fh, 20);
            ctx.clip();
            drawCoverVideo(ctx, e.video, fx, fy, fw, fh, grade.filter);
            const vig = ctx.createRadialGradient(fx + fw / 2, fy + fh * 0.45, fw * 0.22, fx + fw / 2, fy + fh / 2, fw * 0.72);
            vig.addColorStop(0, 'rgba(0,0,0,0)');
            vig.addColorStop(1, 'rgba(2, 6, 23, 0.34)');
            ctx.fillStyle = vig;
            ctx.fillRect(fx, fy, fw, fh);
            ctx.restore();

            ctx.save();
            drawRoundedClip(ctx, fx, fy, fw, fh, 20);
            ctx.lineWidth = micLive ? 2.6 : 1.4;
            ctx.strokeStyle = micLive ? 'rgba(251, 191, 36, 0.88)' : 'rgba(255, 255, 255, 0.22)';
            ctx.stroke();
            ctx.restore();
          } else {
            const avatar = image(p.avatar_url || (p.host ? s.broadcast.cover_url : null) || '/default-avatar.svg');
            ctx.save();
            ctx.beginPath();
            ctx.arc(x + w / 2, y + h * 0.45, Math.min(w * 0.3, 48), 0, Math.PI * 2);
            ctx.clip();
            if (avatar?.complete && avatar.naturalWidth) {
              ctx.drawImage(avatar, x + w / 2 - 48, y + h * 0.45 - 48, 96, 96);
            } else {
              ctx.fillStyle = '#465368';
              ctx.fillRect(x, y, w, h);
            }
            ctx.restore();
          }
        }

        // Shared desk surface + TV lower-third banner
        ctx.drawImage(bg, 0, bg.naturalHeight * 0.79, bg.naturalWidth, bg.naturalHeight * 0.21, 0, 540 * 0.79, 960, 540 * 0.21);

        const titleText = String(s.broadcast?.title || '').trim();
        if (titleText) {
          ctx.save();
          drawRoundedClip(ctx, 24, 482, 912, 42, 12);
          ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.font = 'bold 13px system-ui, sans-serif';
          ctx.fillText('PODCAST STUDIO', 42, 508);
          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 14px system-ui, sans-serif';
          ctx.fillText(titleText.slice(0, 64), 178, 508);
          ctx.restore();
        }

        output.dataset.frameMs = (performance.now() - start).toFixed(1);
        output.dataset.participants = String(places.length);
        if (performance.now() - start > 70) slow++;
        else slow = Math.max(0, slow - 1);
        if (slow >= 5) {
          fail();
          return;
        }
        setNoticeKey('');
      } catch {
        fail();
      }
    };

    frame = requestAnimationFrame(draw);
    return () => {
      stopped = true;
      clearTimeout(deadline);
      cancelAnimationFrame(frame);
      segmenter?.close();
      for (const e of attached.values()) detach(e);
      attached.clear();
      for (const timer of assetTimers) clearTimeout(timer);
      assetTimers.clear();
      for (const img of assets.values()) {
        img.onload = null;
        img.onerror = null;
      }
      assets.clear();
    };
  }, [onFallback]);

  return (
    <section className="live-podcast-stage" aria-label={t('s3.podcastStudio.aria_label')}>
      <canvas ref={canvas} width="960" height="540" aria-label={t('s3.podcastStudio.canvas_aria')} />
      {noticeKey && <p role="status">{t('s3.podcastStudio.notice_' + noticeKey)}</p>}
      <div className="live-podcast-identities">
        {people.map((p) => {
          const trk = media.tracks.find((item) => item.identity === p.identity);
          const paused = p.host && (state.broadcast.host_away || state.broadcast.state === 'reconnecting');
          const roleLabel = p.host ? t('s3.podcastStudio.role_host') : t('s3.podcastStudio.role_guest');
          const ariaLabel = [
            p.name,
            roleLabel,
            ...(paused ? [t('s3.podcastStudio.media_paused')] : !trk?.camera ? [t('s3.podcastStudio.camera_off')] : []),
            ...(!trk?.mic || p.mic_blocked ? [t('s3.podcastStudio.microphone_off')] : []),
          ].join(' · ');
          return (
            <button key={p.user_id} disabled={!onSelect} onClick={() => onSelect?.(p)} aria-label={ariaLabel}>
              <span>{p.name}</span>
              <small>
                {paused
                  ? t('s3.podcastStudio.paused')
                  : !trk?.camera
                    ? t('s3.podcastStudio.camera_off')
                    : !trk?.mic || p.mic_blocked
                      ? t('s3.podcastStudio.mic_off')
                      : roleLabel}
              </small>
            </button>
          );
        })}
      </div>

      <div
        data-testid="podcast-studio-controls"
        className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-slate-950/75 px-2.5 py-1.5 text-[11px] text-white backdrop-blur"
      >
        <div className="flex flex-wrap items-center gap-1">
          {STAGE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => updateStageCfg({ stageMode: m.id })}
              className={`rounded-full px-2.5 py-0.5 font-bold transition ${
                stageCfg.stageMode === m.id ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white/80 hover:bg-white/20'
              }`}
            >
              {isAr ? m.labelAr : m.labelEn}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {Object.values(STAGE_GRADES).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => updateStageCfg({ grade: g.id })}
              className={`rounded-full px-2 py-0.5 font-semibold transition ${
                stageCfg.grade === g.id ? 'bg-sky-500 text-slate-950' : 'bg-white/10 text-white/75 hover:bg-white/20'
              }`}
            >
              {isAr ? g.labelAr : g.labelEn}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
