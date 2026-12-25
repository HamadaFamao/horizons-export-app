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
    'export const DEEPAR_QUICKSTART_EFFECTS_ROOT',
    'export const DEEPAR_EFFECT_CACHE_NAME',
    'export async function prewarmDeepArEffects',
    'export const PRO_ACCESSORY_CATEGORIES',
    'export function mergeArEffectCatalog',
    'export function syncActiveBeautyNodes',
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
  assert.doesNotMatch(proAr, /Promise\.allSettled\(tasks\)/);
  assert.match(proAr, /for \(const fn of tasks\)/);
  assert.match(proAr, /changeParameterBool\('EyeColoring', '', 'enabled', true\)/);
  assert.match(proAr, /changeParameterVector\(\s*'leftEye'/);
  assert.match(proAr, /changeParameterVector\(\s*'rightEye'/);
  assert.match(proAr, /hexToRgba\(eyes\.eyeColor \|\| '#4e7a5b', 90\)/);
  assert.match(proAr, /effectBufferCache/);
  assert.match(proAr, /prewarmAccessories/);
  assert.match(proAr, /activeUserEffectFetches/);
  assert.match(proAr, /setFps\?\.\(30\)/);
  assert.doesNotMatch(proAr, /segmentationModelsPredownload/);
  assert.match(proAr, /concurrency:\s*1/);
  assert.match(proAr, /famo-deepar-effects-v1/);
  assert.match(proAr, /cacheLensContent/);
  assert.match(proAr, /activeLookId:\s*null/);
  for (const eff of [
    'viking_helmet.deepar',
    'flower_face.deepar',
    'Neon_Devil_Horns.deepar',
    'effects/aviators',
    'ray-ban-wayfarer.deepar',
    'Vendetta_Mask.deepar',
    'effects/lion',
    'effects/koala',
    'effects/dalmatian',
    'Humanoid.deepar',
    'Emotions_Exaggerator.deepar',
    'Fire_Effect.deepar',
    'Pixel_Hearts.deepar',
    'effects/galaxy_background',
  ]) {
    assert.ok(proAr.includes(eff), `Missing DeepAR 3D effect in proArEngine.js: ${eff}`);
  }
});

test('applyProBeautyState executes sequentially and preserves eyeColor when eyelashes are subsequently enabled', async () => {
  const { applyProBeautyState, createDefaultProBeautyState, mergeArEffectCatalog, PRO_ACCESSORY_CATALOG } =
    await import('../src/lib/proArEngine.js');

  const events = [];
  let inFlight = 0;
  let maxConcurrent = 0;
  const track = (name) => async (val) => {
    inFlight += 1;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    await new Promise((r) => setTimeout(r, 2));
    events.push([name, val]);
    inFlight -= 1;
  };

  const beautyMock = {
    disable: track('disable'),
    skinSmoothing: { set: track('smoothing') },
    faceMakeup: {
      foundation: { amount: { set: track('foundationAmount') }, color: { setTemplate: track('foundationTone') } },
      blush: {
        intensity: { set: track('blushIntensity') },
        applicationArea: { setTemplate: track('blushArea') },
        color: { set: track('blushColor') },
      },
      contouring: { intensity: { set: track('contourIntensity') }, color: { setTemplate: track('contourShade') } },
      highlighter: { intensity: { set: track('highlighterIntensity') }, color: { set: track('highlighterColor') } },
      cheekGlitter: { enable: { set: track('cheekGlitter') } },
    },
    faceMorphing: Object.fromEntries(
      ['faceShape', 'jawlineShape', 'noseSize', 'eyeSize', 'lipFullness', 'eyebrowsThickness', 'eyebrowsHeight'].map((k) => [
        k,
        { set: track(k) },
      ])
    ),
    lipMakeup: {
      lipstick: {
        enable: { set: track('lipstickEnable') },
        shade: { setTemplate: track('lipstickShade') },
        amount: { set: track('lipstickAmount') },
      },
      lipGloss: {
        enable: { set: track('glossEnable') },
        gloss: { setTemplate: track('glossTemplate') },
        amount: { set: track('glossAmount') },
      },
    },
    eyeMakeup: {
      eyeshadow: {
        basic: {
          enable: { set: track('eyeshadowEnable') },
          look: { setTemplate: track('eyeshadowLook') },
          color: { set: track('eyeshadowColor') },
        },
      },
      eyeliner: { enable: { set: track('eyelinerEnable') }, look: { setTemplate: track('eyelinerLook') } },
      eyelashes: { enable: { set: track('eyelashesEnable') }, look: { setTemplate: track('eyelashesLook') } },
    },
    eyeEnhancements: {
      eyeColor: { enable: { set: track('eyeColorEnable') }, color: { set: track('eyeColor') } },
    },
  };

  const nodeState = new Map();
  const vecState = new Map();
  const rawDeepArMock = {
    changeParameterBool: (node, _comp, param, val) => nodeState.set(`${node}.${param}`, val),
    changeParameterVector: (node, _comp, param, r, g, b, a) => vecState.set(`${node}.${param}`, { r, g, b, a }),
  };

  const step1 = createDefaultProBeautyState();
  step1.eyes.eyeColorEnabled = true;
  step1.eyes.eyeColor = '#356f99';
  const res1 = await applyProBeautyState(beautyMock, step1, { rawDeepAr: rawDeepArMock });
  assert.equal(res1.hadErrors, false);
  assert.equal(maxConcurrent, 1, 'applyProBeautyState must run sequentially, never concurrently');
  assert.equal(nodeState.get('EyeColoring.enabled'), true);

  // Simulate eyelashes texture switch attempting to turn off EyeColoring
  nodeState.set('EyeColoring.enabled', false);
  const step2 = JSON.parse(JSON.stringify(step1));
  step2.eyes.eyelashesEnabled = true;
  step2.eyes.eyelashesLook = 'long';
  const res2 = await applyProBeautyState(beautyMock, step2, {
    prevBeauty: res1.beauty,
    prevCompareOriginal: res1.compareOriginal,
    rawDeepAr: rawDeepArMock,
  });

  assert.equal(res2.hadErrors, false);
  assert.equal(res2.hadTextureChange, true);
  assert.equal(maxConcurrent, 1);
  assert.equal(nodeState.get('EyeColoring.enabled'), true, 'EyeColoring must stay enabled after eyelashes');
  assert.equal(nodeState.get('base_eyelashes.enabled'), true);
  assert.ok(vecState.get('leftEye.u_color'), 'leftEye color must be re-asserted');
  assert.ok(vecState.get('rightEye.u_color'), 'rightEye color must be re-asserted');
  assert.ok(Math.abs(vecState.get('leftEye.u_color').a - 90 / 255) < 0.01, 'eye color alpha should be realistic (90/255)');

  const merged = mergeArEffectCatalog([
    { id: 'u1', slug: 'gold_earrings', name: 'Gold Earrings', name_ar: 'حلق ذهب', category: 'jewelry', effect_url: 'https://example.com/ear.deepar', is_active: true },
  ]);
  assert.equal(merged[0].id, 'none');
  assert.equal(merged[1].id, 'gold_earrings');
  assert.equal(merged[1].category, 'jewelry');
  assert.ok(PRO_ACCESSORY_CATALOG.length >= 15);
  assert.equal(PRO_ACCESSORY_CATALOG[1].id, 'aviators_3d', 'lightweight effects should appear first');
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
  assert.match(panel, /selectedEyeTool/);
  assert.match(panel, /selectedLipTool/);
  assert.match(panel, /PRO_ACCESSORY_CATEGORIES/);
  assert.match(panel, /accessoryCatalog/);
  assert.match(panel, /applyingAccessoryId/);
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
  assert.match(recorder, /\[proArState\.accessoryId,\s*arAccessoryCatalog,\s*proArStatus\]/);
  assert.match(recorder, /listActiveStudioArEffects/);
  assert.match(recorder, /mergeArEffectCatalog/);
  assert.match(recorder, /prewarmAccessories/);
  assert.match(recorder, /applyingAccessoryId/);
  assert.match(recorder, /getDeepArCanvasSize/);
  assert.match(recorder, /lastArPaintTs/);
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

test('AdminArEffectsPage and can_manage_ar_effects permission are wired across admin layout, staff, context, and routes', () => {
  const page = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminArEffectsPage.jsx'), 'utf8');
  assert.match(page, /store\.deepar\.ai/);
  assert.match(page, /developer\.deepar\.ai\/downloads/);
  assert.match(page, /docs\.deepar\.ai\/deepar-sdk\/filters/);
  assert.match(page, /adminUploadArEffectAsset/);
  assert.match(page, /adminUpsertStudioArEffect/);
  assert.match(page, /adminDeleteStudioArEffect/);

  const ctx = fs.readFileSync(path.join(repoRoot, 'src/contexts/AdminPermissionsContext.jsx'), 'utf8');
  assert.ok((ctx.match(/can_manage_ar_effects/g) || []).length >= 3);

  const staff = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminStaff.jsx'), 'utf8');
  assert.ok((staff.match(/can_manage_ar_effects/g) || []).length >= 3);

  const layout = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.match(layout, /href:\s*'ar-effects'/);
  assert.match(layout, /permission:\s*'can_manage_ar_effects'/);

  const app = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  assert.match(app, /AdminArEffectsPage/);
  assert.match(app, /path="ar-effects"/);
  assert.match(app, /permission="can_manage_ar_effects"/);
});

test('Live Broadcast integrates Pro AR Studio (DeepAR + Snap AR ready + GPU backgrounds) into LiveKit pipeline', () => {
  const filterCfg = fs.readFileSync(path.join(repoRoot, 'src/lib/liveVideoFilter.js'), 'utf8');
  assert.match(filterCfg, /export function normalizeLiveProAr/);
  assert.match(filterCfg, /export function hasActiveLiveProAr/);
  assert.match(filterCfg, /export function needsLiveProArPipeline/);
  assert.match(filterCfg, /snapLensId:\s*'none'/);

  const processor = fs.readFileSync(path.join(repoRoot, 'src/lib/liveVideoFilterProcessor.js'), 'utf8');
  assert.match(processor, /export function getLiveProArRuntimeState/);
  assert.match(processor, /export function subscribeLiveProArRuntime/);
  assert.match(processor, /export function requestLiveProArRetry/);
  assert.match(processor, /createProArEngine/);
  assert.match(processor, /provider:'deepar'/);
  assert.match(processor, /provider:'snap'/);
  assert.match(processor, /resolveDeepArBgImageUrl/);
  assert.match(processor, /listActiveStudioArEffects/);
  assert.match(processor, /destroyDeepAr\(\)/);
  assert.match(processor, /destroySnap\(\)/);

  const ui = fs.readFileSync(path.join(repoRoot, 'src/components/broadcast/LiveVideoFilters.jsx'), 'utf8');
  assert.match(ui, /ProArStudioPanel/);
  assert.match(ui, /accessoryCatalog=\{accessoryCatalog\}/);
  assert.match(ui, /applyingAccessoryId=/);
  assert.match(ui, /snapLenses=/);
  assert.match(ui, /onUndo=\{handleUndoProAr\}/);
  assert.match(ui, /useDeepArBackground=\{proArEnabled\}/);
  assert.match(ui, /listActiveStudioArEffects/);
  assert.match(ui, /data-testid="live-pro-ar-panel"/);

  const prep = fs.readFileSync(path.join(repoRoot, 'src/components/broadcast/LivePreparation.jsx'), 'utf8');
  assert.match(prep, /isProArStudioEnabled/);
  assert.match(prep, /data-filters-open=/);
  assert.match(prep, /setupCollapsed/);

  const studioCss = fs.readFileSync(path.join(repoRoot, 'src/components/broadcast/invisible-studio.css'), 'utf8');
  assert.match(studioCss, /\.live-video-filters \*, \.live-sheet-handle/);
  assert.match(studioCss, /\[data-panel="filters"\]/);
  assert.match(studioCss, /backdrop-filter:blur\(14px\)/);
  assert.match(studioCss, /preparation-studio\[data-filters-open\]/);
});
