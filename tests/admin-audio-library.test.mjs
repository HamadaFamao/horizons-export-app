import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

test('admin public audio SQL migration defines all 4 RPCs with valid enum checks', () => {
  const sql = fs.readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261225060000_admin_public_audio_library_and_ai_songs.sql'),
    'utf8'
  );

  for (const fn of [
    'admin_list_public_audio_tracks',
    'admin_add_public_audio_track',
    'admin_update_public_audio_track',
    'admin_delete_public_audio_track',
  ]) {
    assert.ok(sql.includes(`CREATE OR REPLACE FUNCTION public.${fn}`), `Missing RPC: ${fn}`);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${fn}`), `Missing GRANT for: ${fn}`);
  }
  assert.match(sql, /'platform_original'/);
  assert.match(sql, /'global'/);
  assert.match(sql, /'approved'/);
});

test('dedicated can_manage_audio_library permission locks down all 7 audio RPCs and defaults non-managers to false', () => {
  const sql = fs.readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261225070000_audio_library_staff_permission.sql'),
    'utf8'
  );

  assert.match(sql, /ADD COLUMN IF NOT EXISTS can_manage_audio_library boolean NOT NULL DEFAULT false/i);
  assert.match(sql, /WHEN role IN \('manager', 'super_admin'\) THEN true/i);
  assert.match(sql, /CREATE OR REPLACE VIEW public\.v_staff_users AS/i);
  assert.match(sql, /COALESCE\(sup\.can_manage_audio_library, rp\.can_manage_audio_library, false\) AS can_manage_audio_library/i);
  assert.match(sql, /WHEN 'can_manage_audio_library' THEN COALESCE\(v_row\.can_manage_audio_library, false\)/i);
  assert.match(sql, /p_can_manage_audio_library boolean DEFAULT NULL/i);

  for (const fn of [
    'admin_list_public_audio_tracks',
    'admin_add_public_audio_track',
    'admin_update_public_audio_track',
    'admin_delete_public_audio_track',
    'admin_list_audio_moderation',
    'admin_review_audio_track',
    'admin_resolve_audio_copyright_report',
  ]) {
    assert.ok(sql.includes(`CREATE OR REPLACE FUNCTION public.${fn}`), `Missing tightened RPC: ${fn}`);
  }
  assert.equal(
    (sql.match(/has_staff_permission\(v_uid, 'can_manage_audio_library'\)/g) || []).length,
    7,
    'All 7 audio library RPCs must enforce can_manage_audio_library'
  );
  assert.doesNotMatch(sql, /p4_is_staff\(\)/, 'Audio RPCs must no longer allow all staff indiscriminately');
});

test('api/admin-ai-music.mjs is registered in vercel.json, enforces can_manage_audio_library, and is provider-agnostic', () => {
  const apiCode = fs.readFileSync(path.join(repoRoot, 'api/admin-ai-music.mjs'), 'utf8');
  assert.match(apiCode, /authorizeStaffCaller/);
  assert.match(apiCode, /can_manage_audio_library/);
  assert.doesNotMatch(apiCode, /can_manage_reports/);
  assert.match(apiCode, /AI_MUSIC_PROVIDER/);
  assert.match(apiCode, /AI_MUSIC_API_URL/);
  assert.match(apiCode, /AI_MUSIC_API_KEY/);
  assert.match(apiCode, /provider_not_configured/);
  assert.match(apiCode, /supported_providers/);

  const vercel = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
  assert.ok(vercel.functions['api/admin-ai-music.mjs'], 'api/admin-ai-music.mjs missing from vercel.json');
});

test('AdminAudioLibrary, AdminStaff, AdminPermissionsContext, AdminLayout, and App.jsx wire can_manage_audio_library', () => {
  const page = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminAudioLibrary.jsx'), 'utf8');
  assert.match(page, /adminListPublicAudioTracks/);
  assert.match(page, /adminUploadAndAddPublicAudioTrack/);
  assert.match(page, /adminUpdatePublicAudioTrack/);
  assert.match(page, /adminDeletePublicAudioTrack/);
  assert.match(page, /getAiMusicProviderStatus/);
  assert.match(page, /requestAiSongGeneration/);
  assert.match(page, /Generate AI Song/);
  assert.match(page, /AI_MUSIC_API_KEY/);

  const staff = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminStaff.jsx'), 'utf8');
  assert.match(staff, /key: 'can_manage_audio_library'/);
  assert.match(staff, /p_can_manage_audio_library:/);

  const permsCtx = fs.readFileSync(path.join(repoRoot, 'src/contexts/AdminPermissionsContext.jsx'), 'utf8');
  assert.equal((permsCtx.match(/can_manage_audio_library/g) || []).length, 5);

  const adminLayout = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.doesNotMatch(adminLayout, /'مكتبة الصوتيات \/ Audio'/);
  assert.match(adminLayout, /s4\.admin\.layout\.nav\.audioLibrary/);
  assert.match(adminLayout, /id: 'audioLibrary'[\s\S]*?permission: 'can_manage_audio_library'/);

  const appJsx = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /path="audio-library"[^>]*AdminSectionGuard permission="can_manage_audio_library"/);
});
