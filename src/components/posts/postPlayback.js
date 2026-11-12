import { useEffect, useState, useSyncExternalStore } from 'react';
import { createLicensedPostPlayer } from '@/lib/studioService';
import { useMiniRoom } from '@/contexts/MiniRoomContext';

/**
 * Playback coordination for feed & Reels:
 *  - at most one post owns active playback at a time (`claimPlayback`)
 *  - a single shared licensed-audio player (`postAudioPlayer`, isolated from voice-room music)
 *  - global feed sound preference (muted first; user explicitly taps to unmute; auto-pauses if a voice room is active)
 */

// ---------------------------------------------------------------------------
// Sound preference (muted first, user unmutes with a tap)
// ---------------------------------------------------------------------------
let soundOn = false;
const soundListeners = new Set();

export const getSoundOn = () => soundOn;

export const subscribeSound = (listener) => {
  soundListeners.add(listener);
  return () => {
    soundListeners.delete(listener);
  };
};

export function setSoundOn(next) {
  const value = Boolean(next);
  if (value === soundOn) return;
  soundOn = value;
  soundListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* ignore subscriber errors */
    }
  });
}

export function useFeedSound() {
  const value = useSyncExternalStore(subscribeSound, getSoundOn, () => false);
  return [value, setSoundOn];
}

// ---------------------------------------------------------------------------
// Single active player
// ---------------------------------------------------------------------------
let activeOwnerId = null;
let activePause = null;

export function claimPlayback(ownerId, pauseFn) {
  if (activeOwnerId !== null && activeOwnerId !== ownerId && typeof activePause === 'function') {
    try {
      activePause();
    } catch {
      /* ignore stale owner errors */
    }
  }
  activeOwnerId = ownerId;
  activePause = pauseFn;
}

export function releasePlayback(ownerId) {
  if (activeOwnerId === ownerId) {
    activeOwnerId = null;
    activePause = null;
  }
}

// ---------------------------------------------------------------------------
// Licensed post audio (self-contained via studioService, isolated from rooms)
// ---------------------------------------------------------------------------
const clamp01 = (n) => Math.min(1, Math.max(0, Number.isFinite(Number(n)) ? Number(n) : 1));

class PostAudioPlayer {
  constructor() {
    this.engine = null;
    this.url = null;
    this.token = 0;
  }

  _ensureEngine() {
    if (!this.engine) {
      this.engine = createLicensedPostPlayer();
    }
    return this.engine;
  }

  /**
   * @param {string} url audio_url returned by backend (null when DMCA-muted -> never played)
   * @param {number} volume 0..1
   * @param {{restart?: boolean}} [opts]
   * @returns {Promise<boolean>}
   */
  async play(url, volume = 1, { restart = false } = {}) {
    const clean = String(url || '').trim();
    if (!clean) return false;
    const token = ++this.token;
    const vol = clamp01(volume);

    try {
      const engine = this._ensureEngine();
      engine.setVolume(vol);
      const same = this.url === clean;
      if (same && engine.isPaused && !restart) {
        engine.resume();
        return true;
      }
      if (same && engine.isPlaying && !restart) {
        return true;
      }
      this.url = clean;
      engine.stop();
      const ok = await engine.playTrack({
        audio_url: clean,
        title: clean,
        duration_sec: 60,
      });
      if (token !== this.token) {
        engine.stop();
        return false;
      }
      engine.onEnded = () => {
        if (this.url === clean && token === this.token) {
          void this.play(clean, vol, { restart: true });
        }
      };
      return ok;
    } catch {
      return false;
    }
  }

  setVolume(volume) {
    const vol = clamp01(volume);
    if (this.engine) this.engine.setVolume(vol);
  }

  restart() {
    if (this.engine) {
      this.engine.seekTo(0);
    }
  }

  pause() {
    this.token += 1;
    if (this.engine) {
      try {
        this.engine.pause();
      } catch {
        /* ignore */
      }
    }
  }

  stop() {
    this.token += 1;
    this.url = null;
    if (this.engine) {
      try {
        this.engine.stop();
      } catch {
        /* ignore */
      }
    }
  }
}

export const postAudioPlayer = new PostAudioPlayer();

export function stopAllPostPlayback() {
  if (typeof activePause === 'function') {
    try {
      activePause();
    } catch {
      /* ignore */
    }
  }
  activeOwnerId = null;
  activePause = null;
  postAudioPlayer.stop();
}

// ---------------------------------------------------------------------------
// Shared playback & layout hooks
// ---------------------------------------------------------------------------

/** True while a voice room session owns audio output; pauses feed audio when active. */
export function useVoiceRoomActive() {
  const miniRoom = useMiniRoom();
  const active = Boolean(
    miniRoom?.miniRoomActive || miniRoom?.roomData || miniRoom?.activeSessionRef?.current
  );

  useEffect(() => {
    if (active) {
      setSoundOn(false);
      postAudioPlayer.pause();
    }
  }, [active]);

  return active;
}

/** `document.hidden` reactive state. */
export function usePageVisible() {
  const [visible, setVisible] = useState(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );
  useEffect(() => {
    const onChange = () => {
      const next = !document.hidden;
      setVisible(next);
      if (!next) postAudioPlayer.pause();
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}

/** Content-box size of an element (ResizeObserver based). */
export function useElementSize() {
  const [node, setNode] = useState(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!node) return undefined;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      setSize((prev) =>
        Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [setNode, size];
}

/** Observes an element and reports whether at least `threshold` of it is visible. */
export function useInView({ threshold = 0.6, root = null, rootMargin = '0px' } = {}) {
  const [node, setNode] = useState(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setInView(entry.isIntersecting && entry.intersectionRatio >= threshold - 0.001);
      },
      { threshold: [0, threshold, 1], root, rootMargin }
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      setInView(false);
    };
  }, [node, threshold, root, rootMargin]);

  return [setNode, inView];
}
