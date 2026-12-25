import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

test('admin public audio SQL migration defines all 4 RPCs with staff permission guards and valid enum checks', () => {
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

  assert.equal(
    (sql.match(/has_staff_permission\(v_uid, 'can_manage_reports'\)/g) || []).length,
    4,
    'Every admin public audio RPC must enforce can_manage_reports permission or is_admin'
  );
  assert.match(sql, /'platform_original'/);
  assert.match(sql, /'global'/);
  assert.match(sql, /'approved'/);
});

test('api/admin-ai-music.mjs is registered in vercel.json, auth-protected, and provider-agnostic', () => {
  const apiCode = fs.readFileSync(path.join(repoRoot, 'api/admin-ai-music.mjs'), 'utf8');
  assert.match(apiCode, /authorizeStaffCaller/);
  assert.match(apiCode, /can_manage_reports/);
  assert.match(apiCode, /AI_MUSIC_PROVIDER/);
  assert.match(apiCode, /AI_MUSIC_API_URL/);
  assert.match(apiCode, /AI_MUSIC_API_KEY/);
  assert.match(apiCode, /provider_not_configured/);
  assert.match(apiCode, /supported_providers/);

  const vercel = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
  assert.ok(vercel.functions['api/admin-ai-music.mjs'], 'api/admin-ai-music.mjs missing from vercel.json');
});

test('AdminAudioLibrary UI provides public catalog add/delete/toggle and AI song generator ready modal', () => {
  const page = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminAudioLibrary.jsx'), 'utf8');
  assert.match(page, /adminListPublicAudioTracks/);
  assert.match(page, /adminUploadAndAddPublicAudioTrack/);
  assert.match(page, /adminUpdatePublicAudioTrack/);
  assert.match(page, /adminDeletePublicAudioTrack/);
  assert.match(page, /getAiMusicProviderStatus/);
  assert.match(page, /requestAiSongGeneration/);
  assert.match(page, /Generate AI Song/);
  assert.match(page, /AI_MUSIC_API_KEY/);

  const adminLayout = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.doesNotMatch(adminLayout, /'مكتبة الصوتيات \/ Audio'/);
  assert.match(adminLayout, /s4\.admin\.layout\.nav\.audioLibrary/);
});
