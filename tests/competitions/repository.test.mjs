import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCompetitionRepository } from '../../server/competitions/repository.mjs';
import { localPostgres } from './local-postgres.mjs';

const root = fileURLToPath(new URL('../../',import.meta.url));
const S='10000000-0000-0000-0000-000000000001', OTHER='10000000-0000-0000-0000-000000000002';
const USER='30000000-0000-0000-0000-000000000057', RECEIVER='30000000-0000-0000-0000-000000000999';
const ITEM='40000000-0000-0000-0000-000000000001';
const clone = x => structuredClone(x);
const code = value => error => error.code === value || error.message.includes(value);
test('Competition repository — isolated PostgreSQL, no HTTP/Auth or economy', {timeout:180000}, async t => {
  const db = await localPostgres(root), {pool} = db;
  try {
    const q = (text,params=[]) => pool.query(text,params);
    await q("create role anon; create role authenticated; create role service_role bypassrls;" +
      "create table public.gift_catalog(id bigint primary key,is_active boolean not null,name_en text,name_ar text,icon_url text);" +
      "insert into public.gift_catalog values(1,true,'Rose','وردة',null),(2,true,'Star','نجمة',null),(3,false,'Old','قديمة',null);" +
      "create table public.synthetic_reward_catalog(id uuid,kind text,revision int,primary key(id,kind,revision));");
    for (const kind of ['vehicle','accessory','profile_frame','title_badge'])
      await q('insert into public.synthetic_reward_catalog values($1,$2,1)',[ITEM,kind]);
    await q(readFileSync(new URL('../../supabase/migrations/20261006144617_competition_foundation_local.sql',import.meta.url),'utf8'));
    await q("insert into famo_competitions.series(id,code,title,timezone,week_day,start_local)" +
      " values($1,'synthetic_weekly','Weekly','UTC',0,'00:00'),($2,'other_weekly','Other','UTC',0,'00:00')",[S,OTHER]);
    await q("insert into famo_competitions.gift_pool values($1,1,true,1),($1,2,true,2),($1,3,false,3)",[S]);
    const validateRewardReferences = async (client,rewards) => {
      for (const r of rewards) {
        const result = await client.query('select id from public.synthetic_reward_catalog where id=$1 and kind=$2 and revision=$3 for share',
          [r.item_id,r.kind,r.revision]);
        if (!result.rowCount) return false;
      }
      return true;
    };
    const repo = createCompetitionRepository({pool,seriesId:S,validateRewardReferences});
    const noCatalog = createCompetitionRepository({pool,seriesId:S});
    const edit = async id => {
      const w = await repo.readDraftWorkspace();
      return {draft:{...w.competitions.find(c=>c.id===id),gift_pool:w.gift_pool},
        options:{expectedRevision:w.competitions.find(c=>c.id===id).revision,expectedPool:clone(w.gift_pool)}};
    };
    const save = ({draft,options}) => repo.saveDraft(draft,options);
    let first, second;
    await t.test('weekly creation rotates once and concurrent retry retains durable selection',async()=>{
      const copies=await Promise.all(Array.from({length:4},()=>repo.createWeeklyDraft({cycleDate:'2030-01-06'})));
      assert.equal(new Set(copies.map(x=>x.draft.id)).size,1);
      first=copies[0].draft.id; assert.equal(copies[0].draft.featured_gift_id,1);
      const next=await repo.createWeeklyDraft({cycleDate:'2030-01-13'});
      second=next.draft.id; assert.equal(next.draft.featured_gift_id,2);
      await assert.rejects(repo.createWeeklyDraft({cycleDate:'2030-01-06',overrideId:2}),code('competition_cycle_request_conflict'));
      await assert.rejects(repo.createWeeklyDraft({cycleDate:'2030-01-07'}),code('competition_week_anchor_invalid'));
      const overridden=await repo.createWeeklyDraft({cycleDate:'2030-01-20',overrideId:2});
      assert.equal(overridden.draft.featured_gift_id,2);
    });
    await t.test('atomic draft aggregate persists all six rewards, separate receiver package and catalog snapshot',async()=>{
      const e=await edit(first);
      e.draft.title="مسابقة '); DROP SCHEMA famo_competitions; --";
      e.draft.gift_snapshot={name_en:'FORGED'};
      e.draft.gift_pool.reverse();
      e.draft.banner={image_url:'/assets/championship.svg',alt:'بطولة'};
      const cosmetics=['vehicle','accessory','profile_frame','title_badge'].map(kind=>({kind,item_id:ITEM,revision:1,duration_days:7}));
      e.draft.reward_tiers=[
        {...e.draft.reward_tiers[0],rank_from:1,rank_to:10,rewards:[{kind:'coins',amount:10},{kind:'vip',tier:2,days:7},...cosmetics]},
        {id:'new-receiver',mode:'receiver',rank_from:1,rank_to:3,rewards:[cosmetics[0]]}];
      const saved=await save(e);
      assert.equal(saved.draft.revision,e.options.expectedRevision+1);
      assert.equal(saved.draft.title,e.draft.title);
      assert.equal(saved.draft.gift_snapshot.name_en,'Rose');
      assert.equal(saved.draft.reward_tiers.find(x=>x.mode==='sender').rewards.length,6);
      assert.equal(saved.draft.reward_tiers.find(x=>x.mode==='sender').id,e.draft.reward_tiers[0].id);
      assert.equal(saved.draft.reward_tiers.find(x=>x.mode==='receiver').rewards.some(r=>r.kind==='coins'),false);
      const fresh=await edit(first);
      assert.deepEqual(fresh.draft,saved.draft);
      assert.equal((await q('select count(*)::int as n from famo_competitions.grants')).rows[0].n,0);
    });
    await t.test('late database constraint failure rolls back cycle, pool, tiers and audit together',async()=>{
      const before=await repo.readDraftWorkspace(), e=await edit(first);
      const audits=(await q('select count(*) as n from famo_competitions.audit')).rows[0].n;
      e.draft.title='Should roll back';
      e.draft.gift_pool[1].rotation_order=91;
      e.draft.reward_tiers.push({id:'overlap',mode:'sender',rank_from:2,rank_to:4,rewards:[]});
      await assert.rejects(save(e),code('competition_reward_tiers_overlap'));
      const after=await repo.readDraftWorkspace();
      assert.deepEqual(after.competitions,before.competitions);
      assert.deepEqual(after.gift_pool,before.gift_pool);
      assert.equal((await q('select count(*) as n from famo_competitions.audit')).rows[0].n,audits);
    });
    await t.test('concurrent edits from the same revision produce one success and one conflict',async()=>{
      const a=await edit(first),b=clone(a); a.draft.title='Writer A';b.draft.title='Writer B';
      const outcomes=await Promise.allSettled([save(a),save(b)]);
      assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
      assert.equal(outcomes.find(x=>x.status==='rejected').reason.code,'competition_revision_conflict');
      const after=await edit(first);assert.equal(after.draft.revision,a.options.expectedRevision+1);
      assert.equal(after.draft.title,outcomes.find(x=>x.status==='fulfilled').value.draft.title);
    });
    await t.test('pool changes conflict across different drafts under the shared series lock',async()=>{
      const a=await edit(first),b=await edit(second);
      a.draft.gift_pool[1].rotation_order=8; b.draft.gift_pool[1].rotation_order=9;
      const outcomes=await Promise.allSettled([save(a),save(b)]);
      assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
      assert.equal(outcomes.find(x=>x.status==='rejected').reason.code,'competition_pool_conflict');
    });
    await t.test('malformed rewards, absent resolver and invalid pinned revision fail closed',async()=>{
      const a=await edit(first);
      a.draft.reward_tiers[0].rewards.push({kind:'vip',tier:2,days:7,user_id:USER});
      await assert.rejects(save(a),code('competition_reward_invalid'));
      const b=await edit(first);
      await assert.rejects(noCatalog.saveDraft(b.draft,b.options),code('competition_reward_catalog_not_connected'));
      const c=await edit(first);
      c.draft.reward_tiers[0].rewards.find(r=>r.kind==='vehicle').revision=2;
      await assert.rejects(save(c),code('competition_reward_catalog_reference_invalid'));
      assert.equal((await edit(first)).draft.revision,b.draft.revision);
    });
    await t.test('inactive, missing and duplicate pool Gifts and conflicting override are rejected',async()=>{
      for (const mutate of [
        d=>{d.featured_gift_id=3;d.gift_pool[2].enabled=true;},
        d=>{d.gift_pool.push({gift_id:999,enabled:true,rotation_order:0});},
        d=>{d.gift_pool.push(clone(d.gift_pool[0]));},
        d=>{d.gift_override_id=d.featured_gift_id===1?2:1;},
      ]) {const e=await edit(first);mutate(e.draft);await assert.rejects(save(e));}
    });
    await t.test('identity changes and another series cannot overwrite the cycle',async()=>{
      const a=await edit(first);a.draft.cycle_date='2030-01-07';
      await assert.rejects(save(a),code('competition_cycle_identity_immutable'));
      const b=await edit(first);b.draft.series_id=OTHER;
      await assert.rejects(save(b),code('competition_cycle_identity_immutable'));
      const wrong=createCompetitionRepository({pool,seriesId:OTHER});
      await assert.rejects(wrong.saveDraft(b.draft,b.options),code('competition_missing'));
      await assert.rejects(wrong.readLeaderboard({competitionId:first,mode:'sender'}),code('competition_missing'));
    });
    await t.test('client mutation while saving cannot change the captured command',async()=>{
      const e=await edit(second);e.draft.title='Captured command';
      const pending=save(e);e.draft.title='Mutated later';e.options.expectedPool.length=0;
      assert.equal((await pending).draft.title,'Captured command');
    });
    await t.test('privileged data remains inaccessible to anon, authenticated and service_role',async()=>{
      for(const role of ['anon','authenticated','service_role']){
        const client=await pool.connect();
        try {
          await client.query('begin');await client.query('set local role '+role);
          await assert.rejects(client.query('select * from famo_competitions.cycles'),/permission denied for schema/);
        } finally {await client.query('rollback');client.release();}
      }
      assert.deepEqual(Object.keys(repo).sort(),['createWeeklyDraft','readDraftWorkspace','readLeaderboard','saveDraft'].sort());
    });
    // Isolated owner fixture only. No publish method exists in the repository or application.
    const fixtureState = async state => {
      const client=await pool.connect();
      try {
        await client.query('begin');
        await client.query('alter table famo_competitions.cycles disable trigger competition_cycle_guard');
        await client.query('update famo_competitions.cycles set state=$2 where id=$1',[first,state]);
        await client.query('alter table famo_competitions.cycles enable trigger competition_cycle_guard');
        await client.query('commit');
      } catch(e) {await client.query('rollback');throw e;} finally {client.release();}
    };
    await fixtureState('active');
    await t.test('frozen cycle cannot be edited, and publish still rejects authority bypass',async()=>{
      const e=await edit(first);e.draft.state='draft';
      await assert.rejects(save(e),code('competition_config_frozen'));
      await assert.rejects(q("update famo_competitions.cycles set state='scheduled' where id=$1",[second]),
        code('competition_authority_not_integrated'));
    });
    await t.test('Top 50 vs ten prize positions, own rank 57 and separate receiver quantities',async()=>{
      await q("insert into famo_competitions.gift_entries(competition_id,settlement_id,gift_id,sender_id,recipient_id,quantity,settled_at)" +
        " select $1,'synthetic-'||n,1,('30000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,$2,100-n," +
        " '2030-01-06T00:00:00.000001Z'::timestamptz from generate_series(1,60) n",[first,RECEIVER]);
      const sender=JSON.parse(await repo.readLeaderboard({competitionId:first,mode:'sender',viewerId:USER}));
      assert.equal(sender.rows.length,50);assert.equal(sender.my_entry.rank,57);
      assert.equal(sender.my_entry.score,43);assert.equal(sender.winning_positions,10);
      assert.equal(sender.rows.filter(r=>r.rule_id).length,10);
      const receiver=JSON.parse(await repo.readLeaderboard({competitionId:first,mode:'receiver',viewerId:RECEIVER}));
      assert.equal(receiver.rows.length,1);assert.equal(receiver.my_entry.score,4170);
      assert.equal(sender.rows[0].last_settled_at,'2030-01-06T00:00:00.000001+00:00');
    });
    await t.test('readers remain read-only and final data comes from frozen results',async()=>{
      await q("insert into famo_competitions.results(competition_id,mode,user_id,rank,score,last_settled_at,reward_snapshot)" +
        " values($1,'sender',$2,1,9007199254740993,'2030-01-06T00:00:00.000001Z','[]')",[first,USER]);
      await fixtureState('settled');
      const raw=await repo.readLeaderboard({competitionId:first,mode:'sender',viewerId:USER});
      assert.match(raw,/"score": 9007199254740993/); // No JSON number round-trip in the repository.
      assert.equal(JSON.parse(raw).state,'settled');
      assert.equal(JSON.parse(raw).rows.length,1);
      assert.equal((await q('select count(*)::int as n from famo_competitions.grants')).rows[0].n,0);
      assert.equal((await q('select count(*)::int as n from famo_competitions.settlement_runs')).rows[0].n,0);
    });
  } finally { await db.stop(); }
});
