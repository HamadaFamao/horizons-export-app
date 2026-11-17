import { Track } from 'livekit-client';

// Voice filter definitions (UI labels resolved via i18n keys s2.roomCore.voiceFilter_<id>)
export const VOICE_FILTERS = [
  { id: 'none', labelKey: 's2.roomCore.voiceFilter_none', emoji: '🎤' },
  { id: 'baby', labelKey: 's2.roomCore.voiceFilter_baby', emoji: '👶' },
  { id: 'chipmunk', labelKey: 's2.roomCore.voiceFilter_chipmunk', emoji: '🐿️' },
  { id: 'deep', labelKey: 's2.roomCore.voiceFilter_deep', emoji: '👹' },
  { id: 'echo', labelKey: 's2.roomCore.voiceFilter_echo', emoji: '🌊' },
  { id: 'radio', labelKey: 's2.roomCore.voiceFilter_radio', emoji: '📻' },
];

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
  let trackedRawStreams = new Set();
  let processedStream = null;
  let masterGainNode = null;
  let isMuted = false;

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

  const cleanupFilters = ({ closeAudioContext = true, stopTrackedStreams = false } = {}) => {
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

  const buildFilterGraph = (ctx, src, dest, filterId) => {
    const nodes = [];
    const oscs = [];

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.14;

    const master = ctx.createGain();
    master.gain.value = isMuted ? 0 : 1.0;

    if (filterId === 'baby') {
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 240;
      highpass.Q.value = 0.85;

      const midFormant = ctx.createBiquadFilter();
      midFormant.type = 'peaking';
      midFormant.frequency.value = 1900;
      midFormant.Q.value = 1.1;
      midFormant.gain.value = 4.5;

      const upperFormant = ctx.createBiquadFilter();
      upperFormant.type = 'peaking';
      upperFormant.frequency.value = 3100;
      upperFormant.Q.value = 1.35;
      upperFormant.gain.value = 6.5;

      const airShelf = ctx.createBiquadFilter();
      airShelf.type = 'highshelf';
      airShelf.frequency.value = 4400;
      airShelf.gain.value = 3.5;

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
      wetGain.gain.value = 0.38;

      src.connect(highpass);
      highpass.connect(midFormant);
      midFormant.connect(upperFormant);
      upperFormant.connect(airShelf);
      airShelf.connect(dryGain);
      airShelf.connect(shimmerDelay);
      shimmerDelay.connect(wetGain);
      dryGain.connect(compressor);
      wetGain.connect(compressor);
      compressor.connect(master);
      master.connect(dest);

      oscs.push(lfo);
      nodes.push(highpass, midFormant, upperFormant, airShelf, shimmerDelay, lfoDepth, dryGain, wetGain, compressor, master);
    } else if (filterId === 'chipmunk') {
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 420;
      highpass.Q.value = 1.05;

      const formantOne = ctx.createBiquadFilter();
      formantOne.type = 'peaking';
      formantOne.frequency.value = 1750;
      formantOne.Q.value = 1.25;
      formantOne.gain.value = 6.0;

      const formantTwo = ctx.createBiquadFilter();
      formantTwo.type = 'peaking';
      formantTwo.frequency.value = 3300;
      formantTwo.Q.value = 1.5;
      formantTwo.gain.value = 9.5;

      const flutterDelay = ctx.createDelay(0.1);
      flutterDelay.delayTime.value = 0.008;

      const lfo = ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.value = 16.0;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.0028;
      lfo.connect(lfoDepth);
      lfoDepth.connect(flutterDelay.delayTime);
      lfo.start();

      const limiter = ctx.createWaveShaper();
      limiter.curve = makeTanhCurve(1.4);
      limiter.oversample = '2x';

      src.connect(highpass);
      highpass.connect(formantOne);
      formantOne.connect(formantTwo);
      formantTwo.connect(flutterDelay);
      flutterDelay.connect(limiter);
      limiter.connect(compressor);
      compressor.connect(master);
      master.connect(dest);

      oscs.push(lfo);
      nodes.push(highpass, formantOne, formantTwo, flutterDelay, lfoDepth, limiter, compressor, master);
    } else if (filterId === 'deep') {
      const subBoost = ctx.createBiquadFilter();
      subBoost.type = 'lowshelf';
      subBoost.frequency.value = 165;
      subBoost.gain.value = 10.5;

      const bodyBoost = ctx.createBiquadFilter();
      bodyBoost.type = 'peaking';
      bodyBoost.frequency.value = 280;
      bodyBoost.Q.value = 1.0;
      bodyBoost.gain.value = 5.5;

      const darken = ctx.createBiquadFilter();
      darken.type = 'lowpass';
      darken.frequency.value = 1750;
      darken.Q.value = 0.85;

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
      wetGain.gain.value = 0.38;

      src.connect(subBoost);
      subBoost.connect(bodyBoost);
      bodyBoost.connect(darken);
      darken.connect(dryGain);
      darken.connect(thickDelay);
      thickDelay.connect(wetGain);
      dryGain.connect(compressor);
      wetGain.connect(compressor);
      compressor.connect(master);
      master.connect(dest);

      oscs.push(lfo);
      nodes.push(subBoost, bodyBoost, darken, thickDelay, lfoDepth, dryGain, wetGain, compressor, master);
    } else if (filterId === 'echo') {
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.28;

      const echoTone = ctx.createBiquadFilter();
      echoTone.type = 'lowpass';
      echoTone.frequency.value = 3200;

      const feedback = ctx.createGain();
      feedback.gain.value = 0.38;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.82;

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.45;

      src.connect(dryGain);
      src.connect(delay);
      delay.connect(echoTone);
      echoTone.connect(feedback);
      feedback.connect(delay);
      echoTone.connect(wetGain);
      dryGain.connect(compressor);
      wetGain.connect(compressor);
      compressor.connect(master);
      master.connect(dest);

      nodes.push(delay, echoTone, feedback, dryGain, wetGain, compressor, master);
    } else if (filterId === 'radio') {
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 460;
      highpass.Q.value = 0.9;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1650;
      bandpass.Q.value = 0.95;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 3400;
      lowpass.Q.value = 0.9;

      const distortion = ctx.createWaveShaper();
      distortion.curve = makeSoftClipCurve(16, 256);
      distortion.oversample = '2x';

      const makeup = ctx.createGain();
      makeup.gain.value = 1.45;

      src.connect(highpass);
      highpass.connect(bandpass);
      bandpass.connect(lowpass);
      lowpass.connect(distortion);
      distortion.connect(makeup);
      makeup.connect(compressor);
      compressor.connect(master);
      master.connect(dest);

      nodes.push(highpass, bandpass, lowpass, distortion, makeup, compressor, master);
    } else {
      src.connect(master);
      master.connect(dest);
      nodes.push(master);
    }

    return { nodes, oscs, master };
  };

  const applyVoiceFilter = async (filterId, micStream, externalAudioContext = null) => {
    const normalizedId = normalizeFilterId(filterId);

    if (normalizedId === 'none' || !micStream) {
      cleanupFilters({ closeAudioContext: true, stopTrackedStreams: false });
      return micStream;
    }

    cleanupFilters({ closeAudioContext: false, stopTrackedStreams: false });

    try {
      const ctx = externalAudioContext && externalAudioContext.state !== 'closed'
        ? externalAudioContext
        : getAudioContext();

      if (!ctx) return micStream;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      sourceNode = ctx.createMediaStreamSource(micStream);
      destinationNode = ctx.createMediaStreamDestination();

      const graph = buildFilterGraph(ctx, sourceNode, destinationNode, normalizedId);
      filterChain = graph.nodes;
      oscillatorNodes = graph.oscs;
      masterGainNode = graph.master;
      processedStream = destinationNode.stream;

      return processedStream;
    } catch (err) {
      console.error('[VOICE_FILTER_ERROR]', err);
      cleanupFilters({ closeAudioContext: false, stopTrackedStreams: false });
      return micStream;
    }
  };

  const setFilterMuted = (muted) => {
    isMuted = Boolean(muted);
    if (masterGainNode) {
      masterGainNode.gain.value = isMuted ? 0 : 1.0;
    }
  };

  const dispose = async () => {
    cleanupFilters({ closeAudioContext: false, stopTrackedStreams: true });
    await closeOwnedAudioContext();
  };

  return {
    applyVoiceFilter,
    cleanupFilters,
    setFilterMuted,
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
      filter = normalizeFilterId(nextFilter);
      if (!rawTrack || filter === 'none') {
        engine.cleanupFilters({ closeAudioContext: ownsEngine, stopTrackedStreams: false });
        processor.processedTrack = rawTrack || undefined;
        return;
      }

      rawStream = new MediaStream([rawTrack]);
      const outputStream = await engine.applyVoiceFilter(filter, rawStream, externalCtx);
      const outputTrack = outputStream?.getAudioTracks?.()?.[0];
      if (outputTrack && rawTrack && outputTrack !== rawTrack) {
        outputTrack.enabled = rawTrack.enabled;
      }
      processor.processedTrack = outputTrack || rawTrack;
    },

    async destroy() {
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

/**
 * Applies or removes a voice filter on the room's single Microphone publication.
 * Uses LiveKit's TrackProcessor / replaceTrack pipeline so duplicate Microphone tracks are never created.
 */
export async function applyLiveKitVoiceFilter(lkRoom, filterId) {
  const normalizedId = normalizeFilterId(filterId);

  if (typeof lkRoom?.setVoiceFilter === 'function') {
    await lkRoom.setVoiceFilter(normalizedId);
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
    roomEngine.cleanupFilters({ closeAudioContext: true, stopTrackedStreams: true });
    return { applied: true, filterId: 'none', mode: 'processor' };
  }

  if (typeof micTrack.setProcessor === 'function') {
    const processor = createVoiceFilterTrackProcessor(normalizedId);
    await micTrack.setProcessor(processor, false);
    return { applied: true, filterId: normalizedId, mode: 'processor' };
  }

  if (typeof micTrack.replaceTrack === 'function' && micTrack.mediaStreamTrack) {
    const outStream = await roomEngine.applyVoiceFilter(
      normalizedId,
      new MediaStream([micTrack.mediaStreamTrack])
    );
    const outTrack = outStream?.getAudioTracks?.()?.[0];
    if (outTrack && outTrack !== micTrack.mediaStreamTrack) {
      await micTrack.replaceTrack(outTrack, false);
    }
    return { applied: true, filterId: normalizedId, mode: 'replaceTrack' };
  }

  return { applied: false, filterId: normalizedId, mode: 'unsupported' };
}

export async function cleanupLiveKitVoiceFilter(lkRoom) {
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
