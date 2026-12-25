import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

test('migration creates studio_templates system with 12 FREE official templates and contest guards', () => {
  const sqlPath = path.join(
    repoRoot,
    'supabase/migrations/20261225040000_studio_video_templates_system.sql'
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.studio_templates/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.studio_template_usages/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES public\.studio_templates/i);
  assert.match(sql, /contest_month text NOT NULL/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_monthly_template_contest_leaderboard/i);
  assert.match(sql, /t\.contest_month = v_month/);
  assert.match(sql, /t\.is_official = false/);
  assert.match(sql, /coalesce\(p\.isadmin, false\) = false/);
  assert.match(sql, /NOT EXISTS \(\s*SELECT 1 FROM public\.v_staff_users/i);
  assert.match(sql, /v_moderation := CASE WHEN v_visibility = 'private' THEN 'approved' ELSE 'pending' END/);

  const slugs = [
    'cinema-spotlight',
    'beat-flash-reel',
    'royal-gold-moment',
    'romantic-love-story',
    'polaroid-memories',
    'travel-postcards',
    'birthday-celebration',
    'eid-royal-greeting',
    'daily-quote-card',
    'magazine-cover-star',
    'brand-promo-showcase',
    'sunset-aesthetic-vibe',
  ];
  for (const slug of slugs) {
    assert.ok(sql.includes(`'${slug}'`), `Missing seeded template slug: ${slug}`);
  }
  const freeSeedMatches = sql.match(/true, false, (true|false), true, 'public', 'approved'/g) || [];
  assert.equal(freeSeedMatches.length, 12, 'Expected all 12 official seed templates to have is_vip_only=false');
  assert.doesNotMatch(sql, /GET DIAGNOSTICS v_inserted = ROW_COUNT/i, 'ROW_COUNT must assign to integer first');
});

test('rich presets migration adds valid local preview images, text_en, and valid per-slot motions/transitions', () => {
  const sql = fs.readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261225050000_studio_templates_rich_presets_and_previews.sql'),
    'utf8'
  );

  // Every referenced local /...webp image must exist under public/
  const imgPaths = Array.from(new Set(sql.match(/\/(?:creator-photos|live-studios|room-backgrounds)\/[a-z0-9_-]+\.webp/gi) || []));
  assert.ok(imgPaths.length >= 12, 'Expected rich variety of local preview images');
  for (const rel of imgPaths) {
    const abs = path.join(repoRoot, 'public', rel.slice(1));
    assert.ok(fs.existsSync(abs), `Missing public asset referenced in SQL migration: ${rel}`);
  }

  assert.match(sql, /'text_en'/);
  assert.match(sql, /'motion_speed'/);
  assert.match(sql, /'shatter_assemble'/);
  assert.match(sql, /'shatter'/);
  assert.match(sql, /'spin_whip'/);
  assert.match(sql, /'split_curtain'/);
  assert.match(sql, /'flip_card'/);
  // Ensure transition id zoom_burst is NOT mistakenly used as a motion
  assert.doesNotMatch(sql, /'motion',\s*'zoom_burst'/);
});

test('studioTemplates library exposes 12 motions, 8 transitions, speed options, per-slot resolver, and existing preview images', () => {
  const lib = fs.readFileSync(path.join(repoRoot, 'src/lib/studioTemplates.js'), 'utf8');
  const renderer = fs.readFileSync(path.join(repoRoot, 'src/lib/templateVideoRenderer.js'), 'utf8');

  const requiredMotions = [
    'zoom_in', 'zoom_out', 'pan_up', 'pan_right', 'pulse', 'slide_zoom',
    'rotate_cw', 'rotate_360', 'tilt_sway', 'shake_beat', 'ken_burns', 'shatter_assemble',
  ];
  for (const m of requiredMotions) {
    assert.ok(lib.includes(`id: '${m}'`), `Missing motion preset in library: ${m}`);
    assert.ok(renderer.includes(`'${m}'`), `Missing motion handler in renderer: ${m}`);
  }

  const requiredTransitions = [
    'fade', 'flash', 'slide_left', 'shatter', 'spin_whip', 'zoom_burst', 'split_curtain', 'flip_card',
  ];
  for (const tr of requiredTransitions) {
    assert.ok(lib.includes(`id: '${tr}'`), `Missing transition preset in library: ${tr}`);
    assert.ok(renderer.includes(`'${tr}'`), `Missing transition handler in renderer: ${tr}`);
  }

  assert.match(lib, /export const MOTION_SPEED_OPTIONS/);
  assert.match(lib, /export function resolveSlotRecipe/);
  assert.match(lib, /export function getTemplatePreviewImages/);
  assert.match(lib, /export function getLayerDefaultText/);
  assert.match(lib, /export function buildVariedSlots/);
  assert.match(lib, /title_ar:\s*titleAr\s*\|\|\s*null/);

  const libImgPaths = Array.from(new Set(lib.match(/\/(?:creator-photos|live-studios|room-backgrounds)\/[a-z0-9_-]+\.webp/gi) || []));
  for (const rel of libImgPaths) {
    const abs = path.join(repoRoot, 'public', rel.slice(1));
    assert.ok(fs.existsSync(abs), `Missing public asset referenced in studioTemplates.js: ${rel}`);
  }

  assert.match(renderer, /preloadTemplatePreviewImages/);
  assert.match(renderer, /customAudioUrl/);
});

test('TemplateStudioModal respects app language, supports media & audio upload, live audible preview, and per-clip editor', () => {
  const modal = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/TemplateStudioModal.jsx'),
    'utf8'
  );
  // Single name field — no separate forced Arabic input
  assert.doesNotMatch(modal, /اسم القالب \(عربي\)/);
  assert.doesNotMatch(modal, /Title \(Arabic\)/);

  // Live audible <audio> preview and custom audio upload
  assert.match(modal, /<audio\s+ref=\{previewAudioRef\}/);
  assert.match(modal, /accept="audio\//);
  assert.match(modal, /customAudioUrl/);

  // Create tab media upload and per-clip customization
  assert.match(modal, /createFileInputRef/);
  assert.match(modal, /SlotEffectsEditor/);
  assert.match(modal, /buildVariedSlots/);
  assert.match(modal, /preloadTemplatePreviewImages/);
  assert.match(modal, /getLayerDefaultText/);

  // Switching templates preserves existing uploaded media and chosen audio (custom or library)
  const fnMatch = modal.match(/const selectTemplateForApply = useCallback\([\s\S]*?\n  \);/);
  assert.ok(fnMatch, 'Could not locate selectTemplateForApply');
  const fnBody = fnMatch[0];
  assert.doesNotMatch(fnBody, /replaceApplyAudioFile\(null\)/);
  assert.doesNotMatch(fnBody, /setSlotFiles\(\[\]\)/);
  assert.match(fnBody, /else if \(!customAudioFile\)/);
  assert.match(fnBody, /setSelectedAudioId\(\s*\(prev\) => options\.initialAudioId \|\| prev/);
});

test('studioTemplates UI and admin routes are properly wired', () => {
  const createMoment = fs.readFileSync(path.join(repoRoot, 'src/pages/CreateMomentPage.jsx'), 'utf8');
  assert.match(createMoment, /searchParams\.get\('template'\)/);
  assert.match(createMoment, /initialTemplateId=/);

  const accountDraft = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/AccountStudioDraft.jsx'),
    'utf8'
  );
  assert.match(accountDraft, /onTemplateApplied=/);
  assert.match(accountDraft, /initialTemplateId=\{initialTemplateId\}/);

  const captureEntry = fs.readFileSync(
    path.join(repoRoot, 'src/components/studio/MomentCaptureEntry.jsx'),
    'utf8'
  );
  assert.match(captureEntry, /TemplateStudioModal/);
  assert.match(captureEntry, /Video Templates/);

  const uploader = fs.readFileSync(path.join(repoRoot, 'src/components/PostUploader.jsx'), 'utf8');
  assert.match(uploader, /recordTemplateUsage/);
  const usageCalls = uploader.match(/await recordTemplateUsage\(/g) || [];
  assert.equal(usageCalls.length, 3, 'Expected recordTemplateUsage in receipt, admin, and user publish branches');

  const postCard = fs.readFileSync(path.join(repoRoot, 'src/components/PostCard.jsx'), 'utf8');
  assert.match(postCard, /getPostTemplateBadge/);
  assert.match(postCard, /\/create-moment\?template=/);

  const appJsx = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /AdminTemplatesPage/);
  assert.match(appJsx, /path="templates"/);

  const adminLayout = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.match(adminLayout, /href: 'templates'/);
  assert.match(adminLayout, /\bFilm\b/);
  assert.doesNotMatch(adminLayout, /'قوالب الفيديو \/ Templates'/);
});
