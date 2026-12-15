export const MAX_PUBLIC_CLIP_SECONDS = 30;

/**
 * Encodes a Web Audio `AudioBuffer` into a valid 16-bit PCM WAV `ArrayBuffer`.
 * Pure & deterministic so it runs cleanly in both browser and Node unit tests.
 */
export function encodeAudioBufferToWav(audioBuffer) {
  const numChannels = Math.min(2, Math.max(1, Number(audioBuffer?.numberOfChannels) || 1));
  const sampleRate = Math.max(8000, Math.round(Number(audioBuffer?.sampleRate) || 44100));
  const length = Math.max(0, Number(audioBuffer?.length) || 0);
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channelArrays = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channelArrays.push(audioBuffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < length; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, channelArrays[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return buffer;
}

function sliceAudioBufferToWavFile(decoded, startSec, endSec, safeName) {
  const sampleRate = decoded.sampleRate || 44100;
  const totalSec = decoded.duration || decoded.length / sampleRate;
  const cleanStart = Math.max(0, Math.min(Number(startSec) || 0, Math.max(0, totalSec - 0.5)));
  const rawEnd = Math.min(totalSec, Math.max(cleanStart + 0.5, Number(endSec) || cleanStart + MAX_PUBLIC_CLIP_SECONDS));
  const cleanEnd = Math.min(rawEnd, cleanStart + MAX_PUBLIC_CLIP_SECONDS);

  const startSample = Math.max(0, Math.floor(cleanStart * sampleRate));
  const endSample = Math.min(decoded.length, Math.max(startSample + 1, Math.floor(cleanEnd * sampleRate)));
  const frameCount = endSample - startSample;
  const channels = Math.min(2, decoded.numberOfChannels || 1);

  const channelData = [];
  for (let ch = 0; ch < channels; ch += 1) {
    channelData.push(decoded.getChannelData(ch).slice(startSample, endSample));
  }

  const pseudoBuffer = {
    numberOfChannels: channels,
    sampleRate,
    length: frameCount,
    getChannelData: (ch) => channelData[ch],
  };

  const wavBuffer = encodeAudioBufferToWav(pseudoBuffer);
  const cleanBase = String(safeName || 'famo-clip')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || 'famo-clip';

  return {
    file: new File([wavBuffer], `${cleanBase}-clip.wav`, { type: 'audio/wav' }),
    durationSec: Math.max(1, Math.round(frameCount / sampleRate)),
    startSec: cleanStart,
    endSec: cleanEnd,
  };
}

function getAudioContextClass() {
  return typeof window !== 'undefined'
    ? window.AudioContext || window.webkitAudioContext || null
    : null;
}

export async function trimAudioFileToWavFile(file, startSec = 0, endSec = MAX_PUBLIC_CLIP_SECONDS, baseName = '') {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx || !file) {
    throw new Error('audio_decoding_unavailable');
  }
  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return sliceAudioBufferToWavFile(decoded, startSec, endSec, baseName || file.name);
  } finally {
    try {
      await ctx.close();
    } catch {
      /* ignore */
    }
  }
}

export async function extractAudioClipFromVideoUrl(
  videoUrl,
  startSec = 0,
  endSec = MAX_PUBLIC_CLIP_SECONDS,
  baseName = 'original-sound'
) {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx || !videoUrl) {
    throw new Error('audio_extraction_unavailable');
  }
  const response = await fetch(videoUrl, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`fetch_video_failed_${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return sliceAudioBufferToWavFile(decoded, startSec, endSec, baseName);
  } finally {
    try {
      await ctx.close();
    } catch {
      /* ignore */
    }
  }
}
