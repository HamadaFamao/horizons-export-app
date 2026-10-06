import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { resolve, join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';

const execAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = process.env.COMPETITION_PG_BIN;
assert.ok(bin && existsSync(join(bin, 'initdb.exe')), 'Set COMPETITION_PG_BIN to local PostgreSQL 17 bin directory. No downloads or remote DB are used.');
const runtimeRoot = join(root, 'tests/competitions/.runtime');
const run = join(runtimeRoot, randomUUID());
mkdirSync(run, { recursive: true });
const data = join(run, 'data');
const pg = name => join(bin, name + '.exe');
const env = { ...process.env, PGHOST: '127.0.0.1', PGDATABASE: 'postgres', PGUSER: 'competition_test',
  PGPASSWORD: '', PGOPTIONS: '', PGSSLMODE: 'disable', PGAPPNAME: 'competition_synthetic_tests' };
const exec = (name, args, extra = {}) => execFileSync(pg(name), args, {
  encoding: 'utf8', windowsHide: true, stdio: 'pipe', env, timeout: 30000, ...extra,
});
const port = await new Promise((done, reject) => {
  const socket = createServer();
  socket.on('error', reject);
  socket.listen(0, '127.0.0.1', () => {
    const chosen = socket.address().port;
    socket.close(err => err ? reject(err) : done(chosen));
  });
});
env.PGPORT = String(port);
const args = ['-X', '-w', '-h', '127.0.0.1', '-p', String(port), '-U', 'competition_test',
  '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = text => exec('psql', [...args, '-c', text]).trim();
const sqlAsync = text => execAsync(pg('psql'), [...args, '-c', text], {
  encoding: 'utf8', windowsHide: true, env, timeout: 15000,
}).then(result => result.stdout.trim());
const scalar = text => JSON.parse(sql(text));
function rejectsSql(text, expected) {
  assert.throws(() => sql(text), err => {
    assert.match(String(err.stderr), expected);
    return true;
  });
}
const S = '10000000-0000-0000-0000-000000000001';
const C = '20000000-0000-0000-0000-000000000001';
const D = '20000000-0000-0000-0000-000000000002';
const A = '30000000-0000-0000-0000-000000000001';
const B = '30000000-0000-0000-0000-000000000002';
const Z = '30000000-0000-0000-0000-000000000099';
const RULE = '40000000-0000-0000-0000-000000000001';
const W = '50000000-0000-0000-0000-000000000001';
const receipt = JSON.stringify({ kind: 'vip', tier: 2, days: 7 });
const baselineQuery = `
select jsonb_build_object(
 'relations',(select jsonb_agg(to_jsonb(x) order by x.relname) from
   (select relname,relkind,relacl,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public') x),
 'columns',(select jsonb_agg(to_jsonb(x) order by x.table_name,x.ordinal_position) from
   (select table_name,column_name,data_type,column_default,ordinal_position from information_schema.columns where table_schema='public') x),
 'functions',(select jsonb_agg(to_jsonb(x) order by x.proname) from
   (select p.proname,p.proacl,pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public') x));
`;
// Only test fixtures use this helper. It is NOT part of the migration or a publish API.
// Bypass the blocked publication transition to exercise downstream kernels in an isolated DB.
const fixtureState = (id, state) => sql(`begin;
 alter table famo_competitions.cycles disable trigger competition_cycle_guard;
 update famo_competitions.cycles set state='${state}' where id='${id}';
 alter table famo_competitions.cycles enable trigger competition_cycle_guard;
 commit;`);
const insertCycle = (id, date, start, end) => sql(`insert into famo_competitions.cycles
 (id,series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot)
 values('${id}','${S}','${date}','SYNTHETIC','UTC','${start}','${end}',1,'{}');`);
const entry = (id, sender, recipient, qty, at, cycle = C, gift = 1) =>
  `insert into famo_competitions.gift_entries values('${cycle}','${id}',${gift},'${sender}','${recipient}',${qty},'${at}')`;
let started = false;
let finishedSuite = false;

test('Competition private foundation — isolated synthetic PostgreSQL', { timeout: 180000 }, async t => {
  try {
    exec('initdb', ['-D', data, '-U', 'competition_test', '-A', 'trust', '--encoding=UTF8', '--no-locale']);
    exec('pg_ctl', ['-D', data, '-l', join(run, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port} -F`, '-w', '-t', '20', 'start'], { stdio: 'ignore' });
    started = true;
    sql(`create role anon; create role authenticated; create role service_role bypassrls;
     create table public.gift_catalog(id bigint primary key,is_active boolean not null,name_en text,name_ar text,icon_url text);
     create table public.synthetic_vip_state(user_id uuid primary key,tier integer,expires_at timestamptz);
     insert into public.synthetic_vip_state values('${W}',4,'2030-10-20Z');
     insert into public.gift_catalog values(1,true,'A','A',null),(2,true,'B','B',null),(3,true,'C','C',null),(4,false,'D','D',null);
    `);
    const baseline = sql(baselineQuery);
    exec('psql', [...args, '-f', join(root, 'supabase/migrations/20261006144617_competition_foundation_local.sql')]);

    await t.test('migration changes only its new schema; all API roles denied', () => {
      assert.equal(sql(baselineQuery), baseline);
      assert.equal(sql(`select count(*) from pg_tables where schemaname='famo_competitions' and not rowsecurity`), '0');
      assert.equal(sql(`select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' and p.prosecdef`), '0');
      for (const role of ['anon', 'authenticated', 'service_role']) {
        rejectsSql(`set role ${role}; select * from famo_competitions.cycles;`, /permission denied for schema/);
        rejectsSql(`set role ${role}; select famo_competitions.advance_due();`, /permission denied for schema/);
        assert.equal(sql(`select bool_or(has_function_privilege('${role}',p.oid,'EXECUTE')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions'`), 'f');
        assert.equal(sql(`select bool_or(has_table_privilege('${role}',c.oid,'SELECT,INSERT,UPDATE,DELETE')) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='famo_competitions' and c.relkind='r'`), 'f');
      }
    });

    sql(`insert into famo_competitions.series(id,code,title,timezone,week_day,start_local)
     values('${S}','synthetic_weekly','SYNTHETIC','UTC',0,'00:00');
     insert into famo_competitions.gift_pool values('${S}',1,true,1),('${S}',2,true,2),('${S}',3,true,3),('${S}',4,true,4);`);
    insertCycle(C, '2030-01-06', '2030-01-06Z', '2030-01-13Z');
    insertCycle(D, '2030-01-13', '2030-01-13Z', '2030-01-20Z');
    sql(`insert into famo_competitions.reward_tiers(id,competition_id,mode,rank_from,rank_to,rewards)
      values('${RULE}','${C}','sender',1,10,'[${receipt}]'),
      ('40000000-0000-0000-0000-000000000002','${C}','receiver',1,1,'[${receipt}]');`);

    await t.test('draft validation and publication fail closed', () => {
      rejectsSql(`update famo_competitions.cycles set state='scheduled' where id='${C}'`, /competition_authority_not_integrated/);
      const blockers = scalar(`select to_jsonb(famo_competitions.publication_blockers('${C}'))`);
      assert.ok(blockers.includes('gift_settlement_authority_not_integrated'));
      assert.ok(blockers.includes('competition_staff_authority_not_integrated'));
      assert.ok(blockers.includes('competition_reward_adapters_not_implemented'));
      rejectsSql(`update famo_competitions.cycles set leaderboard_display_limit=49 where id='${C}'`, /check constraint/);
      rejectsSql(`update famo_competitions.cycles set timezone='Invalid/Zone' where id='${C}'`, /competition_timezone_invalid/);
      rejectsSql(`insert into famo_competitions.cycles(series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot,state)
       values('${S}','2032-01-01','SYNTHETIC','UTC','2032-01-01Z','2032-01-02Z',1,'{}','active')`, /competition_must_start_draft/);
      rejectsSql(`insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to)
        values('${C}','sender',10,11)`, /competition_reward_tiers_overlap/);
      rejectsSql(`insert into famo_competitions.cycles(series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot)
        values('${S}','2030-01-07','SYNTHETIC','UTC','2030-01-07Z','2030-01-14Z',1,'{}')`, /competition_cycle_overlap/);
    });

    await t.test('closed reward shapes reject malformed or unexpected capabilities', () => {
      for (const value of [
        [{ kind: 'coins', amount: 0 }], [{ kind: 'coins', amount: 3.5 }],
        [{ kind: 'vip', tier: 5, days: 7 }], [{ kind: 'vip', tier: 2, days: -7 }],
        [{ kind: 'vip', tier: 2, days: 7, user_id: A }], [{ kind: 'admin' }],
        [{ kind: 'vehicle', item_id: 'not-a-uuid', revision: 1 }],
        [{ kind: 'vehicle', item_id: A, revision: 1, duration_days: null }], [null],
      ]) assert.equal(sql(`select famo_competitions.valid_rewards('${JSON.stringify(value)}')`), 'f');
      for (const value of [
        [], [{ kind: 'coins', amount: 10 }], [JSON.parse(receipt)],
        [{ kind: 'profile_frame', item_id: A, revision: 1, duration_days: 7 }],
        [{ kind: 'accessory', item_id: A, revision: 1 }],
      ]) assert.equal(sql(`select famo_competitions.valid_rewards('${JSON.stringify(value)}')`), 't');
    });

    fixtureState(C, 'active');
    fixtureState(D, 'scheduled');
    await t.test('synthetic x10 + x5 = 15 for both sender and receiver; no replay double count', () => {
      sql(entry('batch-10', A, Z, 10, '2030-01-06Z'));
      sql(entry('batch-5', A, Z, 5, '2030-01-07Z'));
      assert.equal(sql(`select score from famo_competitions.ranking('${C}','sender') where user_id='${A}'`), '15');
      assert.equal(sql(`select score from famo_competitions.ranking('${C}','receiver') where user_id='${Z}'`), '15');
      rejectsSql(entry('batch-10', A, Z, 10, '2030-01-06Z'), /duplicate key/);
      rejectsSql(entry('zero', B, Z, 0, '2030-01-06Z'), /check constraint/);
      rejectsSql(`update famo_competitions.gift_entries set settled_at='2030-01-08Z' where settlement_id='batch-10'`, /competition_history_immutable/);
      assert.equal(sql(`select sum(quantity) from famo_competitions.gift_entries where competition_id='${C}'`), '15');
    });

    await t.test('half-open attribution boundaries and rollback, with supplied synthetic settlement facts', () => {
      rejectsSql(entry('too-early', B, Z, 1, '2030-01-05 23:59:59.999999Z'), /competition_attribution_outside_contract/);
      rejectsSql(entry('at-end', B, Z, 1, '2030-01-13Z'), /competition_attribution_outside_contract/);
      rejectsSql(entry('after-end', B, Z, 1, '2030-01-13 00:00:00.000001Z'), /competition_attribution_outside_contract/);
      rejectsSql(entry('wrong-gift', B, Z, 1, '2030-01-07Z', C, 2), /competition_attribution_outside_contract/);
      sql(entry('just-before-end', B, Z, 1, '2030-01-12 23:59:59.999999Z'));
      sql(entry('next-start', B, Z, 1, '2030-01-13Z', D));
      sql(`begin; ${entry('rolled-back', B, Z, 3, '2030-01-07Z')}; rollback;`);
      assert.equal(sql("select count(*) from famo_competitions.gift_entries where settlement_id='rolled-back'"), '0');
    });

    await t.test('rank tie order is quantity, final contribution time, stable UUID', () => {
      // B becomes 15 later than A; A wins the equal-score tie.
      sql(entry('tie-later', B, Z, 14, '2030-01-08Z'));
      assert.equal(sql(`select user_id from famo_competitions.ranking('${C}','sender') where rank=1`), A);
      const T = '30000000-0000-0000-0000-000000000003';
      const U = '30000000-0000-0000-0000-000000000004';
      sql(entry('tie-uuid-1', T, Z, 2, '2030-01-07Z'));
      sql(entry('tie-uuid-2', U, Z, 2, '2030-01-07Z'));
      assert.deepEqual(scalar(`select jsonb_agg(user_id order by rank) from famo_competitions.ranking('${C}','sender') where score=2`), [T, U]);
      rejectsSql(`select * from famo_competitions.ranking('${C}','other')`, /competition_mode_invalid/);
    });

    await t.test('Top 50 is independent from prize tiers; own rank outside 50 is present', () => {
      sql(`insert into famo_competitions.gift_entries
        select '${C}','many-'||n,1,('50000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'${Z}',1000-n,'2030-01-08Z'
        from generate_series(1,60) n;`);
      const board = scalar(`select famo_competitions.leaderboard('${C}','sender','${A}')`);
      assert.equal(board.rows.length, 50);
      assert.equal(board.my_entry.rank, 61);
      assert.equal(board.my_entry.score, 15);
      assert.equal(board.winning_positions, 10);
      assert.equal(board.rows[9].rule_id, RULE);
      assert.equal(board.rows[10].rule_id, null);
      assert.equal(board.my_entry.rule_id, null);
      assert.equal(board.winner_tiers[0].rank_to, 10);
      const receivers = scalar(`select famo_competitions.leaderboard('${C}','receiver','${Z}')`);
      assert.equal(receivers.rows.length, 1);
      assert.equal(receivers.winning_positions, 1);
      assert.equal(receivers.my_entry.rank, 1);
      assert.equal(receivers.rows[0].score, 60 * 1000 - (60 * 61 / 2) + 15 + 15 + 2 + 2);
    });

    await t.test('rotation is durable, eligible, avoids previous Gift and supports override', () => {
      const ids = [];
      const chosen = [];
      for (const date of ['2031-01-05','2031-01-12','2031-01-19','2031-01-26']) {
        const id = sql(`select famo_competitions.create_cycle('${S}','${date}')`);
        ids.push(id);
        chosen.push(Number(sql(`select featured_gift_id from famo_competitions.cycles where id='${id}'`)));
      }
      assert.deepEqual(chosen, [2,3,1,2]); // previous cycle D featured Gift 1.
      assert.equal(sql(`select famo_competitions.create_cycle('${S}','2031-01-05')`), ids[0]);
      assert.equal(sql(`select count(*) from famo_competitions.reward_tiers where competition_id='${ids[0]}' and mode='sender' and rewards='[]'`), '4');
      assert.equal(sql(`select sum(rank_to-rank_from+1) from famo_competitions.reward_tiers where competition_id='${ids[0]}'`), '10');
      rejectsSql(`select famo_competitions.create_cycle('${S}','2031-01-05',1)`, /competition_cycle_request_conflict/);
      rejectsSql(`select famo_competitions.create_cycle('${S}','2031-02-02',4)`, /competition_eligible_gift_required/);
      const override = sql(`select famo_competitions.create_cycle('${S}','2031-02-02',1)`);
      assert.equal(sql(`select featured_gift_id from famo_competitions.cycles where id='${override}'`), '1');
      sql(`update public.gift_catalog set name_en='Changed future name' where id=2;
       update famo_competitions.gift_pool set enabled=false where series_id='${S}' and gift_id<>3;`);
      assert.equal(sql(`select gift_snapshot->>'name_en' from famo_competitions.cycles where id='${ids[0]}'`), 'B');
      const single1 = sql(`select famo_competitions.create_cycle('${S}','2031-02-09')`);
      const single2 = sql(`select famo_competitions.create_cycle('${S}','2031-02-16')`);
      assert.equal(sql(`select count(*) from famo_competitions.cycles where id in ('${single1}','${single2}') and featured_gift_id=3`), '2');
      sql(`update famo_competitions.gift_pool set enabled=false where series_id='${S}'`);
      rejectsSql(`select famo_competitions.create_cycle('${S}','2031-02-23')`, /competition_eligible_gift_required/);
      rejectsSql(`select famo_competitions.create_cycle('${S}','2031-02-24')`, /competition_week_anchor_invalid/);
    });

    await t.test('calendar week respects Oslo daylight saving transition', () => {
      const tz = '10000000-0000-0000-0000-000000000002';
      sql(`insert into famo_competitions.series(id,code,title,timezone,week_day,start_local)
       values('${tz}','synthetic_dst','SYNTHETIC','Europe/Oslo',0,'00:00');
       insert into famo_competitions.gift_pool values('${tz}',1,true,1);`);
      const id = sql(`select famo_competitions.create_cycle('${tz}','2026-10-25')`);
      assert.equal(Number(sql(`select extract(epoch from ends_at-starts_at)/3600 from famo_competitions.cycles where id='${id}'`)), 169);
    });

    await t.test('lifecycle checks server time; active/ended cancellation and incomplete settlement stay blocked', () => {
      rejectsSql(`update famo_competitions.cycles set title='changed' where id='${C}'`, /competition_config_frozen/);
      rejectsSql(`update famo_competitions.reward_tiers set rank_to=12 where id='${RULE}'`, /competition_config_frozen/);
      rejectsSql(`update famo_competitions.cycles set state='active' where id='${D}'`, /competition_activation_time_invalid/);
      rejectsSql(`update famo_competitions.cycles set state='settlement_pending' where id='${C}'`, /competition_not_ended/);
      rejectsSql(`update famo_competitions.cycles set state='cancelled',cancellation_reason='test' where id='${C}'`, /competition_cancellation_policy_required/);
      rejectsSql(`update famo_competitions.cycles set state='cancelled' where id='${D}'`, /competition_cancellation_reason_required/);
      sql(`update famo_competitions.cycles set state='cancelled',cancellation_reason='SYNTHETIC cancellation' where id='${D}'`);
      rejectsSql(`update famo_competitions.cycles set cancellation_reason='rewrite' where id='${D}'`, /competition_cancellation_history_immutable/);
      rejectsSql(`delete from famo_competitions.cycles where id='${D}'`, /competition_history_immutable/);
      insertCycle('20000000-0000-0000-0000-000000000005', '2030-01-14', '2030-01-14Z', '2030-01-21Z');
      sql(`update famo_competitions.cycles set state='archived' where id='${D}'`);
      const E = '20000000-0000-0000-0000-000000000003';
      insertCycle(E, '2000-01-01', '2000-01-01Z', '2000-01-08Z');
      fixtureState(E, 'active');
      assert.equal(sql('select famo_competitions.advance_due()'), '1');
      assert.equal(sql(`select state from famo_competitions.cycles where id='${E}'`), 'settlement_pending');
      assert.equal(sql('select famo_competitions.advance_due()'), '0');
      rejectsSql(`update famo_competitions.cycles set state='settled' where id='${E}'`, /competition_grant_adapter_not_implemented/);
      rejectsSql(`update famo_competitions.cycles set state='cancelled',cancellation_reason='test' where id='${E}'`, /competition_cancellation_policy_required/);
    });

    await t.test('concurrent overlapping tiers serialize and reject the second range', async () => {
      const F = '20000000-0000-0000-0000-000000000004';
      insertCycle(F, '2032-01-01', '2032-01-01Z', '2032-01-08Z');
      const calls = [
        sqlAsync(`begin; insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to)
          values('${F}','sender',1,5); select pg_sleep(0.3); commit;`),
        sqlAsync(`begin; insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to)
          values('${F}','sender',4,10); select pg_sleep(0.3); commit;`),
      ];
      const results = await Promise.allSettled(calls);
      assert.equal(results.filter(x => x.status==='fulfilled').length, 1);
      assert.match(String(results.find(x => x.status==='rejected').reason.stderr), /competition_reward_tiers_overlap/);
      assert.equal(sql(`select count(*) from famo_competitions.reward_tiers where competition_id='${F}'`), '1');
    });

    await t.test('frozen fixture results reject new entries and mutations; durable grant identity survives concurrent retry', async () => {
      // Test-only result fixture, not an implemented finalization/authoritative source adapter.
      sql(`insert into famo_competitions.results(competition_id,mode,user_id,rank,score,last_settled_at,rule_id,reward_snapshot)
        values('${C}','sender','${W}',1,999,'2030-01-08Z','${RULE}','[${receipt}]')`);
      rejectsSql(entry('after-freeze', B, Z, 1, '2030-01-08Z'), /competition_results_frozen/);
      rejectsSql(`update famo_competitions.results set score=100 where competition_id='${C}'`, /competition_history_immutable/);
      const call = `select famo_competitions.reserve_grant('${C}','sender','${W}','${RULE}',1,'${receipt}')`;
      const grants = await Promise.all(Array.from({ length: 4 }, () => sqlAsync(call)));
      assert.equal(new Set(grants).size, 1);
      assert.equal(sql(call), grants[0]);
      assert.equal(sql(`select count(*) from famo_competitions.grants where competition_id='${C}'`), '1');
      rejectsSql(call.replace('"days":7','"days":8'), /competition_grant_context_conflict/);
      rejectsSql(`update famo_competitions.grants set state='granted',granted_at=clock_timestamp(),receipt='{}' where id='${grants[0]}'`, /competition_grant_adapter_not_implemented/);
      assert.equal(sql(`select state from famo_competitions.grants where id='${grants[0]}'`), 'pending');
      assert.equal(sql(`select tier||':'||expires_at::date from public.synthetic_vip_state where user_id='${W}'`), '4:2030-10-20');
      fixtureState(C, 'settled');
      const board = scalar(`select famo_competitions.leaderboard('${C}','sender','${W}')`);
      assert.equal(board.rows.length, 1);
      assert.equal(board.my_entry.rank, 1);
      assert.equal(board.my_entry.score, 999);
    });


    await t.test('attempts preserve cycle context and cannot report adapter success', () => {
      const runId = sql(`insert into famo_competitions.settlement_runs(competition_id) values('${C}') returning id`);
      const otherRun = sql(`insert into famo_competitions.settlement_runs(competition_id) values('${D}') returning id`);
      const grant = sql(`select id from famo_competitions.grants where competition_id='${C}'`);
      sql(`insert into famo_competitions.grant_attempts(grant_id,run_id,outcome,safe_error_code)
        values('${grant}','${runId}','failed','adapter_unavailable')`);
      rejectsSql(`insert into famo_competitions.grant_attempts(grant_id,run_id,outcome)
        values('${grant}','${otherRun}','failed')`, /competition_attempt_context_conflict/);
      rejectsSql(`insert into famo_competitions.grant_attempts(grant_id,run_id,outcome)
        values('${grant}','${runId}','granted')`, /competition_grant_adapter_not_implemented/);
      rejectsSql(`update famo_competitions.settlement_runs set state='complete' where id='${runId}'`, /competition_grant_adapter_not_implemented/);
      rejectsSql('delete from famo_competitions.grant_attempts', /competition_history_immutable/);
      rejectsSql(`delete from famo_competitions.settlement_runs where id='${runId}'`, /competition_history_immutable/);
    });

    await t.test('concurrent creation of the same weekly cycle returns one durable selection', async () => {
      sql(`update famo_competitions.gift_pool set enabled=true where series_id='${S}' and gift_id in (1,2,3)`);
      const calls = await Promise.all(Array.from({ length: 4 }, () =>
        sqlAsync(`select famo_competitions.create_cycle('${S}','2031-02-23')`)));
      assert.equal(new Set(calls).size, 1);
      assert.equal(sql(`select count(*) from famo_competitions.cycles where series_id='${S}' and cycle_date='2031-02-23'`), '1');
    });

    await t.test('audit history is append-only', () => {
      assert.ok(Number(sql('select count(*) from famo_competitions.audit')) > 0);
      rejectsSql('delete from famo_competitions.audit', /competition_history_immutable/);
    });
    finishedSuite = true;
  } finally {
    if (started || existsSync(join(data, 'postmaster.pid'))) exec('pg_ctl', ['-D', data, '-m', 'fast', '-w', '-t', '20', 'stop']);
    // Resolve and validate before recursive cleanup. Never remove an existing cluster.
    const resolved = resolve(run);
    assert.ok(resolved.startsWith(resolve(runtimeRoot) + sep) && resolved !== resolve(runtimeRoot));
    if (finishedSuite) rmSync(resolved, { recursive: true, force: true });
    else console.error('Interrupted harness cluster retained (stopped): ' + resolved);
  }
});
