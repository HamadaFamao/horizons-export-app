import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_SCHEDULE_DAYS_AHEAD,
  buildQuickSchedulePresets,
  formatScheduledCountdown,
  isPostScheduledFuture,
  parseScheduleDateTimeInput,
  toLocalDateTimeInputValue,
} from '../src/lib/scheduledPostsUtils.js';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('parseScheduleDateTimeInput validates required, invalid, past, too_far, and valid future dates', () => {
  const nowMs = Date.parse('2026-12-21T10:00:00Z');

  assert.equal(parseScheduleDateTimeInput('', nowMs).error, 'required');
  assert.equal(parseScheduleDateTimeInput('not-a-date', nowMs).error, 'invalid');
  assert.equal(parseScheduleDateTimeInput('2026-12-21T09:00:00Z', nowMs).error, 'past');
  assert.equal(parseScheduleDateTimeInput('2026-12-21T10:00:30Z', nowMs).error, 'past');

  const tooFar = new Date(nowMs + (MAX_SCHEDULE_DAYS_AHEAD + 5) * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(parseScheduleDateTimeInput(tooFar, nowMs).error, 'too_far');

  const validDate = new Date(nowMs + 2 * 60 * 60 * 1000);
  const res = parseScheduleDateTimeInput(toLocalDateTimeInputValue(validDate), nowMs);
  assert.equal(res.valid, true);
  assert.equal(res.error, null);
  assert.ok(res.iso);
  assert.ok(res.ms > nowMs);
});

test('buildQuickSchedulePresets returns strictly future presets in chronological order', () => {
  const nowMs = Date.parse('2026-12-21T10:00:00Z');
  const presets = buildQuickSchedulePresets(nowMs, true);
  assert.ok(presets.length >= 5);
  for (let i = 0; i < presets.length; i += 1) {
    assert.ok(presets[i].ms > nowMs, `Preset ${presets[i].id} should be in the future`);
    assert.ok(presets[i].localValue.includes('T'));
    if (i > 0) {
      assert.ok(presets[i].ms >= presets[i - 1].ms, 'Presets must be sorted chronologically');
    }
  }
});

test('isPostScheduledFuture and formatScheduledCountdown handle upcoming vs published posts', () => {
  const nowMs = Date.parse('2026-12-21T10:00:00Z');
  assert.equal(isPostScheduledFuture({ scheduled_at: null }, nowMs), false);
  assert.equal(isPostScheduledFuture({ scheduled_at: '2026-12-21T09:59:00Z' }, nowMs), false);
  assert.equal(isPostScheduledFuture({ scheduled_at: '2026-12-21T10:45:00Z' }, nowMs), true);

  assert.equal(formatScheduledCountdown('2026-12-21T09:59:00Z', true, nowMs), 'تم النشر');
  assert.equal(formatScheduledCountdown('2026-12-21T10:45:00Z', true, nowMs), 'خلال 45 د');
  assert.equal(formatScheduledCountdown('2026-12-21T13:30:00Z', false, nowMs), 'In 3h 30m');
  assert.equal(formatScheduledCountdown('2026-12-23T12:00:00Z', true, nowMs), 'بعد 2 ي و 2 س');
});

test('Scheduled posts DB migration enforces visibility guards and admin/creator RPCs', () => {
  const sql = read('supabase/migrations/20261221033000_scheduled_posts_system.sql');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS scheduled_at timestamptz NULL/);
  assert.match(sql, /shared_post_visible/);
  assert.match(sql, /p4_post_accessible/);
  assert.match(sql, /p4_post_card/);
  assert.match(sql, /get_ranked_feed_posts/);
  assert.match(sql, /list_business_page_posts/);
  assert.match(sql, /p\.scheduled_at <= now\(\)/);
  assert.match(sql, /admin_create_user_post/);
  assert.match(sql, /can_manage_seed/);
  assert.match(sql, /admin_list_demo_accounts/);
  assert.match(sql, /admin_list_scheduled_posts/);
  assert.match(sql, /admin_manage_scheduled_post/);
  assert.match(sql, /list_my_scheduled_posts/);
  assert.match(sql, /manage_my_scheduled_post/);
});

test('Scheduled posts UI is wired into PostUploader, Demo Control Center, UserPostsList, and AdminUsers', () => {
  assert.match(read('src/components/PostUploader.jsx'), /post-schedule-datetime-input/);
  assert.match(read('src/components/PostUploader.jsx'), /p_scheduled_at:\s*scheduledIso/);
  assert.match(read('src/components/PostUploader.jsx'), /scheduledAt:\s*scheduledIso/);
  assert.match(read('src/components/admin/DemoAccountsControlCenter.jsx'), /AdminDemoScheduledPostsPanel/);
  assert.match(read('src/components/admin/DemoAccountsControlCenter.jsx'), /id:\s*'schedule'/);
  assert.match(read('src/components/admin/AdminDemoScheduledPostsPanel.jsx'), /defaultScheduleEnabled/);
  assert.match(read('src/components/UserPostsList.jsx'), /isPostScheduledFuture/);
  assert.match(read('src/pages/admin/AdminUsers.jsx'), /info\?\.scheduledAt/);
});
