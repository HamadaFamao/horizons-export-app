import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

test('package.json includes deepar Web SDK and proArEngine exposes pluggable drivers', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies?.deepar, 'deepar must be listed in package.json dependencies');

  const proAr = fs.readFileSync(path.join(repoRoot, 'src/lib/proArEngine.js'), 'utf8');
  for (const sym of [
    'export function isProArStudioEnabled',
    'export const PRO_BEAUTY_SCHEMA',
    'export async function createDeepArDriver',
    'export async function createSnapCameraKitDriver',
    'export async function createProArEngine',
  ]) {
    assert.ok(proAr.includes(sym), `Missing symbol in proArEngine.js: ${sym}`);
  }
});

test('webglChromaKey.js implements GPU YCbCr GLSL shader with spill suppression and mirror/cover UVs', () => {
  const glCode = fs.readFileSync(path.join(repoRoot, 'src/lib/webglChromaKey.js'), 'utf8');
  assert.match(glCode, /export function compositeWebGlChromaKey/);
  assert.match(glCode, /vec2 rgbToCbCr/);
  assert.match(glCode, /smoothstep\(/);
  assert.match(glCode, /u_spill/);
  assert.match(glCode, /u_mirror/);
  assert.match(glCode, /u_uvScale/);
  assert.match(glCode, /gl\.drawArrays|context\.drawArrays/);

  const seg = fs.readFileSync(path.join(repoRoot, 'src/lib/virtualBackgroundSegmenter.js'), 'utf8');
  assert.match(seg, /compositeWebGlChromaKey/);
  assert.match(seg, /chroma_custom/);
});

test('VirtualBackgroundPicker exposes 15 backgrounds with existing local assets and GPU Chroma Key controls', () => {
  const code = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/VirtualBackgroundPicker.jsx'),
    'utf8'
  );

  for (const exp of [
    'export const VIRTUAL_BACKGROUNDS',
    'export function resolveCustomBgUrl',
    'export function getVirtualBackgroundDef',
    'export function getBackgroundCssStyle',
    'export function drawCanvasWithBackground',
    'export default function VirtualBackgroundPicker',
  ]) {
    assert.ok(code.includes(exp), `Missing export in VirtualBackgroundPicker.jsx: ${exp}`);
  }

  const scenePaths = Array.from(code.matchAll(/sceneUrl:\s*'([^']+)'/g)).map((m) => m[1]);
  assert.ok(scenePaths.length >= 10, `Expected at least 10 local scene backgrounds, got ${scenePaths.length}`);
  for (const rel of scenePaths) {
    const abs = path.join(repoRoot, 'public', rel.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(abs), `Missing background asset in public/: ${rel}`);
  }

  assert.match(code, /isProArStudioEnabled/);
  assert.match(code, /chroma_green/);
  assert.match(code, /chroma_blue/);
  assert.match(code, /chroma_custom/);
  assert.match(code, /type="color"/);
  assert.match(code, /sensitivity/);
  assert.match(code, /smoothness/);
  assert.match(code, /spill/);
  assert.match(code, /accept="image\/\*"/);
});

test('legacy primitive 2D AR buttons are gated behind isProArStudioEnabled in MusicRecorder and PostUploader', () => {
  const recorder = fs.readFileSync(path.join(repoRoot, 'src/components/studio/MusicRecorder.jsx'), 'utf8');
  assert.match(recorder, /isProArStudioEnabled/);
  assert.equal((recorder.match(/activeTool === 'ar' && isProArStudioEnabled\(\)/g) || []).length, 2);

  const uploader = fs.readFileSync(path.join(repoRoot, 'src/components/PostUploader.jsx'), 'utf8');
  assert.match(uploader, /isProArStudioEnabled/);
  assert.ok((uploader.match(/isProArStudioEnabled\(\)/g) || []).length >= 3);
});

test('postFilters exposes 6 cinema LUT filters and FilterPicker exposes cinema tab', () => {
  const filters = fs.readFileSync(path.join(repoRoot, 'src/lib/postFilters.js'), 'utf8');
  for (const id of [
    'cinema_teal_orange',
    'cinema_golden_hour',
    'cinema_cyber_neon',
    'cinema_film_35mm',
    'cinema_arctic',
    'cinema_velvet_rose',
  ]) {
    assert.ok(filters.includes(`id: '${id}'`), `Missing cinema filter preset: ${id}`);
  }

  const picker = fs.readFileSync(path.join(repoRoot, 'src/components/studio/FilterPicker.jsx'), 'utf8');
  assert.match(picker, /tab === 'cinema'/);
  assert.match(picker, /p\.group === 'cinema'/);
});

test('FaceEffectsPicker exposes STUDIO_QUICK_LENSES gated away from live clean mode without forced Arabic', () => {
  const arPicker = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/FaceEffectsPicker.jsx'),
    'utf8'
  );
  assert.match(arPicker, /export const STUDIO_QUICK_LENSES/);
  assert.match(arPicker, /!liveOnlyCleanMakeup/);
  assert.doesNotMatch(arPicker, /defaultValue:\s*'إلغاء الكل'/);
  assert.doesNotMatch(arPicker, /defaultValue:\s*'جاري تفعيل تتبع الوجه الذكي/);
});
