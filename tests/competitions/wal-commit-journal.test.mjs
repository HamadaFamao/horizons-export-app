// Local WAL transport experiment, not an approved Gift timestamp authority.
// Uses PostgreSQL's example test_decoding plugin, never a Production connector.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localPostgres } from './local-postgres.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const evidence = new URL('../../docs/competitions/evidence/wal-spike-2026-10-12/', import.meta.url);
const prefix = 'competition_local_spike';
const slot = 'competition_local_spike';
const observations = [];

// This parser accepts complete non-streamed transactions from the actual test plugin.
// Its prefix is a filter, NOT authentication or proof of trusted Gift provenance.
function decode(rows) {
  const facts = [];
  let tx = null;
  for (const row of rows) {
    const begin = /^BEGIN (\d+)$/.exec(row.data);
    const commit = /^COMMIT (\d+) \(at (.+)\)$/.exec(row.data);
    if (begin) {
      assert.equal(tx, null); tx = { xid: begin[1], manifests: [] };
    } else if (commit) {
      assert.equal(tx?.xid, commit[1]);
      for (const manifest of tx.manifests) for (const unit of manifest.units)
        facts.push({ id: unit.id, unit, wal_commit_at: commit[2], commit_lsn: row.lsn, xid: tx.xid });
      tx = null;
    } else if (row.data.startsWith('message: transactional: 1 prefix: ' + prefix + ',')) {
      assert.ok(tx, 'Do not accept an uncommitted/unframed source message');
      tx.manifests.push(JSON.parse(row.data.slice(row.data.indexOf(' content:') + 9)));
    }
  }
  assert.equal(tx, null, 'Do not project a partial transaction');
  return { facts, cursor: rows.at(-1)?.lsn ?? null };
}

test('Transactional WAL manifest alternative — local recovery, replay and cutoff', { timeout: 150000 }, async t => {
  const db = await localPostgres(root, { logicalDecoding: true });
  const q = (sql, params = []) => db.pool.query(sql, params);
  const clock = async () => (await q('select clock_timestamp()::text as at')).rows[0].at;
  const journal = async () => decode((await q(
    "select lsn::text,xid::text,data from pg_logical_slot_peek_changes($1,null,null," +
    "'include-timestamp','1','include-xids','1','skip-empty-xacts','1','stream-changes','0')", [slot]
  )).rows);
  const captured = async id => (await journal()).facts.filter(x => x.unit.group_id === id);
  const projected = async id => (await q(
    'select id,wal_commit_at::text,commit_lsn::text,unit from wal_projection where unit->>\'group_id\'=$1 order by id', [id]
  )).rows;
  const sourceCount = async id => (await q('select count(*)::int as n from wal_sources where id=$1', [id])).rows[0].n;
  let passed = 0;
  const note = (name, data) => observations.push({ name, ...data });
  const runCase = (name, fn) => t.test(name, async () => { await fn(); passed++; });
  const source = async (client, id, quantities = [1]) => {
    const units = quantities.map((quantity, i) => ({
      id: 'synthetic:' + id + ':' + i, group_id: id, gift_id: 'weekly',
      sender: 'synthetic-sender', receiver: 'synthetic-receiver', quantity
    }));
    const manifest = JSON.stringify({ units });
    const created = await client.query(
      'insert into wal_sources(id,manifest) values($1,$2::jsonb) on conflict do nothing returning id', [id, manifest]
    );
    if (!created.rowCount) {
      const same = (await client.query('select manifest=$2::jsonb as same from wal_sources where id=$1',
        [id, manifest])).rows[0]?.same;
      assert.equal(same, true, 'SOURCE_KEY_CONTEXT_CONFLICT');
      return false;
    }
    await client.query('select pg_logical_emit_message(true,$1,$2)', [prefix, manifest]);
    return true;
  };
  const submit = async (id, quantities) => {
    const client = await db.pool.connect();
    try {
      await client.query('begin'); const created = await source(client, id, quantities);
      await client.query('commit'); return created;
    } catch (e) { await client.query('rollback'); throw e; }
    finally { client.release(); }
  };
  // One projection transaction, no local/consumer clock. No accepted settled_at naming.
  // The sink and source share a disposable cluster only for this transport experiment.
  const stageProjection = async (client, batch) => {
    for (const fact of batch.facts) {
      await client.query(
        'insert into wal_projection(id,unit,wal_commit_at,commit_lsn) values($1,$2::jsonb,$3::timestamptz,$4::pg_lsn) ' +
        'on conflict do nothing', [fact.id, JSON.stringify(fact.unit), fact.wal_commit_at, fact.commit_lsn]
      );
      const same = (await client.query(
        'select unit=$2::jsonb and wal_commit_at=$3::timestamptz and commit_lsn=$4::pg_lsn as same ' +
        'from wal_projection where id=$1', [fact.id, JSON.stringify(fact.unit), fact.wal_commit_at, fact.commit_lsn]
      )).rows[0].same;
      assert.equal(same, true, 'PROJECTION_KEY_CONTEXT_CONFLICT');
    }
    if (batch.cursor) await client.query(
      'insert into wal_cursor(singleton,lsn) values(true,$1::pg_lsn) ' +
      'on conflict(singleton) do update set lsn=greatest(wal_cursor.lsn,excluded.lsn)', [batch.cursor]
    );
  };
  const apply = async batch => {
    const client = await db.pool.connect();
    try { await client.query('begin'); await stageProjection(client, batch); await client.query('commit'); }
    catch (e) { await client.query('rollback'); throw e; }
    finally { client.release(); }
  };
  const acknowledge = async () => {
    const cursor = (await q('select lsn::text from wal_cursor where singleton')).rows[0]?.lsn;
    assert.ok(cursor); return (await q('select end_lsn::text from pg_replication_slot_advance($1,$2::pg_lsn)',
      [slot, cursor])).rows[0].end_lsn;
  };
  const terminate = async client => {
    const pid = (await client.query('select pg_backend_pid() as pid')).rows[0].pid;
    client.on('error', () => {});
    const ended = new Promise(resolve => client.once('error', resolve));
    assert.equal((await q('select pg_terminate_backend($1) as stopped', [pid])).rows[0].stopped, true);
    await ended; client.release(true);
  };
  const setReplicationWait = async enabled => {
    await q(enabled ? "alter system set synchronous_standby_names='competition_missing_standby'" :
      'alter system reset synchronous_standby_names');
    await q('select pg_reload_conf()');
    for (let i = 0; i < 100; i++) {
      const setting = (await q("select setting from pg_settings where name='synchronous_standby_names'")).rows[0].setting;
      if (Boolean(setting) === enabled) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error('Disposable cluster configuration did not reload');
  };

  try {
    await q('create table wal_sources(id text primary key,manifest jsonb not null);' +
      'create table wal_projection(id text primary key,unit jsonb not null,wal_commit_at timestamptz not null,commit_lsn pg_lsn not null);' +
      'create table wal_cursor(singleton boolean primary key check(singleton),lsn pg_lsn not null)');
    await q("select * from pg_create_logical_replication_slot($1,'test_decoding')", [slot]);
    await q('checkpoint');
    const version = (await q("select current_setting('server_version') as postgres," +
      "current_setting('track_commit_timestamp') as tracking,current_setting('wal_level') as wal_level")).rows[0];
    assert.equal(version.tracking, 'off'); assert.equal(version.wal_level, 'logical');
    const starts = await clock();

    await runCase('one original WAL timestamp survives delayed consumption and gives Sender/Receiver quantity 15', async () => {
      await submit('normal', [10, 5]); const ends = await clock();
      const facts = await captured('normal');
      assert.equal(facts.length, 2); assert.equal(facts[0].wal_commit_at, facts[1].wal_commit_at);
      await apply(await journal());
      const scores = (await q(
        "select side.mode,sum((unit->>'quantity')::int)::int as score from wal_projection " +
        "cross join lateral (values ('sender'),('receiver')) side(mode) " +
        "where unit->>'group_id'='normal' and wal_commit_at >= $1::timestamptz and wal_commit_at < $2::timestamptz " +
        'group by side.mode order by side.mode', [starts, ends]
      )).rows;
      assert.deepEqual(scores, [{ mode: 'receiver', score: 15 }, { mode: 'sender', score: 15 }]);
      note('delayed_consumption', { facts, ends, scores, consumed_at: await clock() });
    });

    await runCase('actual decoded timestamp obeys exact start, end minus 1us and exact end predicate', async () => {
      const at = (await captured('normal'))[0].wal_commit_at;
      const boundaries = (await q(
        'select $1::timestamptz >= $1::timestamptz as at_start,' +
        "$1::timestamptz < $1::timestamptz + interval '1 microsecond' as just_before_end," +
        '$1::timestamptz < $1::timestamptz as at_end', [at]
      )).rows[0];
      assert.deepEqual(boundaries, { at_start: true, just_before_end: true, at_end: false });
      note('exact_predicate_on_wal_value', { at, boundaries, timestamp_authority_proven: false });
    });

    await runCase('backend interruption before source COMMIT publishes no source manifest', async () => {
      const writer = await db.pool.connect(); let released = false;
      try {
        await writer.query('begin'); await source(writer, 'aborted', [10, 5]);
        await terminate(writer); released = true;
        assert.equal(await sourceCount('aborted'), 0);
        assert.deepEqual(await captured('aborted'), []);
        await apply(await journal()); assert.deepEqual(await projected('aborted'), []);
        note('interrupted_source', { source_count: 0, published_units: 0 });
      } finally { if (!released) writer.release(true); }
    });

    await runCase('lost response and concurrent retry do not create a second source or new timestamp', async () => {
      const writer = await db.pool.connect();
      await writer.query('begin'); await source(writer, 'request-retry');
      await writer.query('commit'); writer.release(true); // Deliberately discard successful response.
      const original = await captured('request-retry'); const ends = await clock();
      assert.deepEqual(await Promise.all([submit('request-retry'), submit('request-retry')]), [false, false]);
      await assert.rejects(submit('request-retry', [2]), /SOURCE_KEY_CONTEXT_CONFLICT/);
      assert.deepEqual(await captured('request-retry'), original);
      assert.equal(await sourceCount('request-retry'), 1);
      note('request_replay', { original, ends, duplicate_source_count: 0, conflicting_reuse_rejected: true });
    });

    await runCase('consumer dies before projection COMMIT; retained WAL reconstructs original time', async () => {
      await submit('consumer-crash'); const batch = await journal();
      const original = batch.facts.find(x => x.unit.group_id === 'consumer-crash');
      const consumer = await db.pool.connect(); let released = false;
      try {
        await consumer.query('begin'); await stageProjection(consumer, batch);
        await terminate(consumer); released = true;
        assert.deepEqual(await projected('consumer-crash'), []);
        const retried = await journal();
        assert.deepEqual(retried.facts.find(x => x.unit.group_id === 'consumer-crash'), original);
        await apply(retried);
        assert.equal((await projected('consumer-crash'))[0].wal_commit_at, original.wal_commit_at);
        note('consumer_rollback_replay', { original, restored: await projected('consumer-crash') });
      } finally { if (!released) consumer.release(true); }
    });

    await runCase('database immediate-stop recovery before projection preserves original WAL event', async () => {
      await submit('database-crash');
      const original = await captured('database-crash');
      const before = (await q('select pg_postmaster_start_time()::text as at')).rows[0].at;
      const recovery = await db.crashRestart();
      const after = (await q('select pg_postmaster_start_time()::text as at')).rows[0].at;
      assert.notEqual(after, before);
      assert.deepEqual(await captured('database-crash'), original);
      assert.equal(await sourceCount('database-crash'), 1);
      assert.deepEqual(await projected('database-crash'), []);
      await apply(await journal());
      assert.equal((await projected('database-crash'))[0].wal_commit_at, original[0].wal_commit_at);
      note('database_crash_before_projection', { before, after, original, recovery });
    });

    await runCase('projection COMMIT followed by database crash before slot acknowledgement replays without duplication', async () => {
      await submit('ack-gap'); const batch = await journal(); await apply(batch);
      const original = await projected('ack-gap');
      const slotBefore = (await q('select confirmed_flush_lsn::text from pg_replication_slots where slot_name=$1', [slot])).rows[0];
      const recovery = await db.crashRestart();
      assert.deepEqual(await projected('ack-gap'), original);
      const replay = await journal();
      assert.equal(replay.facts.filter(x => x.unit.group_id === 'ack-gap').length, 1);
      await apply(replay); assert.deepEqual(await projected('ack-gap'), original);
      const acknowledged = await acknowledge();
      assert.deepEqual(await captured('ack-gap'), []);
      note('projection_commit_ack_gap', { original, slot_before: slotBefore, acknowledged, recovery });
    });

    await runCase('pending source does not block WAL marker; its later COMMIT is outside cutoff', async () => {
      const writer = await db.pool.connect();
      try {
        await writer.query('begin'); await source(writer, 'pending-source', [10, 5]);
        await submit('fast-source');
        const ends = await clock();
        const marker = (await q("select pg_logical_emit_message(false,'competition_test_cutoff',$1) as lsn", [ends])).rows[0].lsn;
        // Only a transport progress marker; it is NOT a proof of timestamp completeness.
        const before = await journal();
        assert.equal(before.facts.filter(x => x.unit.group_id === 'pending-source').length, 0);
        assert.equal(before.facts.filter(x => x.unit.group_id === 'fast-source').length, 1);
        await writer.query('commit');
        const facts = await captured('pending-source');
        assert.equal(facts.length, 2);
        for (const f of facts) {
          const row = (await q('select $1::timestamptz >= $2::timestamptz as late,$3::pg_lsn > $4::pg_lsn as after_marker',
            [f.wal_commit_at, ends, f.commit_lsn, marker])).rows[0];
          assert.deepEqual(row, { late: true, after_marker: true });
        }
        assert.equal(await sourceCount('pending-source'), 1);
        note('pending_cutoff', { ends, marker, facts, source_retained: true, pending_transaction_drained: false });
      } finally { await writer.query('rollback'); writer.release(); }
    });

    await runCase('conflicting replay fails atomically without overwriting time or advancing persisted cursor', async () => {
      const existing = (await projected('normal'))[0];
      const cursor = (await q('select lsn::text from wal_cursor')).rows[0].lsn;
      const conflict = { id: existing.id, unit: { ...existing.unit, quantity: 999 },
        wal_commit_at: existing.wal_commit_at, commit_lsn: existing.commit_lsn };
      const extra = { ...conflict, id: 'synthetic:must-rollback', unit: { ...conflict.unit, id: 'synthetic:must-rollback' } };
      await assert.rejects(apply({ facts: [extra, conflict], cursor }), /PROJECTION_KEY_CONTEXT_CONFLICT/);
      assert.deepEqual((await projected('normal'))[0], existing);
      assert.equal((await q("select count(*)::int as n from wal_projection where id='synthetic:must-rollback'")).rows[0].n, 0);
      assert.equal((await q('select lsn::text from wal_cursor')).rows[0].lsn, cursor);
      note('projection_conflict', { original: existing, conflicting_event_rejected: true, partial_write_rolled_back: true });
    });

    await runCase('local flush delay crosses cutoff without a synchronous standby; WAL time is already earlier', async () => {
      const writer = await db.pool.connect();
      let pending = null;
      try {
        await writer.query('begin');
        await writer.query("set local synchronous_commit='on'");
        await writer.query("set local commit_delay='100000'");
        await writer.query("set local commit_siblings='0'");
        await source(writer, 'flush-delay-cutoff');
        const baseline = (await writer.query(
          'select pg_current_xact_id()::text as xid,pg_backend_pid() as pid,pg_current_wal_insert_lsn()::text as insert_lsn'
        )).rows[0];
        pending = writer.query('commit'); pending.catch(() => {});
        let witness;
        for (let i = 0; i < 100; i++) {
          const row = (await q(
            'select clock_timestamp()::text as ends,pg_xact_status($1::xid8) as status,' +
            'pg_current_wal_insert_lsn() > $3::pg_lsn as commit_record_inserted,' +
            'pg_current_wal_flush_lsn() < pg_current_wal_insert_lsn() as unflushed_wal,' +
            "current_setting('synchronous_standby_names') as standby," +
            "(select count(*)::int from wal_sources where id='flush-delay-cutoff') as visible," +
            'state,query from pg_stat_activity where pid=$2', [baseline.xid, baseline.pid, baseline.insert_lsn]
          )).rows[0];
          if (row?.status === 'in progress' && row.query === 'commit' && row.commit_record_inserted && row.unflushed_wal) {
            witness = row; break;
          }
          if (row?.status === 'committed') break;
        }
        assert.ok(witness, 'Must observe the actual in-progress COMMIT with unflushed WAL, not assume a timed sleep');
        assert.equal(witness.standby, ''); assert.equal(witness.visible, 0);
        await pending; pending = null;
        const facts = await captured('flush-delay-cutoff');
        assert.equal(facts.length, 1);
        const comparison = (await q(
          'select $1::timestamptz < $2::timestamptz as wal_before_end,' +
          "pg_xact_status($3::xid8)='committed' as committed_afterward",
          [facts[0].wal_commit_at, witness.ends, baseline.xid]
        )).rows[0];
        assert.deepEqual(comparison, { wal_before_end: true, committed_afterward: true });
        assert.equal(await sourceCount('flush-delay-cutoff'), 1);
        note('flush_delay_timestamp_disqualifier', { baseline, witness, facts, comparison,
          injected_fault: 'Local commit_delay=100000 microseconds and commit_siblings=0. No storage failure or Production reproduction claimed.',
          finding: 'Raw WAL commit time predates even completion of the local synchronous commit; a standby is not necessary for this timing gap.' });
      } finally {
        if (pending) await pending;
        await writer.query('rollback'); writer.release();
      }
    });

    await runCase('WAL commit time still precedes a configured synchronous acceptance wait across cutoff', async () => {
      const writer = await db.pool.connect();
      let pending = null, enabled = false;
      try {
        await setReplicationWait(true); enabled = true;
        await writer.query('begin'); await writer.query("set local synchronous_commit='on'");
        await source(writer, 'syncrep-cutoff');
        const pid = (await writer.query('select pg_backend_pid() as pid')).rows[0].pid;
        pending = writer.query('commit'); pending.catch(() => {});
        let state;
        for (let i = 0; i < 100; i++) {
          state = (await q('select wait_event,state from pg_stat_activity where pid=$1', [pid])).rows[0];
          if (state?.wait_event === 'SyncRep') break;
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        assert.equal(state?.wait_event, 'SyncRep');
        const ends = await clock(); const during = await captured('syncrep-cutoff');
        const visible = await sourceCount('syncrep-cutoff');
        assert.equal(visible, 0);
        // Release only this synthetic fault. Famo's actual replication configuration is not assumed.
        await setReplicationWait(false); enabled = false; await pending; pending = null;
        const completionObserved = await clock(); const after = await captured('syncrep-cutoff');
        assert.equal(after.length, 1);
        const gap = (await q(
          'select $1::timestamptz < $2::timestamptz as wal_before_end,' +
          '$3::timestamptz >= $2::timestamptz as completion_after_end',
          [after[0].wal_commit_at, ends, completionObserved]
        )).rows[0];
        assert.deepEqual(gap, { wal_before_end: true, completion_after_end: true });
        if (during.length) assert.deepEqual(during, after);
        note('timestamp_authority_disqualifier', { state, ends, during, visible_source_rows: visible,
          after, completion_observed: completionObserved, gap,
          current_famo_syncrep_fault_not_claimed: true,
          finding: 'WAL fixes durable reconstruction but does not turn the recorded commit timestamp into post-wait successful acceptance time.' });
      } finally {
        if (enabled) await setReplicationWait(false);
        if (pending) await pending;
        await writer.query('rollback'); writer.release();
      }
    });

    assert.equal(passed, 11);
    mkdirSync(evidence, { recursive: true });
    writeFileSync(new URL('observations.json', evidence), JSON.stringify({
      observed_at: new Date().toISOString(), ...version, scope: 'Local disposable synthetic PostgreSQL only',
      behavior_probes_passed: passed, durable_transport_cases_passed: true,
      canonical_settled_at_contract_closed: false,
      disposition: 'WAL_TRANSPORT_RECOVERY_PROVEN_LOCALLY; RAW_WAL_TIME_REJECTED_AS_COMPLETE_ACCEPTANCE_AUTHORITY',
      production_mutations: 0, gift_security_changes: 0, observations
    }, null, 2) + '\n');
  } finally { await db.stop(); }
});
