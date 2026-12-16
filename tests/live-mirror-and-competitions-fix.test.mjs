import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('live camera mirror mode supports GPU vertex flip, processor pipeline, and CSS fallback', () => {
  const filterLib = readText('src/lib/liveVideoFilter.js');
  const renderer = readText('src/lib/liveVideoFilterRenderer.js');
  const processor = readText('src/lib/liveVideoFilterProcessor.js');
  const binding = readText('src/lib/liveVideoFilterBinding.js');
  const broadcastMedia = readText('src/lib/broadcastMedia.js');
  const livePractice = readText('src/lib/livePractice.js');

  assert.match(filterLib, /export const hasVideoMirror/);
  assert.match(filterLib, /export function needsVideoFilterProcessor/);
  assert.match(filterLib, /\.\.\.\(safeMirror \? \{ mirror: true \} : \{\}\)/);

  assert.match(renderer, /uniform float mirror/);
  assert.match(renderer, /mirror>0\.5\?1\.0-u:u/);
  assert.match(renderer, /gl\.getUniformLocation\(program,'mirror'\)/);

  assert.match(processor, /if\(selection\.id==='original'&&!wants2d&&!selection\.mirror\)return;/);
  assert.match(binding, /needsProcessing=selection\.id!=='original'\|\|needsAr\|\|Boolean\(selection\.mirror\)/);

  assert.match(broadcastMedia, /needsVideoFilterProcessor/);
  assert.match(broadcastMedia, /mirrorCssFallback/);
  assert.match(livePractice, /needsVideoFilterProcessor/);
  assert.match(livePractice, /mirrorCssFallback/);
});

test('live broadcast mirror toggle and video preview fallback are wired across Studio, Stage, and Controls', () => {
  const videoComp = readText('src/components/broadcast/BroadcastVideo.jsx');
  const stage = readText('src/components/broadcast/BroadcastStage.jsx');
  const podcast = readText('src/components/broadcast/PodcastStudio.jsx');
  const quickControls = readText('src/components/broadcast/LiveMediaControls.jsx');
  const studioTools = readText('src/components/broadcast/ClassicStudioTools.jsx');
  const prep = readText('src/components/broadcast/LivePreparation.jsx');
  const broadcastPage = readText('src/pages/BroadcastPage.jsx');

  assert.match(videoComp, /mirrored=false/);
  assert.match(videoComp, /scaleX\(-1\)/);
  assert.match(stage, /mirrored=\{Boolean\(mediaTrack\.local && media\?\.mirrorCssFallback\)\}/);
  assert.match(stage, /mirrored=\{Boolean\(hostCameraTrack\.local && media\?\.mirrorCssFallback\)\}/);
  assert.match(podcast, /mirrored=\{Boolean\(trk\.local && media\?\.mirrorCssFallback\)\}/);

  assert.match(quickControls, /data-testid="live-mirror-camera-btn"/);
  assert.match(studioTools, /data-testid="classic-tools-mirror-btn"/);
  assert.match(prep, /data-testid="live-prep-mirror-btn"/);
  assert.match(prep, /preview\.mirrorCssFallback/);
  assert.match(broadcastPage, /handleToggleMirror/);
  assert.match(broadcastPage, /data-testid="prelive-mirror-btn"/);
  assert.match(broadcastPage, /onToggleMirror=\{handleToggleMirror\}/);
});

test('competition public read optimization migration adds indexes and set-based eligible_users CTE', () => {
  const sql = readText(
    'supabase/migrations/20261216020000_optimize_competition_public_read_performance.sql'
  );
  assert.match(sql, /CREATE INDEX IF NOT EXISTS idx_live_room_gift_events_created_at/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS idx_live_room_messages_created_at_active/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS idx_global_messages_created_at_spent/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS idx_staff_periods_user_id/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION famo_competitions\.accepted_ranking/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION famo_competitions\.room_activity_ranking/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION famo_competitions\.public_cycle_with_counts/);
  assert.match(sql, /eligible_users AS MATERIALIZED/);
  assert.match(sql, /SELECT sp0\.user_id, max\(sp0\.ended_at\)/);
  assert.doesNotMatch(sql, /\n\s*SELECT user_id, max\(ended_at\)/);
});
