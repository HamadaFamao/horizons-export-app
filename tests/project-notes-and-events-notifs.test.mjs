import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('FAMO-000044: keyboard hook prevents per-keystroke jitter and tall textarea oscillation', () => {
  const hook = read('src/hooks/useVisualViewportKeyboard.js');
  assert.doesNotMatch(hook, /document\.addEventListener\('input'/);
  assert.match(hook, /rect\.height >= availableH/);
  assert.match(hook, /deadband/);
  assert.match(hook, /lastViewportHeight/);
  assert.match(hook, /Math\.abs\(nextH - lastViewportHeight\) > 16/);
});

test('FAMO-000044: NoteCreateModal pins cleanly above mobile keyboard without shifting Description', () => {
  const modal = read('src/components/admin/project-notes/NoteCreateModal.jsx');
  assert.match(modal, /top:\s*`\$\{Math\.max\(0, offsetTop\)\}px`/);
  assert.match(modal, /height:\s*`\$\{Math\.max\(260, viewportHeight\)\}px`/);
  assert.match(modal, /transform:\s*'none'/);
  assert.match(modal, /grid-cols-3 gap-2 sm:gap-3/);
  assert.match(modal, /text-base sm:text-sm/);

  const descIdx = modal.indexOf('id="note-create-description"');
  const dupIdx = modal.indexOf('duplicateWarningTitle');
  assert.ok(descIdx > 0 && dupIdx > descIdx, 'Duplicate warning panel should sit below Description');
});

test('FAMO-000045: DB migration isolates creator_event% notifications from important inbox RPCs', () => {
  const sql = read('supabase/migrations/20270102110000_events_notifications_isolation_and_notes_close.sql');
  const matches = sql.match(/NOT LIKE 'creator_event%'/g) || [];
  assert.ok(matches.length >= 5, `Expected at least 5 NOT LIKE 'creator_event%' filters, found ${matches.length}`);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.list_my_creator_event_notifications/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.mark_my_creator_event_notifications_read/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.list_my_creator_event_notifications\(integer\) TO authenticated;/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.mark_my_creator_event_notifications_read\(bigint\[\]\) TO authenticated;/i);
});

test('FAMO-000045: ImportantInvitationsPage excludes creator_event and EventsPage hosts dedicated bell & modal', () => {
  const invPage = read('src/pages/ImportantInvitationsPage.jsx');
  assert.match(invPage, /!String\(n\?\.entity_type \|\| ''\)\.startsWith\('creator_event'\)/);

  const service = read('src/lib/creatorEventsService.js');
  assert.match(service, /export async function listMyCreatorEventNotifications/);
  assert.match(service, /export async function markMyCreatorEventNotificationsRead/);

  const eventsPage = read('src/pages/EventsPage.jsx');
  assert.match(eventsPage, /listMyCreatorEventNotifications/);
  assert.match(eventsPage, /markMyCreatorEventNotificationsRead/);
  assert.match(eventsPage, /useModalBackClose\(notifsOpen/);
  assert.match(eventsPage, /eventsHub\.notifications\.title/);
});

test('All 21 locale files include eventsHub.notifications keys', () => {
  const localesDir = path.join(ROOT, 'src/locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json')).sort();
  assert.equal(files.length, 21);

  const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8'));
  const expectedKeys = Object.keys(en.eventsHub?.notifications || {}).sort();
  assert.ok(expectedKeys.length >= 12);

  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    const block = data.eventsHub?.notifications;
    assert.ok(block, `${file} missing eventsHub.notifications`);
    for (const k of expectedKeys) {
      assert.equal(typeof block[k], 'string', `${file} missing eventsHub.notifications.${k}`);
      assert.ok(block[k].trim().length > 0, `${file} empty eventsHub.notifications.${k}`);
    }
  }
});
