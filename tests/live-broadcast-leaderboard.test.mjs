import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('SQL migration defines get_live_broadcast_leaderboard with strict fairness and all 4 tabs', () => {
  const sql = read('supabase/migrations/20270102100000_live_broadcast_leaderboard.sql');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_live_broadcast_leaderboard/i);
  assert.match(sql, /COALESCE\(p\.isadmin,\s*false\)\s*=\s*false/i);
  assert.match(sql, /p\.staff_role IS NULL/i);
  assert.match(sql, /admin_role/i);
  assert.match(sql, /COALESCE\(b\.qa_test,\s*false\)\s*=\s*false/i);
  for (const tab of ['hosts', 'pk', 'supporters', 'active']) {
    assert.match(sql, new RegExp(`'${tab}'`));
  }
  for (const period of ['daily', 'weekly', 'monthly']) {
    assert.match(sql, new RegExp(`'${period}'`));
  }
  assert.match(sql, /famo_private\.live_pk_sessions/);
  assert.match(sql, /famo_private\.live_pk_team_battles/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.get_live_broadcast_leaderboard\(text, text, integer\) TO anon, authenticated;/i);
  assert.match(sql, /0da75472-10e3-40c1-90a3-dfe8895416e6/);
  assert.match(sql, /status\s*=\s*'completed'/i);
  assert.match(sql, /completion_note\s*=/i);
});

test('LiveLeaderboardPage matches Voice Room podium identity and stays compact', () => {
  const page = read('src/pages/LiveLeaderboardPage.jsx');
  assert.match(page, /fetchLiveBroadcastLeaderboard/);
  assert.match(page, /liveLbCrownGlow/);
  assert.match(page, /border-yellow-400/);
  assert.match(page, /border-slate-300/);
  assert.match(page, /border-amber-600/);
  for (const tabId of ['hosts', 'pk', 'supporters', 'active']) {
    assert.match(page, new RegExp(`id:\\s*'${tabId}'`));
  }
  for (const periodId of ['daily', 'weekly', 'monthly']) {
    assert.match(page, new RegExp(`id:\\s*'${periodId}'`));
  }
  assert.match(page, /staffExcludedNote/);
  assert.match(page, /is_live_now/);
  assert.doesNotMatch(page, /DeepAR|Gemini|OpenAI|Flux/i);
});

test('Home Explore showcase, BroadcastDirectory, and App routes wire /live-leaderboard', () => {
  const managed = read('src/components/home/ManagedHomeShowcase.jsx');
  assert.match(managed, /item\.key === 'rewards'\s*\?\s*'\/live-leaderboard'/);
  assert.match(managed, /liveLeaderboard\.showcaseTitle/);
  assert.match(managed, /rewards:\s*Crown/);

  const explore = read('src/components/home/ExploreFamoShowcase.jsx');
  assert.match(explore, /rewards:'\/live-leaderboard'/);
  assert.match(explore, /title:'Live Leaders'/);
  assert.match(explore, /arTitle:'متصدرو البث'/);

  const directory = read('src/pages/BroadcastDirectory.jsx');
  assert.match(directory, /to="\/live-leaderboard"/);
  assert.match(directory, /live-leaderboard-top-btn/);

  const css = read('src/pages/broadcast.css');
  assert.match(css, /\.live-leaderboard-top-btn/);

  const app = read('src/App.jsx');
  assert.match(app, /import\('@\/pages\/LiveLeaderboardPage'\)/);
  assert.match(app, /path="\/live-leaderboard"/);
});

test('All 21 locale files include the complete liveLeaderboard key set', () => {
  const localesDir = path.join(ROOT, 'src/locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json')).sort();
  assert.equal(files.length, 21, `Expected 21 locale files, found ${files.length}`);

  const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8'));
  assert.ok(en.liveLeaderboard && typeof en.liveLeaderboard === 'object');
  const expectedKeys = Object.keys(en.liveLeaderboard).sort();
  assert.ok(expectedKeys.length >= 25);

  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(data.liveLeaderboard, `${file} missing liveLeaderboard`);
    for (const key of expectedKeys) {
      assert.equal(
        typeof data.liveLeaderboard[key],
        'string',
        `${file} missing liveLeaderboard.${key}`
      );
      assert.ok(
        data.liveLeaderboard[key].trim().length > 0,
        `${file} has empty liveLeaderboard.${key}`
      );
    }
  }
});
