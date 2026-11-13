import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizeMix } from '../../lib/audioStudio/contracts.mjs';

// Audition uses the same normalized gains as export, without producing a file.
export default function LiveMixPreview({ file, sound, mix, stopRef, onError, disabled = false }) {
  const { t } = useTranslation();
  const video = useRef();
  const graph = useRef();
  const settings = useRef(mix);
  const [url, setUrl] = useState('');
  const [ready, setReady] = useState(false);

  settings.current = mix;

  const stopMusic = useCallback(() => {
    const g = graph.current;
    if (g?.music) {
      try {
        g.music.stop();
      } catch {
        /* ignore */
      }
      g.music.disconnect();
      g.music = null;
    }
  }, []);

  const sync = useCallback(() => {
    const g = graph.current;
    const v = video.current;
    stopMusic();
    if (!g?.buffer || !v || v.paused || v.seeking || v.ended) return;
    const offset = settings.current.offset + v.currentTime;
    if (offset >= g.buffer.duration) return;
    const source = g.context.createBufferSource();
    source.buffer = g.buffer;
    source.playbackRate.value = v.playbackRate;
    source.connect(g.added);
    source.start(0, offset);
    g.music = source;
  }, [stopMusic]);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  useEffect(() => {
    let active = true;
    setReady(false);
    const v = video.current;
    v.pause();
    stopMusic();
    let g = graph.current;
    if (!g) {
      const context = new AudioContext();
      const original = context.createGain();
      const added = context.createGain();
      const source = context.createMediaElementSource(v);
      source.connect(original);
      original.connect(context.destination);
      added.connect(context.destination);
      g = { context, original, added, source };
      graph.current = g;
    }
    g.buffer = null;
    sound
      .arrayBuffer()
      .then((b) => g.context.decodeAudioData(b))
      .then((buffer) => {
        if (active) {
          g.buffer = buffer;
          setReady(true);
        }
      })
      .catch(() => {
        if (active) onError(t('studio_ai.live_mix.err_load_sound'));
      });
    return () => {
      active = false;
      v.pause();
      stopMusic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound]);

  useEffect(() => {
    const g = graph.current;
    if (!g) return;
    const levels = normalizeMix({ ...mix, sound: true }, Math.max(mix.offset + 1, g.buffer?.duration || 1));
    g.original.gain.value = levels.original;
    g.added.gain.value = levels.added;
  }, [mix]);

  useEffect(() => {
    sync();
  }, [mix.offset, sync]);

  useEffect(() => {
    const stop = () => {
      video.current?.pause();
      stopMusic();
    };
    if (stopRef) stopRef.current = stop;
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      stop();
      if (stopRef) stopRef.current = null;
      document.removeEventListener('visibilitychange', hide);
      const g = graph.current;
      g?.source.disconnect();
      g?.original.disconnect();
      g?.added.disconnect();
      void g?.context.close();
      graph.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <p>{t('studio_ai.live_mix.instructions')}</p>
      <video
        ref={video}
        src={url || undefined}
        playsInline
        controls
        aria-label={t('studio_ai.live_mix.preview_aria')}
        style={{ width: '100%', maxHeight: '48svh', objectFit: 'contain' }}
        onPlay={async () => {
          const g = graph.current;
          if (disabled || !ready || !g) {
            video.current.pause();
            return;
          }
          try {
            document.querySelectorAll('video,audio').forEach((el) => {
              if (el !== video.current) el.pause();
            });
            await g.context.resume();
            sync();
          } catch {
            video.current.pause();
            onError(t('studio_ai.live_mix.err_tap_play_again'));
          }
        }}
        onPlaying={sync}
        onPause={stopMusic}
        onWaiting={stopMusic}
        onSeeking={stopMusic}
        onSeeked={sync}
        onRateChange={sync}
        onEnded={stopMusic}
      />
      {!ready && <p role="status">{t('studio_ai.live_mix.loading')}</p>}
    </div>
  );
}
