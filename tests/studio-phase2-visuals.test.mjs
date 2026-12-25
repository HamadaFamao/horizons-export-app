import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

test('VirtualBackgroundPicker exposes 15 backgrounds with existing local assets and Chroma Key controls', () => {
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

  assert.match(code, /chroma_green/);
  assert.match(code, /chroma_blue/);
  assert.match(code, /setChromaKeyConfig/);
  assert.match(code, /sensitivity/);
  assert.match(code, /smoothness/);
  assert.match(code, /spill/);
  assert.match(code, /accept="image\/\*"/);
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
