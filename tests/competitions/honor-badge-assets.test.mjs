import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  CAREER_HONOR_TIERS,
  CREATOR_HONOR_TIERS,
} from '../../src/features/competitions/model.js';
import {
  HONOR_BADGE_BUCKET,
  HONOR_BADGE_MAX_BYTES,
  HONOR_BADGE_TIERS,
  HONOR_BADGE_TRACKS,
  HONOR_TIER_LABEL_KEYS,
  buildHonorBadgeStoragePath,
  createEmptyHonorBadgeMap,
  normalizeHonorBadgeAssets,
  resolveHonorBadgeUrl,
  validateHonorBadgeFile,
} from '../../src/features/competitions/honorBadgeAssets.js';

const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const LOCALES_DIR = path.join(ROOT_DIR, 'src', 'locales');
const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

function flattenKeys(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flattenKeys(value, fullKey, out);
    } else {
      out[fullKey] = value;
    }
  }
  return out;
}

test('createEmptyHonorBadgeMap & normalizeHonorBadgeAssets support exactly 2x6=12 slots and sanitize URLs', () => {
  const empty = createEmptyHonorBadgeMap();
  assert.deepEqual(Object.keys(empty), ['broadcaster', 'video_creator']);
  assert.deepEqual(Object.keys(empty.broadcaster).map(Number), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(Object.keys(empty.video_creator).map(Number), [1, 2, 3, 4, 5, 6]);

  const { byTrack, records } = normalizeHonorBadgeAssets([
    {
      track: 'broadcaster',
      tier: 1,
      image_url: 'https://cdn.example.com/badges/b-t1.png',
      storage_path: 'broadcaster/tier-1-abc.png',
      updated_at: '2026-11-28T10:00:00Z',
    },
    {
      track: 'video_creator',
      tier: 6,
      image_url: '/local/badges/vc-t6.webp',
      storage_path: null,
      updated_at: '2026-11-28T10:05:00Z',
    },
    // Unsafe / invalid slots must be rejected safely to null
    { track: 'broadcaster', tier: 2, image_url: 'javascript:alert(1)' },
    { track: 'broadcaster', tier: 3, image_url: 'http://insecure.example.com/badge.png' },
    { track: 'broadcaster', tier: 7, image_url: 'https://cdn.example.com/invalid.png' },
    { track: 'unknown_track', tier: 1, image_url: 'https://cdn.example.com/invalid.png' },
    { track: 'video_creator', tier: 4, image_url: 'https://cdn.example.com/with space.png', storage_path: '../escape.png' },
  ]);

  assert.equal(resolveHonorBadgeUrl(byTrack, 'broadcaster', 1), 'https://cdn.example.com/badges/b-t1.png');
  assert.equal(resolveHonorBadgeUrl(byTrack, 'broadcaster', '1'), 'https://cdn.example.com/badges/b-t1.png');
  assert.equal(resolveHonorBadgeUrl(byTrack, 'broadcaster', 2), null);
  assert.equal(resolveHonorBadgeUrl(byTrack, 'broadcaster', 3), null);
  assert.equal(resolveHonorBadgeUrl(byTrack, 'video_creator', 6), '/local/badges/vc-t6.webp');
  assert.equal(resolveHonorBadgeUrl(byTrack, 'video_creator', 4), null);
  assert.equal(resolveHonorBadgeUrl(byTrack, 'invalid', 1), null);
  assert.equal(resolveHonorBadgeUrl(byTrack, 'broadcaster', 0), null);

  assert.equal(records['broadcaster:1'].storage_path, 'broadcaster/tier-1-abc.png');
  assert.equal(records['video_creator:4'].image_url, null);
  assert.equal(records['video_creator:4'].storage_path, null);
});

test('validateHonorBadgeFile & buildHonorBadgeStoragePath preserve transparent PNG/WebP and match DB storage regex', () => {
  assert.equal(HONOR_BADGE_BUCKET, 'competition-honor-badges');
  assert.equal(HONOR_BADGE_MAX_BYTES, 5 * 1024 * 1024);

  const okPng = validateHonorBadgeFile({ name: 'tier1.png', type: 'image/png', size: 120000 });
  assert.deepEqual(okPng, { ok: true, ext: 'png', contentType: 'image/png' });

  const okWebp = validateHonorBadgeFile({ name: 'tier2.webp', type: 'image/webp', size: 80000 });
  assert.deepEqual(okWebp, { ok: true, ext: 'webp', contentType: 'image/webp' });

  const okNoMimePng = validateHonorBadgeFile({ name: 'badge.PNG', type: '', size: 4200 });
  assert.deepEqual(okNoMimePng, { ok: true, ext: 'png', contentType: 'image/png' });

  assert.equal(validateHonorBadgeFile(null).ok, false);
  assert.equal(validateHonorBadgeFile({ name: 'a.png', type: 'image/png', size: 0 }).ok, false);
  assert.equal(validateHonorBadgeFile({ name: 'a.png', type: 'image/png', size: HONOR_BADGE_MAX_BYTES + 1 }).ok, false);
  assert.equal(validateHonorBadgeFile({ name: 'a.jpg', type: 'image/jpeg', size: 1000 }).ok, false);
  assert.equal(validateHonorBadgeFile({ name: 'a.svg', type: 'image/svg+xml', size: 1000 }).ok, false);

  const regex = /^(broadcaster|video_creator)\/tier-[1-6]-[A-Za-z0-9_-]{1,64}\.(png|webp)$/;
  for (const track of HONOR_BADGE_TRACKS) {
    for (const tier of HONOR_BADGE_TIERS) {
      const pathPng = buildHonorBadgeStoragePath(track, tier, 'png');
      assert.match(pathPng, regex);
      const pathWebp = buildHonorBadgeStoragePath(track, tier, 'webp');
      assert.match(pathWebp, regex);
    }
  }

  assert.throws(() => buildHonorBadgeStoragePath('bad', 1, 'png'));
  assert.throws(() => buildHonorBadgeStoragePath('broadcaster', 7, 'png'));
});

test('Career honor tier thresholds & definitions remain completely unchanged', () => {
  assert.deepEqual(
    CAREER_HONOR_TIERS.map((t) => [t.tier, t.minStars, t.tone]),
    [
      [1, 1, 'bronze'],
      [2, 5, 'silver'],
      [3, 15, 'emerald'],
      [4, 40, 'sapphire'],
      [5, 100, 'gold'],
      [6, 250, 'legend'],
    ]
  );
  assert.deepEqual(
    CREATOR_HONOR_TIERS.map((t) => [t.tier, t.minStars, t.tone]),
    [
      [1, 1, 'bronze'],
      [2, 5, 'silver'],
      [3, 15, 'emerald'],
      [4, 40, 'sapphire'],
      [5, 100, 'gold'],
      [6, 250, 'legend'],
    ]
  );
  assert.equal(Object.keys(HONOR_TIER_LABEL_KEYS).length, 6);
});

test('all 21 locale JSON files define complete parity for s3.competitions.honorBadges keys', () => {
  const en = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const ar = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));
  const enFlat = flattenKeys(en.s3?.competitions?.honorBadges || {}, 's3.competitions.honorBadges');
  const arFlat = flattenKeys(ar.s3?.competitions?.honorBadges || {}, 's3.competitions.honorBadges');

  assert.ok(Object.keys(enFlat).length >= 30);
  assert.deepEqual(Object.keys(arFlat).sort(), Object.keys(enFlat).sort());
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((t) => ar.s3.competitions.honorBadges.tierNames[String(t)]),
    ['برونزي', 'فضي', 'زمردي', 'ياقوتي', 'ذهبي', 'أسطوري']
  );

  for (const locale of ALL_LOCALES) {
    const data = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), 'utf8'));
    const flat = flattenKeys(data.s3?.competitions?.honorBadges || {}, 's3.competitions.honorBadges');
    assert.deepEqual(
      Object.keys(flat).sort(),
      Object.keys(enFlat).sort(),
      `Missing or mismatched honorBadges keys in ${locale}.json`
    );
  }
});
