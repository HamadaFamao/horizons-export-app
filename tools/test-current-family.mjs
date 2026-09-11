import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCurrentFamily, profileWithFamily, watchCurrentFamily } from '../src/lib/currentFamily.js';
import { headquartersFamily } from '../src/lib/familyHeadquarters.js';

const family = { id: 'a', name: 'Our Family', owner_user_id: 'joe', agency_code: '123', is_active: true, banned_at: null };
function fixture(agencies = [family], memberships = [], errorTable) {
  const calls = [];
  const client = { from(table) {
    calls.push(table); const conditions = [];
    return {
      select() { return this; }, order() { return this; }, limit() { return this; },
      eq(key, value) { conditions.push(row => row[key] === value); return this; },
      is(key, value) { return this.eq(key, value); },
      async maybeSingle() {
        if (table === errorTable) return { error: new Error('Network failure') };
        const rows = (table === 'agencies' ? agencies : memberships).filter(row => conditions.every(fn => fn(row)));
        return rows.length > 1 ? { error: new Error('Multiple memberships') } : { data: rows[0] ?? null, error: null };
      },
    };
  } };
  return { client, calls };
}

test('Joe regression: inactive membership and is_agent=false do not hide an owned Family', async () => {
  const { client, calls } = fixture([family], [{ agency_id: 'a', user_id: 'joe', role: 'member', left_at: 'yesterday' }]);
  const result = await loadCurrentFamily(client, 'joe');
  const profile = profileWithFamily({ id: 'joe', is_agent: false }, result);
  assert.deepEqual(headquartersFamily(profile), { id: 'a', name: 'Our Family' });
  assert.equal(profile.is_family_leader, true);
  assert.equal(profile.is_agent, false);
  assert.deepEqual(calls, ['agencies']);
});
test('active members enter the same Family without receiving leader controls', async () => {
  const { client } = fixture([family], [{ agency_id: 'a', user_id: 'member', left_at: null }]);
  const result = await loadCurrentFamily(client, 'member');
  assert.equal(result.id, 'a'); assert.equal(result.isLeader, false);
});
test('former leader stays a member and loses leadership despite a stale is_agent flag', async () => {
  const { client } = fixture([family], [{ agency_id: 'a', user_id: 'old', left_at: null, role: 'owner' }]);
  const profile = profileWithFamily({ id: 'old', is_agent: true, is_family_leader: true }, await loadCurrentFamily(client, 'old'));
  assert.equal(profile.is_family_leader, false); assert.equal(profile.family_id, 'a');
});
test('departed members and unrelated staff get no HQ, even with cached Family fields', async () => {
  const { client } = fixture([family], [{ agency_id: 'a', user_id: 'former', left_at: 'yesterday' }]);
  for (const id of ['former', 'staff']) {
    const result = await loadCurrentFamily(client, id);
    const profile = profileWithFamily({ id, isadmin: true, family_id: 'stale', family_name: 'Stale', agency_id: 'stale', is_family_leader: true }, result);
    assert.equal(headquartersFamily(profile), null); assert.equal(profile.is_family_leader, false);
  }
});
test('banned/inactive Families are not exposed to owners or members', async () => {
  for (const fields of [{ is_active: false }, { banned_at: 'yesterday' }]) {
    const { client } = fixture([{ ...family, ...fields }], [{ agency_id: 'a', user_id: 'member', left_at: null }]);
    for (const id of ['joe','member']) assert.equal(await loadCurrentFamily(client,id),null);
  }
});
test('lookup errors are surfaced instead of guessing from cached profile or another membership', async () => {
  for(const table of ['agencies','agency_memberships']) {
    const {client}=fixture([],[],table); await assert.rejects(loadCurrentFamily(client,'joe'),/Network failure/);
  }
  const {client}=fixture([], [{user_id:'joe',agency_id:'a',left_at:null},{user_id:'joe',agency_id:'b',left_at:null}]);
  await assert.rejects(loadCurrentFamily(client,'joe'),/Multiple memberships/);
});
test('logged-out lookup does not query the database', async () => {
  const { client, calls } = fixture(); assert.equal(await loadCurrentFamily(client, null), null); assert.deepEqual(calls, []);
});

function environment() {
  const listeners = new Map(); let timer; let cleared = false;
  const view = { addEventListener: (type,fn)=>listeners.set(type,fn), removeEventListener: type=>listeners.delete(type),
    setInterval: (fn,delay)=>{assert.equal(delay,15000);timer=fn;return 1;}, clearInterval: ()=>{cleared=true;} };
  const page = { visibilityState: 'visible', addEventListener: view.addEventListener, removeEventListener: view.removeEventListener };
  const events=[]; let status; let removed=false;
  const channel={on(type,filter,fn){events.push({filter,fn});return this;},subscribe(fn){status=fn;return this;}};
  const client={channel:()=>channel,removeChannel:c=>{assert.equal(c,channel);removed=true;}};
  return { view,page,client,events,listeners,status:s=>status(s),tick:()=>timer(),disposed:()=>removed&&cleared&&listeners.size===0 };
}
test('an open session discovers ownership transfer and clears access on removal without re-login', async () => {
  const rows=[{...family,owner_user_id:'old'}]; const {client}=fixture(rows,[]);
  const env=environment(); let current=null; let done;
  const refresh=()=>{done=loadCurrentFamily(client,'joe').then(next=>{current=next;});};
  const stop=watchCurrentFamily({...env,userId:'joe',refresh});
  env.status('SUBSCRIBED');await done;assert.equal(current,null);
  rows[0].owner_user_id='joe';env.events.find(x=>x.filter.table==='agencies').fn();await done;
  assert.equal(current.isLeader,true);assert.equal(current.id,'a');
  rows[0].owner_user_id='someone';env.listeners.get('focus')();await done;assert.equal(current,null);
  stop();assert.ok(env.disposed());
});
test('missed events recover on focus/online/visibility and subscriptions stop on account change', () => {
  const env=environment();let count=0;
  const stop=watchCurrentFamily({...env,userId:'joe',familyId:'a',refresh:()=>count++});
  assert.ok(env.events.some(x=>x.filter.filter==='id=eq.a'));
  env.page.visibilityState='hidden';env.tick();env.events[0].fn();assert.equal(count,0);
  env.page.visibilityState='visible';env.listeners.get('visibilitychange')();env.listeners.get('online')();env.tick();assert.equal(count,3);
  stop();env.events[0].fn();env.status('SUBSCRIBED');env.tick();assert.equal(count,3);assert.ok(env.disposed());
});
