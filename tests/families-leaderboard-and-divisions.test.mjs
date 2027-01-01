import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');

test('families leaderboard & divisions RPC migration is English-only and returns personalized network flags', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101140000_families_leaderboard_and_divisions_hub.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(sql), 'Migration must be English-only');
  for (const token of [
    'get_families_and_divisions_directory',
    'v_my_recharge_agent_ids bigint[]',
    'is_my_family',
    'is_my_division',
    'is_my_ad_partner',
    'is_my_recharge_agent',
    'my_primary_family',
    'unassigned_ad_agencies',
    'unassigned_recharge_agents',
    'activity_score',
    'ad_agency_celebrity_collaborations',
    'recharge_agent_transfers',
    'gem_withdrawal_splits',
  ]) {
    assert.ok(sql.includes(token), `Migration missing ${token}`);
  }
});

test('AgencySection removes CreateFamilyRequestModal and wires FamiliesDirectoryHub with inbox preserved', () => {
  const sec = fs.readFileSync(path.join(ROOT, 'src/components/AgencySection.jsx'), 'utf8');
  assert.ok(!sec.includes('CreateFamilyRequestModal'), 'AgencySection must NOT import or render CreateFamilyRequestModal');
  assert.match(sec, /<FamiliesDirectoryHub/);
  assert.match(sec, /list_my_own_agency_requests/);
  assert.match(sec, /list_my_agency_invites/);
});

test('FamiliesDirectoryHub includes guide, search, My Family badge, My Network toggle, Today/Week & Divisions tab', () => {
  const hub = fs.readFileSync(path.join(ROOT, 'src/components/family/FamiliesDirectoryHub.jsx'), 'utf8');
  for (const token of [
    'families-guide-btn',
    'families-my-family-btn',
    'families-directory-search',
    'families-my-network-toggle',
    'families-tab-leaderboard',
    'families-tab-divisions',
    'families-compact-grid',
    'grid-cols-2 sm:grid-cols-3',
    'flex-col sm:flex-row',
    'divisions-subtab-',
    'get_families_and_divisions_directory',
    'is_my_family',
    'is_my_division',
    'is_my_ad_partner',
    'is_my_recharge_agent',
    'getOrCreateThread',
  ]) {
    assert.ok(hub.includes(token), `FamiliesDirectoryHub missing ${token}`);
  }

  const hq = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyHeadquarters.jsx'), 'utf8');
  assert.match(hq, /to="\/families"/);
  assert.match(hq, /family-hq-leaderboard-link/);

  const home = fs.readFileSync(path.join(ROOT, 'src/components/home/ExploreFamoShowcase.jsx'), 'utf8');
  assert.match(home, /families:'\/families'/);

  const app = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(app, /path="\/families"/);
  assert.match(app, /FamiliesDirectoryPage/);
});

test('AI Support knowledge reflects new Families Leaderboard & Regional Director founding flow', () => {
  const fn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/support-ai-assistant/index.ts'),
    'utf8'
  );
  assert.match(fn, /Self-service family creation requests are retired/i);
  assert.match(fn, /\/families/);
  assert.match(fn, /Regional Director/i);

  const depts = fs.readFileSync(path.join(ROOT, 'src/lib/supportDepartments.js'), 'utf8');
  assert.match(depts, /builtin-agency-join-found/);
  assert.match(depts, /\/families/);
});
