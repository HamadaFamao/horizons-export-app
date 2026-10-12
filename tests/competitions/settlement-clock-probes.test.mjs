// Architecture probes, not a Gift adapter. Only a new disposable loopback database.
// No Famo schema, Auth emulation, wallet, Gift function, client API or reward mutation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localPostgres } from './local-postgres.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const evidenceDir=new URL('../../docs/competitions/evidence/gift-design-2026-10-12/',import.meta.url);
const observations=[];
test('Settlement clock candidate counterexamples — isolated PostgreSQL', {timeout:90000}, async t=>{
  const db=await localPostgres(root,{trackCommitTimestamp:true}),{pool}=db;
  const observer=await pool.connect(),writer=await pool.connect();
  let pendingCommit=null,replicationWaitEnabled=false,passed=0;
  const runCase=(name,fn)=>t.test(name,async()=>{await fn();passed++;});
  const q=(s,p=[])=>observer.query(s,p);
  const note=(name,value)=>observations.push({name,...value});
  const setReplicationWait=async enabled=>{
    await q(enabled ? "alter system set synchronous_standby_names='competition_probe_missing_standby'" :
      "alter system reset synchronous_standby_names");
    await q('select pg_reload_conf()');
    // Condition-based bounded polling for configuration visibility, not a cutoff drain.
    for(let i=0;i<100;i++){
      const row=(await q("select setting from pg_settings where name='synchronous_standby_names'")).rows[0];
      if(Boolean(row.setting)===enabled)return;
      await new Promise(r=>setTimeout(r,20));
    }
    throw Error('Local replication setting did not reload');
  };
  try {
    await q("set time zone 'UTC'");await writer.query("set time zone 'UTC'");
    const version=(await q("select current_setting('server_version') as version,current_setting('track_commit_timestamp') as track")).rows[0];
    assert.equal(version.track,'on');
    await q('create table synthetic_facts(id text primary key,provisional_at timestamptz not null default clock_timestamp(),txid xid8 not null default pg_current_xact_id())');
    await runCase('transaction-start time and pre-commit clock can precede a later successful commit',async()=>{
      await writer.query('begin');
      const before=(await writer.query("insert into synthetic_facts(id) values('crossing') returning txid::text,provisional_at::text")).rows[0];
      const cutoff=(await q('select clock_timestamp()::text as cutoff')).rows[0].cutoff;
      await writer.query('select pg_sleep(0.03)');
      await writer.query('commit');
      const row=(await q('select provisional_at<$1::timestamptz as provisional_before_cutoff,'+
        'pg_xact_commit_timestamp(txid::xid)>=$1::timestamptz as committed_after_cutoff,'+
        "pg_xact_commit_timestamp(txid::xid)::text as commit_at from synthetic_facts where id='crossing'",[cutoff])).rows[0];
      assert.equal(row.provisional_before_cutoff,true);assert.equal(row.committed_after_cutoff,true);
      note('precommit_clock_crosses_cutoff',{...row,provisional_at:before.provisional_at,cutoff});
    });
    await runCase('rolled-back attempt leaves no durable fact or commit timestamp',async()=>{
      await writer.query('begin');
      const id=(await writer.query("insert into synthetic_facts(id) values('rollback') returning txid::text")).rows[0].txid;
      await writer.query('rollback');
      const row=(await q("select (select count(*)::int from synthetic_facts where id='rollback') as fact_count,"+
        'pg_xact_commit_timestamp($1::xid)::text as commit_at',[id])).rows[0];
      assert.equal(row.fact_count,0);assert.equal(row.commit_at,null);note('rollback',row);
    });
    await runCase('commit metadata can exist while COMMIT awaits SyncRep and its row is invisible',async()=>{
      await setReplicationWait(true);replicationWaitEnabled=true;
      await writer.query('begin');await writer.query("set local synchronous_commit='on'");
      // Does not run a standalone WAL-writing query on this connection before BEGIN.
      const created=(await writer.query("insert into synthetic_facts(id) values('sync-wait') returning txid::text")).rows[0];
      const pid=(await writer.query('select pg_backend_pid() as pid')).rows[0].pid;
      pendingCommit=writer.query('commit');
      pendingCommit.catch(()=>{}); // Cleanup awaits it; prevent an unhandled rejection.
      let sample;
      for(let i=0;i<100;i++){
        const row=(await q('select wait_event,state from pg_stat_activity where pid=$1',[pid])).rows[0];
        if(row.wait_event==='SyncRep'){sample=row;break;}
        await new Promise(r=>setTimeout(r,20));
      }
      assert.equal(sample?.wait_event,'SyncRep','Must observe the actual server commit wait');
      const witness=(await q('select clock_timestamp()::text as cutoff,'+
        'pg_xact_commit_timestamp($1::xid)::text as commit_at,'+
        'pg_xact_commit_timestamp($1::xid)<clock_timestamp() as metadata_before_cutoff,'+
        "(select count(*)::int from synthetic_facts where id='sync-wait') as visible_facts",[created.txid])).rows[0];
      assert.equal(witness.metadata_before_cutoff,true);assert.equal(witness.visible_facts,0);
      // Release the fault only in this disposable cluster. Never cancel an in-flight Gift.
      await setReplicationWait(false);replicationWaitEnabled=false;
      await pendingCommit;pendingCommit=null;
      const after=(await q('select pg_xact_commit_timestamp($1::xid)::text as commit_at,'+
        "(select count(*)::int from synthetic_facts where id='sync-wait') as visible_facts,"+
        'clock_timestamp()>$2::timestamptz as completion_observed_after_cutoff',[created.txid,witness.cutoff])).rows[0];
      assert.equal(after.commit_at,witness.commit_at);assert.equal(after.visible_facts,1);
      assert.equal(after.completion_observed_after_cutoff,true);
      note('commit_metadata_visibility_gap',{during_wait:{...sample,...witness},after_release:after,
        interpretation:'Counterexample to treating commit metadata plus an ordinary cutoff snapshot as a complete successful-settlement source. Synthetic synchronous-replication fault; not the current Famo deployment configuration.'});
    });
    await runCase('a delayed consumer timestamp would exclude an already committed in-period fact',async()=>{
      await writer.query("insert into synthetic_facts(id) values('delayed-consumer')");
      const cutoff=(await q('select clock_timestamp()::text as cutoff')).rows[0].cutoff;
      await q('select pg_sleep(0.02)');
      const row=(await q('select pg_xact_commit_timestamp(txid::xid)<$1::timestamptz as original_before_cutoff,'+
        'clock_timestamp()>=$1::timestamptz as consumer_after_cutoff,'+
        "pg_xact_commit_timestamp(txid::xid)::text as original_at,clock_timestamp()::text as consumer_at from synthetic_facts where id='delayed-consumer'",[cutoff])).rows[0];
      assert.equal(row.original_before_cutoff,true);assert.equal(row.consumer_after_cutoff,true);
      note('delayed_consumer',{...row,cutoff});
    });
    await runCase('re-reading committed metadata retains its value; a retry clock would not',async()=>{
      const get=async()=>(await q("select pg_xact_commit_timestamp(txid::xid)::text as commit_at,clock_timestamp()::text as read_at from synthetic_facts where id='delayed-consumer'")).rows[0];
      const first=await get();await q('select pg_sleep(0.01)');const replay=await get();
      assert.equal(first.commit_at,replay.commit_at);assert.notEqual(first.read_at,replay.read_at);
      note('metadata_re_read',{first,replay,limitation:'This tests metadata reads, not durable Gift request replay or retention after vacuum/failover.'});
    });
    await runCase('the existing success:false-only predicate does not reject status:error receipts',async()=>{
      // Exact predicate shape observed in legacy_gift_request, evaluated only as pure SQL.
      const row=(await q("select coalesce($1::jsonb is null or $1::jsonb->>'success'='false',false) as legacy_rejects,"+
        "($1::jsonb->>'status'='ok') is true as legacy_id_reports_success",
        [JSON.stringify({status:'error',error_code:'INSUFFICIENT_FUNDS'})])).rows[0];
      assert.equal(row.legacy_rejects,false);assert.equal(row.legacy_id_reports_success,false);
      note('error_receipt_is_not_a_settlement',row);
    });
    assert.equal(passed,6,'Do not write passing evidence if a behavioral probe failed');
    mkdirSync(evidenceDir,{recursive:true});
    writeFileSync(new URL('clock-probes.json',evidenceDir),JSON.stringify({
      observed_at:new Date().toISOString(),postgres:version.version,scope:'local disposable synthetic cluster only',
      current_famo_synchronous_replication_not_assumed:true,authority_implemented:false,production_mutations:0,
      behavioral_tests_passed:passed,observations},null,2)+'\n');
  } finally {
    // An assertion must not strand the synthetic COMMIT or prevent owned-cluster cleanup.
    if(replicationWaitEnabled)await setReplicationWait(false);
    if(pendingCommit)await pendingCommit;
    await writer.query('rollback');
    writer.release();observer.release();await db.stop();
  }
});
