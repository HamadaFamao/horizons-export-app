// Qualification of real PostgreSQL commit metadata, NOT an approved settled_at adapter.
// Synthetic source rows only. Never connects to Famo, creates auth roles or grants rewards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localPostgres } from './local-postgres.mjs';
import { loopbackPgProxy } from './loopback-pg-proxy.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const evidence = new URL('../../docs/competitions/evidence/native-source-2026-10-12/', import.meta.url);
const observations = [];

test('Native timestamp source qualification: recovery is not completion-time provenance', { timeout: 90000 }, async t => {
  const db = await localPostgres(root, { trackCommitTimestamp: true, logicalDecoding: true });
  const q = (sql, args = []) => db.pool.query(sql, args);
  const clock = async () => (await q('select clock_timestamp()::text as at')).rows[0].at;
  const slot = 'competition_native_source_test';
  const prefix = 'competition_native_source_test';
  let passed = 0;
  const run = (name, fn) => t.test(name, async () => { await fn(); passed++; });
  const note = (name, details) => observations.push({ name, ...details });
  const eventually = async (read, accepts) => {
    let value;
    for (let i = 0; i < 200; i++) {
      value = await read();
      if (accepts(value)) return value;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.fail('Required causal witness not observed: ' + JSON.stringify(value));
  };
  const original = async (key, client = db.pool) => (await client.query(
    'select request_key,id::text,quantity,source_xid::text from native_requests where request_key=$1', [key]
  )).rows[0];
  // Tiny local clusters never wrap XIDs. Production requires epoch/retention handling;
  // persisting xmin or casting arbitrary ancient xid8 to xid is not a safe source design.
  const metadata = async xid => {
    assert.ok(BigInt(xid) >= 3n && BigInt(xid) < 4294967296n, 'Fixture must remain in its initial XID epoch');
    return (await q('select pg_xact_status($1::xid8) as status,' +
      'pg_xact_commit_timestamp($1::xid)::text as native_commit_at', [xid])).rows[0];
  };
  const native = async key => {
    const row = await original(key);
    return row ? { ...row, ...await metadata(row.source_xid) } : null;
  };
  const stage = async (client, key, quantity = 15) => {
    const inserted = await client.query(
      'insert into native_requests(request_key,quantity) values($1,$2) on conflict do nothing returning id', [key, quantity]
    );
    const row = await original(key, client);
    assert.equal(row.quantity, quantity, 'REQUEST_CONTEXT_CONFLICT');
    if (inserted.rowCount) await client.query('select pg_logical_emit_message(true,$1,$2)', [prefix, key]);
    return row;
  };
  const submit = async (key, quantity = 15) => {
    const client = await db.pool.connect();
    try {
      await client.query('begin');
      const row = await stage(client, key, quantity);
      assert.equal((await client.query('commit')).command, 'COMMIT');
      return row;
    } catch (error) { await client.query('rollback'); throw error; }
    finally { client.release(); }
  };
  const wal = async xid => {
    const rows = (await q("select xid::text,data from pg_logical_slot_peek_changes($1,null,null," +
      "'include-timestamp','1','include-xids','1','skip-empty-xacts','1','stream-changes','0')", [slot])).rows;
    const commit = rows.find(row => row.xid === xid && row.data.startsWith('COMMIT '));
    return commit ? /^COMMIT \d+ \(at (.+)\)$/.exec(commit.data)?.[1] : null;
  };
  const less = async (a, b) => (await q('select $1::timestamptz < $2::timestamptz as value', [a, b])).rows[0].value;
  let settings;

  try {
    settings = (await q("select current_setting('server_version') as version," +
      "current_setting('track_commit_timestamp') as track_commit_timestamp,current_setting('fsync') as fsync," +
      "current_setting('synchronous_commit') as synchronous_commit," +
      "current_setting('synchronous_standby_names') as synchronous_standby_names")).rows[0];
    assert.equal(settings.track_commit_timestamp, 'on');
    assert.equal(settings.fsync, 'on'); assert.equal(settings.synchronous_commit, 'on');
    assert.equal(settings.synchronous_standby_names, '');
    await q('create table native_requests(request_key text primary key,id uuid not null default gen_random_uuid(),' +
      'quantity integer not null check(quantity>0),source_xid xid8 not null default pg_current_xact_id());');
    await q("select * from pg_create_logical_replication_slot($1,'test_decoding')", [slot]);
    await q('checkpoint');

    await run('native per-XID timestamp and decoded WAL contain the same original value', async () => {
      await submit('ordinary');
      const row = await native('ordinary');
      assert.equal(row.status, 'committed');
      assert.equal(await wal(row.source_xid), row.native_commit_at);
      const seen = await clock();
      assert.equal(await less(row.native_commit_at, seen), true);
      const edges = (await q('select $1::timestamptz >= $1::timestamptz as exact_start,' +
        "$1::timestamptz < $1::timestamptz + interval '1 microsecond' as before_end," +
        '$1::timestamptz < $1::timestamptz as exact_end', [row.native_commit_at])).rows[0];
      assert.deepEqual(edges, { exact_start: true, before_end: true, exact_end: false });
      note('ordinary_and_predicate', { row, observed_after_completion: seen, edges,
        limitation: 'Predicate arithmetic is tested; native time is not thereby approved as settled_at.' });
    });

    await run('socket loss before COMMIT leaves no timestamp; same-key successful retry after cutoff has a new XID', async () => {
      const proxy = await loopbackPgProxy(db);
      try {
        const pid = (await proxy.client.query('select pg_backend_pid() as pid')).rows[0].pid;
        await proxy.client.query('begin');
        const provisional = await stage(proxy.client, 'precommit-loss');
        proxy.cut();
        await eventually(async () => (await q('select count(*)::int as n from pg_stat_activity where pid=$1', [pid])).rows[0].n, n => n === 0);
        assert.equal(await native('precommit-loss'), null);
        assert.deepEqual(await metadata(provisional.source_xid), {status:'aborted',native_commit_at:null});
        const ends = await clock();
        await submit('precommit-loss');
        const retried = await native('precommit-loss');
        assert.notEqual(retried.source_xid, provisional.source_xid);
        assert.equal(await less(ends, retried.native_commit_at), true);
        note('precommit_disconnect', { provisional, failed_metadata: await metadata(provisional.source_xid), ends, retried });
      } finally { await proxy.stop(); }
    });

    await run('lost COMMIT reply, concurrent retries and database crash preserve original identity and native timestamp', async () => {
      const proxy = await loopbackPgProxy(db);
      let pending, first;
      try {
        await proxy.client.query('begin'); await stage(proxy.client, 'lost-ack');
        proxy.hold();
        pending = proxy.client.query('commit').then(result => ({ command: result.command }), error => ({ error: error.message }));
        await eventually(async () => proxy.heldCommandTags(), tags => tags.includes('COMMIT'));
        first = await native('lost-ack');
        assert.equal(first.status, 'committed');
        const ends = await clock();
        proxy.cut();
        const caller = await pending;
        assert.ok(caller.error);
        const replay = await Promise.all(Array.from({length:4}, () => submit('lost-ack')));
        assert.ok(replay.every(row => row.id === first.id && row.source_xid === first.source_xid));
        await assert.rejects(submit('lost-ack', 99), /REQUEST_CONTEXT_CONFLICT/);
        assert.deepEqual(await native('lost-ack'), first);
        assert.equal(await less(first.native_commit_at, ends), true);
        const totals = (await q("select count(*)::int as source_count,sum(quantity)::int as quantity from native_requests where request_key='lost-ack'")).rows[0];
        assert.deepEqual(totals, {source_count:1,quantity:15});
        note('lost_ack_replay', { first, ends, caller, concurrent_retries:4, totals });
      } finally { proxy.cut(); if (pending) await pending; await proxy.stop(); }
      const recovery = await db.crashRestart();
      assert.deepEqual(await native('lost-ack'), first);
      assert.equal(await wal(first.source_xid), first.native_commit_at);
      note('lost_ack_crash_recovery', { original:first, restored:await native('lost-ack'), recovery });
    });

    await run('pending transaction is absent from a nonblocking cutoff read; later success remains intact', async () => {
      const writer = await db.pool.connect(), reader = await db.pool.connect();
      try {
        await writer.query('begin'); const pending = await stage(writer, 'open-at-end');
        const ends = await clock();
        await reader.query("begin read only; set local statement_timeout='300ms'");
        assert.equal(await original('open-at-end', reader), undefined);
        await reader.query('commit');
        assert.equal((await metadata(pending.source_xid)).native_commit_at, null);
        await writer.query('commit');
        const committed = await native('open-at-end');
        assert.equal(await less(ends, committed.native_commit_at), true);
        assert.equal(committed.quantity, 15);
        note('pending_cutoff_read', { ends, committed, drained:false });
      } finally {
        await writer.query('rollback'); writer.release();
        await reader.query('rollback'); reader.release();
      }
    });

    await run('commit tracking exposes a pre-cutoff value during unflushed COMMIT; recovery cannot turn it into completion time', async () => {
      const writer = await db.pool.connect();
      let pending, originalValue, witness, row;
      try {
        await writer.query('begin');
        await writer.query("set local synchronous_commit='on'; set local commit_delay='100000'; set local commit_siblings='0'");
        row = await stage(writer, 'flush-straddles-end');
        const baseline = (await writer.query('select pg_backend_pid() as pid,pg_current_wal_insert_lsn()::text as lsn')).rows[0];
        pending = writer.query('commit'); pending.catch(() => {});
        // Require real server evidence of an inserted but unflushed commit record.
        // A sleep or a still-unresolved Node promise is NOT sufficient.
        witness = await eventually(async () => (await q(
          'select clock_timestamp()::text as cutoff,pg_xact_status($1::xid8) as status,' +
          'pg_xact_commit_timestamp($1::xid)::text as native_commit_at,' +
          'pg_current_wal_insert_lsn()::text as insert_lsn,pg_current_wal_flush_lsn()::text as flush_lsn,' +
          'pg_current_wal_insert_lsn()>$3::pg_lsn as record_inserted,' +
          'pg_current_wal_flush_lsn()<pg_current_wal_insert_lsn() as unflushed,' +
          "(select count(*)::int from native_requests where request_key='flush-straddles-end') as visible," +
          'query from pg_stat_activity where pid=$2', [row.source_xid, baseline.pid, baseline.lsn]
        )).rows[0], value => value?.status === 'in progress' && value.native_commit_at &&
          value.record_inserted && value.unflushed && value.query === 'commit' && value.visible === 0);
        assert.equal(await less(witness.native_commit_at, witness.cutoff), true);
        await pending; pending = null;
        originalValue = await native('flush-straddles-end');
        assert.equal(originalValue.native_commit_at, witness.native_commit_at);
        assert.equal(await wal(row.source_xid), originalValue.native_commit_at);
        assert.equal(originalValue.quantity, 15);
        note('native_timestamp_disqualified', { row, baseline, witness, after:originalValue,
          injected_fault:'Local commit_delay=100000us, commit_siblings=0; no synchronous standby.',
          required_competition_result:'exclude: source COMMIT was unfinished and unflushed at cutoff',
          naive_native_time_result:'include: native timestamp is before cutoff',
          native_source_qualified:false });
      } finally { if (pending) await pending.catch(() => {}); writer.release(); }
      const recovery = await db.crashRestart();
      assert.deepEqual(await native('flush-straddles-end'), originalValue);
      await submit('flush-straddles-end');
      assert.deepEqual(await native('flush-straddles-end'), originalValue);
      assert.equal(await wal(row.source_xid), originalValue.native_commit_at);
      note('late_completion_recovery', { cutoff:witness.cutoff, restored:await native('flush-straddles-end'),
        original_wal_time:await wal(row.source_xid), recovery,
        inspected_metadata_after_recovery:'original pre-flush timestamp; no later time in these two sources' });
    });

    await run('last-committed metadata is global and cannot replace per-Gift immutable provenance', async () => {
      const earlier = await native('ordinary');
      await submit('newer');
      const newer = await native('newer');
      const latest = (await q('select xid::text,timestamp::text from pg_last_committed_xact()')).rows[0];
      assert.equal(latest.xid, newer.source_xid);
      assert.equal(latest.timestamp, newer.native_commit_at);
      assert.notEqual(latest.xid, earlier.source_xid);
      assert.deepEqual(await native('ordinary'), earlier);
      note('global_latest_not_a_source', { earlier, newer, latest });
    });
  } finally {
    mkdirSync(evidence, {recursive:true});
    writeFileSync(new URL('observations.json', evidence), JSON.stringify({
      scope:'Disposable PostgreSQL synthetic source, actual metadata/TCP faults/crash recovery; no Famo authority.',
      settings, passed_behavioral_cases:passed, source_qualified:false, observations
    }, null, 2) + '\n');
    await db.stop();
  }
});
