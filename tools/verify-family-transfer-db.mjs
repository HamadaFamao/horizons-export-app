// Isolated PostgreSQL validation. No network, production credentials or real users.
// npm install --prefix .vercel/family-uat-tools --no-audit --no-fund @electric-sql/pglite
import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let passed = 0;
const check = async (name, run) => { await run(); passed++; console.log(`PASS ${name}`); };
const scalar = async sql => (await db.query(sql)).rows[0];
async function asUser(id, run, role = 'authenticated') {
  await db.exec(`begin; set local role ${role};`);
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id ? uid(id) : null, role })]);
  try { return await run(); } finally { await db.exec('rollback'); }
}
const transfer = (profileId, expected = 3, family = 101) => db.query(
  'select public.admin_transfer_family_leader($1,$2,$3) result', [uid(family), profileId, uid(expected)]);

await db.exec(`
create role authenticated; create role anon;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb->>'role' $$;
grant usage on schema public, auth to authenticated, anon;
create table public.profiles(id uuid primary key, profile_id bigint unique, name text, staff_role text, isadmin boolean default false, is_agent boolean default false);
create table public.wallets(user_id uuid primary key references public.profiles(id), gems integer);
create table public.agencies(id uuid primary key, name text, owner_user_id uuid references public.profiles(id), is_active boolean default true, created_at timestamptz default now(), updated_at timestamptz default now(), agency_code text, banned_at timestamptz, banned_by uuid, ban_reason text);
create table public.agency_memberships(id bigserial primary key, agency_id uuid not null references public.agencies(id) on delete cascade, user_id uuid not null references public.profiles(id), joined_at timestamptz not null default now(), left_at timestamptz, role text default 'member' check(role in ('owner','member')), withdrawal_method text default 'agent' check(withdrawal_method in ('agent','self')), withdrawal_note text, gems_at_join integer default 0, carried_over_gems integer default 0, unique(agency_id,user_id), check(left_at is null or left_at>joined_at));
create unique index active_membership_user on public.agency_memberships(user_id) where left_at is null;
create function public.is_staff_member() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id=auth.uid() and (staff_role in ('moderator','manager','admin') or isadmin=true)) $$;
create policy "Staff can select all agencies" on public.agencies for select to authenticated using (public.is_staff_member() or owner_user_id=auth.uid());
create policy "Staff can update agencies" on public.agencies for update to authenticated using (public.is_staff_member()) with check(public.is_staff_member());
alter table public.agency_memberships enable row level security;
create policy "Staff can update memberships" on public.agency_memberships for update to authenticated using(public.is_staff_member()) with check(public.is_staff_member());
create policy "read own membership" on public.agency_memberships for select using(user_id=auth.uid());
create view public.v_user_agency as select m.user_id,m.agency_id,a.name agency_name from public.agency_memberships m join public.agencies a on a.id=m.agency_id where m.left_at is null;
create function public.trg_set_gems_at_join() returns trigger language plpgsql security definer set search_path=public as $$ begin
 if (TG_OP='INSERT' and NEW.left_at is null) or (TG_OP='UPDATE' and OLD.left_at is not null and NEW.left_at is null) then
 select coalesce(gems,0) into NEW.gems_at_join from public.wallets where user_id=NEW.user_id;
 NEW.gems_at_join:=coalesce(NEW.gems_at_join,0); end if; return NEW; end $$;
create trigger trg_set_gems_at_join before insert or update on public.agency_memberships for each row execute function public.trg_set_gems_at_join();
create function public.leave_agency_v2() returns void language sql security definer set search_path=public as $$ update public.agency_memberships set left_at=now() where user_id=auth.uid() and left_at is null $$;
grant all on all tables in schema public to authenticated, anon;
grant usage on all sequences in schema public to authenticated, anon;
create publication supabase_realtime;
`);
for (let n = 1; n <= 7; n++) await db.query('insert into public.profiles(id,profile_id,name,staff_role,is_agent) values($1,$2,$3,$4,$5)', [uid(n), n, `Fixture ${n}`, n === 1 ? 'manager' : null, n === 2]);
await db.exec(`
insert into public.wallets values('${uid(3)}',300);
insert into public.agencies(id,name,owner_user_id) values('${uid(101)}','Fixture Family','${uid(2)}'),('${uid(102)}','Other Family','${uid(4)}');
insert into public.agency_memberships(agency_id,user_id,role,joined_at,left_at,withdrawal_method,carried_over_gems) values
('${uid(101)}','${uid(2)}','member',now()-interval '2 days',null,'agent',0),
('${uid(101)}','${uid(3)}','member',now()-interval '2 days',now()-interval '1 day','self',7),
('${uid(102)}','${uid(4)}','owner',now()-interval '2 days',null,'agent',0),
('${uid(102)}','${uid(6)}','member',now()-interval '2 days',null,'agent',0);
`);

await check('reproduces old transfer: owner update succeeds but membership upsert fails RLS', async () => {
  await asUser(1, async () => {
    assert.equal((await db.query('update public.agencies set owner_user_id=$1 where id=$2 returning id', [uid(3),uid(101)])).rows.length, 1);
    await assert.rejects(db.query("insert into public.agency_memberships(agency_id,user_id,role,left_at) values($1,$2,'owner',null) on conflict(agency_id,user_id) do update set role='owner',left_at=null", [uid(101),uid(3)]), /row-level security/);
  });
});
// Reproduce Joe's observed partial state before applying the exact candidate migration.
await db.query('update public.agencies set owner_user_id=$1 where id=$2', [uid(3),uid(101)]);
await db.exec(await readFile(new URL('../supabase/migrations/20260911172037_family_leader_transfer.sql', import.meta.url), 'utf8'));

await check('repairs inactive owner and exposes membership without changing legacy is_agent or wallet', async () => {
  const row = await scalar(`select m.role,m.left_at,m.withdrawal_method,m.carried_over_gems,p.is_agent,w.gems from agency_memberships m join profiles p on p.id=m.user_id join wallets w on w.user_id=p.id where p.id='${uid(3)}'`);
  assert.deepEqual(row, { role: 'owner', left_at: null, withdrawal_method: 'self', carried_over_gems: 7, is_agent: false, gems: 300 });
  await asUser(3, async () => assert.equal((await scalar('select count(*)::int n from public.v_user_agency where user_id=auth.uid()')).n,1));
});
await check('new leader without prior membership receives ownership and former leader stays a member', async () => {
  await asUser(1, async () => {
    const result = (await transfer(5)).rows[0].result;
    assert.equal(result.owner_user_id,uid(5));
    assert.equal((await scalar(`select owner_user_id from agencies where id='${uid(101)}'`)).owner_user_id,uid(5));
    // The RPC response is visible, but RLS deliberately hides other memberships from staff SELECT.
    await db.exec('reset role');
    assert.deepEqual((await db.query(`select user_id,role,left_at from agency_memberships where agency_id='${uid(101)}' and user_id in ('${uid(3)}','${uid(5)}') order by user_id`)).rows,
      [{user_id:uid(3),role:'member',left_at:null},{user_id:uid(5),role:'owner',left_at:null}]);
  });
});
await check('same-leader retry never demotes the current leader', async () => {
  await asUser(1, async () => { await transfer(3); await db.exec('reset role'); assert.equal((await scalar(`select role from agency_memberships where user_id='${uid(3)}'`)).role,'owner'); });
});
await check('stale admin selection, missing profile and other Family membership all reject', async () => {
  for(const [profile,expected,message] of [[5,2,/family_owner_changed/],[999,3,/leader_profile_not_found/],[6,3,/another_family/],[4,3,/another_family/]]) {
    await asUser(1,()=>assert.rejects(transfer(profile,expected),message));
    assert.equal((await scalar(`select owner_user_id from agencies where id='${uid(101)}'`)).owner_user_id,uid(3));
  }
});
await check('ordinary members, leaders and anonymous users cannot transfer leadership', async () => {
  for (const user of [2,3,7]) await asUser(user,()=>assert.rejects(transfer(5),/manager_required/));
  await asUser(null,()=>assert.rejects(transfer(5),/permission denied/),'anon');
});
await check('profile self-edit cannot promote a member to Manager or Admin before a transfer', async () => {
  for(const field of ["staff_role='manager'",'isadmin=true']) {
    await asUser(7,()=>assert.rejects(db.query(`update profiles set ${field} where id=auth.uid()`),/staff_authority_change_requires_manager/));
  }
  await asUser(7,async()=>{await db.query("update profiles set name='Changed name' where id=auth.uid()");assert.equal((await scalar('select name from profiles where id=auth.uid()')).name,'Changed name');});
  await asUser(1,async()=>{await db.query("update profiles set staff_role='moderator' where id=$1",[uid(7)]);assert.equal((await scalar(`select staff_role from profiles where id='${uid(7)}'`)).staff_role,'moderator');});
});
await check('direct owner writes cannot bypass the RPC; staff name editing still works', async () => {
  for (const user of [1,2,3]) await asUser(user,()=>assert.rejects(db.query('update agencies set owner_user_id=$1 where id=$2',[uid(5),uid(101)]),/permission denied/));
  await asUser(1,async()=>assert.equal((await db.query("update agencies set name='Renamed' where id=$1 returning name",[uid(101)])).rows[0].name,'Renamed'));
  await asUser(7,async()=>assert.equal((await db.query("update agencies set name='Not allowed' where id=$1 returning name",[uid(101)])).rows.length,0));
});
await check('current leader cannot leave, be detached, demoted to null or deleted', async () => {
  await asUser(3,()=>assert.rejects(db.query('select leave_agency_v2()'),/transfer_family_leadership/));
  for(const sql of [`update agency_memberships set role=null where user_id='${uid(3)}'`,`delete from agency_memberships where user_id='${uid(3)}'`]) {
    await db.exec('begin'); try { await assert.rejects(db.query(sql),/transfer_family_leadership/); } finally { await db.exec('rollback'); }
  }
  await asUser(2,async()=>{await db.query('select leave_agency_v2()');assert.ok((await scalar('select left_at from agency_memberships where user_id=auth.uid()')).left_at);});
});
await check('late membership failure rolls back the owner update as well', async () => {
  await db.exec(`create function fail_fixture_membership() returns trigger language plpgsql as $$ begin if new.user_id='${uid(5)}' then raise exception 'fixture_membership_failure'; end if; return new; end $$;
  create trigger fail_fixture_membership before insert on agency_memberships for each row execute function fail_fixture_membership();`);
  await asUser(1,()=>assert.rejects(transfer(5),/fixture_membership_failure/));
  assert.equal((await scalar(`select owner_user_id from agencies where id='${uid(101)}'`)).owner_user_id,uid(3));
  assert.equal((await scalar(`select role from agency_memberships where user_id='${uid(3)}'`)).role,'owner');
});
await check('Realtime publishes both ownership and membership changes', async () => {
  assert.deepEqual((await db.query("select tablename from pg_publication_tables where pubname='supabase_realtime' order by tablename")).rows.map(x=>x.tablename),['agencies','agency_memberships']);
});
console.log(`${passed} PostgreSQL checks passed. Production was not modified.`);
await db.close();
