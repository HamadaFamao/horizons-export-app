import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveGiftStageMode,
  cinematicStageFrame,
  giftPresentation,
  videoStallLimit,
} from '../src/lib/giftPresentation.js';
import {
  giftToFormState,
  buildGiftCreatePayload,
  buildGiftUpdatePatch,
} from '../src/lib/adminGiftPayload.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('giftPresentation supports cinematic_stage mode, 22s max duration, and anchored theater bounds', () => {
  assert.equal(
    resolveGiftStageMode({
      animation_asset_url: 'https://cdn.example/lion.mp4',
      animation_asset_type: 'video/mp4',
      metadata: { presentation: { stage_mode: 'cinematic_stage', blend_mode: 'normal' } },
    }),
    'cinematic_stage'
  );
  assert.equal(
    resolveGiftStageMode({
      animation_asset_url: 'https://cdn.example/lion.mp4',
      animation_asset_type: 'video/mp4',
      metadata: { presentation: { blend_mode: 'normal' } },
    }),
    'cinematic_stage'
  );
  assert.equal(
    resolveGiftStageMode({
      animation_asset_url: 'https://cdn.example/rose-rgb-alpha.mp4',
      animation_asset_type: 'video/mp4',
      metadata: { presentation: { alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' } },
    }),
    'standard'
  );

  const pres = giftPresentation({
    animation_asset_url: 'https://cdn.example/croc.mp4',
    animation_asset_type: 'video/mp4',
    animation_duration_ms: 18000,
  });
  assert.equal(pres.durationMs, 18000);
  assert.equal(
    giftPresentation({
      animation_asset_url: 'https://cdn.example/long.mp4',
      animation_asset_type: 'video/mp4',
      animation_duration_ms: 99000,
    }).durationMs,
    22000
  );
  assert.ok(videoStallLimit(18000) >= 24000);

  const seatsMobile = { left: 0, top: 64, bottom: 280, width: 390, height: 216 };
  const roomFrame = cinematicStageFrame(390, 844, 'room', 16 / 9, 'large', {
    left: 0,
    top: 280,
    width: 390,
    height: 460,
  }, seatsMobile);
  assert.equal(roomFrame.width, 390);
  assert.equal(roomFrame.left, 195);
  assert.ok(roomFrame.height >= 220 && roomFrame.height <= 270);
  assert.ok(roomFrame.top >= roomFrame.safeTop && roomFrame.top <= roomFrame.safeBottom);

  const royalFrame = cinematicStageFrame(390, 844, 'room', 16 / 9, 'royal', {
    left: 0,
    top: 280,
    width: 390,
    height: 460,
  }, seatsMobile);
  assert.equal(royalFrame.width, 390);
  assert.equal(royalFrame.left, 195);
  assert.ok(royalFrame.height >= 260 && royalFrame.height <= 320);
  assert.ok(royalFrame.height >= roomFrame.height);
  const royalTopEdge = royalFrame.top - royalFrame.height / 2;
  assert.ok(royalTopEdge >= 270 && royalTopEdge <= 286);

  const desktopFrame = cinematicStageFrame(1280, 800, 'room', 16 / 9, 'royal', null, {
    left: 0,
    top: 64,
    bottom: 764,
    width: 312,
    height: 700,
  });
  assert.equal(desktopFrame.width, 1280);
  assert.equal(desktopFrame.left, 640);
  assert.ok(desktopFrame.height >= 240 && desktopFrame.height <= 380);

  const bcastFrame = cinematicStageFrame(390, 844, 'broadcast', 16 / 9, 'royal', null);
  assert.equal(bcastFrame.width, 390);
  assert.equal(bcastFrame.left, 195);
  assert.ok(bcastFrame.height >= 220 && bcastFrame.height <= 360);
});

test('adminGiftPayload round-trips cinematic_stage cleanly and removes sbs_rgb_alpha when cinematic', () => {
  const created = buildGiftCreatePayload({
    code: 'TEST_CINE',
    name_en: 'Test Cinema Gift',
    name_ar: 'هدية سينمائية',
    cost: 10000,
    animation_asset_url: 'https://cdn.example/test.mp4',
    animation_asset_type: 'video/mp4',
    animation_duration_ms: 12000,
    stage_mode: 'cinematic_stage',
    alpha_layout: 'sbs_rgb_alpha',
    blend_mode: 'screen',
  });
  assert.equal(created.metadata.presentation.stage_mode, 'cinematic_stage');
  assert.equal(created.metadata.presentation.blend_mode, 'normal');
  assert.equal(created.metadata.presentation.alpha_layout, undefined);
  assert.equal(created.animation_duration_ms, 12000);

  const form = giftToFormState(created);
  assert.equal(form.stage_mode, 'cinematic_stage');

  const patch = buildGiftUpdatePatch(
    {
      id: 142,
      code: 'FAMO_NILE_CROCODILE',
      name_en: 'Nile Crocodile',
      cost: 300000,
      animation_duration_ms: 10000,
      metadata: { presentation: { alpha_layout: 'sbs_rgb_alpha', blend_mode: 'normal' } },
    },
    {
      code: 'FAMO_NILE_CROCODILE',
      name_en: 'Nile Crocodile',
      cost: 300000,
      animation_duration_ms: 12000,
      stage_mode: 'cinematic_stage',
    }
  );
  assert.equal(patch.animation_duration_ms, 12000);
  assert.equal(patch.metadata.presentation.stage_mode, 'cinematic_stage');
  assert.equal(patch.metadata.presentation.alpha_layout, undefined);
});

test('GiftPresentation, RoomChat, AdminGiftsPage, migration, and production kit are all wired cleanly', () => {
  const gp = readText('src/components/gifts/GiftPresentation.jsx');
  const rc = readText('src/components/room/RoomChat.jsx');
  const rs = readText('src/components/room/RoomSeats.jsx');
  const ag = readText('src/pages/AdminGiftsPage.jsx');
  const mig = readText('supabase/migrations/20261224010000_cinematic_gift_stage_and_catalog_fixes.sql');
  const pubScript = readText('scripts/publish-cinematic-gifts.mjs');

  assert.match(gp, /data-testid=\{isCinematicStage \? 'gift-cinematic-stage' : undefined\}/);
  assert.match(gp, /data-testid="gift-royal-alpha-backdrop"/);
  assert.match(gp, /data-testid="gift-cinematic-caption"/);
  assert.match(gp, /objectFit:\s*isCinematicStage \? 'cover' : 'contain'/);
  assert.match(gp, /linear-gradient\(180deg, transparent 0%, rgba\(0,0,0,0\.48\) 5%/);
  assert.doesNotMatch(gp, /border:\s*isCinematicStage/);
  assert.doesNotMatch(gp, /borderRadius:\s*isCinematicStage \? 26/);
  assert.doesNotMatch(gp, /inset 0 0 36px rgba\(2,6,23,0\.65\)/);
  assert.match(gp, /cinematicStageFrame\(/);
  assert.match(gp, /data-room-chat-stage="true"/);
  assert.match(gp, /data-room-seats-stage="true"/);

  assert.match(rc, /data-room-chat-stage="true"/);
  assert.match(rs, /data-room-seats-stage="true"/);

  assert.match(ag, /data-testid="admin-gift-stage-mode-select"/);
  assert.match(ag, /max="20000"/);
  assert.match(ag, /autoCinematic/);

  assert.match(mig, /FAMO_NILE_CROCODILE/);
  assert.match(mig, /display_size = 'fullscreen'/);
  assert.match(mig, /الوحش الأحمر/);
  assert.match(mig, /احتفال ملكي/);

  assert.match(pubScript, /stage_mode:\s*'cinematic_stage'/);
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/gifts/keyframes/142-nile-crocodile.jpg')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/gifts/keyframes/5-royal-golden-lion.jpg')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/gifts/keyframes/125-famo-sovereign-galaxy.jpg')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/gifts/keyframes/95-vip-celestial-palace.jpg')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/gifts/keyframes/124-sovereign-throne.jpg')));
});
