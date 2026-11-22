// Singleton Web Audio synthesizer for Lucky Slots 4x4 (safe no-op in headless/test environments)

const MUTE_STORAGE_KEY = 'famo_slot_muted';
const MASTER_GAIN = 0.16;

let sharedAudioCtx = null;
let sharedMasterGain = null;
let memoryMuted = false;
let unlockBound = false;

export function getSlotMuted() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(MUTE_STORAGE_KEY);
      if (raw === '1' || raw === 'true') {
        memoryMuted = true;
        return true;
      }
      if (raw === '0' || raw === 'false') {
        memoryMuted = false;
        return false;
      }
    }
  } catch {
    // Fall back to in-memory mute state when storage is unavailable
  }
  return memoryMuted;
}

export function setSlotMuted(muted) {
  const next = Boolean(muted);
  memoryMuted = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  if (sharedMasterGain && sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    try {
      const t = sharedAudioCtx.currentTime || 0;
      sharedMasterGain.gain?.setValueAtTime?.(next ? 0.0001 : MASTER_GAIN, t);
    } catch {
      // Ignore gain update errors
    }
  }
  return next;
}

function bindLazyUnlock() {
  if (unlockBound || typeof document === 'undefined' || !document.addEventListener) return;
  unlockBound = true;
  const unlock = () => {
    try {
      if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume?.().catch(() => {});
      }
    } catch {
      // Ignore unlock errors
    }
  };
  document.addEventListener('pointerdown', unlock, { passive: true });
  document.addEventListener('touchstart', unlock, { passive: true });
  document.addEventListener('keydown', unlock, { passive: true });
}

function getAudioContextAndMaster() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  bindLazyUnlock();

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
    sharedMasterGain = null;
  }

  if (sharedAudioCtx.state === 'suspended') {
    try {
      sharedAudioCtx.resume?.().catch(() => {});
    } catch {
      // Ignore autoplay resume rejections before user gesture
    }
  }

  if (!sharedMasterGain) {
    try {
      const master = sharedAudioCtx.createGain?.();
      if (master) {
        const now = sharedAudioCtx.currentTime || 0;
        master.gain?.setValueAtTime?.(getSlotMuted() ? 0.0001 : MASTER_GAIN, now);
        master.connect?.(sharedAudioCtx.destination);
        sharedMasterGain = master;
      }
    } catch {
      sharedMasterGain = null;
    }
  }

  return {
    ctx: sharedAudioCtx,
    output: sharedMasterGain || sharedAudioCtx.destination,
  };
}

function playTone({
  type = 'sine',
  startFreq,
  endFreq = startFreq,
  delay = 0,
  duration = 0.12,
  gain = 0.72,
  attack = 0.008,
}) {
  if (getSlotMuted()) return;
  try {
    const audio = getAudioContextAndMaster();
    if (!audio?.ctx || !audio.output) return;
    const { ctx, output } = audio;

    const now = Number(ctx.currentTime || 0);
    const t0 = now + delay;
    const t1 = t0 + Math.max(0.02, duration);
    const osc = ctx.createOscillator?.();
    const env = ctx.createGain?.();
    if (!osc || !env) return;

    osc.type = type;
    const f0 = Math.max(40, Number(startFreq) || 440);
    const f1 = Math.max(40, Number(endFreq) || f0);
    osc.frequency?.setValueAtTime?.(f0, t0);
    if (f1 !== f0) {
      osc.frequency?.exponentialRampToValueAtTime?.(f1, t1);
    }

    const peak = Math.max(0.001, Math.min(1, Number(gain) || 0.7));
    env.gain?.setValueAtTime?.(0.0001, t0);
    env.gain?.linearRampToValueAtTime?.(peak, t0 + Math.min(attack, duration * 0.4));
    env.gain?.exponentialRampToValueAtTime?.(0.0001, t1);

    osc.connect?.(env);
    env.connect?.(output);
    osc.start?.(t0);
    osc.stop?.(t1 + 0.02);
  } catch {
    // Safe no-op in headless or restricted environments
  }
}

export function playSpinStart() {
  if (getSlotMuted()) return;
  playTone({ type: 'triangle', startFreq: 210, endFreq: 420, delay: 0, duration: 0.09, gain: 0.55, attack: 0.005 });
  [330, 440, 587.33].forEach((f, i) => {
    playTone({ type: 'sine', startFreq: f, endFreq: f * 1.04, delay: 0.03 + i * 0.038, duration: 0.075, gain: 0.45, attack: 0.004 });
  });
}

export function playReelStop(colIndex = 0) {
  if (getSlotMuted()) return;
  const col = Math.max(0, Math.min(3, Number(colIndex) || 0));
  const pitches = [329.63, 369.99, 415.3, 493.88];
  playTone({ type: 'triangle', startFreq: 145, endFreq: 76, delay: 0, duration: 0.075, gain: 0.62, attack: 0.004 });
  playTone({ type: 'sine', startFreq: pitches[col], endFreq: pitches[col], delay: 0.015, duration: 0.095, gain: 0.58, attack: 0.005 });
}

export function playAnticipation() {
  if (getSlotMuted()) return;
  const steps = [440, 493.88, 554.37, 622.25, 698.46, 783.99];
  steps.forEach((f, idx) => {
    playTone({
      type: 'triangle',
      startFreq: f,
      endFreq: f * 1.03,
      delay: idx * 0.075,
      duration: 0.11,
      gain: 0.48 + idx * 0.04,
      attack: 0.006,
    });
  });
}

export function playSmallWin() {
  if (getSlotMuted()) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
    playTone({
      type: idx === 3 ? 'triangle' : 'sine',
      startFreq: f,
      endFreq: f,
      delay: idx * 0.065,
      duration: idx === 3 ? 0.22 : 0.13,
      gain: 0.72,
    });
  });
}

export function playBigWin() {
  if (getSlotMuted()) return;
  playTone({ type: 'sine', startFreq: 261.63, endFreq: 130.81, delay: 0, duration: 0.26, gain: 0.7 });
  [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
    playTone({
      type: 'triangle',
      startFreq: f,
      endFreq: f * 1.01,
      delay: idx * 0.075,
      duration: idx === 4 ? 0.34 : 0.18,
      gain: 0.8,
    });
  });
}

export function playGiftWin() {
  if (getSlotMuted()) return;
  [587.33, 739.99, 880, 1174.66, 1479.98, 1760].forEach((f, idx) => {
    playTone({
      type: idx % 2 === 0 ? 'sine' : 'triangle',
      startFreq: f,
      endFreq: f * 1.015,
      delay: idx * 0.065,
      duration: idx === 5 ? 0.36 : 0.17,
      gain: 0.76,
    });
  });
}

export function playJackpot() {
  if (getSlotMuted()) return;
  playTone({ type: 'sine', startFreq: 130.81, endFreq: 65.41, delay: 0, duration: 0.36, gain: 0.85 });
  const fanfare = [
    { f: 523.25, d: 0, dur: 0.18 },
    { f: 659.25, d: 0.07, dur: 0.18 },
    { f: 783.99, d: 0.14, dur: 0.2 },
    { f: 1046.5, d: 0.23, dur: 0.34 },
    { f: 880, d: 0.33, dur: 0.24 },
    { f: 1046.5, d: 0.42, dur: 0.38 },
    { f: 1318.51, d: 0.52, dur: 0.48 },
    { f: 1567.98, d: 0.62, dur: 0.45 },
  ];
  fanfare.forEach(({ f, d, dur }) => {
    playTone({
      type: 'triangle',
      startFreq: f,
      endFreq: f,
      delay: d,
      duration: dur,
      gain: 0.85,
      attack: 0.01,
    });
  });
}

export function playNoWin() {
  if (getSlotMuted()) return;
  playTone({ type: 'sine', startFreq: 210, endFreq: 155, delay: 0, duration: 0.12, gain: 0.32, attack: 0.01 });
}

export default {
  getSlotMuted,
  setSlotMuted,
  playSpinStart,
  playReelStop,
  playAnticipation,
  playSmallWin,
  playBigWin,
  playGiftWin,
  playJackpot,
  playNoWin,
};
