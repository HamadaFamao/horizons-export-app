import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFERRED_CATEGORIES,
  DEFERRED_PRIORITIES,
  DEFERRED_STATUSES,
  filterDeferredEnhancements,
  summarizeDeferredEnhancements,
} from '../src/lib/deferredEnhancementsHelpers.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('deferredEnhancementsHelpers filter and summarize enhancements accurately', () => {
  assert.ok(DEFERRED_CATEGORIES.some((c) => c.value === 'infrastructure'));
  assert.ok(DEFERRED_PRIORITIES.some((p) => p.value === 'high'));
  assert.ok(DEFERRED_STATUSES.some((s) => s.value === 'completed'));

  const sample = [
    {
      id: '1',
      slug: 'video-streaming-cdn-upgrade',
      title: 'Cloudflare Stream vs Bunny Stream',
      category: 'infrastructure',
      priority: 'high',
      status: 'deferred',
      estimated_cost: 'Bunny Volume $6',
      target_timing: '250 GB',
      trigger_conditions: 'HLS bitrate',
      details: 'Volume network',
    },
    {
      id: '2',
      slug: 'live-ar-lenses-api',
      title: 'AR Lenses Live',
      category: 'live_broadcast',
      priority: 'high',
      status: 'in_progress',
      target_timing: 'MAU agreement',
    },
    {
      id: '3',
      slug: 'done-item',
      title: 'Completed task',
      category: 'growth',
      priority: 'high',
      status: 'completed',
      completion_note: 'Verified in prod',
    },
    {
      id: '4',
      slug: 'compute-scale',
      title: 'Medium Compute',
      category: 'infrastructure',
      priority: 'low',
      status: 'deferred',
    },
  ];

  assert.deepEqual(summarizeDeferredEnhancements(sample), {
    total: 4,
    deferred: 2,
    inProgress: 1,
    completed: 1,
    highPriorityOpen: 2,
  });

  assert.equal(filterDeferredEnhancements(sample, { status: 'deferred' }).length, 2);
  assert.equal(filterDeferredEnhancements(sample, { category: 'infrastructure' }).length, 2);
  assert.equal(
    filterDeferredEnhancements(sample, { search: 'bunny' }).map((x) => x.id).join(','),
    '1'
  );
  assert.equal(
    filterDeferredEnhancements(sample, { status: 'completed', search: 'verified' }).length,
    1
  );
});

test('SQL migration creates admin_deferred_enhancements table, RLS, 4 RPCs, and seeds Cloudflare/Bunny comparison + key deferred items', () => {
  const sql = readText('supabase/migrations/20261215050000_admin_deferred_enhancements.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.admin_deferred_enhancements/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_list_deferred_enhancements\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_upsert_deferred_enhancement\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_set_deferred_enhancement_status\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_delete_deferred_enhancement\(/);
  assert.match(sql, /ON CONFLICT \(slug\) DO NOTHING/);
  assert.match(sql, /video-streaming-cdn-upgrade/);
  assert.match(sql, /Cloudflare Stream/);
  assert.match(sql, /Bunny Stream/);
  assert.match(sql, /live-ar-lenses-api/);
  assert.match(sql, /SU-574384/);
  assert.match(sql, /original-sounds-competition/);
  assert.match(sql, /pk-dedicated-leaderboard/);
});

test('AdminDeferredEnhancements page, route, and sidebar nav item are wired', () => {
  const page = readText('src/pages/admin/AdminDeferredEnhancements.jsx');
  const client = readText('src/lib/deferredEnhancementsClient.js');
  const layout = readText('src/pages/admin/AdminLayout.jsx');
  const appJsx = readText('src/App.jsx');

  assert.match(client, /admin_list_deferred_enhancements/);
  assert.match(client, /admin_upsert_deferred_enhancement/);
  assert.match(client, /admin_set_deferred_enhancement_status/);
  assert.match(client, /admin_delete_deferred_enhancement/);

  assert.match(page, /data-testid="add-deferred-btn"/);
  assert.match(page, /data-testid="approve-completed-btn"/);
  assert.match(page, /data-testid="edit-deferred-btn"/);
  assert.match(page, /data-testid="delete-deferred-btn"/);
  assert.match(page, /اعتماد تم التنفيذ/);

  assert.match(layout, /href:\s*'deferred-enhancements'/);
  assert.match(layout, /label:\s*'تحسينات مؤجلة'/);
  assert.match(appJsx, /path="deferred-enhancements"/);
  assert.match(appJsx, /AdminDeferredEnhancements/);
});

test('SQL migration 20261215070000 seeds automated audio copyright fingerprinting deferred item', () => {
  const sql = readText('supabase/migrations/20261215070000_defer_audio_auto_copyright_verification.sql');
  assert.match(sql, /'audio-copyright-auto-fingerprinting'/);
  assert.match(sql, /'posts_media'/);
  assert.match(sql, /AudD/);
  assert.match(sql, /ACRCloud/);
});
