import { Track } from 'livekit-client';

// Voice filter definitions (UI labels resolved via i18n keys s2.roomCore.voiceFilter_<id>)
export const VOICE_FILTERS = [
  {
    id: 'none',
    labelKey: 's2.roomCore.voiceFilter_none',
    descKey: 's2.roomCore.voiceFilterDesc_none',
    emoji: '🎤',
    accent: '#38bdf8',
  },
  {
    id: 'baby',
    labelKey: 's2.roomCore.voiceFilter_baby',
    descKey: 's2.roomCore.voiceFilterDesc_baby',
    emoji: '👶',
    accent: '#f472b6',
  },
  {
    id: 'chipmunk',
    labelKey: 's2.roomCore.voiceFilter_chipmunk',
    descKey: 's2.roomCore.voiceFilterDesc_chipmunk',
    emoji: '🐿️',
    accent: '#fbbf24',
  },
  {
    id: 'deep',
    labelKey: 's2.roomCore.voiceFilter_deep',
    descKey: 's2.roomCore.voiceFilterDesc_deep',
    emoji: '👹',
    accent: '#a855f7',
  },
  {
    id: 'echo',
    labelKey: 's2.roomCore.voiceFilter_echo',
    descKey: 's2.roomCore.voiceFilterDesc_echo',
    emoji: '🌊',
    accent: '#22d3ee',
  },
  {
    id: 'radio',
    labelKey: 's2.roomCore.voiceFilter_radio',
    descKey: 's2.roomCore.voiceFilterDesc_radio',
    emoji: '📻',
    accent: '#fb7185',
  },
];

const PITCH_WORKLET_NAME = 'famo-pitch-shifter';
const MONITOR_GAIN_LEVEL = 0.85;
const workletRegistrationByContext = new WeakMap();

const PITCH_SHIFTER_WORKLET_CODE = `
class FamoPitchShifterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'pitchRatio',
        defaultValue: 1.0,
        minValue: 0.5,
        maxValue: 2.0,
        automationRate: 'a-rate',
      },
    ];
  }

  constructor() {
    super();
    this.bufferSize = 4096;
    this.bufferMask = 4095;
    this.channels = [];
    this.writeIndex = 0;
    this.phase = 0;
    this.stopped = false;

    const sr = typeof sampleRate === 'number' && sampleRate > 0 ? sampleRate : 48000;
    this.grainSize = Math.max(512, Math.min(3072, Math.round(sr * 0.056)));
    this.minDelay = 4;

    this.hannLutSize = 1024;
    this.hannLut = new Float32Array(this.hannLutSize);
    const twoPi = Math.PI * 2;
    for (let i = 0; i < this.hannLutSize; i += 1) {
      this.hannLut[i] = 0.5 * (1 - Math.cos((twoPi * i) / this.hannLutSize));
    }

    this.port.onmessage = (event) => {
      if (event && event.data && event.data.type === 'dispose') {
        this.stopped = true;
      }
    };
  }

  ensureChannels(count) {
    while (this.channels.length < count) {
      this.channels.push(new Float32Array(this.bufferSize));
    }
  }

  hannWindow(p) {
    const wrapped = p - Math.floor(p);
    const pos = wrapped * this.hannLutSize;
    const base = Math.floor(pos);
    const idx0 = base & (this.hannLutSize - 1);
    const idx1 = (idx0 + 1) & (this.hannLutSize - 1);
    const frac = pos - base;
    return this.hannLut[idx0] + (this.hannLut[idx1] - this.hannLut[idx0]) * frac;
  }

  readInterpolated(ring, delaySamples) {
    const readPos = this.writeIndex - delaySamples;
    const base = Math.floor(readPos);
    const frac = readPos - base;
    const idx0 = base & this.bufferMask;
    const idx1 = (base + 1) & this.bufferMask;
    const s0 = ring[idx0];
    const s1 = ring[idx1];
    return s0 + (s1 - s0) * frac;
  }

  process(inputs, outputs, parameters) {
    if (this.stopped) return false;
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outChannels = output.length;
    const inChannels = input ? input.length : 0;
    const frames = output[0].length;
    const activeChannels = Math.max(1, inChannels);
    this.ensureChannels(activeChannels);

    const ratioParam = parameters.pitchRatio;
    const ratioLen = ratioParam ? ratioParam.length : 0;

    for (let i = 0; i < frames; i += 1) {
      const rawRatio = ratioLen > 1 ? ratioParam[i] : (ratioLen === 1 ? ratioParam[0] : 1.0);
      const ratio = rawRatio < 0.5 ? 0.5 : (rawRatio > 2.0 ? 2.0 : rawRatio);

      const p0 = this.phase;
      const p1 = p0 >= 0.5 ? p0 - 0.5 : p0 + 0.5;
      const d0 = this.minDelay + p0 * this.grainSize;
      const d1 = this.minDelay + p1 * this.grainSize;
      const w0 = this.hannWindow(p0);
      const w1 = this.hannWindow(p1);

      for (let ch = 0; ch < activeChannels; ch += 1) {
        const ring = this.channels[ch];
        const inBuf = input && input[ch];
        ring[this.writeIndex] = inBuf ? inBuf[i] : 0;
      }

      if (Math.abs(ratio - 1.0) < 0.001) {
        for (let ch = 0; ch < outChannels; ch += 1) {
          const srcCh = ch < activeChannels ? ch : 0;
          const inBuf = input && input[srcCh];
          output[ch][i] = inBuf ? inBuf[i] : 0;
        }
      } else {
        for (let ch = 0; ch < outChannels; ch += 1) {
          const srcCh = ch < activeChannels ? ch : 0;
          const ring = this.channels[srcCh];
          const s0 = this.readInterpolated(ring, d0);
          const s1 = this.readInterpolated(ring, d1);
          output[ch][i] = s0 * w0 + s1 * w1;
        }
      }

      this.writeIndex = (this.writeIndex + 1) & this.bufferMask;
      let nextPhase = this.phase + (1.0 - ratio) / this.grainSize;
      nextPhase -= Math.floor(nextPhase);
      if (nextPhase >= 1.0) nextPhase -= 1.0;
      if (nextPhase < 0.0) nextPhase += 1.0;
      this.phase = nextPhase;
    }

    return true;
  }
}

registerProcessor('${PITCH_WORKLET_NAME}', FamoPitchShifterProcessor);
`;

function normalizeFilterId(filterId) {
  const clean = String(filterId || 'none').trim().toLowerCase();
  if (clean === 'off') return 'none';
  return VOICE_FILTERS.some((f) => f.id === clean) ? clean : 'none';
}

function makeSoftClipCurve(drive = 12, samples = 256) {
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + drive) * x * 20 * deg) / (Math.PI + drive * Math.abs(x));
  }
  return curve;
}

function makeTanhCurve(amount = 2.4, samples = 512) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(amount) || 1;
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * amount) / norm;
  }
  return curve;
}

function createHallImpulseResponse(ctx, durationSec = 1.35) {
  const sampleRate = ctx.sampleRate || 48000;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const channels = 2;
  const buffer = ctx.createBuffer(channels, length, sampleRate);
  const preDelaySamples = Math.floor(sampleRate * 0.014);
  let seed = 0x5f3759df;
  const nextNoise = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < channels; ch += 1) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    const span = Math.max(1, length - preDelaySamples);
    for (let i = preDelaySamples; i < length; i += 1) {
      const progress = (i - preDelaySamples) / span;
      const decay = Math.exp(-5.0 * progress) * (1 - progress);
      const raw = nextNoise();
      lp = lp * 0.62 + raw * 0.38;
      data[i] = lp * decay * 0.45;
    }
    const taps = ch === 0 ? [0.018, 0.031, 0.047, 0.068] : [0.022, 0.037, 0.053, 0.074];
    taps.forEach((sec, idx) => {
      const tapIndex = Math.floor(sec * sampleRate);
      if (tapIndex < length) {
        data[tapIndex] += (idx % 2 === 0 ? 1 : -1) * (0.28 / (idx + 1));
      }
    });
  }

  return buffer;
}

function supportsPitchWorklet(ctx) {
  return Boolean(
    ctx &&
    ctx.state !== 'closed' &&
    ctx.audioWorklet &&
    typeof ctx.audioWorklet.addModule === 'function' &&
    typeof AudioWorkletNode === 'function' &&
    typeof Blob === 'function' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  );
}

async function ensurePitchShifterWorklet(ctx) {
  if (!supportsPitchWorklet(ctx)) return false;
  if (workletRegistrationByContext.has(ctx)) {
    return workletRegistrationByContext.get(ctx);
  }

  const loadPromise = (async () => {
    let blobUrl = null;
    try {
      const blob = new Blob([PITCH_SHIFTER_WORKLET_CODE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      return true;
    } catch {
      return false;
    } finally {
      if (blobUrl && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore revoke failure
        }
      }
    }
  })();

  workletRegistrationByContext.set(ctx, loadPromise);
  return loadPromise;
}

function createPitchWorkletNode(ctx, pitchRatio) {
  try {
    return new AudioWorkletNode(ctx, PITCH_WORKLET_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      parameterData: { pitchRatio },
    });
  } catch {
    return null;
  }
}

function stopMediaStreamTracks(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.enabled = false;
      } catch {
        // Ignore disabled error
      }
      try {
        track.stop();
      } catch {
        // Ignore stop error
      }
    });
  } catch {
    // Ignore stream error
  }
}

// Each media session owns its graph; Room and Live cannot tear down each other.
export function createVoiceFilterEngine() {
  let audioContext = null;
  let sourceNode = null;
  let destinationNode = null;
  let filterChain = [];
  let oscillatorNodes = [];
  let workletNodes = [];
  let convolverNodes = [];
  let feedbackNodes = [];
  let trackedRawStreams = new Set();
  let processedStream = null;
  let masterGainNode = null;
  let monitorGainNode = null;
  let isMuted = false;
  let monitorEnabled = false;
  let applySeq = 0;

  const getAudioContext = () => {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioContext || audioContext.state === 'closed') {
      audioContext = new Ctx();
    }
    return audioContext;
  };

  const closeOwnedAudioContext = async () => {
    const ctx = audioContext;
    audioContext = null;
    if (ctx && ctx.state !== 'closed') {
      try {
        await ctx.close();
      } catch {
        // Ignore close errors on already-closing AudioContext
      }
    }
  };

  const trackRawStream = (stream) => {
    if (stream && typeof stream.getTracks === 'function') {
      trackedRawStreams.add(stream);
    }
  };

  const releaseTrackedRawStreams = () => {
    trackedRawStreams.forEach((stream) => stopMediaStreamTracks(stream));
    trackedRawStreams.clear();
  };

  const teardownGraph = ({
    closeAudioContext = true,
    stopTrackedStreams = false,
    preserveMonitor = false,
    invalidatePending = true,
  } = {}) => {
    if (invalidatePending) {
      applySeq += 1;
    }

    if (monitorGainNode) {
      try {
        monitorGainNode.gain.value = 0;
      } catch {
        // Ignore gain reset error
      }
      try {
        monitorGainNode.disconnect();
      } catch {
        // Ignore monitor disconnect error
      }
      monitorGainNode = null;
    }
    if (!preserveMonitor) {
      monitorEnabled = false;
    }

    feedbackNodes.forEach((gainNode) => {
      try {
        gainNode.gain.value = 0;
      } catch {
        // Ignore feedback zero error
      }
    });
    feedbackNodes = [];

    convolverNodes.forEach((convolver) => {
      try {
        convolver.buffer = null;
      } catch {
        // Ignore convolver buffer release error
      }
    });
    convolverNodes = [];

    workletNodes.forEach((worklet) => {
      try {
        worklet.port?.postMessage?.({ type: 'dispose' });
      } catch {
        // Ignore worklet port dispose error
      }
    });
    workletNodes = [];

    oscillatorNodes.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // Ignore already-stopped oscillator
      }
      try {
        osc.disconnect();
      } catch {
        // Ignore disconnect error
      }
    });
    oscillatorNodes = [];

    filterChain.forEach((node) => {
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect error
      }
    });
    filterChain = [];

    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {
        // Ignore source disconnect error
      }
      sourceNode = null;
    }

    if (destinationNode) {
      try {
        destinationNode.disconnect();
      } catch {
        // Ignore destination disconnect error
      }
      destinationNode = null;
    }

    if (processedStream) {
      stopMediaStreamTracks(processedStream);
      processedStream = null;
    }

    masterGainNode = null;

    if (stopTrackedStreams) {
      releaseTrackedRawStreams();
    }

    if (closeAudioContext && audioContext) {
      void closeOwnedAudioContext();
    }
  };

  const cleanupFilters = ({ closeAudioContext = true, stopTrackedStreams = false } = {}) => {
    teardownGraph({
      closeAudioContext,
      stopTrackedStreams,
      preserveMonitor: false,
      invalidatePending: true,
    });
  };

  const buildFilterGraph = (ctx, src, dest, filterId, workletReady) => {
    const nodes = [];
    const oscs = [];
    const worklets = [];
    const convolvers = [];
    const feedbacks = [];

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 16;
    compressor.ratio.value = 4.5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    const master = ctx.createGain();
    master.gain.value = isMuted ? 0 : 1.0;

    let monitorGain = null;
    if (ctx.destination && typeof ctx.createGain === 'function') {
      monitorGain = ctx.createGain();
      monitorGain.gain.value = monitorEnabled ? MONITOR_GAIN_LEVEL : 0;
      master.connect(monitorGain);
      monitorGain.connect(ctx.destination);
      nodes.push(monitorGain);
    }

    if (filterId === 'none') {
      src.connect(master);
      master.connect(dest);
      nodes.push(master);
      return { nodes, oscs, worklets, convolvers, feedbacks, master, monitorGain };
    }

    const inputHpf = ctx.createBiquadFilter();
    inputHpf.type = 'highpass';
    inputHpf.frequency.value = 70;
    inputHpf.Q.value = 0.707;
    src.connect(inputHpf);
    nodes.push(inputHpf);

    if (filterId === 'baby') {
      const pitchNode = workletReady ? createPitchWorkletNode(ctx, 1.30) : null;

      const brightHpf = ctx.createBiquadFilter();
      brightHpf.type = 'highpass';
      brightHpf.frequency.value = 180;
      brightHpf.Q.value = 0.85;

      const presencePeak = ctx.createBiquadFilter();
      presencePeak.type = 'peaking';
      presencePeak.frequency.value = 2400;
      presencePeak.Q.value = 1.1;
      presencePeak.gain.value = 3.5;

      const airShelf = ctx.createBiquadFilter();
      airShelf.type = 'highshelf';
      airShelf.frequency.value = 5500;
      airShelf.gain.value = 2.5;

      if (pitchNode) {
        inputHpf.connect(pitchNode);
        pitchNode.connect(brightHpf);
        brightHpf.connect(presencePeak);
        presencePeak.connect(airShelf);
        airShelf.connect(compressor);
        worklets.push(pitchNode);
        nodes.push(pitchNode, brightHpf, presencePeak, airShelf);
      } else {
        const midFormant = ctx.createBiquadFilter();
        midFormant.type = 'peaking';
        midFormant.frequency.value = 1900;
        midFormant.Q.value = 1.1;
        midFormant.gain.value = 4.5;

        const shimmerDelay = ctx.createDelay(0.1);
        shimmerDelay.delayTime.value = 0.012;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 5.2;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.0018;
        lfo.connect(lfoDepth);
        lfoDepth.connect(shimmerDelay.delayTime);
        lfo.start();

        const dryGain = ctx.createGain();
        dryGain.gain.value = 0.72;
        const wetGain = ctx.createGain();
        wetGain.gain.value = 0.36;

        inputHpf.connect(brightHpf);
        brightHpf.connect(midFormant);
        midFormant.connect(presencePeak);
        presencePeak.connect(airShelf);
        airShelf.connect(dryGain);
        airShelf.connect(shimmerDelay);
        shimmerDelay.connect(wetGain);
        dryGain.connect(compressor);
        wetGain.connect(compressor);

        oscs.push(lfo);
        nodes.push(brightHpf, midFormant, presencePeak, airShelf, shimmerDelay, lfoDepth, dryGain, wetGain);
      }

      compressor.connect(master);
      master.connect(dest);
      nodes.push(compressor, master);
    } else if (filterId === 'chipmunk') {
      const pitchNode = workletReady ? createPitchWorkletNode(ctx, 1.63) : null;

      const brightHpf = ctx.createBiquadFilter();
      brightHpf.type = 'highpass';
      brightHpf.frequency.value = 280;
      brightHpf.Q.value = 0.9;

      const presencePeak = ctx.createBiquadFilter();
      presencePeak.type = 'peaking';
      presencePeak.frequency.value = 3100;
      presencePeak.Q.value = 1.2;
      presencePeak.gain.value = 4.5;

      const smoothLpf = ctx.createBiquadFilter();
      smoothLpf.type = 'lowpass';
      smoothLpf.frequency.value = 7800;
      smoothLpf.Q.value = 0.8;

      const softShaper = ctx.createWaveShaper();
      softShaper.curve = makeTanhCurve(1.4, 512);
      softShaper.oversample = '2x';

      if (pitchNode) {
        inputHpf.connect(pitchNode);
        pitchNode.connect(brightHpf);
        brightHpf.connect(presencePeak);
        presencePeak.connect(smoothLpf);
        smoothLpf.connect(softShaper);
        softShaper.connect(compressor);
        worklets.push(pitchNode);
        nodes.push(pitchNode, brightHpf, presencePeak, smoothLpf, softShaper);
      } else {
        const formantOne = ctx.createBiquadFilter();
        formantOne.type = 'peaking';
        formantOne.frequency.value = 1750;
        formantOne.Q.value = 1.25;
        formantOne.gain.value = 6.0;

        const flutterDelay = ctx.createDelay(0.1);
        flutterDelay.delayTime.value = 0.008;

        const lfo = ctx.createOscillator();
        lfo.type = 'triangle';
        lfo.frequency.value = 16.0;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.0026;
        lfo.connect(lfoDepth);
        lfoDepth.connect(flutterDelay.delayTime);
        lfo.start();

        inputHpf.connect(brightHpf);
        brightHpf.connect(formantOne);
        formantOne.connect(presencePeak);
        presencePeak.connect(smoothLpf);
        smoothLpf.connect(flutterDelay);
        flutterDelay.connect(softShaper);
        softShaper.connect(compressor);

        oscs.push(lfo);
        nodes.push(brightHpf, formantOne, presencePeak, smoothLpf, flutterDelay, lfoDepth, softShaper);
      }

      compressor.connect(master);
      master.connect(dest);
      nodes.push(compressor, master);
    } else if (filterId === 'deep') {
      const pitchNode = workletReady ? createPitchWorkletNode(ctx, 0.72) : null;

      const chestShelf = ctx.createBiquadFilter();
      chestShelf.type = 'lowshelf';
      chestShelf.frequency.value = 145;
      chestShelf.gain.value = 6.0;

      const clarityPeak = ctx.createBiquadFilter();
      clarityPeak.type = 'peaking';
      clarityPeak.frequency.value = 2200;
      clarityPeak.Q.value = 1.0;
      clarityPeak.gain.value = 2.5;

      const warmSat = ctx.createWaveShaper();
      warmSat.curve = makeTanhCurve(1.35, 512);
      warmSat.oversample = '2x';

      if (pitchNode) {
        inputHpf.connect(pitchNode);
        pitchNode.connect(chestShelf);
        chestShelf.connect(clarityPeak);
        clarityPeak.connect(warmSat);
        warmSat.connect(compressor);
        worklets.push(pitchNode);
        nodes.push(pitchNode, chestShelf, clarityPeak, warmSat);
      } else {
        const bodyBoost = ctx.createBiquadFilter();
        bodyBoost.type = 'peaking';
        bodyBoost.frequency.value = 260;
        bodyBoost.Q.value = 1.0;
        bodyBoost.gain.value = 4.5;

        const darkenLpf = ctx.createBiquadFilter();
        darkenLpf.type = 'lowpass';
        darkenLpf.frequency.value = 1850;
        darkenLpf.Q.value = 0.85;

        const thickDelay = ctx.createDelay(0.1);
        thickDelay.delayTime.value = 0.018;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 3.4;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.0018;
        lfo.connect(lfoDepth);
        lfoDepth.connect(thickDelay.delayTime);
        lfo.start();

        const dryGain = ctx.createGain();
        dryGain.gain.value = 0.82;
        const wetGain = ctx.createGain();
        wetGain.gain.value = 0.36;

        inputHpf.connect(chestShelf);
        chestShelf.connect(bodyBoost);
        bodyBoost.connect(clarityPeak);
        clarityPeak.connect(darkenLpf);
        darkenLpf.connect(dryGain);
        darkenLpf.connect(thickDelay);
        thickDelay.connect(wetGain);
        dryGain.connect(warmSat);
        wetGain.connect(warmSat);
        warmSat.connect(compressor);

        oscs.push(lfo);
        nodes.push(chestShelf, bodyBoost, clarityPeak, darkenLpf, thickDelay, lfoDepth, dryGain, wetGain, warmSat);
      }

      compressor.connect(master);
      master.connect(dest);
      nodes.push(compressor, master);
    } else if (filterId === 'echo') {
      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.86;
      inputHpf.connect(dryGain);
      dryGain.connect(compressor);

      const delay1 = ctx.createDelay(1.0);
      delay1.delayTime.value = 0.185;
      const slapLpf1 = ctx.createBiquadFilter();
      slapLpf1.type = 'lowpass';
      slapLpf1.frequency.value = 3400;
      slapLpf1.Q.value = 0.7;
      const feedback1 = ctx.createGain();
      feedback1.gain.value = 0.28;

      const delay2 = ctx.createDelay(1.0);
      delay2.delayTime.value = 0.34;
      const slapLpf2 = ctx.createBiquadFilter();
      slapLpf2.type = 'lowpass';
      slapLpf2.frequency.value = 3000;
      slapLpf2.Q.value = 0.7;
      const tap2Mix = ctx.createGain();
      tap2Mix.gain.value = 0.55;

      const slapbackGain = ctx.createGain();
      let hasConvolver = false;

      if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
        try {
          const convolver = ctx.createConvolver();
          convolver.buffer = createHallImpulseResponse(ctx, 1.35);
          const reverbTone = ctx.createBiquadFilter();
          reverbTone.type = 'lowpass';
          reverbTone.frequency.value = 4800;
          reverbTone.Q.value = 0.7;
          const reverbGain = ctx.createGain();
          reverbGain.gain.value = 0.36;

          inputHpf.connect(convolver);
          convolver.connect(reverbTone);
          reverbTone.connect(reverbGain);
          reverbGain.connect(compressor);

          convolvers.push(convolver);
          nodes.push(convolver, reverbTone, reverbGain);
          hasConvolver = true;
        } catch {
          hasConvolver = false;
        }
      }

      slapbackGain.gain.value = hasConvolver ? 0.24 : 0.42;

      inputHpf.connect(delay1);
      delay1.connect(slapLpf1);
      slapLpf1.connect(feedback1);
      feedback1.connect(delay1);
      slapLpf1.connect(slapbackGain);

      inputHpf.connect(delay2);
      delay2.connect(slapLpf2);
      slapLpf2.connect(tap2Mix);
      tap2Mix.connect(slapbackGain);

      slapbackGain.connect(compressor);
      compressor.connect(master);
      master.connect(dest);

      feedbacks.push(feedback1);
      nodes.push(
        dryGain,
        delay1,
        slapLpf1,
        feedback1,
        delay2,
        slapLpf2,
        tap2Mix,
        slapbackGain,
        compressor,
        master
      );
    } else if (filterId === 'radio') {
      const radioHpf = ctx.createBiquadFilter();
      radioHpf.type = 'highpass';
      radioHpf.frequency.value = 380;
      radioHpf.Q.value = 0.95;

      const midPeak = ctx.createBiquadFilter();
      midPeak.type = 'peaking';
      midPeak.frequency.value = 1450;
      midPeak.Q.value = 1.35;
      midPeak.gain.value = 5.5;

      const radioLpf = ctx.createBiquadFilter();
      radioLpf.type = 'lowpass';
      radioLpf.frequency.value = 3100;
      radioLpf.Q.value = 0.95;

      const softClip = ctx.createWaveShaper();
      softClip.curve = makeSoftClipCurve(16, 256);
      softClip.oversample = '2x';

      const agc = ctx.createDynamicsCompressor();
      agc.threshold.value = -24;
      agc.knee.value = 12;
      agc.ratio.value = 8;
      agc.attack.value = 0.003;
      agc.release.value = 0.12;

      const makeup = ctx.createGain();
      makeup.gain.value = 1.4;

      compressor.threshold.value = -4;
      compressor.knee.value = 4;
      compressor.ratio.value = 12;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.08;

      inputHpf.connect(radioHpf);
      radioHpf.connect(midPeak);
      midPeak.connect(radioLpf);
      radioLpf.connect(softClip);
      softClip.connect(agc);
      agc.connect(makeup);
      makeup.connect(compressor);
      compressor.connect(master);
      master.connect(dest);

      nodes.push(radioHpf, midPeak, radioLpf, softClip, agc, makeup, compressor, master);
    } else {
      inputHpf.connect(master);
      master.connect(dest);
      nodes.push(master);
    }

    return { nodes, oscs, worklets, convolvers, feedbacks, master, monitorGain };
  };

  const applyVoiceFilter = async (filterId, micStream, externalAudioContext = null) => {
    const normalizedId = normalizeFilterId(filterId);
    const seq = ++applySeq;

    if (normalizedId === 'none' || !micStream) {
      teardownGraph({
        closeAudioContext: true,
        stopTrackedStreams: false,
        preserveMonitor: false,
        invalidatePending: false,
      });
      return micStream;
    }

    teardownGraph({
      closeAudioContext: false,
      stopTrackedStreams: false,
      preserveMonitor: true,
      invalidatePending: false,
    });

    try {
      const ctx = externalAudioContext && externalAudioContext.state !== 'closed'
        ? externalAudioContext
        : getAudioContext();

      if (!ctx) return micStream;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      if (seq !== applySeq || ctx.state === 'closed') {
        return micStream;
      }

      const needsPitch =
        normalizedId === 'baby' || normalizedId === 'chipmunk' || normalizedId === 'deep';
      const workletReady = needsPitch ? await ensurePitchShifterWorklet(ctx) : false;

      if (seq !== applySeq || ctx.state === 'closed') {
        return micStream;
      }

      sourceNode = ctx.createMediaStreamSource(micStream);
      destinationNode = ctx.createMediaStreamDestination();

      const graph = buildFilterGraph(ctx, sourceNode, destinationNode, normalizedId, workletReady);
      filterChain = graph.nodes;
      oscillatorNodes = graph.oscs;
      workletNodes = graph.worklets;
      convolverNodes = graph.convolvers;
      feedbackNodes = graph.feedbacks;
      masterGainNode = graph.master;
      monitorGainNode = graph.monitorGain;
      processedStream = destinationNode.stream;

      return processedStream;
    } catch (err) {
      console.error('[VOICE_FILTER_ERROR]', err);
      if (seq === applySeq) {
        teardownGraph({
          closeAudioContext: false,
          stopTrackedStreams: false,
          preserveMonitor: true,
          invalidatePending: false,
        });
      }
      return micStream;
    }
  };

  const setFilterMuted = (muted) => {
    isMuted = Boolean(muted);
    if (masterGainNode) {
      masterGainNode.gain.value = isMuted ? 0 : 1.0;
    }
  };

  const setMonitorEnabled = (enabled) => {
    monitorEnabled = Boolean(enabled);
    if (monitorGainNode) {
      monitorGainNode.gain.value = monitorEnabled ? MONITOR_GAIN_LEVEL : 0;
    }
    return monitorEnabled;
  };

  const getMonitorEnabled = () => monitorEnabled;

  const dispose = async () => {
    teardownGraph({
      closeAudioContext: false,
      stopTrackedStreams: true,
      preserveMonitor: false,
      invalidatePending: true,
    });
    await closeOwnedAudioContext();
  };

  return {
    applyVoiceFilter,
    cleanupFilters,
    setFilterMuted,
    setMonitorEnabled,
    getMonitorEnabled,
    getAudioContext,
    trackRawStream,
    releaseTrackedRawStreams,
    dispose,
  };
}

/**
 * LiveKit TrackProcessor wrapper backed by clean Web Audio filter nodes.
 * Processes the single active Microphone LocalAudioTrack in place with zero duplicate publications.
 */
export function createVoiceFilterTrackProcessor(initialFilter = 'none', sharedEngine = null) {
  const engine = sharedEngine || createVoiceFilterEngine();
  const ownsEngine = !sharedEngine;
  let filter = normalizeFilterId(initialFilter);
  let rawTrack = null;
  let rawStream = null;
  let externalCtx = null;
  let configureSeq = 0;

  const processor = {
    name: 'famo-voice-filter',
    processedTrack: undefined,

    async init(options = {}) {
      rawTrack = options.track || null;
      externalCtx = options.audioContext || null;
      await processor.configure(filter);
    },

    async restart(options = {}) {
      await processor.destroy();
      await processor.init(options);
    },

    async configure(nextFilter) {
      const seq = ++configureSeq;
      filter = normalizeFilterId(nextFilter);
      if (!rawTrack || filter === 'none') {
        engine.cleanupFilters({ closeAudioContext: ownsEngine, stopTrackedStreams: false });
        processor.processedTrack = rawTrack || undefined;
        return;
      }

      rawStream = new MediaStream([rawTrack]);
      const outputStream = await engine.applyVoiceFilter(filter, rawStream, externalCtx);
      if (seq !== configureSeq || !rawTrack) {
        return;
      }

      const outputTrack = outputStream?.getAudioTracks?.()?.[0];
      if (outputTrack && rawTrack && outputTrack !== rawTrack) {
        outputTrack.enabled = rawTrack.enabled;
      }
      processor.processedTrack = outputTrack || rawTrack;
    },

    async destroy() {
      configureSeq += 1;
      rawStream = null;
      rawTrack = null;
      externalCtx = null;
      processor.processedTrack = undefined;
      if (ownsEngine) {
        await engine.dispose();
      } else {
        engine.cleanupFilters({ closeAudioContext: true, stopTrackedStreams: false });
      }
    },
  };

  return processor;
}

const roomEngine = createVoiceFilterEngine();

export const applyVoiceFilter = (...args) => roomEngine.applyVoiceFilter(...args);
export const cleanupFilters = (opts) => roomEngine.cleanupFilters(opts);
export const setFilterMuted = (value) => roomEngine.setFilterMuted(value);
export const getAudioContext = () => roomEngine.getAudioContext();
export const disposeVoiceFilters = () => roomEngine.dispose();

const liveKitRequestSeqByRoom = new WeakMap();
let fallbackLiveKitRequestSeq = 0;

function nextLiveKitRequestSeq(lkRoom) {
  if (lkRoom && typeof lkRoom === 'object') {
    const next = (liveKitRequestSeqByRoom.get(lkRoom) || 0) + 1;
    liveKitRequestSeqByRoom.set(lkRoom, next);
    return next;
  }
  fallbackLiveKitRequestSeq += 1;
  return fallbackLiveKitRequestSeq;
}

function getLiveKitRequestSeq(lkRoom) {
  if (lkRoom && typeof lkRoom === 'object') {
    return liveKitRequestSeqByRoom.get(lkRoom) || 0;
  }
  return fallbackLiveKitRequestSeq;
}

/**
 * Applies or removes a voice filter on the room's single Microphone publication.
 * Uses LiveKit's TrackProcessor / replaceTrack pipeline so duplicate Microphone tracks are never created.
 */
export async function applyLiveKitVoiceFilter(lkRoom, filterId) {
  const normalizedId = normalizeFilterId(filterId);
  const requestSeq = nextLiveKitRequestSeq(lkRoom);
  const isCurrent = () => getLiveKitRequestSeq(lkRoom) === requestSeq;

  if (typeof lkRoom?.setVoiceFilter === 'function') {
    await lkRoom.setVoiceFilter(normalizedId);
    if (!isCurrent()) {
      return { applied: false, filterId: normalizedId, mode: 'superseded' };
    }
    return { applied: true, filterId: normalizedId, mode: 'room' };
  }

  const micPub = lkRoom?.localParticipant?.getTrackPublication?.(Track.Source.Microphone);
  const micTrack = micPub?.track;

  if (!micTrack) {
    if (normalizedId === 'none') {
      roomEngine.cleanupFilters({ closeAudioContext: true, stopTrackedStreams: true });
    }
    return { applied: false, filterId: normalizedId, mode: 'none' };
  }

  if (normalizedId === 'none') {
    if (typeof micTrack.stopProcessor === 'function') {
      await micTrack.stopProcessor(false).catch(() => {});
    }
    if (!isCurrent()) {
      return { applied: false, filterId: 'none', mode: 'superseded' };
    }
    roomEngine.cleanupFilters({ closeAudioContext: true, stopTrackedStreams: true });
    return { applied: true, filterId: 'none', mode: 'processor' };
  }

  if (typeof micTrack.setProcessor === 'function') {
    const processor = createVoiceFilterTrackProcessor(normalizedId);
    await micTrack.setProcessor(processor, false);
    if (!isCurrent()) {
      if (micTrack.processor === processor && typeof micTrack.stopProcessor === 'function') {
        await micTrack.stopProcessor(false).catch(() => {});
      } else {
        await processor.destroy().catch(() => {});
      }
      return { applied: false, filterId: normalizedId, mode: 'superseded' };
    }
    return { applied: true, filterId: normalizedId, mode: 'processor' };
  }

  if (typeof micTrack.replaceTrack === 'function' && micTrack.mediaStreamTrack) {
    const outStream = await roomEngine.applyVoiceFilter(
      normalizedId,
      new MediaStream([micTrack.mediaStreamTrack])
    );
    if (!isCurrent()) {
      return { applied: false, filterId: normalizedId, mode: 'superseded' };
    }
    const outTrack = outStream?.getAudioTracks?.()?.[0];
    if (outTrack && outTrack !== micTrack.mediaStreamTrack) {
      await micTrack.replaceTrack(outTrack, false);
    }
    if (!isCurrent()) {
      return { applied: false, filterId: normalizedId, mode: 'superseded' };
    }
    return { applied: true, filterId: normalizedId, mode: 'replaceTrack' };
  }

  return { applied: false, filterId: normalizedId, mode: 'unsupported' };
}

export async function cleanupLiveKitVoiceFilter(lkRoom) {
  nextLiveKitRequestSeq(lkRoom);
  try {
    const micPub = lkRoom?.localParticipant?.getTrackPublication?.(Track.Source.Microphone);
    const micTrack = micPub?.track;
    if (micTrack && typeof micTrack.stopProcessor === 'function') {
      await micTrack.stopProcessor(false).catch(() => {});
    }
  } finally {
    await roomEngine.dispose();
  }
}
