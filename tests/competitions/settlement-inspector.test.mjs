import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSettlementInspector } from '../../server/competitions/settlement-inspector.mjs';
import { localPostgres } from './local-postgres.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const evidence = new URL('../../docs/competitions/evidence/settlement-inspector-2026-10-12/', import.meta.url);
const S='10000000-0000-0000-0000-000000000001', OTHER='10000000-0000-0000-0000-000000000002';
const C='20000000-0000-0000-0000-000000000001', D='20000000-0000-0000-0000-000000000002';
const A='30000000-0000-0000-0000-000000000001', B='30000000-0000-0000-0000-000000000002';
const G='9223372036854775806';
const clone = value => structuredClone(value);
const matches = code => error => error.code === code || error.message.includes(code);

test('Settlement inspector: read-only Competition decisions with explicitly synthetic source facts', {timeout:90000}, async t => {
  const db = await localPostgres(root), q=(sql,params=[])=>db.pool.query(sql,params);
  const facts = new Map(), statements=[], observations=[];
  let passed=0, sourceCalls=0, connectCalls=0, afterCycleRead=null, afterConnect=null;
  const source = {async readSettlement(id) { sourceCalls++; return facts.get(id) ?? null; }};
  const recordedPool = {async connect() {
    connectCalls++;
    const client=await db.pool.connect();
    if(afterConnect) {const hook=afterConnect;afterConnect=null;await hook();}
    return {
      async query(sql,params) {
        statements.push(sql);
        const result=await client.query(sql,params);
        if (sql.startsWith('select c.state,exists') && afterCycleRead) {
          const hook=afterCycleRead;afterCycleRead=null;await hook();
        }
        return result;
      },
      release(error) {client.release(error);}
    };
  }};
  const inspector=createSettlementInspector({pool:recordedPool,seriesId:S,source});
  const inspect=(id,competition_id=C)=>inspector.inspect({competition_id,settlement_id:id});
  const put=(id,at='2030-01-06T00:00:00.000001Z',quantities=[10,5])=>{
    const fact={settlement_id:id,settled_at:at,units:quantities.map((quantity,i)=>({
      unit_id:id+':'+i,gift_id:G,sender_id:A,recipient_id:B,quantity
    }))};
    facts.set(id,fact);return fact;
  };
  const run=(name,fn)=>t.test(name,async()=>{await fn();passed++;});
  // Explicit owner fixtures only. This is NOT a Staff/publish adapter or production authorization.
  const fixtureState=async state=>{
    const client=await db.pool.connect();
    try {
      await client.query('begin; alter table famo_competitions.cycles disable trigger competition_cycle_guard');
      await client.query('update famo_competitions.cycles set state=$2 where id=$1',[C,state]);
      await client.query('alter table famo_competitions.cycles enable trigger competition_cycle_guard; commit');
    } catch(error) {await client.query('rollback');throw error;}
    finally {client.release();}
  };
  const addEntry=async(fact,index=0)=>{
    const u=fact.units[index];
    await q('insert into famo_competitions.gift_entries(competition_id,settlement_id,gift_id,sender_id,recipient_id,quantity,settled_at) '+
      'values($1,$2,$3::bigint,$4,$5,$6,$7::timestamptz)',[C,u.unit_id,u.gift_id,u.sender_id,u.recipient_id,u.quantity,fact.settled_at]);
  };
  const counts=async()=> (await q("select jsonb_build_object('entries',(select count(*) from famo_competitions.gift_entries),"+
    "'results',(select count(*) from famo_competitions.results),'grants',(select count(*) from famo_competitions.grants)) as value")).rows[0].value;
  try {
    await q("create role anon; create role authenticated; create role service_role bypassrls;"+
      "create table public.gift_catalog(id bigint primary key,is_active boolean not null,name_en text,name_ar text,icon_url text);");
    await q("insert into public.gift_catalog values($1::bigint,true,'Synthetic','Synthetic',null),(2,true,'Other','Other',null)",[G]);
    await q(readFileSync(new URL('../../supabase/migrations/20261006144617_competition_foundation_local.sql',import.meta.url),'utf8'));
    await q("insert into famo_competitions.series(id,code,title,timezone,week_day,start_local) "+
      "values($1,'synthetic_inspector','Synthetic','UTC',0,'00:00'),($2,'other_inspector','Other','UTC',0,'00:00')",[S,OTHER]);
    await q("insert into famo_competitions.cycles(id,series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot) "+
      "values($1,$2,'2030-01-06','Synthetic','UTC','2030-01-06Z','2030-01-13Z',$3::bigint,'{}'),"+
      "($4,$5,'2030-01-06','Other','UTC','2030-01-06Z','2030-01-13Z',$3::bigint,'{}')",[C,S,G,D,OTHER]);

    await run('default source is unavailable before DB access; no fake timestamp or fallback',async()=>{
      const unavailable=createSettlementInspector({pool:recordedPool,seriesId:S});
      const before=connectCalls;
      await assert.rejects(unavailable.inspect({competition_id:C,settlement_id:'missing-provider'}),matches('competition_settlement_authority_unavailable'));
      assert.equal(connectCalls,before);
      const missing=await inspect('pending-fact');
      assert.equal(missing.status,'source_unavailable');assert.equal('settled_at' in missing,false);
      assert.equal(connectCalls,before);
      observations.push({case:'unavailable',before_db_access:true});
    });

    await run('request accepts identities only; caller timestamps and trust flags are rejected before source access',async()=>{
      const before=sourceCalls;
      for(const extra of [{settled_at:'2030-01-07T00:00:00Z'},{trusted:true},{units:[]},{created_at:'2030-01-07'}])
        await assert.rejects(inspector.inspect({competition_id:C,settlement_id:'x',...extra}),matches('competition_settlement_request_invalid'));
      assert.equal(sourceCalls,before);
      observations.push({case:'request_shape',extra_fields_rejected:4,authority_proven:false});
    });

    await run('draft publication remains blocked and source failure cannot be mislabeled as a cutoff exclusion',async()=>{
      put('draft');
      assert.equal((await inspect('draft')).units[0].decision,'scoring_closed');
      await assert.rejects(q("update famo_competitions.cycles set state='scheduled' where id=$1",[C]),matches('competition_authority_not_integrated'));
      const failing=createSettlementInspector({pool:recordedPool,seriesId:S,source:{async readSettlement(){throw Error('SOURCE_OFFLINE');}}});
      const before=connectCalls;
      await assert.rejects(failing.inspect({competition_id:C,settlement_id:'offline'}),/SOURCE_OFFLINE/);
      assert.equal(connectCalls,before);
      assert.equal((await counts()).entries,0);
    });

    await fixtureState('active');
    await run('half-open boundaries retain microseconds, offsets and a bigint Gift ID beyond JS safe integer',async()=>{
      const samples=[
        ['before','2030-01-05T23:59:59.999999Z','excluded_window'],
        ['start','2030-01-06T00:00:00Z','eligible'],
        ['last','2030-01-12T23:59:59.999999Z','eligible'],
        ['end','2030-01-13T00:00:00Z','excluded_window'],
        ['after','2030-01-13T00:00:00.000001Z','excluded_window'],
        ['offset','2030-01-13T01:59:59.999999+02:00','eligible']
      ];
      const results=[];
      for(const [id,at,decision] of samples) {
        put(id,at,[1]);const result=await inspect(id);
        assert.equal(result.units[0].decision,decision);assert.equal(result.units[0].gift_id,G);
        results.push({id,settled_at:result.settled_at,decision});
      }
      assert.match(results.find(r=>r.id==='last').settled_at,/\.999999\+00:00$/);
      assert.equal(results.find(r=>r.id==='offset').settled_at,results.find(r=>r.id==='last').settled_at);
      observations.push({case:'boundary_precision',results});
    });

    await run('complete 10+5 quantity shares one source timestamp and never writes points',async()=>{
      const fact=put('quantity'),before=await counts(),sourceBefore=clone(fact);
      const r=await inspect('quantity');
      assert.equal(r.status,'review_only');assert.equal(r.eligible_quantity,'15');
      assert.equal(r.units.every(u=>u.sender_id===A&&u.recipient_id===B),true);
      assert.deepEqual(r.blocking_issues,[]);assert.deepEqual(await counts(),before);
      assert.deepEqual(fact,sourceBefore);
      observations.push({case:'quantity_preview',eligible_quantity:r.eligible_quantity,entries_written:0,settled_at:r.settled_at});
    });

    await run('simulated delayed delivery in settlement_pending preserves the original in-period timestamp',async()=>{
      await fixtureState('settlement_pending');put('delayed-delivery','2030-01-12T23:59:59.999999Z',[3]);
      assert.equal((await inspect('delayed-delivery')).units[0].decision,'eligible');
      await fixtureState('active');
      observations.push({case:'delayed_delivery',source_time_preserved:true,actual_delivery_clock_not_used:true});
    });

    await run('successful out-of-window or nonfeatured Gift is excluded without mutating its source',async()=>{
      const late=put('late','2030-01-13T00:00:00.000001Z'),other=put('different-gift');
      other.units[0].gift_id='2';const before=clone([late,other]);
      assert.equal((await inspect('late')).units.every(u=>u.decision==='excluded_window'),true);
      const review=await inspect('different-gift');
      assert.equal(review.units.find(u=>u.unit_id==='different-gift:0').decision,'excluded_gift');
      assert.deepEqual([late,other],before);
    });

    await run('replay is duplicate; conflicting quantity, timestamp, sender, receiver or Gift fails the plan even outside cutoff',async()=>{
      const original=put('replay','2030-01-07T00:00:00.000001Z',[10]);await addEntry(original);
      assert.equal((await inspect('replay')).units[0].decision,'duplicate');
      const variants=[
        f=>{f.units[0].quantity=11;}, f=>{f.settled_at='2030-01-13T00:00:00Z';},
        f=>{f.units[0].sender_id='30000000-0000-0000-0000-000000000003';},
        f=>{f.units[0].recipient_id='30000000-0000-0000-0000-000000000004';},
        f=>{f.units[0].gift_id='2';}
      ];
      for(const mutate of variants) {
        const next=clone(original);mutate(next);facts.set('replay',next);
        const review=await inspect('replay');
        assert.equal(review.units[0].decision,'conflict');assert.deepEqual(review.blocking_issues,['conflict']);
      }
      facts.set('replay',original);
      assert.equal((await inspect('replay')).eligible_quantity,'0');
      const stored=(await q('select quantity,settled_at::text from famo_competitions.gift_entries where settlement_id=$1',[original.units[0].unit_id])).rows[0];
      assert.equal(stored.quantity,10);assert.match(stored.settled_at,/\.000001/);
      observations.push({case:'idempotent_comparison',variants_rejected:variants.length,stored_quantity:stored.quantity});
    });

    await run('malformed, lossy or empty provider facts fail closed without inventing time',async()=>{
      const original=put('malformed');
      const variants=[
        f=>{f.settled_at=new Date('2030-01-07T00:00:00Z');},
        f=>{f.settled_at='2030-01-07T00:00:00.0000001Z';},
        f=>{delete f.settled_at;f.created_at='2030-01-07T00:00:00Z';},
        f=>{f.units=[];},f=>{f.units[0].quantity=0;},f=>{f.units[0].quantity=1.5;},
        f=>{f.units[0].gift_id=Number(G);},f=>{f.units[0].gift_id='9223372036854775808';},
        f=>{f.units[0].recipient_id=A;},f=>{f.trusted=true;}
      ];
      const before=connectCalls;
      for(const mutate of variants) {
        const f=clone(original);mutate(f);facts.set('malformed',f);
        await assert.rejects(inspect('malformed'),matches('competition_settlement_fact_invalid'));
      }
      assert.equal(connectCalls,before);
      const duplicate=clone(original);duplicate.units[1].unit_id=duplicate.units[0].unit_id;facts.set('malformed',duplicate);
      await assert.rejects(inspect('malformed'),matches('competition_settlement_unit_identity_invalid'));
      facts.set('malformed',{...original,settlement_id:'another-request'});
      await assert.rejects(inspect('malformed'),matches('competition_settlement_identity_conflict'));
      facts.set('malformed',original);
      observations.push({case:'fact_validation',invalid_shapes:variants.length,duplicate_unit_rejected:true,request_binding_checked:true});
    });

    await run('DB date validation rolls back cleanly; identity scoping prevents cross-series reads',async()=>{
      put('bad-date','2030-02-30T00:00:00Z');
      await assert.rejects(inspect('bad-date'),e=>e.code==='22008');
      put('good-date');
      assert.equal((await inspect('good-date')).status,'review_only');
      await assert.rejects(inspect('good-date',D),matches('competition_missing'));
    });

    await run('caller-owned source data is detached before async connection acquisition',async()=>{
      const fact=put('detached','2030-01-07T00:00:00Z',[10]);
      afterConnect=()=>{fact.units[0].quantity=999;fact.settled_at='2030-01-13T00:00:00Z';};
      const result=await inspect('detached');
      assert.equal(result.eligible_quantity,'10');assert.equal(result.units[0].decision,'eligible');
      observations.push({case:'detached_provider_data',review_quantity:'10',provider_later_quantity:fact.units[0].quantity});
    });

    await run('closed lifecycle states reject new entries without reopening; supported open states are inspectable',async()=>{
      put('lifecycle');
      const matrix=[];
      for(const state of ['draft','scheduled','active','settlement_pending','settled','archived','cancelled']) {
        await fixtureState(state);const review=await inspect('lifecycle');
        const expected=['scheduled','active','settlement_pending'].includes(state)?'eligible':'scoring_closed';
        assert.equal(review.units[0].decision,expected);matrix.push({state,decision:expected});
      }
      await fixtureState('active');observations.push({case:'lifecycle',matrix});
    });

    await run('concurrent freeze demonstrates snapshot-only review; next read blocks new attribution and preserves duplicates',async()=>{
      put('freeze-race','2030-01-08T00:00:00Z',[5]);
      afterCycleRead=()=>q("insert into famo_competitions.results(competition_id,mode,user_id,rank,score,last_settled_at,reward_snapshot) "+
        "values($1,'sender',$2,1,10,'2030-01-07Z','[]')",[C,A]);
      const before=await inspect('freeze-race');
      assert.equal(before.results_frozen,false);assert.equal(before.units[0].decision,'eligible');
      const after=await inspect('freeze-race');
      assert.equal(after.results_frozen,true);assert.equal(after.units[0].decision,'results_frozen');
      assert.deepEqual(after.blocking_issues,['results_frozen']);
      assert.equal((await inspect('replay')).units[0].decision,'duplicate');
      observations.push({case:'concurrent_freeze',first_read:'eligible_snapshot_only',next_read:'results_frozen',duplicate_preserved:true});
    });

    await run('inspector executes only read-only transactions and leaves scoring/reward tables unchanged',async()=>{
      const before=await counts();put('read-only');
      await inspect('read-only');await inspect('read-only');
      assert.deepEqual(await counts(),before);
      assert.ok(statements.some(s=>s==='begin isolation level repeatable read read only'));
      assert.ok(statements.every(s=>/^(begin isolation level repeatable read read only|set local |select |with |commit$|rollback$)/i.test(s)));
      assert.equal(before.grants,0);
      observations.push({case:'read_only',recorded_statements:statements.length,entries_added_by_inspector:0,rewards_granted:0});
    });

    assert.equal(passed,14);
    mkdirSync(evidence,{recursive:true});
    writeFileSync(new URL('observations.json',evidence),JSON.stringify({
      observed_at:new Date().toISOString(),scope:'Local disposable PostgreSQL; synthetic provider; existing foundation unmodified',
      behavioral_cases_passed:passed,canonical_settled_at_provider_implemented:false,security_authority_tested:false,
      scoring_writes_by_component:0,production_mutations:0,observations
    },null,2)+'\n');
  } finally {await db.stop();}
});
