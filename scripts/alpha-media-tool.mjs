#!/usr/bin/env node
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const WARN_FILE_SIZE_BYTES = 3 * 1024 * 1024;
export const MIN_ASPECT_RATIO = 1.70;
export const MAX_ASPECT_RATIO = 1.85;
export const MIN_FPS = 24;
export const MAX_FPS = 35;
export const TARGET_FPS = 30;
export const MIN_DURATION_SEC = 1.5;
export const MAX_DURATION_SEC = 15.0;
export const OPTIMAL_PACKED_WIDTH = 1920;
export const OPTIMAL_PACKED_HEIGHT = 540;

const FULL_BOX_HEADER_BYTES = 4;

/**
 * Iterates direct child ISO-BMFF boxes within [start, end) of a Buffer.
 */
function iterateBoxes(buffer, start, end) {
  const boxes = [];
  let offset = start;
  const limit = Math.min(end, buffer.length);

  while (offset + 8 <= limit) {
    const rawSize = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    let headerSize = 8;
    let boxSize = rawSize;

    if (rawSize === 1) {
      if (offset + 16 > limit) break;
      boxSize = Number(buffer.readBigUInt64BE(offset + 8));
      headerSize = 16;
    } else if (rawSize === 0) {
      boxSize = limit - offset;
    }

    if (!Number.isFinite(boxSize) || boxSize < headerSize || offset + boxSize > limit) {
      break;
    }

    boxes.push({
      type,
      start: offset,
      headerSize,
      dataStart: offset + headerSize,
      end: offset + boxSize,
    });
    offset += boxSize;
  }

  return boxes;
}

function findChildBox(buffer, parentBox, type) {
  const children = iterateBoxes(buffer, parentBox.dataStart, parentBox.end);
  return children.find((box) => box.type === type) || null;
}

function parseTkhd(buffer, tkhdBox) {
  if (!tkhdBox || tkhdBox.dataStart + FULL_BOX_HEADER_BYTES > tkhdBox.end) {
    return { width: 0, height: 0 };
  }
  const version = buffer.readUInt8(tkhdBox.dataStart);
  const widthOffset = tkhdBox.dataStart + (version === 1 ? 88 : 76);
  if (widthOffset + 8 > tkhdBox.end) {
    return { width: 0, height: 0 };
  }
  const width = buffer.readUInt32BE(widthOffset) / 65536;
  const height = buffer.readUInt32BE(widthOffset + 4) / 65536;
  return { width, height };
}

function parseMdhd(buffer, mdhdBox) {
  if (!mdhdBox || mdhdBox.dataStart + FULL_BOX_HEADER_BYTES > mdhdBox.end) {
    return { timescale: 0, durationSec: 0 };
  }
  const version = buffer.readUInt8(mdhdBox.dataStart);
  const timescaleOffset = mdhdBox.dataStart + (version === 1 ? 20 : 12);
  const durationOffset = timescaleOffset + 4;
  const durationBytes = version === 1 ? 8 : 4;
  if (durationOffset + durationBytes > mdhdBox.end) {
    return { timescale: 0, durationSec: 0 };
  }
  const timescale = buffer.readUInt32BE(timescaleOffset);
  const durationUnits =
    version === 1
      ? Number(buffer.readBigUInt64BE(durationOffset))
      : buffer.readUInt32BE(durationOffset);
  const durationSec = timescale > 0 ? durationUnits / timescale : 0;
  return { timescale, durationSec };
}

function parseHdlr(buffer, hdlrBox) {
  if (!hdlrBox || hdlrBox.dataStart + 12 > hdlrBox.end) {
    return '';
  }
  return buffer.toString('ascii', hdlrBox.dataStart + 8, hdlrBox.dataStart + 12);
}

function parseStsd(buffer, stsdBox, handlerType) {
  if (!stsdBox || stsdBox.dataStart + 8 > stsdBox.end) {
    return { codec: '', codedWidth: 0, codedHeight: 0 };
  }
  const entryCount = buffer.readUInt32BE(stsdBox.dataStart + 4);
  if (entryCount < 1 || stsdBox.dataStart + 16 > stsdBox.end) {
    return { codec: '', codedWidth: 0, codedHeight: 0 };
  }

  const entryStart = stsdBox.dataStart + 8;
  const entrySize = buffer.readUInt32BE(entryStart);
  const entryEnd = Math.min(stsdBox.end, entryStart + entrySize);
  if (entrySize < 8 || entryStart + 8 > entryEnd) {
    return { codec: '', codedWidth: 0, codedHeight: 0 };
  }

  const codec = buffer.toString('ascii', entryStart + 4, entryStart + 8).replace(/\0/g, '').trim();
  let codedWidth = 0;
  let codedHeight = 0;

  if (handlerType === 'vide' && entryStart + 36 <= entryEnd) {
    codedWidth = buffer.readUInt16BE(entryStart + 32);
    codedHeight = buffer.readUInt16BE(entryStart + 34);
  }

  return { codec, codedWidth, codedHeight };
}

function parseStts(buffer, sttsBox, timescale) {
  if (!sttsBox || sttsBox.dataStart + 8 > sttsBox.end) {
    return { sampleCount: 0, durationSec: 0 };
  }
  const entryCount = buffer.readUInt32BE(sttsBox.dataStart + 4);
  let sampleCount = 0;
  let totalTicks = 0;
  let offset = sttsBox.dataStart + 8;

  for (let i = 0; i < entryCount && offset + 8 <= sttsBox.end; i += 1) {
    const count = buffer.readUInt32BE(offset);
    const delta = buffer.readUInt32BE(offset + 4);
    sampleCount += count;
    totalTicks += count * delta;
    offset += 8;
  }

  const durationSec = timescale > 0 && totalTicks > 0 ? totalTicks / timescale : 0;
  return { sampleCount, durationSec };
}

function parseTrackBox(buffer, trakBox) {
  const tkhdBox = findChildBox(buffer, trakBox, 'tkhd');
  const mdiaBox = findChildBox(buffer, trakBox, 'mdia');
  if (!mdiaBox) return null;

  const mdhdBox = findChildBox(buffer, mdiaBox, 'mdhd');
  const hdlrBox = findChildBox(buffer, mdiaBox, 'hdlr');
  const minfBox = findChildBox(buffer, mdiaBox, 'minf');
  const stblBox = minfBox ? findChildBox(buffer, minfBox, 'stbl') : null;
  if (!hdlrBox || !stblBox) return null;

  const handlerType = parseHdlr(buffer, hdlrBox);
  const tkhd = parseTkhd(buffer, tkhdBox);
  const mdhd = parseMdhd(buffer, mdhdBox);
  const stsdBox = findChildBox(buffer, stblBox, 'stsd');
  const sttsBox = findChildBox(buffer, stblBox, 'stts');

  const stsd = parseStsd(buffer, stsdBox, handlerType);
  const stts = parseStts(buffer, sttsBox, mdhd.timescale);
  const durationSec = stts.durationSec > 0 ? stts.durationSec : mdhd.durationSec;

  if (handlerType === 'vide') {
    const width = stsd.codedWidth > 0 ? stsd.codedWidth : Math.round(tkhd.width);
    const height = stsd.codedHeight > 0 ? stsd.codedHeight : Math.round(tkhd.height);
    const fps =
      durationSec > 0 && stts.sampleCount > 0
        ? Number((stts.sampleCount / durationSec).toFixed(4))
        : 0;
    return {
      kind: 'vide',
      track: {
        width,
        height,
        codec: stsd.codec,
        durationSec: Number(durationSec.toFixed(6)),
        fps,
        sampleCount: stts.sampleCount,
      },
    };
  }

  if (handlerType === 'soun') {
    return {
      kind: 'soun',
      track: {
        codec: stsd.codec,
        durationSec: Number(durationSec.toFixed(6)),
      },
    };
  }

  return null;
}

/**
 * Parses an ISO-BMFF MP4 buffer (either a full MP4 buffer or an isolated `moov` box buffer).
 */
export function parseMp4Buffer(buffer, sizeBytes = buffer.length) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
    throw new Error('Invalid MP4 buffer: too short');
  }

  const topBoxes = iterateBoxes(buffer, 0, buffer.length);
  const moovBox = topBoxes.find((box) => box.type === 'moov');
  if (!moovBox) {
    throw new Error('Invalid MP4 container: missing moov box');
  }

  const trakBoxes = iterateBoxes(buffer, moovBox.dataStart, moovBox.end).filter(
    (box) => box.type === 'trak'
  );

  let videoTrack = null;
  let audioTrack = null;

  for (const trakBox of trakBoxes) {
    const parsed = parseTrackBox(buffer, trakBox);
    if (!parsed) continue;
    if (parsed.kind === 'vide' && !videoTrack) {
      videoTrack = parsed.track;
    } else if (parsed.kind === 'soun') {
      const isAac = parsed.track.codec.toLowerCase().startsWith('mp4a');
      if (!audioTrack || (isAac && !audioTrack.codec.toLowerCase().startsWith('mp4a'))) {
        audioTrack = parsed.track;
      }
    }
  }

  return {
    sizeBytes,
    videoTrack,
    audioTrack,
    parser: 'pure-node',
  };
}

/**
 * Reads top-level MP4 box headers using positional reads so large `mdat` boxes
 * do not need to be loaded into memory, and extracts the `moov` box buffer.
 */
async function readMoovBoxFromFile(filePath) {
  const stats = await fs.promises.stat(filePath);
  const sizeBytes = stats.size;
  if (sizeBytes < 8) {
    throw new Error(`Invalid MP4 file (too small: ${sizeBytes} bytes): ${filePath}`);
  }

  const handle = await fs.promises.open(filePath, 'r');
  try {
    const headerBuf = Buffer.alloc(16);
    let offset = 0;
    let sawFtyp = false;

    while (offset + 8 <= sizeBytes) {
      const toRead = Math.min(16, sizeBytes - offset);
      const { bytesRead } = await handle.read(headerBuf, 0, toRead, offset);
      if (bytesRead < 8) break;

      const rawSize = headerBuf.readUInt32BE(0);
      const type = headerBuf.toString('ascii', 4, 8);
      let headerSize = 8;
      let boxSize = rawSize;

      if (rawSize === 1) {
        if (bytesRead < 16) break;
        boxSize = Number(headerBuf.readBigUInt64BE(8));
        headerSize = 16;
      } else if (rawSize === 0) {
        boxSize = sizeBytes - offset;
      }

      if (!Number.isFinite(boxSize) || boxSize < headerSize || offset + boxSize > sizeBytes) {
        break;
      }

      if (type === 'ftyp') sawFtyp = true;

      if (type === 'moov') {
        const moovBuf = Buffer.alloc(boxSize);
        let totalRead = 0;
        while (totalRead < boxSize) {
          const chunk = await handle.read(moovBuf, totalRead, boxSize - totalRead, offset + totalRead);
          if (chunk.bytesRead === 0) break;
          totalRead += chunk.bytesRead;
        }
        return { sizeBytes, moovBuf: moovBuf.subarray(0, totalRead), sawFtyp };
      }

      offset += boxSize;
    }

    throw new Error(`Invalid MP4 file (missing moov box): ${filePath}`);
  } finally {
    await handle.close();
  }
}

function parseFfprobeFrameRate(rateStr) {
  if (!rateStr || typeof rateStr !== 'string') return 0;
  const parts = rateStr.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    return den > 0 ? num / den : 0;
  }
  const val = Number(rateStr);
  return Number.isFinite(val) ? val : 0;
}

async function tryFfprobeEnrich(filePath, baseProbe) {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { windowsHide: true, timeout: 4000, maxBuffer: 1024 * 1024 }
    );
    const data = JSON.parse(stdout);
    const streams = Array.isArray(data?.streams) ? data.streams : [];
    const vStream = streams.find((s) => s.codec_type === 'video');
    const aStream = streams.find((s) => s.codec_type === 'audio');

    const enriched = {
      ...baseProbe,
      ffprobeChecked: true,
    };

    if (vStream) {
      const ffFps = parseFfprobeFrameRate(vStream.avg_frame_rate || vStream.r_frame_rate);
      const ffDur = Number(vStream.duration || data?.format?.duration || 0);
      const ffSamples = Number(vStream.nb_frames || 0);
      if (!enriched.videoTrack) {
        enriched.videoTrack = {
          width: Number(vStream.width || 0),
          height: Number(vStream.height || 0),
          codec: String(vStream.codec_tag_string || vStream.codec_name || ''),
          durationSec: Number.isFinite(ffDur) ? ffDur : 0,
          fps: Number.isFinite(ffFps) ? Number(ffFps.toFixed(4)) : 0,
          sampleCount: Number.isFinite(ffSamples) ? ffSamples : 0,
        };
      } else {
        enriched.videoTrack = {
          ...enriched.videoTrack,
          codec: enriched.videoTrack.codec || String(vStream.codec_tag_string || ''),
          profile: vStream.profile || undefined,
          pixFmt: vStream.pix_fmt || undefined,
        };
      }
    }

    if (aStream && !enriched.audioTrack) {
      const ffAudioDur = Number(aStream.duration || data?.format?.duration || 0);
      enriched.audioTrack = {
        codec: String(aStream.codec_tag_string || aStream.codec_name || ''),
        durationSec: Number.isFinite(ffAudioDur) ? ffAudioDur : 0,
      };
    }

    return enriched;
  } catch {
    return { ...baseProbe, ffprobeChecked: false };
  }
}

/**
 * Inspects an MP4 file using the pure-Node ISO-BMFF parser, opportunistically
 * cross-checking with `ffprobe` if available on PATH.
 */
export async function inspectMp4File(filePath, options = {}) {
  const { sizeBytes, moovBuf } = await readMoovBoxFromFile(filePath);
  const probe = parseMp4Buffer(moovBuf, sizeBytes);
  probe.filePath = filePath;

  if (options.ffprobe === false) {
    return { ...probe, ffprobeChecked: false };
  }
  return tryFfprobeEnrich(filePath, probe);
}

/**
 * Pure validation helper operating on an already-parsed MP4 probe object.
 */
export function validateAlphaProbe(probe, options = {}) {
  const errors = [];
  const warnings = [];
  const maxBytes = options.maxBytes ?? MAX_FILE_SIZE_BYTES;
  const warnBytes = options.warnBytes ?? WARN_FILE_SIZE_BYTES;

  if (!probe || typeof probe !== 'object') {
    return {
      valid: false,
      status: 'fail',
      filePath: null,
      errors: ['Probe object is required'],
      warnings: [],
      metrics: null,
    };
  }

  const sizeBytes = Number(probe.sizeBytes);
  const video = probe.videoTrack || null;
  const audio = probe.audioTrack || null;

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    errors.push('File size must be a positive byte count');
  } else if (sizeBytes > maxBytes) {
    errors.push(
      `File size ${sizeBytes} bytes (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB) exceeds 5 MB limit`
    );
  } else if (sizeBytes > warnBytes) {
    warnings.push(
      `File size ${(sizeBytes / (1024 * 1024)).toFixed(2)} MB exceeds 3 MB recommended target`
    );
  }

  let visibleWidth = 0;
  let visibleHeight = 0;
  let visibleAspect = 0;

  if (!video) {
    errors.push('Missing video track');
  } else {
    const codec = String(video.codec || '').trim();
    if (!codec.toLowerCase().startsWith('avc1')) {
      errors.push(`Unsupported video codec "${codec || 'unknown'}": expected H.264 (avc1*)`);
    }

    const width = Number(video.width);
    const height = Number(video.height);
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      errors.push(`Invalid video dimensions ${video.width}x${video.height}`);
    } else if (width % 2 !== 0) {
      errors.push(`Packed width ${width} must be even for side-by-side RGB+Alpha`);
    } else {
      visibleWidth = width / 2;
      visibleHeight = height;
      visibleAspect = visibleWidth / visibleHeight;

      if (visibleAspect < MIN_ASPECT_RATIO || visibleAspect > MAX_ASPECT_RATIO) {
        errors.push(
          `Visible aspect ratio ${visibleAspect.toFixed(3)} (${visibleWidth}x${visibleHeight}) outside [${MIN_ASPECT_RATIO.toFixed(2)}, ${MAX_ASPECT_RATIO.toFixed(2)}]`
        );
      } else if (width !== OPTIMAL_PACKED_WIDTH || height !== OPTIMAL_PACKED_HEIGHT) {
        warnings.push(
          `Dimensions ${width}x${height} (visible ${visibleWidth}x${visibleHeight}) differ from optimal ${OPTIMAL_PACKED_WIDTH}x${OPTIMAL_PACKED_HEIGHT} (960x540)`
        );
      }
    }

    const fps = Number(video.fps);
    if (!Number.isFinite(fps) || fps < MIN_FPS || fps > MAX_FPS) {
      errors.push(
        `Frame rate ${Number.isFinite(fps) ? fps.toFixed(2) : String(video.fps)} fps outside [${MIN_FPS}, ${MAX_FPS}] fps`
      );
    } else if (Math.abs(fps - TARGET_FPS) > 1.0) {
      warnings.push(`Frame rate ${fps.toFixed(2)} fps differs from ~${TARGET_FPS} fps target`);
    }

    const durationSec = Number(video.durationSec);
    if (!Number.isFinite(durationSec) || durationSec < MIN_DURATION_SEC || durationSec > MAX_DURATION_SEC) {
      errors.push(
        `Duration ${Number.isFinite(durationSec) ? durationSec.toFixed(2) : String(video.durationSec)}s outside [${MIN_DURATION_SEC}, ${MAX_DURATION_SEC}]s`
      );
    }
  }

  if (!audio) {
    errors.push('Missing embedded AAC (mp4a*) audio track');
  } else {
    const audioCodec = String(audio.codec || '').trim();
    if (!audioCodec.toLowerCase().startsWith('mp4a')) {
      errors.push(`Unsupported audio codec "${audioCodec || 'unknown'}": expected AAC (mp4a*)`);
    }
  }

  const status = errors.length > 0 ? 'fail' : warnings.length > 0 ? 'warn' : 'pass';
  return {
    valid: errors.length === 0,
    status,
    filePath: probe.filePath || null,
    errors,
    warnings,
    metrics: {
      sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
      sizeMB: Number.isFinite(sizeBytes) ? Number((sizeBytes / (1024 * 1024)).toFixed(3)) : 0,
      packedWidth: video ? Number(video.width) || 0 : 0,
      packedHeight: video ? Number(video.height) || 0 : 0,
      visibleWidth,
      visibleHeight,
      visibleAspect: Number(visibleAspect.toFixed(4)),
      videoCodec: video ? String(video.codec || '') : '',
      audioCodec: audio ? String(audio.codec || '') : '',
      fps: video && Number.isFinite(Number(video.fps)) ? Number(Number(video.fps).toFixed(3)) : 0,
      durationSec:
        video && Number.isFinite(Number(video.durationSec))
          ? Number(Number(video.durationSec).toFixed(3))
          : 0,
      sampleCount: video ? Number(video.sampleCount) || 0 : 0,
    },
  };
}

/**
 * Validates either a file path (inspecting its MP4 boxes first) or a pre-parsed probe object.
 */
export async function validateAlphaMediaFile(fileOrProbe, options = {}) {
  if (fileOrProbe && typeof fileOrProbe === 'object') {
    return validateAlphaProbe(fileOrProbe, options);
  }
  const filePath = String(fileOrProbe || '');
  const probe = await inspectMp4File(filePath, options);
  return validateAlphaProbe(probe, options);
}

/**
 * Collects `.mp4` files from a file path or directory (recursively).
 */
export async function scanMp4Paths(fileOrDir) {
  const resolved = path.resolve(fileOrDir);
  const stats = await fs.promises.stat(resolved);
  if (stats.isFile()) {
    return [resolved];
  }
  if (!stats.isDirectory()) {
    throw new Error(`Target is neither a file nor directory: ${resolved}`);
  }

  const found = [];
  async function walk(dir) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.mp4')) {
        found.push(fullPath);
      }
    }
  }
  await walk(resolved);
  return found;
}

function normalizePosixSegment(value) {
  return String(value || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

/**
 * Builds a dry-run migration manifest for `.mp4` files in `<dir>` without touching Supabase/DB.
 */
export async function buildMigrationManifest(dirPath, options = {}) {
  const kind = options.kind === 'vehicle' ? 'vehicle' : 'gift';
  const bucket = options.bucket || 'Gifts';
  const prefix = normalizePosixSegment(options.prefix ?? 'alpha-media');

  const stats = await fs.promises.stat(path.resolve(dirPath));
  if (!stats.isDirectory()) {
    throw new Error(`Manifest target must be a directory: ${dirPath}`);
  }

  const files = await scanMp4Paths(dirPath);
  const entries = [];

  for (const filePath of files) {
    let validation;
    try {
      validation = await validateAlphaMediaFile(filePath, options);
    } catch (error) {
      validation = {
        valid: false,
        status: 'fail',
        filePath,
        errors: [error.message],
        warnings: [],
        metrics: null,
      };
    }

    const fileName = path.basename(filePath);
    const objectPath = prefix ? `${prefix}/${fileName}` : fileName;
    const videoUrl = `${bucket}/${objectPath}`;
    const slug = fileName.replace(/-rgb-alpha\.mp4$/i, '').replace(/\.mp4$/i, '');

    const patch =
      kind === 'vehicle'
        ? {
            style_meta: {
              blend_mode: 'normal',
              alpha_layout: 'sbs_rgb_alpha',
              video_url: videoUrl,
            },
          }
        : {
            metadata: {
              presentation: {
                blend_mode: 'normal',
                alpha_layout: 'sbs_rgb_alpha',
              },
            },
          };

    entries.push({
      fileName,
      sourcePath: filePath,
      slug,
      valid: validation.valid,
      status: validation.status,
      bucket,
      objectPath,
      patch,
      errors: validation.errors,
      warnings: validation.warnings,
      metrics: validation.metrics,
    });
  }

  return {
    dryRun: true,
    kind,
    bucket,
    prefix,
    generatedAt: new Date().toISOString(),
    summary: {
      total: entries.length,
      valid: entries.filter((e) => e.valid).length,
      invalid: entries.filter((e) => !e.valid).length,
    },
    entries,
  };
}

function padCell(value, width) {
  const str = String(value);
  return str.length >= width ? str : str + ' '.repeat(width - str.length);
}

/**
 * Formats validation results into a readable ASCII status table.
 */
export function formatValidationTable(results) {
  const headers = ['STATUS', 'FILE', 'CODECS', 'PACKED', 'VISIBLE', 'FPS', 'DUR(s)', 'SIZE(MB)', 'NOTES'];
  const rows = results.map((res) => {
    const m = res.metrics || {};
    const status = String(res.status || (res.valid ? 'pass' : 'fail')).toUpperCase();
    const fileName = res.filePath ? path.basename(res.filePath) : 'probe';
    const codecs = `${m.videoCodec || '-'}/${m.audioCodec || '-'}`;
    const packed = m.packedWidth && m.packedHeight ? `${m.packedWidth}x${m.packedHeight}` : '-';
    const visible = m.visibleWidth && m.visibleHeight ? `${m.visibleWidth}x${m.visibleHeight}` : '-';
    const fps = m.fps ? m.fps.toFixed(2) : '-';
    const dur = m.durationSec ? m.durationSec.toFixed(2) : '-';
    const size = m.sizeMB ? m.sizeMB.toFixed(2) : '-';
    const notes = [...(res.errors || []), ...(res.warnings || [])].join('; ') || 'OK';
    return [status, fileName, codecs, packed, visible, fps, dur, size, notes];
  });

  const allRows = [headers, ...rows];
  const widths = headers.map((_, colIdx) =>
    Math.max(...allRows.map((row) => String(row[colIdx]).length))
  );

  const lines = [
    allRows[0].map((cell, i) => padCell(cell, widths[i])).join('  '),
    widths.map((w) => '-'.repeat(w)).join('  '),
    ...rows.map((row) => row.map((cell, i) => padCell(cell, widths[i])).join('  ')),
  ];

  return lines.join('\n');
}

function parseCliArgs(argv) {
  const positional = [];
  const flags = {};

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }

  return { positional, flags };
}

function printUsage() {
  console.log(
    [
      'Usage:',
      '  node scripts/alpha-media-tool.mjs validate <fileOrDir> [--out <jsonPath>]',
      '  node scripts/alpha-media-tool.mjs manifest <dir> [--kind gift|vehicle] [--bucket Gifts] [--prefix alpha-media] [--out <jsonPath>]',
    ].join('\n')
  );
}

async function writeJsonIfRequested(outPath, payload) {
  if (!outPath || outPath === true) return;
  const resolved = path.resolve(String(outPath));
  await fs.promises.mkdir(path.dirname(resolved), { recursive: true });
  await fs.promises.writeFile(resolved, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

export async function runCli(argv = process.argv.slice(2)) {
  const { positional, flags } = parseCliArgs(argv);
  const subcommand = positional[0];
  const target = positional[1];

  if (!subcommand || flags.help || flags.h) {
    printUsage();
    return subcommand ? 0 : 1;
  }

  if (subcommand === 'validate') {
    if (!target) {
      console.error('Missing <fileOrDir> argument for validate');
      printUsage();
      return 1;
    }

    const files = await scanMp4Paths(target);
    if (files.length === 0) {
      console.error(`No .mp4 files found in ${path.resolve(target)}`);
      return 1;
    }

    const results = [];
    for (const filePath of files) {
      try {
        results.push(await validateAlphaMediaFile(filePath));
      } catch (error) {
        results.push({
          valid: false,
          status: 'fail',
          filePath,
          errors: [error.message],
          warnings: [],
          metrics: null,
        });
      }
    }

    console.log(formatValidationTable(results));
    const passCount = results.filter((r) => r.status === 'pass').length;
    const warnCount = results.filter((r) => r.status === 'warn').length;
    const failCount = results.filter((r) => !r.valid).length;
    console.log(`\nSummary: ${results.length} scanned | ${passCount} pass | ${warnCount} warn | ${failCount} fail`);

    const report = {
      target: path.resolve(target),
      generatedAt: new Date().toISOString(),
      summary: {
        total: results.length,
        pass: passCount,
        warn: warnCount,
        fail: failCount,
      },
      results,
    };
    await writeJsonIfRequested(flags.out, report);

    return failCount === 0 ? 0 : 1;
  }

  if (subcommand === 'manifest') {
    if (!target) {
      console.error('Missing <dir> argument for manifest');
      printUsage();
      return 1;
    }

    const kind = flags.kind ? String(flags.kind).toLowerCase() : 'gift';
    if (kind !== 'gift' && kind !== 'vehicle') {
      console.error(`Invalid --kind "${flags.kind}": expected "gift" or "vehicle"`);
      return 1;
    }

    const manifest = await buildMigrationManifest(target, {
      kind,
      bucket: typeof flags.bucket === 'string' ? flags.bucket : 'Gifts',
      prefix: typeof flags.prefix === 'string' ? flags.prefix : 'alpha-media',
    });

    if (flags.out && flags.out !== true) {
      await writeJsonIfRequested(flags.out, manifest);
      console.log(
        `Wrote dry-run ${kind} manifest (${manifest.summary.valid}/${manifest.summary.total} valid) to ${path.resolve(String(flags.out))}`
      );
    } else {
      console.log(JSON.stringify(manifest, null, 2));
    }
    return 0;
  }

  console.error(`Unknown subcommand "${subcommand}"`);
  printUsage();
  return 1;
}

const isEntry = (() => {
  if (!process.argv[1]) return false;
  const a = path.resolve(process.argv[1]);
  const b = path.resolve(fileURLToPath(import.meta.url));
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
})();

if (isEntry) {
  runCli()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error?.stack || error?.message || String(error));
      process.exitCode = 1;
    });
}
