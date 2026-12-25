import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

test('package.json includes deepar, @deepar/beauty, and @snap/camera-kit and proArEngine exposes full dual-engine APIs', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies?.deepar, 'deepar must be listed in package.json dependencies');
  assert.ok(pkg.dependencies?.['@deepar/beauty'], '@deepar/beauty must be listed in package.json dependencies');
  assert.ok(pkg.dependencies?.['@snap/camera-kit'], '@snap/camera-kit must be listed in package.json dependencies');

  const proAr = fs.readFileSync(path.join(repoRoot, 'src/lib/proArEngine.js'), 'utf8');
  for (const sym of [
    'export const DEEPAR_CDN_ROOT',
    'export const DEEPAR_BEAUTY_CDN_ROOT',
    'export function getSnapCameraKitApiToken',
    'export function getSnapLensGroupIds',
    'export function isSnapCameraKitConfigured',
    'export function isProArStudioEnabled',
    'export function hexToRgba',
    'export const PRO_BEAUTY_SCHEMA',
    'export const PRO_LIPSTICK_SHADES',
    'export const PRO_EYE_COLORS',
    'export const PRO_ACCESSORY_CATALOG',
    'export const PRO_STYLE_CATALOG',
    'export const PRO_BEAUTY_LOOKS',
    'export function createDefaultProBeautyState',
    'export function createDefaultProArState',
    'export function hasActiveProBeauty',
    'export function hasActiveProArState',
    'export function getProStyleCssFilter',
    'export async function applyProBeautyState',
    'export async function createDeepArDriver',
    'export async function createSnapCameraKitDriver',
    'export async function createProArEngine',
  ]) {
    assert.ok(proAr.includes(sym), `Missing symbol in proArEngine.js: ${sym}`);
  }
  assert.match(proAr, /import\('@deepar\/beauty'\)/);
  assert.match(proAr, /import\('@snap\/camera-kit'\)/);
  assert.match(proAr, /bootstrapCameraKit/);
  assert.match(proAr, /loadLensGroups/);
  assert.match(proAr, /Promise\.allSettled/);
  assert.match(proAr, /effectBufferCache/);
  assert.match(proAr, /cacheLensContent/);
  assert.match(proAr, /activeLookId:\s*null/);
  assert.match(proAr, /effects\/aviators/);
  assert.match(proAr, /effects\/lion/);
  assert.match(proAr, /effects\/koala/);
  assert.match(proAr, /effects\/dalmatian/);
  assert.match(proAr, /effects\/galaxy_background/);
});

test('ProArStudioPanel exposes bilingual tabs and dual-engine DeepAR / Snap AR switcher without forced Arabic defaults', () => {
  const panel = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/ProArStudioPanel.jsx'),
    'utf8'
  );
  assert.match(panel, /data-testid="pro-ar-studio-panel"/);
  assert.match(panel, /data-testid="pro-ar-engine-switcher"/);
  assert.match(panel, /data-testid="pro-ar-undo-btn"/);
  assert.match(panel, /data-testid="snap-ar-panel"/);
  assert.match(panel, /selectedSkinAttr/);
  assert.match(panel, /preLookBeautyRef/);
  assert.match(panel, /activeLookId/);
  assert.match(panel, /applyingSnapLensId/);
  assert.match(panel, /Snap AR/);
  for (const tab of ['looks', 'skin', 'makeup', 'effects3d', 'styles']) {
    assert.ok(panel.includes(`id: '${tab}'`), `Missing ProArStudioPanel tab: ${tab}`);
  }
  assert.match(panel, /PRO_BEAUTY_LOOKS/);
  assert.match(panel, /PRO_LIPSTICK_SHADES/);
  assert.match(panel, /PRO_ACCESSORY_CATALOG/);
  assert.match(panel, /PRO_STYLE_CATALOG/);
  assert.match(panel, /compareOriginal/);
  assert.match(panel, /isAr \?/);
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

test('VirtualBackgroundPicker exposes 15 backgrounds, DeepAR URL resolver, and all 4 cutout modes', () => {
  const code = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/VirtualBackgroundPicker.jsx'),
    'utf8'
  );

  for (const exp of [
    'export const VIRTUAL_BACKGROUNDS',
    'export function resolveCustomBgUrl',
    'export function getVirtualBackgroundDef',
    'export function getBackgroundCssStyle',
    'export function resolveDeepArBgImageUrl',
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

  assert.match(code, /useDeepArBackground/);
  assert.match(code, /grid-cols-2 sm:grid-cols-4/);
  assert.match(code, /chroma_green/);
  assert.match(code, /chroma_blue/);
  assert.match(code, /chroma_custom/);
  assert.match(code, /type="color"/);
  assert.match(code, /sensitivity/);
  assert.match(code, /smoothness/);
  assert.match(code, /spill/);
  assert.match(code, /accept="image\/\*"/);
});

test('MusicRecorder wires mutual-exclusion DeepAR and Snap Camera Kit pipelines without double-mirroring and PostUploader keeps legacy 2D AR hidden', () => {
  const recorder = fs.readFileSync(path.join(repoRoot, 'src/components/studio/MusicRecorder.jsx'), 'utf8');
  assert.match(recorder, /ProArStudioPanel/);
  assert.match(recorder, /createProArEngine/);
  assert.match(recorder, /provider:\s*'deepar'/);
  assert.match(recorder, /provider:\s*'snap'/);
  assert.match(recorder, /destroyDeepArEngine/);
  assert.match(recorder, /destroySnapEngine/);
  assert.match(recorder, /handleUndoProAr/);
  assert.match(recorder, /max-h-\[30dvh\]/);
  assert.match(recorder, /bg-slate-950\/68/);
  assert.match(recorder, /\[proArState\.beauty,\s*proArState\.compareOriginal,\s*proArStatus\]/);
  assert.match(recorder, /\[proArState\.accessoryId,\s*proArStatus\]/);
  assert.match(recorder, /useDeepArBackground=\{proArEnabled\}/);
  assert.match(recorder, /useSnapFrame \|\| useDeepArFrame/);
  assert.match(recorder, /const effectiveBgPreset =\s*useDeepArFrame && chromaModeRef\.current === 'ai' \? 'none' : bgPresetRef\.current/);
  assert.match(recorder, /Powered by Snap AR/);
  assert.equal((recorder.match(/activeTool === 'ar' && isProArStudioEnabled\(\)/g) || []).length, 2);

  const uploader = fs.readFileSync(path.join(repoRoot, 'src/components/PostUploader.jsx'), 'utf8');
  assert.match(uploader, /const SHOW_LEGACY_2D_AR_UPLOADER = false;/);
  assert.ok((uploader.match(/SHOW_LEGACY_2D_AR_UPLOADER/g) || []).length >= 7);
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
  assert.match(picker, /dark = false/);
});

test('FaceEffectsPicker exposes STUDIO_QUICK_LENSES gated away from live clean mode without forced Arabic', () => {
  const arPicker = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/FaceEffectsPicker.jsx'),
    'utf8'
  );
  assert.match(arPicker, /export const STUDIO_QUICK_LENSES/);
  assert.match(arPicker, /!liveOnlyCleanMakeup/);
  assert.doesNotMatch(arPicker, /defaultValue:\s*'إلغاء الكل'/);
  assert.doesNotMatch(arPicker, /defaultValue:\s*'جاري تفعيل تتبع الوجه الذكي'/);
});
