import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { localPostgres } from './local-postgres.mjs';
import { loadStaffBaseline } from './staff-authority-baseline.mjs';
import { installStaffAuthority } from '../../server/competitions/local-candidate/install-staff-authority.mjs';
import { createLocalStaffCompetitionCommands } from '../../server/competitions/local-candidate/staff-commands.mjs';
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const S = uid(100), OTHER = uid(101);
const out = 'docs/competitions/evidence/staff-commands-2026-10-12';
const denied = error => error.code === '42501';
test('Staff-guarded Competition commands — owned loopback PostgreSQL only', { timeout: 180000 }, async t => {
  const db = await localPostgres(process.cwd()), checks = [];
  fs.mkdirSync(out, { recursive: true });
  const check = (name, fn) => t.test(name, async () => {
    try { await fn(); checks.push({ name, passed: true }); }
    catch (e) { checks.push({ name, passed: false, error: e.message }); throw e; }
  });
  const q = (sql, params = []) => db.pool.query(sql, params);
  // Test infrastructure ONLY. Synthetic identity is set transaction-locally, never
  // from command input. This is not a JWT verifier or a production pool adapter.
  const fixturePool = (actor, { trace = [], afterQuery } = {}) => ({
    options: db.pool.options,
    async connect() {
      const c = await db.pool.connect();
      return {
        async query(sql, params) {
          const result = await c.query(sql, params);
          if (sql.startsWith('begin')) {
            await c.query("select set_config('request.jwt.claim.sub',$1,true)", [actor ? uid(actor) : '']);
          }
          trace.push({ sql, pid: c.processID, rowCount: result.rowCount });
          if (afterQuery) await afterQuery(c, sql, result);
          return result;
        },
        release(error) { c.release(error); },
      };
    },
  });
  const commands = (actor, opts) => createLocalStaffCompetitionCommands({ pool: fixturePool(actor, opts), seriesId: S });
  const permission = async (target, values) => {
    const c = await db.pool.connect();
    try {
      await c.query('begin;set local role authenticated');
      await c.query("select set_config('request.jwt.claim.sub',$1,true)", [uid(1)]);
      await c.query('select famo_private.set_competition_staff_overrides($1,$2::jsonb)', [uid(target), JSON.stringify(values)]);
      await c.query('commit');
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  };
  const snapshot = async () => {
    const workspace = await commands(5).readDraftWorkspace();
    const audit = (await q('select to_jsonb(a) as value from famo_competitions.audit a order by id')).rows;
    return { competitions: workspace.competitions, pool: workspace.gift_pool, audit };
  };
  const edit = async id => {
    const w = await commands(5).readDraftWorkspace(), draft = w.competitions.find(c => c.id === id);
    return { draft: { ...draft, gift_pool: w.gift_pool }, options: {
      expectedRevision: draft.revision, expectedPool: structuredClone(w.gift_pool),
    } };
  };
  const save = (host, e) => host.saveDraft(e.draft, e.options);
  let installed, first;
  try {
    await loadStaffBaseline(db);
    installed = await installStaffAuthority(db);
    await q(fs.readFileSync('supabase/migrations/20261006144617_competition_foundation_local.sql', 'utf8'));
    const seed = await db.pool.connect();
    try {
      await seed.query('begin;set local session_replication_role=replica');
      for (let n = 1; n <= 7; n++) {
        await seed.query('insert into auth.users(id) values($1)', [uid(n)]);
        await seed.query('insert into profiles(id,profile_id,name,isadmin,is_blocked,staff_role) values($1,$2,$3,$4,false,$5)',
          [uid(n), 82000 + n, 'Synthetic command actor ' + n, n === 1, n >= 3 ? 'moderator' : null]);
      }
      await seed.query("insert into gift_catalog(id,code,name_en,cost,gems_awarded,is_active) values(1,'command-rose','Rose',10,5,true),(2,'command-star','Star',20,10,true)");
      await seed.query('commit');
    } finally { await seed.query('rollback'); seed.release(); }
    await q("insert into admin_role_permissions(role) values('moderator')");
    await q("insert into famo_competitions.series(id,code,title,timezone,week_day,start_local) values($1,'staff_commands','Weekly','UTC',0,'00:00'),($2,'other_commands','Other','UTC',0,'00:00')", [S, OTHER]);
    await q('insert into famo_competitions.gift_pool values($1,1,true,1),($1,2,true,2)', [S]);
    await permission(3, { can_view_competitions: true });
    await permission(4, { can_manage_competitions: true });
    await permission(5, { can_view_competitions: true, can_manage_competitions: true });
    await permission(6, { can_review_competition_results: true });
    await permission(7, { can_publish_competitions: true });
    const functionSnapshot = () => q("select p.oid::regprocedure::text as id,pg_get_functiondef(p.oid) as definition,p.proacl::text,p.proowner,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','auth','famo_private','famo_competitions') and p.prokind='f' order by p.oid");
    const originalFunctions = (await functionSnapshot()).rows;
    await check('local composition rejects non-loopback, wrong user and missing pool before connecting', async () => {
      for (const options of [undefined, {}, { host: 'example.invalid', user: 'competition_test' }, { host: '127.0.0.1', user: 'postgres' }])
        assert.throws(() => createLocalStaffCompetitionCommands({ pool: { options }, seriesId: S }), /local_candidate_only/);
    });
    await check('database role check rejects a pool that advertises the correct local options', async () => {
      const host = commands(5, { afterQuery: async (c, sql) => {
        if (sql.startsWith('begin')) await c.query('set local role postgres');
      } });
      await assert.rejects(host.readDraftWorkspace(), /competition_local_candidate_only/);
    });
    await check('missing real SQL guard fails closed without reading or mutating Competition data', async () => {
      const trace = [];
      await q('alter function famo_private.require_competition_permission(text) rename to missing_guard_probe');
      try {
        await assert.rejects(commands(5, { trace }).readDraftWorkspace(), e => e.code === '42883');
        await assert.rejects(commands(5, { trace }).createWeeklyDraft({ cycleDate: '2030-01-06' }), e => e.code === '42883');
        assert.equal(trace.some(x => /from famo_competitions|select famo_competitions/.test(x.sql)), false);
      } finally {
        await q('alter function famo_private.missing_guard_probe(text) rename to require_competition_permission');
      }
    });
    await check('missing identity, ordinary user and Admin without an explicit capability are denied', async () => {
      for (const actor of [null, 2, 1]) {
        await assert.rejects(commands(actor).readDraftWorkspace(), denied);
        await assert.rejects(commands(actor).createWeeklyDraft({ cycleDate: '2030-01-06' }), denied);
      }
      assert.equal((await q('select count(*)::int as n from famo_competitions.cycles')).rows[0].n, 0);
    });
    await check('view can read but cannot create; manage can create but cannot read', async () => {
      assert.equal((await commands(3).readDraftWorkspace()).series.id, S);
      await assert.rejects(commands(3).createWeeklyDraft({ cycleDate: '2030-01-06' }), denied);
      first = (await commands(4).createWeeklyDraft({ cycleDate: '2030-01-06' })).draft.id;
      await assert.rejects(commands(4).readDraftWorkspace(), denied);
    });
    await check('review and publish capabilities do not authorize workspace or draft operations', async () => {
      for (const actor of [6, 7]) {
        await assert.rejects(commands(actor).readDraftWorkspace(), denied);
        await assert.rejects(commands(actor).createWeeklyDraft({ cycleDate: '2030-01-13' }), denied);
        await assert.rejects(save(commands(actor), await edit(first)), denied);
      }
    });
    await check('raw rankings, publish, freeze, rewards and Staff mutation are not exposed', async () => {
      assert.deepEqual(Object.keys(commands(5)).sort(), ['createWeeklyDraft', 'readDraftWorkspace', 'saveDraft'].sort());
      assert.ok(Object.isFrozen(commands(5)));
    });
    await check('payload actor and permission flags cannot establish a principal or bypass the guard', async () => {
      await assert.rejects(commands(null).createWeeklyDraft({ cycleDate: '2030-01-13', actor_id: uid(5), can_manage_competitions: true }), denied);
      const e = await edit(first);
      Object.assign(e.draft, { actor_id: uid(5), permissions: { can_manage_competitions: true }, isAdmin: true });
      await assert.rejects(save(commands(3), e), denied);
    });
    await check('both authorization checks and draft writes run on one connection inside BEGIN/COMMIT', async () => {
      const trace = [], e = await edit(first); e.draft.title = 'Staff saved title';
      e.draft.reward_tiers = [
        { id: 'sender', mode: 'sender', rank_from: 1, rank_to: 10, rewards: [{ kind: 'coins', amount: 25 }] },
        { id: 'receiver', mode: 'receiver', rank_from: 1, rank_to: 10, rewards: [{ kind: 'vip', tier: 2, days: 7 }] },
      ];
      const saved = await save(commands(5, { trace }), e);
      assert.equal(saved.draft.title, e.draft.title);
      assert.equal(saved.draft.revision, e.options.expectedRevision + 1);
      assert.equal(new Set(trace.map(x => x.pid)).size, 1);
      assert.equal(trace[0].sql, 'begin isolation level read committed');
      assert.equal(trace.at(-1).sql, 'commit');
      const guards = trace.map((x, i) => x.sql.includes('require_competition_permission') ? i : -1).filter(i => i >= 0);
      assert.equal(guards.length, 2);
      const mutation = trace.findIndex(x => x.sql.startsWith('update famo_competitions.cycles'));
      assert.ok(guards[0] < mutation && guards[1] > mutation);
      fs.writeFileSync(out + '/transaction-order.json', JSON.stringify(trace, null, 2) + '\n');
    });
    await check('role default and explicit deny are enforced through the command boundary', async () => {
      await q('update admin_role_permissions set can_manage_competitions=true where role=$1', ['moderator']);
      await permission(3, { can_manage_competitions: false });
      await assert.rejects(save(commands(3), await edit(first)), denied);
      await permission(3, { can_manage_competitions: null });
      await save(commands(3), await edit(first));
      await q('update admin_role_permissions set can_manage_competitions=false where role=$1', ['moderator']);
      await assert.rejects(save(commands(3), await edit(first)), denied);
    });
    await check('revocation applies to the next command on the same command object', async () => {
      const host = commands(4);
      await permission(4, { can_manage_competitions: false });
      await assert.rejects(save(host, await edit(first)), denied);
      await permission(4, { can_manage_competitions: true });
      await save(host, await edit(first));
    });
    await check('late reward-tier failure rolls back draft, shared pool and audit', async () => {
      const before = await snapshot(), e = await edit(first);
      e.draft.title = 'Must not persist'; e.draft.gift_pool[1].rotation_order = 77;
      e.draft.reward_tiers.push({ mode: 'sender', rank_from: 2, rank_to: 3, rewards: [] });
      await assert.rejects(save(commands(5), e), /competition_reward_tiers_overlap/);
      assert.deepEqual(await snapshot(), before);
    });
    await check('two guarded saves from one revision produce one success and one conflict', async () => {
      const a = await edit(first), b = structuredClone(a);
      a.draft.title = 'Concurrent A'; b.draft.title = 'Concurrent B';
      const results = await Promise.allSettled([save(commands(5), a), save(commands(4), b)]);
      assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
      assert.equal(results.find(x => x.status === 'rejected').reason.code, 'competition_revision_conflict');
    });
    await check('a foreign series identity cannot escape the server-configured series', async () => {
      const e = await edit(first); e.draft.series_id = OTHER;
      await assert.rejects(save(commands(5), e), /competition_cycle_identity_immutable/);
    });
    await check('unconnected cosmetic catalog fails closed and grants stay empty', async () => {
      const e = await edit(first);
      e.draft.reward_tiers[0].rewards = [{ kind: 'vehicle', item_id: uid(900), revision: 1, duration_days: 7 }];
      await assert.rejects(save(commands(5), e), /competition_reward_catalog_not_connected/);
      assert.equal((await q('select count(*)::int as n from famo_competitions.grants')).rows[0].n, 0);
    });
    await check('revocation committed while waiting on the series lock vetoes the whole save', async () => {
      const before = await snapshot(), e = await edit(first), trace = [], lock = await db.pool.connect();
      e.draft.title = 'Revoked while waiting'; e.draft.gift_pool[1].rotation_order = 88;
      let pending;
      try {
        await lock.query('begin');
        await lock.query('select id from famo_competitions.series where id=$1 for update', [S]);
        pending = save(commands(4, { trace }), e).then(value => ({ value }), error => ({ error }));
        let waiting = false;
        for (let i = 0; i < 200; i++) {
          const r = await q("select 1 from pg_stat_activity where pid<>pg_backend_pid() and wait_event_type='Lock' and query like 'select id from famo_competitions.series%for update'");
          if (r.rowCount) { waiting = true; break; }
          await delay(10);
        }
        assert.equal(waiting, true, 'command reached the real database lock wait');
        await permission(4, { can_manage_competitions: false });
        await lock.query('commit');
        const result = await pending;
        assert.equal(result.error?.code, '42501');
        assert.ok(trace.some(x => x.sql.startsWith('update famo_competitions.cycles') && x.rowCount === 1));
        assert.equal(trace.at(-1).sql, 'rollback');
        assert.deepEqual(await snapshot(), before);
        fs.writeFileSync(out + '/revocation-rollback.json', JSON.stringify({ waiting, rollback: true, mutationRolledBack: true, sameBackend: new Set(trace.map(x => x.pid)).size === 1 }, null, 2) + '\n');
      } finally {
        await lock.query('rollback'); lock.release();
        if (pending) await pending;
        await permission(4, { can_manage_competitions: true });
      }
    });
    await check('principal change inside a trusted dependency vetoes the save', async () => {
      const before = await snapshot(), e = await edit(first);
      e.draft.title = 'Principal switched';
      const host = commands(5, { afterQuery: async (c, sql) => {
        if (sql.startsWith('update famo_competitions.cycles'))
          await c.query("select set_config('request.jwt.claim.sub',$1,true)", [uid(4)]);
      } });
      await assert.rejects(save(host, e), /competition_principal_changed/);
      assert.deepEqual(await snapshot(), before);
    });
    await check('database disconnect after a draft mutation rolls back every aggregate part', async () => {
      const before = await snapshot(), e = await edit(first);
      e.draft.title = 'Disconnected draft';
      const host = commands(5, { afterQuery: async (c, sql) => {
        if (sql.startsWith('update famo_competitions.cycles')) {
          await q('select pg_terminate_backend($1)', [c.processID]);
          // Force the repository error path without waiting for an asynchronous idle error.
          throw Error('synthetic_database_disconnect');
        }
      } });
      await assert.rejects(save(host, e), /synthetic_database_disconnect/);
      assert.deepEqual(await snapshot(), before);
    });
    await check('lost COMMIT acknowledgment is reconciled by read and stale retry cannot overwrite', async () => {
      const e = await edit(first); e.draft.title = 'Committed with lost reply';
      const host = commands(5, { afterQuery: async (_c, sql) => {
        if (sql === 'commit') throw Error('synthetic_commit_ack_lost');
      } });
      await assert.rejects(save(host, e), /synthetic_commit_ack_lost/);
      const reloaded = await edit(first);
      assert.equal(reloaded.draft.title, e.draft.title);
      assert.equal(reloaded.draft.revision, e.options.expectedRevision + 1);
      await assert.rejects(save(commands(5), e), /competition_revision_conflict/);
    });
    await check('weekly creation retry after lost COMMIT reply reuses the original rotation', async () => {
      const host = commands(5, { afterQuery: async (_c, sql) => {
        if (sql === 'commit') throw Error('synthetic_commit_ack_lost');
      } });
      await assert.rejects(host.createWeeklyDraft({ cycleDate: '2030-01-13' }), /synthetic_commit_ack_lost/);
      const a = await commands(5).createWeeklyDraft({ cycleDate: '2030-01-13' });
      const b = await commands(5).createWeeklyDraft({ cycleDate: '2030-01-13' });
      assert.equal(a.draft.id, b.draft.id); assert.equal(a.draft.featured_gift_id, 2);
      assert.equal((await q("select count(*)::int as n from famo_competitions.cycles where series_id=$1 and cycle_date='2030-01-13'", [S])).rows[0].n, 1);
    });
    await check('account ban blocks the next command and pooled transactions retain no synthetic identity', async () => {
      await q('update auth.users set banned_until=now()+interval \'1 hour\' where id=$1', [uid(4)]);
      await assert.rejects(save(commands(4), await edit(first)), denied);
      await q('update auth.users set banned_until=null where id=$1', [uid(4)]);
      await assert.rejects(commands(null).readDraftWorkspace(), denied);
      const direct = createLocalStaffCompetitionCommands({ pool: db.pool, seriesId: S });
      await assert.rejects(direct.readDraftWorkspace(), denied);
    });
    await check('authenticated clients still cannot use raw Competition tables or lifecycle functions', async () => {
      const c = await db.pool.connect();
      try {
        for (const sql of ['select * from famo_competitions.cycles', "select famo_competitions.create_cycle('" + S + "','2030-02-03',null)"]) {
          await c.query('begin;set local role authenticated');
          await c.query("select set_config('request.jwt.claim.sub',$1,true)", [uid(5)]);
          await assert.rejects(c.query(sql), denied);
          await c.query('rollback');
        }
      } finally { await c.query('rollback'); c.release(); }
    });
    await check('all existing SQL functions remain unchanged and no grants were executed', async () => {
      assert.deepEqual((await functionSnapshot()).rows, originalFunctions);
      assert.equal((await q('select count(*)::int as n from famo_competitions.grants')).rows[0].n, 0);
    });
  } finally {
    await db.stop();
    fs.writeFileSync(out + '/results.json', JSON.stringify({
      scope: 'LOCAL command composition; synthetic database principal; no HTTP/JWT provider',
      passed: checks.filter(x => x.passed).length, failed: checks.filter(x => !x.passed).length,
      staffInstallerOriginalFunctionsUnchanged: installed?.originalFunctionsUnchanged,
      productionMutations: 0, applicationAdapter: 'unavailable / unchanged',
      sqlAuthorityChanged: false, checks,
    }, null, 2) + '\n');
  }
});
