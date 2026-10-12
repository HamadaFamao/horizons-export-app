// Real archived Gift/Security function integration, synthetic identities, owned loopback DB only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {localPostgres} from './local-postgres.mjs';
import {loopbackPgProxy} from './loopback-pg-proxy.mjs';
import {loadGiftSecurityBaseline} from './gift-security-baseline.mjs';
import {seedGiftAccounts,uid,actorTransaction,request,submit,payload,createAcceptanceCycle,economySQL} from './gift-integration.fixture.mjs';
import {installGiftAcceptance,functionSnapshotSQL} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {createLocalAcceptedCompetitionAdapter} from '../../server/competitions/local-candidate/accepted-adapter.mjs';
const evidence='docs/competitions/evidence/gift-integration-2026-10-12';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('LOCAL accepted Gift contract — preserved Gift/Security authority',{timeout:180000},async t=>{
 const db=await localPostgres(process.cwd(),{logicalDecoding:true});
 const q=(sql,args=[])=>db.pool.query(sql,args);
 const val=async(sql,args)=>(await q(sql,args)).rows[0]?.value;
 const notes=[],economicControls={};
 let passed=0,failed=0;
 const run=(name,fn)=>t.test(name,async()=>{try{await fn();passed++;notes.push({name,passed:true});}catch(e){failed++;notes.push({name,passed:false});throw e;}});
 const eventually=async(fn,p=Boolean)=>{
  let result;for(let i=0;i<800;i++){result=await fn();if(p(result))return result;await delay(5);}
  assert.fail('Missing causal witness: '+JSON.stringify(result));
 };
 const pastEnd=c=>eventually(()=>val('select clock_timestamp()>=ends_at as value from famo_competitions.cycles where id=$1',[c.id]));
 const fact=(key,client=db.pool)=>client.query("select g.id,g.accepted_at::text,g.source_xid::text,jsonb_agg(to_jsonb(u)-'group_id' order by u.source_kind,u.source_id) as units from famo_gift_acceptance.requests r join famo_gift_acceptance.groups g on g.id=r.group_id join famo_gift_acceptance.units u on u.group_id=g.id where r.actor_id=$1 and r.request_id=$2 group by g.id",[uid(1),key]).then(r=>r.rows[0]??null);
 const economy=()=>val(economySQL);
 const allState=async()=>({economy:await economy(),facts:await val("select jsonb_build_object('groups',(select count(*) from famo_gift_acceptance.groups),'units',(select count(*) from famo_gift_acceptance.units),'links',(select count(*) from famo_gift_acceptance.requests),'entries',(select count(*) from famo_competitions.accepted_gift_entries)) as value")});
 const countCycle=c=>val('select count(*)::int as value from famo_competitions.accepted_gift_entries where competition_id=$1',[c.id]);
 const release=async c=>{await c.query('rollback').catch(()=>{});c.release();};
 const pid=async c=>(await c.query('select pg_backend_pid() as pid')).rows[0].pid;
 const waiting=(blocked,blocker)=>eventually(async()=>(await q('select pg_blocking_pids($1) as blockers',[blocked])).rows[0].blockers,x=>x.includes(blocker));
 const ops=['chat','profile','post','room','bag','legacy','legacy_id'];
 const control=async op=>{
  const before=await economy(),c=await db.pool.connect();
  try{
   await actorTransaction(c);const result=await request(c,op,payload(op,{...(op==='room'?{p_quantity:3}:{})}));
   assert.equal(result.replayed,false);await c.query('reset role');
   const after=(await c.query(economySQL)).rows[0].value;
   return Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]]));
  }finally{await release(c);}
 };
 let installed,main;
 try{
  await loadGiftSecurityBaseline(db);
  await seedGiftAccounts(db);
  for(const op of ops)economicControls[op]=await control(op);
  const c=await db.pool.connect();try{
   await c.query('set role postgres');await c.query(fs.readFileSync('supabase/migrations/20261006144617_competition_foundation_local.sql','utf8'));
  }finally{await c.query('reset role');c.release();}
  installed=await installGiftAcceptance(db,{evidenceDir:evidence});
  main=await createAcceptanceCycle(db);
  await run('15 archived bodies/ACLs checked, only 8 authorized bodies changed; predecessor replay fails closed',async()=>{
   assert.equal(installed.patches.length,8);
   await assert.rejects(()=>installGiftAcceptance(db),/predecessor definition_md5/);
  });
  for(const op of ops)await run(op+' economics identical to unmodified baseline; real sources captured once',async()=>{
   assert.deepEqual(await control(op),economicControls[op]);
   const key=randomUUID(),before=await countCycle(main);
   await submit(db,op,payload(op,{...(op==='room'?{p_quantity:3}:{})}),key);
   const f=await fact(key);assert.ok(f.accepted_at);assert.equal(f.units.length,op==='room'?3:1);
   assert.equal(await countCycle(main)-before,op==='room'?3:1);
   assert.ok(f.units.every(u=>u.quantity===1&&u.gift_id===1&&u.sender_id===uid(1)&&u.recipient_id===uid(2)));
   const snapshot=await allState();assert.equal((await submit(db,op,payload(op,{...(op==='room'?{p_quantity:3}:{})}),key)).replayed,true);
   assert.deepEqual(await allState(),snapshot);assert.deepEqual(await fact(key),f);
  });
  await run('concurrent same request and conflicting reuse preserve original immutable acceptance',async()=>{
   const key=randomUUID(),before=await allState();
   const r=await Promise.all([submit(db,'chat',payload('chat'),key),submit(db,'chat',payload('chat'),key)]);
   assert.equal(r.filter(x=>x.replayed).length,1);
   const f=await fact(key),snapshot=await allState();
   assert.equal(snapshot.economy.coins,before.economy.coins-10);
   await assert.rejects(()=>submit(db,'chat',payload('chat',{p_message:'changed'}),key),/gift_request_conflict/);
   assert.deepEqual(await allState(),snapshot);assert.deepEqual(await fact(key),f);
  });
  await run('Legacy status:error produces no successful receipt, timestamp, units or wallet change',async()=>{
   await q('update wallets set coins=0 where user_id=$1',[uid(1)]);
   const before=await allState(),key=randomUUID();
   await assert.rejects(()=>submit(db,'legacy_id',payload('legacy_id'),key),/Not enough coins/);
   assert.deepEqual(await allState(),before);assert.equal(await fact(key),null);
   await q('update wallets set coins=100000 where user_id=$1',[uid(1)]);
  });
  await run('real guards reject forged sender, self, blocks, missing catalog and unknown Room',async()=>{
   for(const [op,p,error,actor] of [
    ['chat',payload('chat',{p_sender_id:uid(3)}),/not_authorized/,1],
    ['chat',payload('chat',{p_recipient_id:uid(1)}),/invalid_gift_recipient/,1],
    ['chat',payload('chat',{p_gift_id:999}),/gift_not_available/,1],
    ['room',payload('room',{p_room_id:uid(999)}),/room_access_denied/,3]
   ]){const before=await allState();await assert.rejects(()=>submit(db,op,p,randomUUID(),actor),error);assert.deepEqual(await allState(),before);}
   await q('insert into blocks(blocker,blocked) values($1,$2)',[uid(2),uid(1)]);
   const before=await allState();await assert.rejects(()=>submit(db),/gift_access_denied/);
   assert.deepEqual(await allState(),before);await q('delete from blocks');
  });
  await run('exact start is included, exact end excluded; PostgreSQL microseconds retained',async()=>{
   const edges=await val("with times as(select '2026-10-12 12:00:00.123456+00'::timestamptz s,'2026-10-12 12:00:01.123456+00'::timestamptz e) select jsonb_build_array(famo_competitions.acceptance_in_window(s,e,s-interval '1 microsecond'),famo_competitions.acceptance_in_window(s,e,s),famo_competitions.acceptance_in_window(s,e,e-interval '1 microsecond'),famo_competitions.acceptance_in_window(s,e,e),famo_competitions.acceptance_in_window(s,e,e+interval '1 microsecond')) as value from times");
   assert.deepEqual(edges,[false,true,true,false,false]);
  });
  await run('failed later Room quantity rolls back earlier units, wallet effects and pending acceptance',async()=>{
   await q('update wallets set coins=15 where user_id=$1',[uid(1)]);
   const before=await allState();
   await assert.rejects(()=>submit(db,'room',payload('room',{p_quantity:3})),/insufficient_coins/);
   assert.deepEqual(await allState(),before);
   await q('update wallets set coins=100000 where user_id=$1',[uid(1)]);
  });
  await run('client roles cannot set source facts or timestamps, grant, freeze or call protected leaves',async()=>{
   for(const role of ['anon','authenticated','service_role']){
    const c=await db.pool.connect();
    try{
     await c.query('begin;set local role '+role);
     for(const sql of [
      'select * from famo_gift_acceptance.groups',
      "select famo_gift_acceptance.capture_unit('sent_gifts',999,1,'"+uid(1)+"','"+uid(2)+"')",
      "select famo_competitions.freeze_accepted('"+main.id+"')"
     ]){
      await c.query('savepoint deny');await assert.rejects(c.query(sql),/permission denied/);await c.query('rollback to deny');
     }
     if(role!=='service_role'){
      await c.query('savepoint leaf');await assert.rejects(c.query('select public.send_gift_secure(1,$1,$2)',[uid(2),uid(1)]),/permission denied/);await c.query('rollback to leaf');
     }
    }finally{await release(c);}
   }
   const c=await db.pool.connect();try{await c.query('begin;set local role anon');await assert.rejects(request(c),/permission denied/);}finally{await release(c);}
  });
  await run('untrusted timestamp/quantity fields cannot override actual Chat or Bag unit facts',async()=>{
   const key=randomUUID();await submit(db,'chat',payload('chat',{accepted_at:'2000-01-01Z',settled_at:'2000-01-01Z',p_quantity:999,quantity:999}),key);
   const f=await fact(key);assert.equal(f.units.length,1);assert.ok(f.accepted_at.startsWith('2026-'));
  });
  await run('immutable accepted group and unit evidence; sealed transaction cannot append another Gift',async()=>{
   const key=randomUUID();await submit(db,'chat',payload('chat'),key);const f=await fact(key);
   await assert.rejects(q('update famo_gift_acceptance.groups set accepted_at=clock_timestamp() where id=$1',[f.id]),/gift_acceptance_immutable/);
   await assert.rejects(q('delete from famo_gift_acceptance.units where group_id=$1',[f.id]),/competition_history_immutable/);
   const c=await db.pool.connect();const before=await allState();
   try{
    await actorTransaction(c);await request(c);
    await c.query('set constraints all immediate');
    await assert.rejects(request(c),/gift_acceptance_phase_sealed/);
   }finally{await release(c);}
   assert.deepEqual(await allState(),before);
  });
  await run('downstream receipt failure and accepted-then-rollback leave no acceptance',async()=>{
   await q("create function public.test_acceptance_failure() returns trigger language plpgsql as $$begin raise exception 'injected_after_gift';end$$;create trigger zzz_test_gift_failure after insert on famo_private.gift_requests for each row execute function public.test_acceptance_failure()");
   const before=await allState();await assert.rejects(()=>submit(db),/injected_after_gift/);
   assert.deepEqual(await allState(),before);
   await q('drop trigger zzz_test_gift_failure on famo_private.gift_requests;drop function public.test_acceptance_failure()');
   const c=await db.pool.connect();try{await actorTransaction(c);await request(c);await c.query('set constraints all immediate');}finally{await release(c);}
   assert.deepEqual(await allState(),before);
  });
  await run('source snapshot preserves Post recipient even after original Post cascade deletion',async()=>{
   const key=randomUUID();await submit(db,'post',payload('post'),key);const f=await fact(key);
   await q('delete from posts where id=300');
   assert.deepEqual(await fact(key),f);
   assert.equal(f.units[0].recipient_id,uid(2));
  });
  await run('sender/receiver use same quantity; Top 50 differs from 10 configured winners; own rank beyond 50',async()=>{
   for(let actor=3;actor<=65;actor++)await submit(db,'chat',payload('chat'),randomUUID(),actor);
   const adapter=createLocalAcceptedCompetitionAdapter(db,{seriesId:main.series});
   const sender=JSON.parse(await adapter.readLeaderboard({competitionId:main.id,mode:'sender',viewerId:uid(65)}));
   const receiver=JSON.parse(await adapter.readLeaderboard({competitionId:main.id,mode:'receiver',viewerId:uid(2)}));
   assert.equal(sender.rows.length,50);assert.equal(sender.rows.filter(r=>r.rule_id!==null).length,10);
   assert.ok(sender.my_entry.rank>50);assert.equal(sender.my_entry.rule_id,null);
   assert.equal(receiver.rows.length,1);assert.equal(receiver.my_entry.score,await countCycle(main));
   assert.equal(receiver.winner_tiers[0].rewards[0].kind,'vip');
   assert.equal(sender.winning_positions,10);assert.equal(sender.last_winning_rank,10);
   assert.equal(sender.contract_version,'gift_acceptance_v1');assert.equal(sender.rewards_granted,false);
   assert.equal(sender.final,false);assert.ok(!('last_settled_at' in sender.rows[0]));
   await assert.rejects(adapter.readLeaderboard({competitionId:main.id,mode:'fake'}),/competition_mode_invalid/);
  });
  await run('Classic Broadcast uses real admission and stage quantity without duplicate mirror scoring; PK gate retained',async()=>{
   const gateway=async(actor,action,body)=>(await q('select public.broadcast_gateway($1,$2,$3) as value',[uid(actor),action,body])).rows[0].value;
   await q("insert into famo_private.creator_profiles(user_id) values($1) on conflict do nothing",[uid(2)]);
   await q("update famo_private.broadcast_config set classic_public_enabled=true,qa_creation_only=false,creation_enabled=true,worker_seen_at=clock_timestamp(),webhook_seen_at=clock_timestamp()");
   const created=await gateway(2,'create',{title:'Synthetic Classic',visibility:'public',requestId:randomUUID()});
   const bid=created.broadcast.id;
   // Persistent channel and media observation are fixture state, not simulated access checks.
   await q("insert into famo_private.broadcast_channels(owner_id,title,visibility) values($1,'Synthetic channel','public') on conflict(owner_id) do nothing",[uid(2)]);
   await q("update famo_private.broadcasts b set channel_id=c.id from famo_private.broadcast_channels c where b.id=$1 and c.owner_id=b.host_id",[bid]);
   // Media observation is fixture data; real LiveKit/webhook delivery is not claimed.
   await q("update famo_private.broadcasts set state='live',host_connected=true,observed_at=clock_timestamp(),started_at=clock_timestamp() where id=$1",[bid]);
   const context=(await gateway(1,'context_read',{})).context;
   await gateway(1,'enter',{broadcastId:bid,contextGeneration:context?.generation});
   await gateway(1,'join_audience',{broadcastId:bid});
   const key=randomUUID(),p={p_broadcast_id:bid,p_receiver_id:uid(2),p_gift_id:1,p_quantity:3};
   const before=await allState(),mirrors=await val('select count(*)::int as value from famo_private.broadcast_gift_events');
   await submit(db,'broadcast',p,key);const f=await fact(key),after=await allState();
   assert.equal(f.units.length,3);assert.equal(after.economy.coins,before.economy.coins-30);
   assert.equal(after.economy.gems,before.economy.gems+15);
   assert.equal(await val('select count(*)::int as value from famo_private.broadcast_gift_events')-mirrors,3);
   assert.equal(await val('select count(*)::int as value from famo_competitions.accepted_gift_entries where competition_id=$1 and group_id=$2',[main.id,f.id]),3);
   assert.equal((await submit(db,'broadcast',p,key)).replayed,true);assert.deepEqual(await allState(),after);
   await assert.rejects(()=>submit(db,'live_pk',{p_pk_id:randomUUID(),...p}),/pk_unavailable/);
   assert.deepEqual(await allState(),after);
  });
  // Network and concurrency fault cases.
  await faultCases({db,q,val,run,fact,allState,submit,request,payload,actorTransaction,createAcceptanceCycle,createLocalAcceptedCompetitionAdapter,eventually,pastEnd,waiting,pid,release,countCycle,notes});
  const finalFunctions=(await q(functionSnapshotSQL)).rows;
  for(const f of installed.after){
   const a=finalFunctions.find(a=>a.schema===f.schema&&a.name===f.name&&a.arguments===f.arguments);assert.deepEqual(a,f,f.name+' post-test authority drift');
  }
  assert.equal(await val("select count(*)::int as value from famo_competitions.grants"),0);
  assert.equal(failed,0,'All integration cases must pass before saving evidence');
  fs.writeFileSync(evidence+'/integration-results.json',JSON.stringify({scope:'LOCAL disposable PostgreSQL; synthetic users, restored archived Gift/Security functions',passed,notes,economicControls,noProductionAccess:true,noRewardExecution:true,staffAdapter:false,vipAdapter:false},null,2)+'\n');
 }finally{await db.stop();}
});

async function faultCases(ctx){
 const {db,q,val,run,fact,allState,eventually,pastEnd,waiting,pid,release,countCycle,notes}=ctx;
 await run('disconnect before COMMIT rolls back Gift/acceptance; retry creates first success',async()=>{
  const before=await allState(),key=randomUUID(),proxy=await loopbackPgProxy(db);
  try{
   await actorTransaction(proxy.client);await request(proxy.client,'chat',payload('chat'),key);
   assert.equal(await fact(key),null);proxy.cut();
   await eventually(async()=>{const s=await allState();return JSON.stringify(s)===JSON.stringify(before);});
  }finally{await proxy.stop();}
  assert.deepEqual(await allState(),before);
  await submit(db,'chat',payload('chat'),key);assert.ok((await fact(key)).accepted_at);
 });
 await run('actual lost COMMIT reply replays original accepted_at without duplicate money or score',async()=>{
  const key=randomUUID(),proxy=await loopbackPgProxy(db);let original;
  try{
   await actorTransaction(proxy.client);await request(proxy.client,'chat',payload('chat'),key);
   proxy.hold();const commit=proxy.client.query('commit').then(()=>({ok:true}),error=>({error}));
   await eventually(async()=>proxy.heldCommandTags().includes('COMMIT'));
   original=await fact(key);assert.ok(original.accepted_at);const before=await allState();
   proxy.cut();assert.ok((await commit).error);await proxy.stop();
   assert.equal((await submit(db,'chat',payload('chat'),key)).replayed,true);
   assert.deepEqual(await fact(key),original);assert.deepEqual(await allState(),before);
   notes.push({witness:'PostgreSQL COMMIT CommandComplete held by loopback proxy before socket cut',request:key,accepted_at:original.accepted_at});
  }finally{await proxy.stop().catch(()=>{});}
 });
 await run('pre-end transaction with acceptance only after ends_at is excluded, normal Gift preserved',async()=>{
  const cycle=await createAcceptanceCycle(db,{endMs:2000}),key=randomUUID(),c=await db.pool.connect();
  try{
   await actorTransaction(c);await request(c,'chat',payload('chat'),key);
   await pastEnd(cycle);await c.query('commit');
  }finally{await release(c);}
  const f=await fact(key);assert.ok(f.accepted_at);assert.equal(await countCycle(cycle),0);
  assert.equal(await val('select $1::timestamptz>=ends_at as value from famo_competitions.cycles where id=$2',[f.accepted_at,cycle.id]),true);
  const adapter=createLocalAcceptedCompetitionAdapter(db,{seriesId:cycle.series});
  assert.equal((await adapter.freeze(cycle.id)).final,true);
 });
 await run('future starts_at excludes early successful Gift without removing its acceptance',async()=>{
  const cycle=await createAcceptanceCycle(db,{startMs:60000,endMs:120000}),key=randomUUID();
  await submit(db,'chat',payload('chat'),key);assert.ok(await fact(key));assert.equal(await countCycle(cycle),0);
 });
 await run('pre-end deferred acceptance with post-end COMMIT counts; bounded freeze retry then fresh final ranks',async()=>{
  const key=randomUUID(),cycle=await createAcceptanceCycle(db,{endMs:5000});
  const gate=await db.pool.connect(),gift=await db.pool.connect(),freezer=await db.pool.connect();
  let commit,freeze;
  const lock=901122334455;
  await q("create function public.test_acceptance_tail() returns trigger language plpgsql as $$begin perform pg_advisory_xact_lock(901122334455::bigint);return null;end$$;create constraint trigger zzz_test_acceptance_tail after insert on famo_gift_acceptance.groups deferrable initially deferred for each row execute function public.test_acceptance_tail()");
  try{
   await gate.query('begin');await gate.query('select pg_advisory_xact_lock($1::bigint)',[lock]);
   await actorTransaction(gift);await request(gift,'chat',payload('chat'),key);
   const giftPid=await pid(gift),gatePid=await pid(gate),freezePid=await pid(freezer);
   commit=gift.query('commit').then(v=>({value:v}),error=>({error}));
   await waiting(giftPid,gatePid);assert.equal(await fact(key),null);
   await pastEnd(cycle);
   const adapter=createLocalAcceptedCompetitionAdapter(db,{seriesId:cycle.series,lockTimeoutMs:80});
   const started=performance.now(),retry=await adapter.freeze(cycle.id),elapsed=performance.now()-started;
   assert.deepEqual(retry,{final:false,rewards_granted:false,retry_required:true,reason:'acceptance_in_progress'});
   assert.equal(await val('select closed_at is null as value from famo_competitions.acceptance_windows where competition_id=$1',[cycle.id]),true);
   assert.equal(await val('select count(*)::int as value from famo_competitions.accepted_results where competition_id=$1',[cycle.id]),0);
   await freezer.query("begin;set local lock_timeout='5s'");
   freeze=freezer.query('select famo_competitions.freeze_accepted($1) as value',[cycle.id]).then(v=>({value:v}),error=>({error}));
   await waiting(freezePid,giftPid);
   await gate.query('commit');assert.equal((await commit).error,undefined);
   const frozen=await freeze;if(frozen.error)throw frozen.error;
   await freezer.query('commit');assert.equal(frozen.value.rows[0].value.final,true);
   const f=await fact(key);assert.ok(f.accepted_at);
   assert.equal(await val('select $1::timestamptz<ends_at and clock_timestamp()>=ends_at as value from famo_competitions.cycles where id=$2',[f.accepted_at,cycle.id]),true);
   assert.equal(await countCycle(cycle),1);
   for(const mode of ['sender','receiver']){
    const board=JSON.parse(await adapter.readLeaderboard({competitionId:cycle.id,mode}));
    assert.equal(board.final,true);assert.equal(board.state,'settlement_pending');
    assert.equal(board.rewards_granted,false);assert.equal(board.rows.length,1);assert.equal(board.rows[0].score,1);
   }
   const frozenAgain=await adapter.freeze(cycle.id);assert.equal(frozenAgain.closed_at,frozen.value.rows[0].value.closed_at);
   notes.push({witness:'Gift blocked in deferred tail after canonical acceptance; finalizer blocked by its shared gate',accepted_at:f.accepted_at,closed_at:frozenAgain.closed_at,freezeRetryMs:elapsed});
   await q('drop trigger zzz_test_acceptance_tail on famo_gift_acceptance.groups;drop function public.test_acceptance_tail()');
   const late=randomUUID();await submit(db,'chat',payload('chat'),late);assert.ok(await fact(late));assert.equal(await countCycle(cycle),1);
  }finally{
   await gate.query('rollback').catch(()=>{});
   await commit;await freeze;
   await release(gate);await release(gift);await release(freezer);
   await q('drop trigger if exists zzz_test_acceptance_tail on famo_gift_acceptance.groups;drop function if exists public.test_acceptance_tail()');
  }
 });
 await run('transactions before acceptance do not hold the finalization gate',async()=>{
  const cycle=await createAcceptanceCycle(db,{endMs:1500}),c=await db.pool.connect(),key=randomUUID();
  try{
   await actorTransaction(c);await request(c,'chat',payload('chat'),key);
   await pastEnd(cycle);
   const adapter=createLocalAcceptedCompetitionAdapter(db,{seriesId:cycle.series,lockTimeoutMs:50});
   assert.equal((await adapter.freeze(cycle.id)).final,true);
   await c.query('commit');assert.ok(await fact(key));assert.equal(await countCycle(cycle),0);
  }finally{await release(c);}
 });
 await run('repeatable-read Gift ingestion and finalization fail explicitly',async()=>{
  const c=await db.pool.connect(),before=await allState();
  try{await actorTransaction(c,1,'repeatable read');await assert.rejects(request(c),/gift_acceptance_requires_read_committed/);}
  finally{await release(c);}
  assert.deepEqual(await allState(),before);
  const cycle=await createAcceptanceCycle(db,{endMs:-10,startMs:-1000}),f=await db.pool.connect();
  try{await f.query('begin isolation level repeatable read');await assert.rejects(f.query('select famo_competitions.freeze_accepted($1)',[cycle.id]),/competition_freeze_requires_read_committed/);}
  finally{await release(f);}
 });
 await run('real local immediate crash/recovery retains accepted Gift and original retry timestamp',async()=>{
  const key=randomUUID();await submit(db,'chat',payload('chat'),key);
  const original=await fact(key),before=await allState();
  const recovery=await db.crashRestart();
  assert.deepEqual(await fact(key),original);assert.deepEqual(await allState(),before);
  assert.equal((await submit(db,'chat',payload('chat'),key)).replayed,true);
  assert.deepEqual(await fact(key),original);assert.deepEqual(await allState(),before);
  notes.push({witness:'Owned disposable PostgreSQL immediate crash and WAL redo',recovery,accepted_at:original.accepted_at});
 });
}
