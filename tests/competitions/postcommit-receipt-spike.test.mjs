// REJECTED-CANDIDATE EXPERIMENT, not a Gift/Security implementation.
// Only the disposable loopback cluster supplied by localPostgres is used.
// No Famo SQL, Auth emulation, wallet, client route or competition migration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localPostgres } from './local-postgres.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const evidence = new URL('../../docs/competitions/evidence/postcommit-spike-2026-10-12/', import.meta.url);
const observations = [];

test('Post-COMMIT receipt candidate: behavior and disqualifying failure windows', { timeout: 90000 }, async t => {
  const db = await localPostgres(root);
  const { pool } = db;
  let passed = 0;
  const note = (name, data) => observations.push({ name, ...data });
  const runCase = (name, fn) => t.test(name, async () => { await fn(); passed++; });
  const q = (sql, params = []) => pool.query(sql, params);
  const clock = async () => (await q('select clock_timestamp()::text as at')).rows[0].at;
  const context = { gift: 'synthetic-weekly', actor: 'synthetic-sender' };
  const read = async id => (await q(
    'select group_id, accepted_at::text from spike_receipts where group_id=$1', [id]
  )).rows[0] ?? null;
  const score = async (id, starts, ends) => (await q(
    'select side.mode, coalesce(sum(u.quantity),0)::text as score ' +
    'from spike_receipts r join spike_units u on u.group_id=r.group_id ' +
    "cross join lateral (values ('sender',u.sender),('receiver',u.receiver)) side(mode,person) " +
    'where r.group_id=$1 and r.accepted_at >= $2::timestamptz and r.accepted_at < $3::timestamptz ' +
    'group by side.mode order by side.mode', [id, starts, ends]
  )).rows;
  const groupExists = async id => (await q(
    'select count(*)::int as n from spike_groups where id=$1', [id]
  )).rows[0].n;
  const source = async (client, id, quantities = [1]) => {
    await client.query('insert into spike_groups(id,context) values($1,$2::jsonb)', [id, JSON.stringify(context)]);
    for (let i = 0; i < quantities.length; i++) {
      await client.query('insert into spike_units(id,group_id,sender,receiver,quantity) values($1,$2,$3,$4,$5)',
        [id + ':' + i, id, 'synthetic-sender', 'synthetic-receiver', quantities[i]]);
    }
  };
  const commitSource = async (id, quantities) => {
    const client = await pool.connect();
    try {
      await client.query('begin'); await source(client, id, quantities); await client.query('commit');
    } catch (error) { await client.query('rollback'); throw error; }
    finally { client.release(); }
  };
  // A deliberately test-only second transaction. Its timestamp is NOT canonical.
  // Caller owns BEGIN/COMMIT so tests can expose the uncommitted receipt window.
  // There is no timestamp input and no fake trusted flag or auth role.
  const stageReceipt = async (client, id, expectedContext = context) => {
    const group = (await client.query(
      'select context=$2::jsonb as matches from spike_groups where id=$1 for update',
      [id, JSON.stringify(expectedContext)]
    )).rows[0];
    if (!group) throw Error('SOURCE_NOT_COMMITTED');
    if (!group.matches) throw Error('CONTEXT_CONFLICT');
    const existing = (await client.query(
      'select group_id,accepted_at::text from spike_receipts where group_id=$1', [id]
    )).rows[0];
    if (existing) return existing;
    return (await client.query(
      'insert into spike_receipts(group_id,accepted_at) values($1,clock_timestamp()) returning group_id,accepted_at::text',
      [id]
    )).rows[0];
  };
  const record = async (id, expectedContext) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const result = await stageReceipt(client, id, expectedContext);
      await client.query('commit');
      return result;
    } catch (error) { await client.query('rollback'); throw error; }
    finally { client.release(); }
  };

  try {
    await q(
      'create table spike_groups(id text primary key,context jsonb not null);' +
      'create table spike_units(id text primary key,group_id text not null references spike_groups(id),' +
      'sender text not null,receiver text not null,quantity integer not null check(quantity>0));' +
      'create table spike_receipts(group_id text primary key references spike_groups(id),accepted_at timestamptz not null)'
    );
    const version = (await q(
      "select current_setting('server_version') as version,current_setting('track_commit_timestamp') as tracking"
    )).rows[0];
    assert.equal(version.tracking, 'off', 'This candidate must not depend on commit tracking');
    const starts = await clock();

    await runCase('SQL predicate includes exact start and end minus 1us; excludes exact end and adjacent duplication', async () => {
      // These are pure predicate fixtures, not server-created settlement facts.
      const rows = (await q(
        "with bounds as (select '2030-01-07 00:00:00+00'::timestamptz s,'2030-01-14 00:00:00+00'::timestamptz e)," +
        "samples as (select s-interval '1 microsecond' as sample_at from bounds union all select s from bounds " +
        "union all select e-interval '1 microsecond' from bounds union all select e from bounds " +
        "union all select e+interval '1 microsecond' from bounds) " +
        "select sample_at::text, sample_at>=s and sample_at<e as current, sample_at>=e and sample_at<e+interval '7 days' as next " +
        'from samples cross join bounds order by samples.sample_at'
      )).rows;
      assert.deepEqual(rows.map(r => r.current), [false, true, true, false, false]);
      assert.deepEqual(rows.map(r => r.next), [false, false, false, true, true]);
      assert.ok(rows.every(r => !(r.current && r.next)));
      note('half_open_predicate_only', { rows, authority_proof: false });
    });

    await runCase('committed receipt shares one timestamp across quantities and both modes; late replay is unchanged', async () => {
      await commitSource('normal', [10, 5]);
      const original = await record('normal');
      const ends = await clock();
      const replay = await record('normal');
      assert.deepEqual(replay, original);
      assert.deepEqual(await score('normal', starts, ends),
        [{ mode: 'receiver', score: '15' }, { mode: 'sender', score: '15' }]);
      const row = (await q(
        'select count(*)::int as units,count(distinct accepted_at)::int as clocks ' +
        'from spike_units u join spike_receipts r on r.group_id=u.group_id where r.group_id=$1', ['normal']
      )).rows[0];
      assert.deepEqual(row, { units: 2, clocks: 1 });
      note('normal_and_replay', { original, ends, replay, shared_clock: row });
    });

    await runCase('uncommitted source is not accepted; crossing-deadline success is preserved and excluded', async () => {
      const writer = await pool.connect();
      try {
        await writer.query('begin'); await source(writer, 'late', [10, 5]);
        await assert.rejects(record('late'), /SOURCE_NOT_COMMITTED/);
        const ends = await clock();
        // Finalizing while the source is pending does not wait for the writer.
        assert.deepEqual(await score('late', starts, ends), []);
        assert.equal(await read('late'), null);
        await writer.query('commit');
        const receipt = await record('late');
        assert.equal((await q('select $1::timestamptz >= $2::timestamptz as late',
          [receipt.accepted_at, ends])).rows[0].late, true);
        assert.equal(await groupExists('late'), 1);
        assert.deepEqual(await score('late', starts, ends), []);
        note('crossing_source_transaction', { ends, receipt, retained_source_groups: 1, score: 0 });
      } finally { await writer.query('rollback'); writer.release(); }
    });

    await runCase('atomic source rollback leaves no receipt or partial units; successful later attempt gets later time', async () => {
      const writer = await pool.connect();
      try {
        await writer.query('begin'); await source(writer, 'failed-batch', [10, 5]);
        await assert.rejects(writer.query(
          "insert into spike_units values('failed-batch:bad','failed-batch','s','r',0)"
        ), error => error.code === '23514');
        await writer.query('rollback');
        const ends = await clock();
        assert.equal(await groupExists('failed-batch'), 0);
        await assert.rejects(record('failed-batch'), /SOURCE_NOT_COMMITTED/);
        assert.equal(await read('failed-batch'), null);
        await commitSource('failed-batch', [10, 5]); const receipt = await record('failed-batch');
        assert.deepEqual(await score('failed-batch', starts, ends), []);
        note('rolled_back_source_then_retry', { ends, receipt, original_failed_attempt_had_receipt: false });
      } finally { await writer.query('rollback'); writer.release(); }
    });

    await runCase('concurrent receipt retries serialize on source identity and conflicting context fails closed', async () => {
      await commitSource('race');
      const results = await Promise.all([record('race'), record('race'), record('race')]);
      assert.deepEqual(results[0], results[1]); assert.deepEqual(results[1], results[2]);
      await assert.rejects(record('race', { ...context, gift: 'different' }), /CONTEXT_CONFLICT/);
      assert.deepEqual(await read('race'), results[0]);
      const n = (await q("select count(*)::int as n from spike_receipts where group_id='race'")).rows[0].n;
      assert.equal(n, 1);
      note('receipt_retry_conflict', { receipt: results[0], receipt_count: n, conflicting_reuse_rejected: true });
    });

    await runCase('source success before cutoff plus delayed receipt after cutoff changes membership', async () => {
      await commitSource('delayed-recorder');
      assert.equal(await groupExists('delayed-recorder'), 1); // COMMIT has returned, visible to independent connection.
      const ends = await clock();
      const receipt = await record('delayed-recorder');
      assert.deepEqual(await score('delayed-recorder', starts, ends), []);
      note('disqualifier_delayed_recorder', { ends, receipt, source_success_observed_before_end: true,
        receipt_qualifies: false,
        finding: 'A separate recorder clock cannot stand for the already successful source COMMIT. Making the recorder the Gift success boundary would be a new authority contract.' });
    });

    await runCase('no-drain cutoff read misses a pending receipt that later backdates itself into the closed interval', async () => {
      await commitSource('late-receipt-commit');
      const recorder = await pool.connect();
      try {
        await recorder.query('begin'); const provisional = await stageReceipt(recorder, 'late-receipt-commit');
        const ends = await clock();
        assert.equal(await read('late-receipt-commit'), null);
        const snapshot = await score('late-receipt-commit', starts, ends);
        assert.deepEqual(snapshot, []);
        const pid = (await recorder.query('select pg_backend_pid() as pid')).rows[0].pid;
        const state = (await q('select state from pg_stat_activity where pid=$1', [pid])).rows[0].state;
        assert.equal(state, 'idle in transaction', 'The cutoff read completed while receipt transaction stayed pending');
        await recorder.query('commit');
        const after = await clock();
        const rebuilt = await score('late-receipt-commit', starts, ends);
        assert.deepEqual(rebuilt, [{ mode: 'receiver', score: '1' }, { mode: 'sender', score: '1' }]);
        assert.equal((await q(
          'select $1::timestamptz < $2::timestamptz and $3::timestamptz >= $2::timestamptz as crossed',
          [provisional.accepted_at, ends, after]
        )).rows[0].crossed, true);
        note('disqualifier_pending_receipt', { provisional, ends, commit_observed_after: after,
          cutoff_snapshot: snapshot, rebuilt, recorder_state_during_cutoff: state,
          finding: 'If receipt COMMIT is acceptance, its timestamp is again pre-commit. If source COMMIT is acceptance, the cutoff source is incomplete.' });
      } finally { await recorder.query('rollback'); recorder.release(); }
    });

    await runCase('a finalizer lock behind a pending receipt waits; a receipt-as-acceptance boundary would drain pending acceptance', async () => {
      await commitSource('locking-fix');
      const recorder = await pool.connect(), finalizer = await pool.connect();
      try {
        await recorder.query('begin'); await stageReceipt(recorder, 'locking-fix');
        await finalizer.query('begin'); await finalizer.query("set local lock_timeout='100ms'");
        await assert.rejects(finalizer.query("select id from spike_groups where id='locking-fix' for update"),
          error => error.code === '55P03');
        note('disqualifier_finalizer_lock', { pending_receipt: true, finalizer_error: '55P03',
          finding: 'If receipt COMMIT defines acceptance, waiting drains pending acceptance. If the receipt is only transport of an already-accepted fact, catch-up can be legitimate, but does not repair its missing original timestamp. SKIP LOCKED alone proves no completeness.' });
      } finally {
        await finalizer.query('rollback'); await recorder.query('rollback');
        finalizer.release(); recorder.release();
      }
    });

    await runCase('backend loss before receipt COMMIT loses sampled time while source success remains durable', async () => {
      await commitSource('receipt-crash');
      const recorder = await pool.connect();
      let released = false;
      recorder.on('error', () => {}); // Expected termination of this synthetic connection only.
      try {
        await recorder.query('begin');
        const sample = await stageReceipt(recorder, 'receipt-crash');
        const pid = (await recorder.query('select pg_backend_pid() as pid')).rows[0].pid;
        const ends = await clock();
        const disconnected = new Promise(resolve => recorder.once('error', resolve));
        const terminated = (await q('select pg_terminate_backend($1) as terminated', [pid])).rows[0].terminated;
        assert.equal(terminated, true); await disconnected;
        recorder.release(true); released = true;
        assert.equal(await groupExists('receipt-crash'), 1);
        assert.equal(await read('receipt-crash'), null);
        const retried = await record('receipt-crash');
        assert.notEqual(retried.accepted_at, sample.accepted_at);
        const ordering = (await q(
          'select $1::timestamptz < $2::timestamptz as original_before_end,' +
          '$3::timestamptz >= $2::timestamptz as regenerated_after_end',
          [sample.accepted_at, ends, retried.accepted_at]
        )).rows[0];
        assert.deepEqual(ordering, { original_before_end: true, regenerated_after_end: true });
        assert.deepEqual(await score('receipt-crash', starts, ends), []);
        note('disqualifier_backend_loss', { sample, ends, retried, ordering,
          source_retained: true, scope: 'Actual synthetic backend termination; not a database/OS crash or failover.',
          finding: 'There was no durable original acceptance timestamp to recover. Re-running the recorder samples a later clock.' });
      } finally { if (!released) recorder.release(true); }
    });

    await runCase('loss of connection after receipt COMMIT retains the receipt on a fresh connection', async () => {
      await commitSource('after-receipt');
      const recorder = await pool.connect();
      await recorder.query('begin'); const receipt = await stageReceipt(recorder, 'after-receipt');
      await recorder.query('commit');
      recorder.release(true); // Response loss is represented by discarding the result/connection.
      const replay = await record('after-receipt');
      assert.deepEqual(replay, receipt);
      note('post_receipt_response_loss', { receipt, replay,
        limitation: 'Passes only after the second transaction committed; does not close the earlier gap.' });
    });

    assert.equal(passed, 10, 'Never write success evidence after a failed behavioral assertion');
    mkdirSync(evidence, { recursive: true });
    writeFileSync(new URL('observations.json', evidence), JSON.stringify({
      observed_at: new Date().toISOString(), postgres: version.version,
      scope: 'Isolated disposable PostgreSQL with synthetic sources; no Gift/Security changes',
      behavioral_probe_tests_passed: passed, candidate_satisfies_contract: false,
      candidate_disposition: 'REJECTED_AS_CANONICAL_SETTLEMENT_AUTHORITY',
      accepted_contract_changed: false, production_mutations: 0, observations
    }, null, 2) + '\n');
  } finally { await db.stop(); }
});
