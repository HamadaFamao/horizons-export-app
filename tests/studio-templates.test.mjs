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
  // Every official seed row must start free (is_vip_only = false)
  const freeSeedMatches = sql.match(/true, false, (true|false), true, 'public', 'approved'/g) || [];
  assert.equal(freeSeedMatches.length, 12, 'Expected all 12 official seed templates to have is_vip_only=false');
  assert.doesNotMatch(sql, /GET DIAGNOSTICS v_inserted = ROW_COUNT/i, 'ROW_COUNT must assign to integer first');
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
  assert.match(captureEntry, /قوالب الفيديو/);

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
});
