import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildMigrationManifest,
  inspectMp4File,
  MAX_FILE_SIZE_BYTES,
  runCli,
  validateAlphaMediaFile,
  validateAlphaProbe,
} from '../../scripts/alpha-media-tool.mjs';

const PILOT_DIR =
  'C:\\Users\\Yousef\\.codex\\visualizations\\2026\\10\\05\\01a10c9d-9fb2-7b83-ad97-de0d8e7f8165\\alpha-pilot';
const PHANTOM_MP4 = path.join(PILOT_DIR, 'phantom-rgb-alpha.mp4');
const LION_MP4 = path.join(PILOT_DIR, 'lion-rgb-alpha.mp4');
const PHANTOM_SILENT_MP4 = path.join(PILOT_DIR, 'phantom-preview-silent.mp4');

function makeValidProbe(overrides = {}) {
  return {
    sizeBytes: 1_500_000,
    videoTrack: {
      width: 1920,
      height: 540,
      codec: 'avc1',
      durationSec: 5.0,
      fps: 30,
      sampleCount: 150,
      ...(overrides.videoTrack || {}),
    },
    audioTrack:
      overrides.audioTrack === undefined
        ? { codec: 'mp4a', durationSec: 5.0 }
        : overrides.audioTrack,
    ...Object.fromEntries(
      Object.entries(overrides).filter(([k]) => k !== 'videoTrack' && k !== 'audioTrack')
    ),
  };
}

test('pure-Node ISO-BMFF parser inspects real pilot MP4 files when present on disk', async (t) => {
  if (!fs.existsSync(PHANTOM_MP4) || !fs.existsSync(LION_MP4)) {
    t.skip('Pilot MP4 fixtures not present on disk');
    return;
  }

  const phantom = await inspectMp4File(PHANTOM_MP4, { ffprobe: false });
  assert.equal(phantom.parser, 'pure-node');
  assert.equal(phantom.sizeBytes, 1247785);
  assert.ok(phantom.videoTrack);
  assert.equal(phantom.videoTrack.width, 1920);
  assert.equal(phantom.videoTrack.height, 540);
  assert.match(phantom.videoTrack.codec, /^avc1/i);
  assert.equal(phantom.videoTrack.sampleCount, 149);
  assert.ok(Math.abs(phantom.videoTrack.fps - 30) <= 0.1);
  assert.ok(Math.abs(phantom.videoTrack.durationSec - 4.966667) <= 0.02);
  assert.ok(phantom.audioTrack);
  assert.match(phantom.audioTrack.codec, /^mp4a/i);

  const phantomValidation = await validateAlphaMediaFile(PHANTOM_MP4);
  assert.equal(phantomValidation.valid, true);
  assert.equal(phantomValidation.status, 'pass');
  assert.deepEqual(phantomValidation.errors, []);
  assert.deepEqual(phantomValidation.warnings, []);
  assert.equal(phantomValidation.metrics.visibleWidth, 960);
  assert.equal(phantomValidation.metrics.visibleHeight, 540);

  const lion = await inspectMp4File(LION_MP4, { ffprobe: false });
  assert.equal(lion.sizeBytes, 1609882);
  assert.ok(lion.videoTrack);
  assert.equal(lion.videoTrack.width, 1920);
  assert.equal(lion.videoTrack.height, 540);
  assert.match(lion.videoTrack.codec, /^avc1/i);
  assert.equal(lion.videoTrack.sampleCount, 300);
  assert.ok(Math.abs(lion.videoTrack.fps - 30) <= 0.1);
  assert.ok(Math.abs(lion.videoTrack.durationSec - 10.0) <= 0.02);
  assert.ok(lion.audioTrack);
  assert.match(lion.audioTrack.codec, /^mp4a/i);

  const lionValidation = await validateAlphaMediaFile(LION_MP4);
  assert.equal(lionValidation.valid, true);
  assert.equal(lionValidation.status, 'pass');
  assert.deepEqual(lionValidation.errors, []);
  assert.deepEqual(lionValidation.warnings, []);
});

test('handles trailing moov box on real silent preview MP4 when present', async (t) => {
  if (!fs.existsSync(PHANTOM_SILENT_MP4)) {
    t.skip('Silent preview MP4 fixture not present on disk');
    return;
  }

  const validation = await validateAlphaMediaFile(PHANTOM_SILENT_MP4, { ffprobe: false });
  assert.equal(validation.valid, false);
  assert.equal(validation.status, 'fail');
  assert.ok(validation.errors.some((msg) => /aac|mp4a/i.test(msg)));
});

test('validateAlphaProbe passes optimal synthetic 1920x540 probe', async () => {
  const probe = makeValidProbe();
  const res = validateAlphaProbe(probe);
  assert.equal(res.valid, true);
  assert.equal(res.status, 'pass');
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.warnings, []);
  assert.equal(res.metrics.visibleWidth, 960);
  assert.equal(res.metrics.visibleHeight, 540);

  const viaHelper = await validateAlphaMediaFile(probe);
  assert.deepEqual(viaHelper, res);
});

test('validateAlphaProbe rejects wrong aspect ratio (1080x1920)', () => {
  const res = validateAlphaProbe(
    makeValidProbe({ videoTrack: { width: 1080, height: 1920 } })
  );
  assert.equal(res.valid, false);
  assert.equal(res.status, 'fail');
  assert.ok(res.errors.some((msg) => /aspect/i.test(msg)));
});

test('validateAlphaProbe rejects missing AAC audio and non-AAC audio', () => {
  const missingAudio = validateAlphaProbe(makeValidProbe({ audioTrack: null }));
  assert.equal(missingAudio.valid, false);
  assert.ok(missingAudio.errors.some((msg) => /audio|mp4a|aac/i.test(msg)));

  const wrongAudio = validateAlphaProbe(
    makeValidProbe({ audioTrack: { codec: 'opus', durationSec: 5.0 } })
  );
  assert.equal(wrongAudio.valid, false);
  assert.ok(wrongAudio.errors.some((msg) => /mp4a|aac/i.test(msg)));
});

test('validateAlphaProbe rejects non-H.264 codec (vp09)', () => {
  const res = validateAlphaProbe(makeValidProbe({ videoTrack: { codec: 'vp09' } }));
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((msg) => /avc1|codec/i.test(msg)));
});

test('validateAlphaProbe rejects file size > 5 MB and warns > 3 MB', () => {
  const tooBig = validateAlphaProbe(makeValidProbe({ sizeBytes: MAX_FILE_SIZE_BYTES + 1 }));
  assert.equal(tooBig.valid, false);
  assert.ok(tooBig.errors.some((msg) => /5 MB/i.test(msg)));

  const warnSize = validateAlphaProbe(makeValidProbe({ sizeBytes: 3_500_000 }));
  assert.equal(warnSize.valid, true);
  assert.equal(warnSize.status, 'warn');
  assert.ok(warnSize.warnings.some((msg) => /3 MB/i.test(msg)));
});

test('validateAlphaProbe rejects odd packed width (1919x540)', () => {
  const res = validateAlphaProbe(makeValidProbe({ videoTrack: { width: 1919, height: 540 } }));
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((msg) => /even/i.test(msg)));
});

test('validateAlphaProbe rejects duration and fps out of range', () => {
  const tooShort = validateAlphaProbe(makeValidProbe({ videoTrack: { durationSec: 1.0 } }));
  assert.equal(tooShort.valid, false);
  assert.ok(tooShort.errors.some((msg) => /duration/i.test(msg)));

  const tooLong = validateAlphaProbe(makeValidProbe({ videoTrack: { durationSec: 18.2 } }));
  assert.equal(tooLong.valid, false);
  assert.ok(tooLong.errors.some((msg) => /duration/i.test(msg)));

  const tooSlowFps = validateAlphaProbe(makeValidProbe({ videoTrack: { fps: 15 } }));
  assert.equal(tooSlowFps.valid, false);
  assert.ok(tooSlowFps.errors.some((msg) => /frame rate|fps/i.test(msg)));

  const warnFps = validateAlphaProbe(makeValidProbe({ videoTrack: { fps: 24 } }));
  assert.equal(warnFps.valid, true);
  assert.equal(warnFps.status, 'warn');
  assert.ok(warnFps.warnings.some((msg) => /30 fps/i.test(msg)));
});

test('validateAlphaProbe warns on non-1920x540 dimensions within 16:9 aspect', () => {
  const res = validateAlphaProbe(makeValidProbe({ videoTrack: { width: 2560, height: 720 } }));
  assert.equal(res.valid, true);
  assert.equal(res.status, 'warn');
  assert.equal(res.metrics.visibleWidth, 1280);
  assert.equal(res.metrics.visibleHeight, 720);
  assert.ok(res.warnings.some((msg) => /1920x540/i.test(msg)));
});

test('buildMigrationManifest emits dry-run gift & vehicle metadata patches without Supabase', async (t) => {
  if (!fs.existsSync(PHANTOM_MP4) || !fs.existsSync(LION_MP4)) {
    t.skip('Pilot MP4 fixtures not present on disk');
    return;
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'famo-alpha-manifest-'));
  try {
    await fs.promises.copyFile(PHANTOM_MP4, path.join(tmpDir, 'phantom-rgb-alpha.mp4'));
    await fs.promises.copyFile(LION_MP4, path.join(tmpDir, 'lion-rgb-alpha.mp4'));

    const giftManifest = await buildMigrationManifest(tmpDir, {
      kind: 'gift',
      bucket: 'Gifts',
      prefix: 'alpha-media',
    });
    assert.equal(giftManifest.dryRun, true);
    assert.equal(giftManifest.kind, 'gift');
    assert.equal(giftManifest.summary.total, 2);
    assert.equal(giftManifest.summary.valid, 2);
    assert.equal(giftManifest.entries[0].objectPath, 'alpha-media/lion-rgb-alpha.mp4');
    assert.deepEqual(giftManifest.entries[0].patch, {
      metadata: {
        presentation: {
          blend_mode: 'normal',
          alpha_layout: 'sbs_rgb_alpha',
        },
      },
    });

    const vehicleManifest = await buildMigrationManifest(tmpDir, {
      kind: 'vehicle',
      bucket: 'Gifts',
      prefix: 'vehicles-alpha',
    });
    assert.equal(vehicleManifest.kind, 'vehicle');
    assert.deepEqual(vehicleManifest.entries[1].patch, {
      style_meta: {
        blend_mode: 'normal',
        alpha_layout: 'sbs_rgb_alpha',
        video_url: 'Gifts/vehicles-alpha/phantom-rgb-alpha.mp4',
      },
    });

    const outJson = path.join(tmpDir, 'validate-report.json');
    const exitCode = await runCli(['validate', tmpDir, '--out', outJson]);
    assert.equal(exitCode, 0);
    const written = JSON.parse(await fs.promises.readFile(outJson, 'utf8'));
    assert.equal(written.summary.total, 2);
    assert.equal(written.summary.pass, 2);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
});
