// Authorized Product experiment: accepted_at is a logical decision, NOT strict settled_at.
// Synthetic tables and real local PostgreSQL/TCP faults. Never imports an application adapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { localPostgres } from './local-postgres.mjs';
import { loopbackPgProxy } from './loopback-pg-proxy.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const evidence = new URL('../../docs/competitions/evidence/acceptance-alternative-2026-10-12/', import.meta.url);
const observations = [];
const note = (name, details) => observations.push({name,...details});
const delay = ms => new Promise(resolve => setTimeout(resolve,ms));

test('EXPERIMENT: transaction-bound logical acceptance and finalization fence', {timeout:90000}, async t => {
  // logicalDecoding opt-in permits the existing harness's own-cluster immediate crash operation.
  // This experiment does not use a replication slot, WAL decoder or native commit timestamp.
  const db = await localPostgres(root,{logicalDecoding:true});
  const q = (sql,args=[]) => db.pool.query(sql,args);
  let passed = 0, settings;
  const run = (name,fn) => t.test(name,async () => { await fn(); passed++; });
  const eventually = async (read,accepts) => {
    let value;
    for(let i=0;i<400;i++) {
      value=await read(); if(accepts(value)) return value; await delay(5);
    }
    assert.fail('Required causal witness missing: '+JSON.stringify(value));
  };
  const connect = async () => {
    const c=await db.pool.connect();
    await c.query("set statement_timeout='5000ms'");
    return c;
  };
  const release = async c => { await c.query('rollback').catch(()=>{}); c.release(); };
  const cycle = async (endMs=60000,startMs=-60000) => (await q(
    "insert into acceptance_experiment.cycles(starts_at,ends_at) values(clock_timestamp()+$1*interval '1 millisecond',"+
    "clock_timestamp()+$2*interval '1 millisecond') returning id,starts_at::text,ends_at::text",[startMs,endMs]
  )).rows[0];
  const pastEnd = c => eventually(async () => (await q(
    'select clock_timestamp()>=ends_at as ended from acceptance_experiment.cycles where id=$1',[c.id]
  )).rows[0].ended,Boolean);
  const stage = (client,key,c,quantities=[10,5],sender='alice',receiver='bob',gift='weekly-gift') =>
    client.query('select acceptance_experiment.stage($1,$2,$3,$4,$5,$6)',[key,c.id,gift,sender,receiver,quantities]);
  const accept = async (client,key) => (await client.query(
    'select * from acceptance_experiment.accept($1)',[key])).rows[0];
  const original = async (key,client=db.pool) => (await client.query(
    'select r.id::text,r.source_xid::text,r.cycle_id,r.gift_id,r.sender_id,r.receiver_id,'+
    "a.accepted_at::text,a.eligible,a.reason,jsonb_agg(jsonb_build_object('id',u.id,'quantity',u.quantity) order by u.ordinal) as units "+
    'from acceptance_experiment.requests r join acceptance_experiment.acceptances a using(request_key) '+
    'join acceptance_experiment.units u using(request_key) where request_key=$1 '+
    'group by r.request_key,a.request_key',[key]
  )).rows[0] ?? null;
  const submit = async (key,c,quantities=[10,5],sender='alice',receiver='bob',gift='weekly-gift') => {
    const client=await connect();
    try {
      await client.query('begin');
      await stage(client,key,c,quantities,sender,receiver,gift);
      await accept(client,key);
      assert.equal((await client.query('commit')).command,'COMMIT');
      return await original(key,client);
    } finally { await release(client); }
  };
  const freezeOn = async (client,c) => (await client.query(
    'select * from acceptance_experiment.freeze($1)',[c.id])).rows[0];
  const freeze = async c => {
    const client=await connect();
    try {
      await client.query('begin');
      const result=await freezeOn(client,c);
      assert.equal((await client.query('commit')).command,'COMMIT');
      return result;
    } finally { await release(client); }
  };
  const state = async c => (await q(
    'select closed,frozen_at::text,results from acceptance_experiment.cycles where id=$1',[c.id])).rows[0];
  const rebuild = async c => (await q('select acceptance_experiment.rebuild($1) as result',[c.id])).rows[0].result;
  const pid = async client => (await client.query('select pg_backend_pid() as pid')).rows[0].pid;
  const waiting = async (blocked,blocker) => eventually(async () => (await q(
    'select pid,wait_event_type,wait_event,pg_blocking_pids(pid) as blockers from pg_stat_activity where pid=$1',[blocked]
  )).rows[0],r=>r?.wait_event_type==='Lock' && r.blockers.includes(blocker));
  const expected = quantity => [
    {board:'receiver',user_id:'bob',quantity,rank:1},
    {board:'sender',user_id:'alice',quantity,rank:1}
  ];
  let durable;

  try {
    settings=(await q("select current_setting('server_version') as version,current_setting('fsync') as fsync,"+
      "current_setting('synchronous_commit') as synchronous_commit,current_setting('track_commit_timestamp') as track_commit_timestamp,"+
      "current_setting('synchronous_standby_names') as synchronous_standby_names")).rows[0];
    assert.equal(settings.fsync,'on'); assert.equal(settings.synchronous_commit,'on');
    assert.equal(settings.track_commit_timestamp,'off'); assert.equal(settings.synchronous_standby_names,'');
    await q(readFileSync(new URL('./acceptance-alternative.fixture.sql',import.meta.url),'utf8'));

    await run('one atomic acceptance and original units rebuild both boards; source shape and timestamp are immutable',async () => {
      const c=await cycle(), client=await connect();
      let sample;
      try {
        await client.query('begin'); await stage(client,'atomic',c);
        sample=await accept(client,'atomic');
        assert.equal(await original('atomic'),null,'Uncommitted acceptance is not a successful visible fact');
        const units=(await original('atomic',client)).units;
        await client.query('savepoint reject_append');
        await assert.rejects(client.query(
          "insert into acceptance_experiment.units(request_key,ordinal,quantity) values('atomic',3,7)"
        ),/SOURCE_ALREADY_ACCEPTED/);
        await client.query('rollback to reject_append');
        await client.query('commit');
        const saved=await original('atomic');
        assert.equal(saved.accepted_at,sample.accepted_at); assert.deepEqual(saved.units,units);
        assert.deepEqual(await rebuild(c),expected(15));
        await assert.rejects(q("update acceptance_experiment.acceptances set accepted_at=clock_timestamp() where request_key='atomic'"),/IMMUTABLE_EXPERIMENT_FACT/);
        await assert.rejects(q("delete from acceptance_experiment.requests where request_key='atomic'"),/IMMUTABLE_EXPERIMENT_FACT/);
        note('atomic_shared_source',{saved,boards:await rebuild(c)});
      } finally { await release(client); }
    });

    await run('rollback and deferred COMMIT failure remove source units and provisional acceptance together',async () => {
      const c=await cycle(), client=await connect();
      try {
        await client.query('begin'); await stage(client,'rollback',c); await accept(client,'rollback');
        await client.query('rollback');
        assert.equal(await original('rollback'),null);
        // A second synthetic request deliberately misses its required acceptance.
        // The deferred failure happens at COMMIT after the first request's time was sampled.
        await client.query('begin'); await stage(client,'deferred-failure',c); await accept(client,'deferred-failure');
        await stage(client,'missing-acceptance',c);
        await assert.rejects(client.query('commit'),/MISSING_ATOMIC_ACCEPTANCE/);
        const totals=(await q("select (select count(*)::int from acceptance_experiment.requests where cycle_id=$1) as requests,"+
          "(select count(*)::int from acceptance_experiment.units where request_key in ('rollback','deferred-failure','missing-acceptance')) as units,"+
          "(select count(*)::int from acceptance_experiment.acceptances where request_key in ('rollback','deferred-failure','missing-acceptance')) as acceptances",[c.id])).rows[0];
        assert.deepEqual(totals,{requests:0,units:0,acceptances:0});
        note('rollback_and_deferred_failure',totals);
      } finally { await release(client); }
    });

    await run('pre-COMMIT connection loss discards provisional time; retry after end preserves Gift but earns no score',async () => {
      const c=await cycle(700),proxy=await loopbackPgProxy(db);
      try {
        const backend=await pid(proxy.client);
        await proxy.client.query('begin'); await stage(proxy.client,'precommit-loss-alt',c);
        const provisional=await accept(proxy.client,'precommit-loss-alt');
        assert.equal(provisional.eligible,true);
        proxy.cut();
        await eventually(async ()=>(await q('select count(*)::int as n from pg_stat_activity where pid=$1',[backend])).rows[0].n,n=>n===0);
        assert.equal(await original('precommit-loss-alt'),null);
        await pastEnd(c);
        const saved=await submit('precommit-loss-alt',c);
        assert.equal(saved.eligible,false); assert.equal(saved.reason,'at_or_after_end');
        assert.notEqual(saved.accepted_at,provisional.accepted_at);
        assert.equal(saved.units.reduce((sum,u)=>sum+u.quantity,0),15);
        assert.deepEqual((await freeze(c)).results,[]);
        note('precommit_connection_loss',{cycle:c,provisional,saved});
      } finally { await proxy.stop(); }
    });

    await run('actual lost COMMIT reply plus concurrent retries retains original time and units; context conflicts fail',async () => {
      const c=await cycle(700),proxy=await loopbackPgProxy(db);
      let pending;
      try {
        await proxy.client.query('begin'); await stage(proxy.client,'lost-ack-alt',c); await accept(proxy.client,'lost-ack-alt');
        proxy.hold();
        pending=proxy.client.query('commit').then(r=>({command:r.command}),error=>({error:error.message}));
        await eventually(async ()=>proxy.heldCommandTags(),tags=>tags.includes('COMMIT'));
        const first=await original('lost-ack-alt');
        assert.ok(first?.eligible);
        proxy.cut(); const caller=await pending; assert.ok(caller.error);
        await pastEnd(c);
        const final=await freeze(c);
        const replay=await Promise.all(Array.from({length:4},()=>submit('lost-ack-alt',c)));
        assert.ok(replay.every(row=>JSON.stringify(row)===JSON.stringify(first)));
        for(const args of [
          [[99],'alice','bob','weekly-gift'], [[10,5],'mallory','bob','weekly-gift'],
          [[10,5],'alice','eve','weekly-gift'], [[10,5],'alice','bob','other-gift']
        ]) await assert.rejects(submit('lost-ack-alt',c,...args),/REQUEST_CONTEXT_CONFLICT/);
        const other=await cycle();
        await assert.rejects(submit('lost-ack-alt',other),/REQUEST_CONTEXT_CONFLICT/);
        assert.deepEqual(await original('lost-ack-alt'),first);
        assert.deepEqual(await freeze(c),final); assert.deepEqual(final.results,expected(15));
        durable={c,first,final};
        note('lost_ack_and_replay',{cycle:c,first,caller,concurrent_replays:4,conflicting_contexts:5,final});
      } finally { proxy.cut(); if(pending) await pending; await proxy.stop(); }
    });

    await run('immediate local database crash recovers the same accepted fact and frozen rankings',async () => {
      const recovery=await db.crashRestart();
      assert.deepEqual(await original('lost-ack-alt'),durable.first);
      assert.deepEqual(await submit('lost-ack-alt',durable.c),durable.first);
      assert.deepEqual(await freeze(durable.c),durable.final);
      assert.deepEqual(await rebuild(durable.c),durable.final.results);
      note('crash_recovery',{recovery,restored:await original('lost-ack-alt'),final:await freeze(durable.c)});
    });

    await run('pre-end logical acceptance with post-end COMMIT counts; finalizer waits and then uses fresh committed data',async () => {
      const c=await cycle(700),writer=await connect(),finalizer=await connect();
      let pending;
      try {
        const writerPid=await pid(writer),finalizerPid=await pid(finalizer);
        await writer.query('begin'); await stage(writer,'crosses-end-alt',c);
        const accepted=await accept(writer,'crosses-end-alt'); assert.equal(accepted.eligible,true);
        await pastEnd(c);
        const staged=await original('crosses-end-alt',writer);
        const witness=(await q('select clock_timestamp()::text as after_end,pg_xact_status($1::xid8) as source_status,'+
          'clock_timestamp()>=$2::timestamptz as cutoff_passed',[staged.source_xid,c.ends_at])).rows[0];
        assert.equal(witness.source_status,'in progress'); assert.equal(witness.cutoff_passed,true);
        assert.equal(await original('crosses-end-alt'),null,'Source is still invisible to observers');
        await finalizer.query('begin');
        // Force a pre-wait read; READ COMMITTED must not retain its empty result.
        assert.equal(await original('crosses-end-alt',finalizer),null);
        const started=performance.now();
        pending=freezeOn(finalizer,c); pending.catch(()=>{});
        const lock=await waiting(finalizerPid,writerPid);
        assert.equal((await state(c)).closed,false);
        await writer.query('commit');
        const result=await pending; pending=null; await finalizer.query('commit');
        assert.deepEqual(result.results,expected(15)); assert.deepEqual(await rebuild(c),result.results);
        const saved=await original('crosses-end-alt');
        assert.equal(saved.accepted_at,accepted.accepted_at);
        note('changed_cutoff_and_wait',{cycle:c,saved,witness,lock,finalizer_elapsed_ms:performance.now()-started,final:result,
          accepted_contract_result:'exclude: successful COMMIT is after end',
          experimental_contract_result:'include: logical acceptance is before end and eventually commits'});
      } finally { await writer.query('rollback'); if(pending) await pending.catch(()=>{}); await release(writer); await release(finalizer); }
    });

    await run('finalizer waiting for an accepted transaction excludes it if that transaction rolls back',async () => {
      const c=await cycle(600),writer=await connect(),finalizer=await connect();
      let pending;
      try {
        const writerPid=await pid(writer),finalizerPid=await pid(finalizer);
        await writer.query('begin'); await stage(writer,'end-rollback-alt',c); await accept(writer,'end-rollback-alt');
        await pastEnd(c); await finalizer.query('begin');
        pending=freezeOn(finalizer,c); pending.catch(()=>{});
        const lock=await waiting(finalizerPid,writerPid);
        await writer.query('rollback');
        const result=await pending; pending=null; await finalizer.query('commit');
        assert.deepEqual(result.results,[]); assert.equal(await original('end-rollback-alt'),null);
        note('end_wait_then_rollback',{lock,final:result});
      } finally { await writer.query('rollback'); if(pending) await pending.catch(()=>{}); await release(writer); await release(finalizer); }
    });

    await run('source work outside the acceptance gate does not block freeze; its later successful Gift remains unscored',async () => {
      const c=await cycle(500),writer=await connect(),finalizer=await connect();
      try {
        await writer.query('begin'); await stage(writer,'outside-gate-alt',c);
        await pastEnd(c);
        await finalizer.query("set statement_timeout='1000ms'; begin");
        const started=performance.now(),final=await freezeOn(finalizer,c);
        await finalizer.query('commit'); const elapsed=performance.now()-started;
        assert.deepEqual(final.results,[]);
        const accepted=await accept(writer,'outside-gate-alt'); assert.equal(accepted.reason,'closed');
        await writer.query('commit');
        const saved=await original('outside-gate-alt');
        assert.equal(saved.units.reduce((sum,u)=>sum+u.quantity,0),15);
        assert.deepEqual(await freeze(c),final); assert.deepEqual(await rebuild(c),[]);
        note('outside_gate_not_drained',{cycle:c,freeze_elapsed_ms:elapsed,source_committed_after_freeze:saved});
      } finally { await release(writer); await release(finalizer); }
    });

    await run('queued acceptance samples AFTER the freeze lock; it never inherits request-start time',async () => {
      const c=await cycle(600),gate=await connect(),writer=await connect();
      let pending;
      try {
        const gatePid=await pid(gate),writerPid=await pid(writer);
        await gate.query('begin'); await gate.query('select pg_advisory_xact_lock(741206,$1)',[c.id]);
        await writer.query('begin'); await stage(writer,'queued-alt',c);
        const started=(await writer.query('select transaction_timestamp()::text as at')).rows[0].at;
        pending=accept(writer,'queued-alt'); pending.catch(()=>{});
        const lock=await waiting(writerPid,gatePid);
        await pastEnd(c);
        const final=await freezeOn(gate,c); await gate.query('commit');
        const accepted=await pending; pending=null; await writer.query('commit');
        assert.equal(accepted.reason,'closed'); assert.equal(accepted.eligible,false);
        const timing=(await q('select $1::timestamptz<$2::timestamptz as started_before_end,'+
          '$3::timestamptz>=$2::timestamptz as sampled_after_end',[started,c.ends_at,accepted.accepted_at])).rows[0];
        assert.deepEqual(timing,{started_before_end:true,sampled_after_end:true});
        assert.deepEqual(final.results,[]);
        note('queued_acceptance',{cycle:c,transaction_started_at:started,accepted,lock,timing});
      } finally { await gate.query('rollback'); if(pending) await pending.catch(()=>{}); await release(gate); await release(writer); }
    });

    await run('concurrent first-attempt retry waits for the original outcome and reuses its pre-end acceptance',async () => {
      const c=await cycle(600),writer=await connect(),retry=await connect();
      let pending;
      try {
        const writerPid=await pid(writer),retryPid=await pid(retry);
        await writer.query('begin'); await stage(writer,'concurrent-alt',c);
        const first=await accept(writer,'concurrent-alt');
        await retry.query('begin');
        pending=stage(retry,'concurrent-alt',c); pending.catch(()=>{});
        const lock=await waiting(retryPid,writerPid);
        await pastEnd(c); await writer.query('commit'); await pending; pending=null;
        const replay=await accept(retry,'concurrent-alt'); await retry.query('commit');
        assert.deepEqual(replay,first); assert.deepEqual((await freeze(c)).results,expected(15));
        note('concurrent_original_retry',{first,replay,lock});
      } finally { await writer.query('rollback'); if(pending) await pending.catch(()=>{}); await release(writer); await release(retry); }
    });

    await run('finalizer lock timeout leaves no partial results; retry freezes once and concurrent finalizers agree',async () => {
      const c=await cycle(500),writer=await connect(),finalizer=await connect();
      try {
        await writer.query('begin'); await stage(writer,'freeze-timeout-alt',c); await accept(writer,'freeze-timeout-alt');
        await pastEnd(c);
        await finalizer.query("begin; set local lock_timeout='80ms'");
        await assert.rejects(freezeOn(finalizer,c),/lock timeout/);
        await finalizer.query('rollback');
        assert.deepEqual(await state(c),{closed:false,frozen_at:null,results:null});
        await writer.query('commit');
        const results=await Promise.all(Array.from({length:3},()=>freeze(c)));
        assert.ok(results.every(r=>JSON.stringify(r)===JSON.stringify(results[0])));
        assert.deepEqual(results[0].results,expected(15));
        await assert.rejects(q('update acceptance_experiment.cycles set closed=false,frozen_at=null,results=null where id=$1',[c.id]),/IMMUTABLE_CYCLE_CONTEXT/);
        note('freeze_timeout_and_concurrent_retry',{rolled_back_on_timeout:true,concurrent_finalizers:3,final:results[0]});
      } finally { await release(writer); await release(finalizer); }
    });

    await run('finalizer socket loss before COMMIT rolls back the frozen snapshot and a retry recovers it',async () => {
      const c=await cycle(500);
      await submit('freeze-socket-alt',c); await pastEnd(c);
      const proxy=await loopbackPgProxy(db);
      try {
        const backend=await pid(proxy.client);
        await proxy.client.query('begin');
        const provisional=await freezeOn(proxy.client,c);
        assert.deepEqual(provisional.results,expected(15));
        assert.equal((await state(c)).closed,false);
        proxy.cut();
        await eventually(async ()=>(await q('select count(*)::int as n from pg_stat_activity where pid=$1',[backend])).rows[0].n,n=>n===0);
        assert.deepEqual(await state(c),{closed:false,frozen_at:null,results:null});
        const final=await freeze(c);
        assert.deepEqual(final.results,provisional.results);
        note('freeze_socket_loss',{provisional_discarded:true,final});
      } finally { await proxy.stop(); }
    });

    await run('early freeze and retained-snapshot isolation fail explicitly; future-cycle Gifts are preserved without score',async () => {
      const c=await cycle(20000,10000),client=await connect();
      try {
        const saved=await submit('before-start-alt',c);
        assert.equal(saved.reason,'before_start'); assert.equal(saved.eligible,false);
        await assert.rejects(freeze(c),/COMPETITION_NOT_ENDED/);
        await client.query('begin isolation level repeatable read');
        await assert.rejects(freezeOn(client,c),/READ_COMMITTED_REQUIRED/);
        await client.query('rollback');
        await client.query('begin isolation level repeatable read');
        await assert.rejects(stage(client,'unsupported-isolation',c),/READ_COMMITTED_REQUIRED/);
        await client.query('rollback');
        assert.deepEqual(await state(c),{closed:false,frozen_at:null,results:null});
        note('early_and_isolation_guards',{saved,closed:false,retained_snapshot_rejected:true});
      } finally { await release(client); }
    });

    await run('shared acceptance allows independent Gifts through; queued finalization propagates a measured delay to later Gifts',async () => {
      const baselineCycle=await cycle(),durations=[];
      for(let i=0;i<12;i++) {
        const start=performance.now(); await submit('baseline-'+i,baselineCycle);
        durations.push(performance.now()-start);
      }
      const c=await cycle(700),writer=await connect(),finalizer=await connect(),late=await connect();
      let freezing,accepting;
      try {
        const writerPid=await pid(writer),finalizerPid=await pid(finalizer),latePid=await pid(late);
        await writer.query('begin'); await stage(writer,'contention-holder',c); await accept(writer,'contention-holder');
        // This completes while the original acceptance transaction is STILL open.
        const parallelStart=performance.now();
        await submit('independent-shared',c);
        const sharedElapsed=performance.now()-parallelStart;
        assert.equal(await original('contention-holder'),null);
        assert.ok((await original('independent-shared')).eligible);
        await pastEnd(c); await finalizer.query('begin');
        const freezeStart=performance.now(); freezing=freezeOn(finalizer,c); freezing.catch(()=>{});
        const freezeLock=await waiting(finalizerPid,writerPid);
        // Source work proceeds, but shared acceptance queues behind the exclusive finalizer.
        await late.query('begin'); await stage(late,'contention-late',c);
        const acceptStart=performance.now(); accepting=accept(late,'contention-late'); accepting.catch(()=>{});
        const acceptLock=await waiting(latePid,finalizerPid);
        const imposedStart=performance.now(); await delay(250); const imposedMs=performance.now()-imposedStart;
        assert.equal((await state(c)).closed,false);
        await writer.query('commit');
        const final=await freezing; freezing=null; await finalizer.query('commit');
        const freezeElapsed=performance.now()-freezeStart;
        const lateReceipt=await accepting; accepting=null; await late.query('commit');
        const acceptElapsed=performance.now()-acceptStart;
        assert.equal(lateReceipt.reason,'closed');
        assert.deepEqual(final.results,expected(30));
        assert.ok(freezeElapsed>=imposedMs); assert.ok(acceptElapsed>=imposedMs);
        const sorted=[...durations].sort((a,b)=>a-b);
        note('latency_observation',{
          baseline_sequential_sample_count:durations.length,baseline_transaction_ms:durations,
          baseline_median_ms:(sorted[5]+sorted[6])/2,baseline_max_ms:sorted.at(-1),
          independent_shared_acceptance_ms:sharedElapsed,
          deliberate_holder_delay_ms:imposedMs,
          finalization_wait_and_work_ms:freezeElapsed,queued_gift_acceptance_wait_and_work_ms:acceptElapsed,
          freezeLock,acceptLock,lateReceipt,final,
          limits:'Small synthetic loopback sample, not a throughput benchmark. Delay is injected; no upper wait bound proven.'
        });
      } finally {
        await writer.query('rollback');
        if(freezing) await freezing.catch(()=>{});
        await finalizer.query('rollback');
        if(accepting) await accepting.catch(()=>{});
        await release(writer); await release(finalizer); await release(late);
      }
    });
  } finally {
    mkdirSync(evidence,{recursive:true});
    writeFileSync(new URL('observations.json',evidence),JSON.stringify({
      scope:'Separate local Product experiment using synthetic source rows and actual PostgreSQL transactions, locks, TCP loss and crash recovery.',
      current_settled_at_contract_changed:false,alternative_product_contract_adopted:false,
      protected_gift_security_modified:false,production_accessed:false,settings,
      passed_behavioral_cases:passed,observations
    },null,2)+'\n');
    await db.stop();
  }
});
