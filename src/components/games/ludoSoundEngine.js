// Shared Web Audio sound synthesizer for Ludo (one lazy AudioContext, zero leaks)

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(ctx, {
  type = 'sine',
  startFreq,
  endFreq = startFreq,
  delay = 0,
  duration = 0.12,
  gain = 0.16,
  attack = 0.008,
}) {
  const t0 = ctx.currentTime + delay;
  const t1 = t0 + duration;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, startFreq), t0);
  if (endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t1);
  }

  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, duration * 0.4));
  amp.gain.exponentialRampToValueAtTime(0.0001, t1);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t1 + 0.02);
}

/**
 * Play synthesized Ludo sound effects via one shared lazy AudioContext.
 * Supported types: 'roll', 'six', 'step', 'exit', 'bump', 'unlock', 'finish', 'emoji', 'victory'
 * (Also accepts legacy aliases 'move' -> 'step', 'applause' -> 'victory'.)
 */
export function playLudoSound(type, muted = false) {
  if (muted) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const normalized =
      type === 'move'
        ? 'step'
        : type === 'applause'
          ? 'victory'
          : String(type || '');

    switch (normalized) {
      case 'roll': {
        // Tactile dice rattle ticks
        const freqs = [240, 340, 290, 420];
        freqs.forEach((f, idx) => {
          playTone(ctx, {
            type: 'triangle',
            startFreq: f,
            endFreq: f * 1.35,
            delay: idx * 0.038,
            duration: 0.048,
            gain: 0.12,
            attack: 0.004,
          });
        });
        break;
      }

      case 'six': {
        // Bright golden fanfare arpeggio
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          playTone(ctx, {
            type: 'triangle',
            startFreq: freq,
            endFreq: freq * 1.02,
            delay: idx * 0.055,
            duration: 0.15,
            gain: 0.18,
          });
        });
        break;
      }

      case 'step': {
        // Crisp wooden pawn hop
        playTone(ctx, {
          type: 'sine',
          startFreq: 560,
          endFreq: 840,
          duration: 0.068,
          gain: 0.11,
          attack: 0.005,
        });
        break;
      }

      case 'exit': {
        // Uplifting exit from corner base
        playTone(ctx, {
          type: 'sine',
          startFreq: 330,
          endFreq: 660,
          duration: 0.12,
          gain: 0.18,
        });
        playTone(ctx, {
          type: 'triangle',
          startFreq: 660,
          endFreq: 880,
          delay: 0.07,
          duration: 0.11,
          gain: 0.13,
        });
        break;
      }

      case 'bump': {
        // Punchy capture knock + drop sweep
        playTone(ctx, {
          type: 'sawtooth',
          startFreq: 240,
          endFreq: 76,
          duration: 0.19,
          gain: 0.17,
        });
        playTone(ctx, {
          type: 'sine',
          startFreq: 160,
          endFreq: 58,
          delay: 0.015,
          duration: 0.22,
          gain: 0.22,
        });
        break;
      }

      case 'unlock': {
        // Flash capture-gate golden padlock unlock shimmer
        playTone(ctx, {
          type: 'square',
          startFreq: 420,
          endFreq: 620,
          duration: 0.055,
          gain: 0.1,
          attack: 0.003,
        });
        [587.33, 880, 1174.66, 1479.98].forEach((freq, idx) => {
          playTone(ctx, {
            type: 'triangle',
            startFreq: freq,
            endFreq: freq * 1.015,
            delay: 0.045 + idx * 0.06,
            duration: 0.22,
            gain: 0.16,
          });
        });
        break;
      }

      case 'finish': {
        // Piece reached victory sanctuary
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          playTone(ctx, {
            type: 'sine',
            startFreq: freq,
            endFreq: freq,
            delay: idx * 0.085,
            duration: 0.2,
            gain: 0.17,
          });
        });
        break;
      }

      case 'emoji': {
        // Playful parabolic launch pop
        playTone(ctx, {
          type: 'sine',
          startFreq: 390,
          endFreq: 780,
          duration: 0.09,
          gain: 0.12,
        });
        playTone(ctx, {
          type: 'triangle',
          startFreq: 680,
          endFreq: 520,
          delay: 0.075,
          duration: 0.09,
          gain: 0.09,
        });
        break;
      }

      case 'victory': {
        // Royal fanfare chord progression + bass punch + shimmer
        const notes = [
          { f: 523.25, t: 0, dur: 0.32 },
          { f: 659.25, t: 0.08, dur: 0.32 },
          { f: 783.99, t: 0.16, dur: 0.34 },
          { f: 1046.5, t: 0.27, dur: 0.48 },
          { f: 880.0, t: 0.36, dur: 0.38 },
          { f: 1046.5, t: 0.47, dur: 0.5 },
          { f: 1318.51, t: 0.58, dur: 0.65 },
        ];
        notes.forEach(({ f, t, dur }) => {
          playTone(ctx, {
            type: 'triangle',
            startFreq: f,
            endFreq: f,
            delay: t,
            duration: dur,
            gain: 0.18,
            attack: 0.015,
          });
        });
        playTone(ctx, {
          type: 'sine',
          startFreq: 130.81,
          endFreq: 65.41,
          delay: 0,
          duration: 0.34,
          gain: 0.24,
        });
        [1567.98, 1760, 1975.53, 2093].forEach((freq, idx) => {
          playTone(ctx, {
            type: 'sine',
            startFreq: freq,
            endFreq: freq,
            delay: 0.28 + idx * 0.14,
            duration: 0.16,
            gain: 0.08,
          });
        });
        break;
      }

      default:
        break;
    }
  } catch {
    // Ignore audio context errors on restricted/headless environments
  }
}

export default { playLudoSound };
