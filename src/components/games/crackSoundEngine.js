// Singleton Web Audio synthesizer for Crack! (safe no-op in headless/test environments)

const MUTE_STORAGE_KEY = 'famo_crack_muted';
const MASTER_GAIN = 0.16;

let sharedAudioCtx = null;
let sharedMasterGain = null;
let memoryMuted = false;
let unlockBound = false;

export function isCrackMuted() {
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

export const getCrackMuted = isCrackMuted;

export function setCrackMuted(muted) {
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
      const now = sharedAudioCtx.currentTime || 0;
      sharedMasterGain.gain?.setValueAtTime?.(next ? 0.0001 : MASTER_GAIN, now);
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
        master.gain?.setValueAtTime?.(isCrackMuted() ? 0.0001 : MASTER_GAIN, now);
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
  attack = 0.006,
}) {
  if (isCrackMuted()) return;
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

export function playCrackStrike(group = 'normal') {
  if (isCrackMuted()) return;
  const pitchByGroup = {
    normal: 540,
    bronze: 390,
    silver: 680,
    gold: 460,
  };
  const baseFreq = pitchByGroup[group] || 520;
  playTone({ type: 'triangle', startFreq: 190, endFreq: 88, delay: 0, duration: 0.09, gain: 0.65, attack: 0.003 });
  playTone({ type: 'sine', startFreq: baseFreq, endFreq: baseFreq * 0.74, delay: 0.012, duration: 0.11, gain: 0.58, attack: 0.004 });
}

export function playCrackFracture() {
  if (isCrackMuted()) return;
  playTone({ type: 'sawtooth', startFreq: 680, endFreq: 210, delay: 0, duration: 0.09, gain: 0.48, attack: 0.002 });
  playTone({ type: 'triangle', startFreq: 420, endFreq: 165, delay: 0.045, duration: 0.12, gain: 0.44, attack: 0.004 });
}

export function playCrackWin(group = 'normal') {
  if (isCrackMuted()) return;
  const boost = group === 'gold' ? 1.25 : group === 'silver' ? 1.15 : group === 'bronze' ? 1.07 : 1;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
    playTone({
      type: idx === 3 ? 'triangle' : 'sine',
      startFreq: f * boost,
      endFreq: f * boost * 1.01,
      delay: idx * 0.06,
      duration: idx === 3 ? 0.24 : 0.13,
      gain: 0.74,
    });
  });
}

export function playCrackRoyalVictory() {
  if (isCrackMuted()) return;
  playTone({ type: 'sine', startFreq: 130.81, endFreq: 65.41, delay: 0, duration: 0.34, gain: 0.82 });
  const fanfare = [
    { f: 523.25, d: 0, dur: 0.18 },
    { f: 659.25, d: 0.07, dur: 0.18 },
    { f: 783.99, d: 0.14, dur: 0.2 },
    { f: 1046.5, d: 0.22, dur: 0.32 },
    { f: 1318.51, d: 0.34, dur: 0.36 },
    { f: 1567.98, d: 0.45, dur: 0.45 },
  ];
  fanfare.forEach(({ f, d, dur }) => {
    playTone({
      type: 'triangle',
      startFreq: f,
      endFreq: f,
      delay: d,
      duration: dur,
      gain: 0.84,
      attack: 0.008,
    });
  });
}

export function playCrackCheckpointSaved() {
  if (isCrackMuted()) return;
  [392.0, 493.88, 587.33, 783.99].forEach((f, idx) => {
    playTone({
      type: 'sine',
      startFreq: f,
      endFreq: f,
      delay: idx * 0.055,
      duration: idx === 3 ? 0.24 : 0.14,
      gain: 0.65,
    });
  });
}

export function playCrackStepBack() {
  if (isCrackMuted()) return;
  playTone({ type: 'triangle', startFreq: 320, endFreq: 190, delay: 0, duration: 0.16, gain: 0.45, attack: 0.006 });
  playTone({ type: 'sine', startFreq: 210, endFreq: 145, delay: 0.09, duration: 0.18, gain: 0.4, attack: 0.006 });
}

export default {
  isCrackMuted,
  getCrackMuted,
  setCrackMuted,
  playCrackStrike,
  playCrackFracture,
  playCrackWin,
  playCrackRoyalVictory,
  playCrackCheckpointSaved,
  playCrackStepBack,
};
