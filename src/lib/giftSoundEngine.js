export const GIFT_SOUND_PRESETS = [
  'chime_soft',
  'chime_mid',
  'chime_high',
  'sparkle_magic',
  'fanfare',
  'royal_horn',
  'engine_rev',
  'lion_roar',
];

const PRESET_SET = new Set(GIFT_SOUND_PRESETS);
const NOOP_HANDLE = Object.freeze({
  setMuted: () => {},
  stop: () => {},
});

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (typeof AudioCtx !== 'function') return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function isTrustedSoundUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/[\s\u0000-\u001f]/.test(trimmed)) return false;
  if (trimmed.includes('..') || trimmed.includes('\\') || /%2e%2e|%5c/i.test(trimmed)) {
    return false;
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return false;
    return trimmed.startsWith('/sounds/') && trimmed.length > '/sounds/'.length;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.supabase\.co$/.test(host)) {
      return false;
    }
    if (!parsed.pathname.startsWith('/storage/v1/object/public/')) return false;
    if (parsed.pathname.length <= '/storage/v1/object/public/'.length) return false;
    if (parsed.pathname.includes('..')) return false;
    return true;
  } catch {
    return false;
  }
}

function scheduleTone(ctx, destination, activeNodes, {
  type = 'sine',
  freq = 523.25,
  freqEnd = null,
  startOffset = 0,
  duration = 0.35,
  peak = 0.25,
  attack = 0.015,
  filterType = null,
  filterFreq = null,
  filterFreqEnd = null,
}) {
  const startAt = ctx.currentTime + Math.max(0, startOffset);
  const stopAt = startAt + Math.max(0.05, duration);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (typeof freqEnd === 'number' && freqEnd > 0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), stopAt);
  }

  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, peak), startAt + Math.min(attack, duration * 0.4));
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  if (filterType && typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq || 1200, startAt);
    if (typeof filterFreqEnd === 'number' && filterFreqEnd > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), stopAt);
    }
    osc.connect(filter);
    filter.connect(env);
  } else {
    osc.connect(env);
  }

  env.connect(destination);
  osc.start(startAt);
  osc.stop(stopAt + 0.02);
  activeNodes.push(osc);
  return stopAt;
}

function scheduleNoise(ctx, destination, activeNodes, {
  startOffset = 0,
  duration = 0.9,
  peak = 0.14,
  filterType = 'bandpass',
  filterFreq = 450,
  filterFreqEnd = 900,
}) {
  if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    return ctx.currentTime + startOffset + duration;
  }
  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  const startAt = ctx.currentTime + Math.max(0, startOffset);
  const stopAt = startAt + Math.max(0.05, duration);
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, peak), startAt + Math.min(0.18, duration * 0.3));
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

  if (typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, startAt);
    if (typeof filterFreqEnd === 'number' && filterFreqEnd > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), stopAt);
    }
    src.connect(filter);
    filter.connect(env);
  } else {
    src.connect(env);
  }

  env.connect(destination);
  src.start(startAt);
  src.stop(stopAt + 0.02);
  activeNodes.push(src);
  return stopAt;
}

function synthesizePreset(ctx, masterGain, preset, activeNodes) {
  const now = ctx.currentTime;
  let endAt = now + 0.8;

  switch (preset) {
    case 'chime_soft': {
      endAt = Math.max(
        scheduleTone(ctx, masterGain, activeNodes, {
          type: 'sine',
          freq: 523.25,
          startOffset: 0,
          duration: 0.45,
          peak: 0.22,
        }),
        scheduleTone(ctx, masterGain, activeNodes, {
          type: 'triangle',
          freq: 659.25,
          startOffset: 0.14,
          duration: 0.55,
          peak: 0.18,
        })
      );
      break;
    }
    case 'chime_mid': {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        endAt = Math.max(
          endAt,
          scheduleTone(ctx, masterGain, activeNodes, {
            type: 'triangle',
            freq,
            startOffset: idx * 0.11,
            duration: 0.55,
            peak: 0.2,
          })
        );
      });
      break;
    }
    case 'chime_high': {
      const notes = [783.99, 987.77, 1174.66, 1567.98];
      notes.forEach((freq, idx) => {
        endAt = Math.max(
          endAt,
          scheduleTone(ctx, masterGain, activeNodes, {
            type: 'sine',
            freq,
            startOffset: idx * 0.09,
            duration: 0.65,
            peak: 0.18,
          })
        );
      });
      break;
    }
    case 'sparkle_magic': {
      const notes = [1046.5, 1318.51, 1567.98, 1975.53, 2349.32, 2093.0];
      notes.forEach((freq, idx) => {
        endAt = Math.max(
          endAt,
          scheduleTone(ctx, masterGain, activeNodes, {
            type: 'sine',
            freq,
            startOffset: idx * 0.075,
            duration: 0.45,
            peak: 0.16,
          }),
          scheduleTone(ctx, masterGain, activeNodes, {
            type: 'triangle',
            freq: freq * 1.004,
            startOffset: idx * 0.075 + 0.02,
            duration: 0.4,
            peak: 0.08,
          })
        );
      });
      break;
    }
    case 'fanfare': {
      const hits = [
        { freq: 523.25, offset: 0, dur: 0.2 },
        { freq: 659.25, offset: 0.13, dur: 0.2 },
        { freq: 783.99, offset: 0.26, dur: 0.22 },
        { freq: 1046.5, offset: 0.42, dur: 0.85 },
        { freq: 523.25, offset: 0.42, dur: 0.85 },
        { freq: 783.99, offset: 0.42, dur: 0.85 },
      ];
      hits.forEach((n) => {
        endAt = Math.max(
          endAt,
          scheduleTone(ctx, masterGain, activeNodes, {
            type: 'sawtooth',
            freq: n.freq,
            startOffset: n.offset,
            duration: n.dur,
            peak: 0.12,
            filterType: 'lowpass',
            filterFreq: 2200,
          })
        );
      });
      break;
    }
    case 'royal_horn': {
      const notes = [
        { freq: 196.0, offset: 0, dur: 0.42 },
        { freq: 293.66, offset: 0.28, dur: 0.42 },
        { freq: 392.0, offset: 0.56, dur: 0.95 },
        { freq: 196.0, offset: 0.56, dur: 0.95 },
      ];
      notes.forEach((n) => {
        endAt = Math.max(
          endAt,
          scheduleTone(ctx, masterGain, activeNodes, {
            type: 'sawtooth',
            freq: n.freq,
            startOffset: n.offset,
            duration: n.dur,
            peak: 0.16,
            attack: 0.06,
            filterType: 'lowpass',
            filterFreq: 1100,
            filterFreqEnd: 1700,
          })
        );
      });
      break;
    }
    case 'engine_rev': {
      endAt = Math.max(
        scheduleTone(ctx, masterGain, activeNodes, {
          type: 'sawtooth',
          freq: 58,
          freqEnd: 190,
          startOffset: 0,
          duration: 0.55,
          peak: 0.24,
          attack: 0.04,
          filterType: 'lowpass',
          filterFreq: 260,
          filterFreqEnd: 1350,
        }),
        scheduleTone(ctx, masterGain, activeNodes, {
          type: 'sawtooth',
          freq: 175,
          freqEnd: 92,
          startOffset: 0.52,
          duration: 0.35,
          peak: 0.2,
          attack: 0.02,
          filterType: 'lowpass',
          filterFreq: 1200,
          filterFreqEnd: 420,
        }),
        scheduleTone(ctx, masterGain, activeNodes, {
          type: 'sawtooth',
          freq: 92,
          freqEnd: 245,
          startOffset: 0.82,
          duration: 0.72,
          peak: 0.26,
          attack: 0.04,
          filterType: 'lowpass',
          filterFreq: 480,
          filterFreqEnd: 1800,
        }),
        scheduleNoise(ctx, masterGain, activeNodes, {
          startOffset: 0,
          duration: 1.5,
          peak: 0.08,
          filterType: 'lowpass',
          filterFreq: 450,
          filterFreqEnd: 1100,
        })
      );
      break;
    }
    case 'lion_roar': {
      endAt = Math.max(
        scheduleTone(ctx, masterGain, activeNodes, {
          type: 'sawtooth',
          freq: 96,
          freqEnd: 48,
          startOffset: 0,
          duration: 1.35,
          peak: 0.24,
          attack: 0.12,
          filterType: 'lowpass',
          filterFreq: 720,
          filterFreqEnd: 240,
        }),
        scheduleTone(ctx, masterGain, activeNodes, {
          type: 'triangle',
          freq: 64,
          freqEnd: 38,
          startOffset: 0.08,
          duration: 1.4,
          peak: 0.22,
          attack: 0.14,
        }),
        scheduleNoise(ctx, masterGain, activeNodes, {
          startOffset: 0.04,
          duration: 1.45,
          peak: 0.2,
          filterType: 'bandpass',
          filterFreq: 520,
          filterFreqEnd: 220,
        })
      );
      break;
    }
    default:
      break;
  }

  return Math.max(0.25, endAt - now);
}

function playTrustedAudioFile(url, { muted, volume }) {
  if (typeof Audio !== 'function') return NOOP_HANDLE;

  let stopped = false;
  let isMuted = Boolean(muted);
  let audio;
  try {
    audio = new Audio(url);
  } catch {
    return NOOP_HANDLE;
  }

  audio.volume = volume;
  audio.muted = isMuted;
  audio.preload = 'auto';

  const startPlayback = () => {
    if (stopped || isMuted) return;
    try {
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    } catch {
      // Ignore autoplay blocks cleanly
    }
  };

  startPlayback();

  return {
    setMuted(nextMuted) {
      if (stopped) return;
      isMuted = Boolean(nextMuted);
      audio.muted = isMuted;
      if (isMuted) {
        try {
          audio.pause();
        } catch {
          // Ignore pause errors
        }
      } else if (audio.paused) {
        startPlayback();
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      audio.muted = true;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore teardown errors
      }
    },
  };
}

function playPresetAudio(preset, { muted, volume }) {
  const ctx = getAudioContext();
  if (!ctx || typeof ctx.createGain !== 'function' || typeof ctx.createOscillator !== 'function') {
    return NOOP_HANDLE;
  }

  let stopped = false;
  let isMuted = Boolean(muted);
  const activeNodes = [];
  const masterGain = ctx.createGain();
  const now = ctx.currentTime || 0;

  masterGain.gain.setValueAtTime(isMuted ? 0 : volume, now);
  masterGain.connect(ctx.destination);

  if (!isMuted && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    ctx.resume().catch(() => {});
  }

  let totalSec = 1.0;
  try {
    totalSec = synthesizePreset(ctx, masterGain, preset, activeNodes);
  } catch {
    try {
      masterGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    return NOOP_HANDLE;
  }

  const cleanupTimer = setTimeout(() => {
    if (stopped) return;
    stopped = true;
    try {
      masterGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }, Math.ceil((totalSec + 0.15) * 1000));

  return {
    setMuted(nextMuted) {
      if (stopped) return;
      isMuted = Boolean(nextMuted);
      const t = ctx.currentTime || 0;
      try {
        if (typeof masterGain.gain.cancelScheduledValues === 'function') {
          masterGain.gain.cancelScheduledValues(t);
        }
        masterGain.gain.setValueAtTime(isMuted ? 0 : volume, t);
        if (!isMuted && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          ctx.resume().catch(() => {});
        }
      } catch {
        // Ignore gain update errors
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(cleanupTimer);
      const t = ctx.currentTime || 0;
      try {
        if (typeof masterGain.gain.cancelScheduledValues === 'function') {
          masterGain.gain.cancelScheduledValues(t);
        }
        masterGain.gain.setValueAtTime(0, t);
      } catch {
        // Ignore gain silence errors
      }
      for (const node of activeNodes) {
        try {
          if (typeof node.stop === 'function') node.stop(0);
        } catch {
          // Node may already have finished
        }
        try {
          if (typeof node.disconnect === 'function') node.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }
      try {
        masterGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    },
  };
}

export function playGiftSound(soundKeyOrUrl, { muted = false, volume = 0.5 } = {}) {
  if (typeof window === 'undefined' || typeof soundKeyOrUrl !== 'string') {
    return NOOP_HANDLE;
  }
  const key = soundKeyOrUrl.trim();
  if (!key) return NOOP_HANDLE;

  const numericVolume = Number(volume);
  const safeVolume = Number.isFinite(numericVolume)
    ? Math.min(1, Math.max(0, numericVolume))
    : 0.5;

  if (isTrustedSoundUrl(key)) {
    return playTrustedAudioFile(key, { muted, volume: safeVolume });
  }

  if (PRESET_SET.has(key)) {
    return playPresetAudio(key, { muted, volume: safeVolume });
  }

  return NOOP_HANDLE;
}
