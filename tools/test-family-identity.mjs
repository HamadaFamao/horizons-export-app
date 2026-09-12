import test from 'node:test';
import assert from 'node:assert/strict';
import { leaderFirst, loadProfileFamilyIdentity, profileFamilyIdentity } from '../src/lib/familyIdentity.js';

test('canonical leader leads both member lists without changing anyone else or the source order', () => {
  const members = Object.freeze([
    Object.freeze({ user_id: 'former', role: 'owner' }),
    Object.freeze({ user_id: 'member' }),
    Object.freeze({ user_id: 'joe', role: 'member' }),
  ]);
  assert.deepEqual(leaderFirst(members, 'joe').map(m => m.user_id), ['joe', 'former', 'member']);
  assert.deepEqual(members.map(m => m.user_id), ['former', 'member', 'joe']);
  assert.deepEqual(leaderFirst(members, 'member').map(m => m.user_id), ['member', 'former', 'joe']);
});

test('missing leader data does not invent a person or elevate an ordinary member', () => {
  const members = [{ user_id: 'member', role: 'owner' }];
  assert.deepEqual(leaderFirst(members, null), members);
  assert.deepEqual(leaderFirst(members, 'absent'), members);
});

const family = { id: 'famo1', name: 'Famo1', owner_user_id: 'joe', is_active: true, banned_at: null };
function fixture({ families = [family], memberships = [], failTable } = {}) {
  const calls = [];
  const client = { from(table) {
    calls.push(table);
    const filters = [];
    return {
      select() { return this; },
      eq(field, value) { filters.push(row => row[field] === value); return this; },
      is(field, value) { return this.eq(field, value); },
      async maybeSingle() {
        if (table === failTable) return { error: new Error('Unavailable') };
        const rows = (table === 'agencies' ? families : memberships).filter(row => filters.every(match => match(row)));
        return rows.length > 1 ? { error: new Error('Ambiguous membership') } : { data: rows[0] ?? null };
      },
    };
  } };
  return { client, calls };
}

test('visited member profile gets its own Family identity, not the viewing user identity', async () => {
  const { client, calls } = fixture({ memberships: [
    { user_id: 'member', agency_id: 'famo1', agency_name: 'Old cached name', role: 'owner' },
    { user_id: 'viewer', agency_id: 'other' },
  ] });
  assert.deepEqual(await loadProfileFamilyIdentity(client, 'member'), { id: 'famo1', name: 'Famo1', isLeader: false });
  assert.deepEqual(calls, ['v_user_agency', 'agencies']);
});

test('visited leader badge follows current owner even when a legacy membership role is stale', async () => {
  const { client } = fixture({ memberships: [{ user_id: 'joe', agency_id: 'famo1', role: 'member' }] });
  assert.equal((await loadProfileFamilyIdentity(client, 'joe')).isLeader, true);
});

test('departed members, hidden/inactive Families and unknown profiles do not get badges', async () => {
  const { client, calls } = fixture();
  assert.equal(await loadProfileFamilyIdentity(client, null), null);
  assert.deepEqual(calls, []);
  assert.equal(await loadProfileFamilyIdentity(client, 'departed'), null);
  for (const fields of [{ is_active: false }, { banned_at: 'today' }]) {
    const { client: inactive } = fixture({ families: [{ ...family, ...fields }], memberships: [{ user_id: 'joe', agency_id: 'famo1' }] });
    assert.equal(await loadProfileFamilyIdentity(inactive, 'joe'), null);
  }
});

test('badge lookup failures are not replaced with guessed membership or a different Family', async () => {
  for (const failTable of ['v_user_agency', 'agencies']) {
    const { client } = fixture({ memberships: [{ user_id: 'joe', agency_id: 'famo1' }], failTable });
    await assert.rejects(loadProfileFamilyIdentity(client, 'joe'), /Unavailable/);
  }
});

test('absent profile IDs never match an empty cache or an unauthenticated user', () => {
  for (const profile of [null, undefined, {}, { id: null }, { id: '' }]) {
    for (const currentUser of [null, {}, { id: 'viewer' }]) {
      assert.equal(profileFamilyIdentity({ profile, currentUser, currentFamily: family, familyIdentity: null }), null);
    }
  }
});

test('privacy-aware profiles use only their returned Family, never a legacy lookup or viewer Family', () => {
  const base = { currentUser: { id: 'viewer' }, currentFamily: family, familyIdentity: { userId: 'joe', family }, privacyAware: true };
  for (const memberships of [undefined, null, {}, { family: null, agency: null }]) {
    assert.equal(profileFamilyIdentity({ ...base, profile: { id: 'joe', memberships } }), null);
  }
  for (const key of ['family', 'agency']) {
    for (const id of ['joe', 'member']) {
      assert.deepEqual(profileFamilyIdentity({ ...base, profile: { id, memberships: { [key]: family } } }), { id: family.id, name: family.name, isLeader: id === 'joe' });
    }
  }
});
