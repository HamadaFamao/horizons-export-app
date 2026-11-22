// Singleton Web Audio synthesizer for Trivia Dash (broadcast-friendly master gain, zero context leaks)

const MUTE_STORAGE_KEY = 'famo_trivia_muted';
const MASTER_GAIN = 0.18;

let sharedAudioCtx = null;
let sharedMasterGain = null;
let memoryMuted = false;
let unlockBound = false;

export function getTriviaMuted() {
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

export function setTriviaMuted(muted) {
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
        master.gain?.setValueAtTime?.(getTriviaMuted() ? 0.0001 : MASTER_GAIN, now);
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
  gain = 0.75,
  attack = 0.008,
}) {
  if (getTriviaMuted()) return;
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

export function playQuestionEnter() {
  if (getTriviaMuted()) return;
  playTone({ type: 'triangle', startFreq: 440, endFreq: 493.88, delay: 0, duration: 0.1, gain: 0.65 });
  playTone({ type: 'sine', startFreq: 659.25, endFreq: 659.25, delay: 0.075, duration: 0.16, gain: 0.7 });
}

export function playLockAnswer() {
  if (getTriviaMuted()) return;
  playTone({ type: 'sine', startFreq: 740, endFreq: 980, delay: 0, duration: 0.065, gain: 0.55, attack: 0.004 });
}

export function playCountdownTick() {
  if (getTriviaMuted()) return;
  playTone({ type: 'triangle', startFreq: 920, endFreq: 760, delay: 0, duration: 0.06, gain: 0.5, attack: 0.003 });
}

export function playTimeout() {
  if (getTriviaMuted()) return;
  playTone({ type: 'triangle', startFreq: 349.23, endFreq: 261.63, delay: 0, duration: 0.18, gain: 0.8 });
  playTone({ type: 'sine', startFreq: 246.94, endFreq: 174.61, delay: 0.13, duration: 0.24, gain: 0.75 });
}

export function playCorrect(streak = 1) {
  if (getTriviaMuted()) return;
  const boostSteps = Math.max(0, Math.min(6, Number(streak || 1) - 1));
  const multiplier = Math.pow(1.059463, boostSteps);
  [523.25, 659.25, 783.99].forEach((freq, idx) => {
    playTone({
      type: idx === 2 ? 'triangle' : 'sine',
      startFreq: freq * multiplier,
      endFreq: freq * multiplier * 1.01,
      delay: idx * 0.065,
      duration: idx === 2 ? 0.22 : 0.13,
      gain: 0.78,
    });
  });
}

export function playWrong() {
  if (getTriviaMuted()) return;
  playTone({ type: 'triangle', startFreq: 240, endFreq: 185, delay: 0, duration: 0.14, gain: 0.72 });
  playTone({ type: 'sine', startFreq: 180, endFreq: 138, delay: 0.09, duration: 0.18, gain: 0.68 });
}

export function playFanfare() {
  if (getTriviaMuted()) return;
  const notes = [
    { f: 523.25, t: 0, dur: 0.18 },
    { f: 659.25, t: 0.08, dur: 0.18 },
    { f: 783.99, t: 0.16, dur: 0.2 },
    { f: 1046.5, t: 0.26, dur: 0.36 },
    { f: 1318.51, t: 0.42, dur: 0.42 },
  ];
  notes.forEach(({ f, t, dur }) => {
    playTone({
      type: 'triangle',
      startFreq: f,
      endFreq: f,
      delay: t,
      duration: dur,
      gain: 0.82,
      attack: 0.012,
    });
  });
}

export default {
  getTriviaMuted,
  setTriviaMuted,
  playQuestionEnter,
  playLockAnswer,
  playCountdownTick,
  playTimeout,
  playCorrect,
  playWrong,
  playFanfare,
};
