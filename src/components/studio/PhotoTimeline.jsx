import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const SCALE = 40;

export default function PhotoTimeline({
  photos,
  segments,
  seconds,
  sound,
  mix,
  onDurations,
  onMove,
  onRemove,
  stopRef,
  disabled,
}) {
  const { t } = useTranslation();
  const [urls, setUrls] = useState([]);
  const [soundUrl, setSoundUrl] = useState('');
  const [sizes, setSizes] = useState([]);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState('');
  const audio = useRef();
  const drag = useRef();
  const sizesRef = useRef([]);

  useEffect(() => {
    const next = photos.map((p) => URL.createObjectURL(p));
    setUrls(next);
    return () => next.forEach((u) => URL.revokeObjectURL(u));
  }, [photos]);

  useEffect(() => {
    if (!sound) {
      setSoundUrl('');
      return undefined;
    }
    const u = URL.createObjectURL(sound);
    setSoundUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [sound]);

  useEffect(() => {
    const next = photos.map((_, i) => segments[i]?.duration ?? seconds);
    setSizes(next);
    sizesRef.current = next;
    setPosition(0);
    setSelected((i) => Math.min(i, Math.max(0, photos.length - 1)));
    audio.current?.pause();
  }, [photos, segments, seconds, mix.offset]);

  useEffect(() => {
    if (audio.current) audio.current.volume = mix.added;
  }, [mix.added]);

  useEffect(() => {
    const stop = () => audio.current?.pause();
    if (stopRef) stopRef.current = stop;
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      stop();
      if (stopRef) stopRef.current = null;
      document.removeEventListener('visibilitychange', hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const total = sizes.reduce((a, b) => a + b, 0);
  let cursor = 0;
  const starts = sizes.map((d) => {
    const start = cursor;
    cursor += d;
    return start;
  });
  const shown = Math.max(0, starts.findLastIndex((tm) => position >= tm));

  const seek = (time) => {
    audio.current?.pause();
    setPosition(time);
    if (audio.current) audio.current.currentTime = mix.offset + time;
  };

  const finish = (e) => {
    if (!drag.current) return;
    drag.current = null;
    onDurations(sizesRef.current);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="photo-timeline" aria-label={t('studio_ai.photo_timeline.aria')}>
      {urls.length > 0 && (
        <img
          className="photo-timeline-preview"
          src={urls[shown]}
          alt={t('studio_ai.photo_timeline.preview_alt', { index: shown + 1 })}
        />
      )}
      <audio
        ref={audio}
        src={soundUrl || undefined}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          const cur = Math.max(0, e.target.currentTime - mix.offset);
          setPosition(Math.min(total, cur));
          if (cur >= total) e.target.pause();
        }}
      />
      <button
        type="button"
        disabled={disabled || !sound || !total}
        onClick={async () => {
          if (playing) {
            audio.current.pause();
            return;
          }
          try {
            document.querySelectorAll('video,audio').forEach((el) => {
              if (el !== audio.current) el.pause();
            });
            audio.current.currentTime = mix.offset + (position >= total ? 0 : position);
            audio.current.volume = mix.added;
            await audio.current.play();
            setError('');
          } catch {
            setError(t('studio_ai.photo_timeline.err_playable_sound'));
          }
        }}
      >
        {playing ? `⏸ ${t('studio_ai.photo_timeline.pause')}` : `▶ ${t('studio_ai.photo_timeline.play')}`}
      </button>
      <label>
        {t('studio_ai.photo_timeline.position', {
          current: position.toFixed(1),
          total: total.toFixed(1),
        })}
        <input
          aria-label={t('studio_ai.photo_timeline.playhead_aria')}
          type="range"
          min="0"
          max={total}
          step=".1"
          value={position}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </label>
      <p>{t('studio_ai.photo_timeline.drag_hint')}</p>
      <div className="photo-track-scroll" dir="ltr">
        <div className="photo-track" style={{ width: Math.max(1, total * SCALE) }}>
          <div className="photo-track-clips">
            {photos.map((_, i) => (
              <div className="photo-clip" key={i} style={{ width: sizes[i] * SCALE }}>
                <button
                  type="button"
                  aria-label={t('studio_ai.photo_timeline.select_photo_aria', { index: i + 1 })}
                  aria-pressed={selected === i}
                  onClick={() => {
                    setSelected(i);
                    seek(starts[i]);
                  }}
                >
                  <img src={urls[i]} alt="" />
                  <span>
                    {i + 1} · {sizes[i]?.toFixed(1)}s
                  </span>
                </button>
                <div
                  className="photo-resize"
                  role="slider"
                  tabIndex={disabled ? -1 : 0}
                  aria-label={t('studio_ai.photo_timeline.resize_photo_aria', { index: i + 1 })}
                  aria-valuemin={1}
                  aria-valuemax={10}
                  aria-valuenow={sizes[i] || 1}
                  onPointerDown={(e) => {
                    if (disabled) return;
                    e.preventDefault();
                    audio.current?.pause();
                    drag.current = { index: i, x: e.clientX, value: sizes[i] };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    const d = drag.current;
                    if (!d || d.index !== i) return;
                    const next = [...sizesRef.current];
                    const rest = next.reduce((sum, n, j) => sum + (j === i ? 0 : n), 0);
                    next[i] =
                      Math.round(
                        Math.max(1, Math.min(10, 60 - rest, d.value + (e.clientX - d.x) / SCALE)) * 10
                      ) / 10;
                    sizesRef.current = next;
                    setSizes(next);
                  }}
                  onPointerUp={finish}
                  onPointerCancel={finish}
                  onKeyDown={(e) => {
                    if (disabled || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                    e.preventDefault();
                    const next = [...sizes];
                    const rest = total - next[i];
                    next[i] =
                      Math.round(
                        Math.max(1, Math.min(10, 60 - rest, next[i] + (e.key === 'ArrowRight' ? 0.1 : -0.1))) * 10
                      ) / 10;
                    onDurations(next);
                  }}
                >
                  ↔
                </div>
              </div>
            ))}
          </div>
          <div className="photo-music-track">
            ♫ {sound?.name || t('studio_ai.photo_timeline.choose_music')} · {total.toFixed(1)}s
          </div>
          <div className="photo-playhead" style={{ left: Math.min(position, total) * SCALE }} />
        </div>
      </div>
      {Boolean(photos.length) && (
        <div>
          <button
            type="button"
            disabled={selected === 0 || disabled}
            onClick={() => {
              onMove(selected);
              setSelected(selected - 1);
            }}
          >
            ← {t('studio_ai.photo_timeline.move_photo')}
          </button>
          <button type="button" disabled={disabled} onClick={() => onRemove(selected)}>
            ✕ {t('studio_ai.photo_timeline.remove_photo')}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
