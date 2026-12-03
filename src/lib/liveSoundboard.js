// Synthesized zero-latency soundboard pads for Live Broadcasts & Podcast Studio.

export const SOUNDBOARD_PADS = [
  { id: 'applause', icon: '👏', labelAr: 'تصفيق', labelEn: 'Applause', color: '#f43f5e' },
  { id: 'laugh', icon: '😂', labelAr: 'ضحك', labelEn: 'Laugh', color: '#f59e0b' },
  { id: 'drumroll', icon: '🥁', labelAr: 'طبل حماس', labelEn: 'Drumroll', color: '#8b5cf6' },
  { id: 'airhorn', icon: '📣', labelAr: 'بوق حماس', labelEn: 'Airhorn', color: '#ef4444' },
  { id: 'rimshot', icon: '✨', labelAr: 'نكتة', labelEn: 'Rimshot', color: '#06b6d4' },
  { id: 'cheer', icon: '🎉', labelAr: 'احتفال', labelEn: 'Cheer', color: '#10b981' },
  { id: 'heartbeat', icon: '💓', labelAr: 'نبض ترقب', labelEn: 'Heartbeat', color: '#ec4899' },
  { id: 'tada', icon: '🏆', labelAr: 'تتويج', labelEn: 'Ta-da', color: '#eab308' },
];

function createNoiseBuffer(ctx, durationSec = 1.2) {
  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function connectTargets(node, destinations) {
  for (const dest of destinations) {
    if (!dest) continue;
    try {
      node.connect(dest);
    } catch {
      /* ignore disconnected destination */
    }
  }
}

export async function playSynthesizedSfx(
  sfxId,
  { audioContext = null, destinations = [], volume = 0.85 } = {}
) {
  if (typeof window === 'undefined') return false;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audioContext && !Ctx) return false;

  let ownsContext = false;
  let ctx = audioContext;
  if (!ctx || ctx.state === 'closed') {
    ctx = new Ctx();
    ownsContext = true;
  }

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch {
    return false;
  }

  const outGain = ctx.createGain();
  outGain.gain.value = Math.max(0.05, Math.min(1, Number(volume) || 0.85));
  const targets = destinations.filter(Boolean);
  if (targets.length === 0) {
    connectTargets(outGain, [ctx.destination]);
  } else {
    connectTargets(outGain, targets);
  }

  const now = ctx.currentTime;
  let maxStopOffset = 1.2;

  const tone = (freq, startOffset, dur, type = 'triangle', peak = 0.25, endFreq = null) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + startOffset + dur);
    }
    g.gain.setValueAtTime(0.0001, now + startOffset);
    g.gain.linearRampToValueAtTime(peak, now + startOffset + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + startOffset + dur);
    osc.connect(g);
    g.connect(outGain);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + dur + 0.03);
    maxStopOffset = Math.max(maxStopOffset, startOffset + dur + 0.05);
  };

  const noise = (startOffset, dur, filterType = 'bandpass', freq = 1400, q = 1.5, peak = 0.22) => {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, dur + 0.05);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now + startOffset);
    filter.Q.setValueAtTime(q, now + startOffset);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now + startOffset);
    g.gain.linearRampToValueAtTime(peak, now + startOffset + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, now + startOffset + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(outGain);
    src.start(now + startOffset);
    src.stop(now + startOffset + dur + 0.02);
    maxStopOffset = Math.max(maxStopOffset, startOffset + dur + 0.04);
  };

  switch (sfxId) {
    case 'applause': {
      for (let i = 0; i < 9; i += 1) {
        noise(i * 0.11 + (i % 2) * 0.02, 0.14, 'bandpass', 1500 + (i % 3) * 350, 1.2, 0.26);
      }
      noise(0.05, 1.15, 'bandpass', 1200, 0.8, 0.18);
      break;
    }
    case 'laugh': {
      [0, 0.16, 0.32, 0.48].forEach((off, idx) => {
        tone(440 - idx * 35, off, 0.13, 'triangle', 0.22, 310 - idx * 25);
        tone(660 - idx * 45, off + 0.02, 0.11, 'sine', 0.12, 460 - idx * 30);
      });
      break;
    }
    case 'drumroll': {
      for (let i = 0; i < 14; i += 1) {
        const t = i * 0.075;
        noise(t, 0.07, 'lowpass', 720, 1.1, 0.14 + i * 0.01);
        tone(110 + (i % 2) * 18, t, 0.06, 'sine', 0.16, 75);
      }
      noise(1.08, 0.55, 'highpass', 1800, 0.7, 0.28);
      break;
    }
    case 'airhorn': {
      [0, 0.28].forEach((off, idx) => {
        const dur = idx === 0 ? 0.22 : 0.62;
        tone(466, off, dur, 'sawtooth', 0.16);
        tone(587, off, dur, 'sawtooth', 0.15);
        tone(698, off, dur, 'square', 0.1);
      });
      break;
    }
    case 'rimshot': {
      tone(145, 0, 0.1, 'sine', 0.32, 70);
      noise(0.14, 0.08, 'highpass', 1200, 1, 0.24);
      noise(0.28, 0.6, 'highpass', 3200, 0.7, 0.28);
      tone(980, 0.28, 0.45, 'triangle', 0.12);
      break;
    }
    case 'cheer': {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        tone(f, idx * 0.07, 0.48, 'triangle', 0.2);
      });
      noise(0.12, 0.85, 'bandpass', 1700, 1.0, 0.16);
      break;
    }
    case 'heartbeat': {
      [0, 0.52].forEach((base) => {
        tone(76, base, 0.14, 'sine', 0.45, 42);
        tone(64, base + 0.18, 0.18, 'sine', 0.38, 38);
      });
      break;
    }
    case 'tada':
    default: {
      tone(523.25, 0, 0.16, 'triangle', 0.24);
      tone(659.25, 0.12, 0.16, 'triangle', 0.24);
      tone(783.99, 0.24, 0.68, 'triangle', 0.28);
      tone(1046.5, 0.24, 0.68, 'sine', 0.22);
      break;
    }
  }

  if (ownsContext) {
    setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        /* ignore */
      }
    }, Math.ceil((maxStopOffset + 0.2) * 1000));
  }

  return true;
}
