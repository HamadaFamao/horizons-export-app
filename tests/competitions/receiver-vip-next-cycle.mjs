import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installTrial} from './trial-release.fixture.mjs';
const out='docs/competitions/evidence/receiver-vip-2026-10-14';fs.mkdirSync(out,{recursive:true});
const spec=JSON.parse(fs.readFileSync('docs/competitions/receiver-vip-next-cycle.json','utf8'));
const receiver=spec.reward_tiers;
const sender=[[1,1,10000,4],[2,2,8000,3],[3,3,5000,2],[4,10,3000,1]].map(([rank_from,rank_to,amount,tier])=>({mode:'sender',rank_from,rank_to,rewards:[{kind:'coins',amount},{kind:'vip',tier,days:7}]}));
const checks=[];let f,failure;
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
try{
 f=await fullAuthFixture({a11FullComposition:true,authAlgorithm:'HS256',jwtExpirySeconds:900,initialCycleDate:'2030-01-07',installCompetition:async db=>{
  await installTrial(db);const c=await db.pool.connect();try{await c.query('begin;set local role postgres');await c.query(fs.readFileSync('server/competitions/trial-release/manual-stop-candidate.sql','utf8'));await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }});
 const q=(s,p)=>f.db.pool.query(s,p),login=async n=>(await f.auth('/token?grant_type=password',{data:f.credentials[n]})).data;
 let editor=await login('editor'),ordinary=await login('ordinary');
 const rpc=async(name,data,token=editor.access_token)=>{const r=await fetch(f.restURL+'/rpc/'+name,{method:'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});return {status:r.status,data:await r.json()};};
 const settings=(op,input={},token)=>rpc('competition_admin_settings',{p_op:op,p_input:input},token),stop=input=>rpc('competition_trial_stop',{p_input:input});
 const pool=[{gift_id:2,enabled:true,rotation_order:0}],configuration={title:'Receiver VIP next cycle',banner:{image_url:'',alt:''},eligibility_text:'Local synthetic trial',leaderboard_display_limit:50,reward_tiers:sender};
 await q('insert into public.staff_user_permissions(user_id,can_manage_rewards) values($1,true) on conflict(user_id) do update set can_manage_rewards=true',[f.users.editor.id]);
 let r=await settings('defaults',{expectedRevision:0,expectedPool:[],gift_pool:pool,configuration});assert.equal(r.status,200,JSON.stringify(r));
 const start=async revision=>{const x=await rpc('competition_trial_admin',{p_op:'start',p_input:{requestId:randomUUID(),giftId:2,expectedRevision:revision,coinsBudget:44000}});assert.equal(x.status,200,JSON.stringify(x));return x.data.draft;};
 const active=await start(1);let draft,savedDraft;
 const activeSnapshot=async()=>(await q("select to_jsonb(c) cycle,(select jsonb_agg(to_jsonb(t) order by t.mode,t.rank_from) from famo_competitions.reward_tiers t where t.competition_id=c.id) tiers from famo_competitions.cycles c where id=$1",[active.id])).rows[0];
 const beforeActive=await activeSnapshot();
 await check('draft creates next Monday without starting it; ordinary account cannot edit',async()=>{
  r=await settings('drafts',{cycleDate:'2030-01-14',overrideId:null});assert.equal(r.status,200,JSON.stringify(r));draft=r.data.draft;assert.equal(draft.state,'draft');
  const input={draft:{...draft,reward_tiers:[...draft.reward_tiers,...receiver]},expectedRevision:draft.revision,expectedPool:draft.gift_pool};
  assert.equal((await settings('save',input,ordinary.access_token)).status,403);
  r=await settings('save',input);assert.equal(r.status,200,JSON.stringify(r));savedDraft=r.data.draft;
 });
 await check('saved Receiver tiers are VIP only for positions 1 / 2 / 3 / 4-10, seven days each',async()=>{
  const actual=savedDraft.reward_tiers.filter(t=>t.mode==='receiver').map(({mode,rank_from,rank_to,rewards})=>({mode,rank_from,rank_to,rewards}));assert.deepEqual(actual,receiver);
  assert.deepEqual(savedDraft.reward_tiers.filter(t=>t.mode==='sender').map(({mode,rank_from,rank_to,rewards})=>({mode,rank_from,rank_to,rewards})),sender);
  assert.equal(actual.reduce((n,t)=>n+t.rank_to-t.rank_from+1,0),10);assert.equal(savedDraft.leaderboard_display_limit,50);
 });
 await check('save preserves current active cycle, defaults, zero stops and zero grants; stale saves fail closed',async()=>{
  assert.deepEqual(await activeSnapshot(),beforeActive);const workspace=(await settings('workspace')).data;assert.equal(workspace.weekly_settings.revision,1);assert.equal(workspace.weekly_settings.launch_enabled,false);
  assert.equal((await q('select count(*)::int n from famo_competitions.trial_awards')).rows[0].n,0);assert.equal((await q('select count(*)::int n from famo_competitions.trial_stops')).rows[0].n,0);
  assert.equal((await settings('save',{draft:savedDraft,expectedRevision:draft.revision,expectedPool:pool})).status,409);
 });
 await check('refresh retains saved draft and permission withdrawal blocks further writes',async()=>{
  const refresh=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:editor.refresh_token}});assert.equal(refresh.status,200);editor=refresh.data;
  assert.deepEqual((await settings('workspace')).data.competitions.find(c=>c.id===savedDraft.id).reward_tiers,savedDraft.reward_tiers);
  await q('update public.staff_user_permissions set can_manage_rewards=false where user_id=$1',[f.users.editor.id]);assert.equal((await settings('save',{draft:savedDraft,expectedRevision:savedDraft.revision,expectedPool:pool})).status,403);
  await q('update public.staff_user_permissions set can_manage_rewards=true where user_id=$1',[f.users.editor.id]);
 });
 // From here only this disposable local fixture is stopped and granted, never the real Ruby Heart cycle.
 assert.equal((await stop({competitionId:active.id,expectedRevision:active.revision,decision:'cancel',requestId:randomUUID()})).status,200);
 r=await settings('defaults',{expectedRevision:1,expectedPool:pool,gift_pool:pool,configuration:{...configuration,reward_tiers:[...sender,...receiver]}});assert.equal(r.status,200,JSON.stringify(r));
 const cycle=await start(2),people=[];
 await q("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
 for(let i=0;i<12;i++){const x=await f.auth('/signup',{data:{email:'receiver-vip-'+i+'@competition.test',password:randomUUID()+'!Aa9'}});assert.equal(x.status,200);people.push(x.data);}
 await q('update public.wallets set coins=100000 where user_id=$1',[people[11].user.id]);
 for(let i=0;i<11;i++)for(let n=0;n<11-i;n++){r=await rpc('send_gift_request',{p_request_id:randomUUID(),p_operation:'profile',p_payload:{p_gift_id:2,p_receiver_id:people[i].user.id}},people[11].access_token);assert.equal(r.status,200,JSON.stringify(r));}
 const read=()=>rpc('competition_public_read',{p_op:'leaderboard',p_input:{competitionId:cycle.id,mode:'receiver'}},people[0].access_token);
 await check('real Gift receiver ranking has eleven competitors and only ten configured winners',async()=>{r=await read();assert.equal(r.status,200);assert.equal(r.data.rows.length,11);for(let i=0;i<11;i++){assert.equal(r.data.rows[i].user_id,people[i].user.id);assert.equal(Number(r.data.rows[i].score),11-i);assert.equal(Boolean(r.data.rows[i].rule_id),i<10);}});
 await q("update public.profiles set is_vip=true,vip_number=case id when $1 then 1 when $2 then 4 else 2 end,vip_until=now()+interval '9 days' where id=any($3::uuid[])",[people[0].user.id,people[1].user.id,people.slice(0,3).map(x=>x.user.id)]);
 await q("update public.profiles set is_vip=true,vip_number=4,vip_until=now()-interval '1 day' where id=$1",[people[3].user.id]);
 await q("update public.profiles set staff_role='manager' where id=$1",[f.users.editor.id]);
 const snapshot=async()=>(await q('select p.id,w.coins,p.is_vip,p.vip_number,p.vip_until::text from public.profiles p join public.wallets w on w.user_id=p.id where p.id=any($1::uuid[]) order by p.id',[people.map(x=>x.user.id)])).rows;
 const input={competitionId:cycle.id,expectedRevision:cycle.revision,decision:'award',requestId:randomUUID()};let before;
 await check('entitlement failure rolls back Receiver VIP, receipts and final ranking atomically',async()=>{
  await q("update public.profiles set is_vip=false,vip_until=now()+interval '1 day' where id=$1",[people[5].user.id]);before=await snapshot();r=await stop(input);assert.notEqual(r.status,200);assert.match(r.data.message,/entitlement_inconsistent/);assert.deepEqual(await snapshot(),before);
  assert.equal((await q('select count(*)::int n from famo_competitions.trial_awards where competition_id=$1',[cycle.id])).rows[0].n,0);assert.equal((await q('select state from famo_competitions.cycles where id=$1',[cycle.id])).rows[0].state,'active');await q('update public.profiles set vip_until=null where id=$1',[people[5].user.id]);before=await snapshot();
 });
 await check('concurrent grant retries issue ten Receiver VIP grants without any Receiver Coins',async()=>{
  const responses=await Promise.all([stop(input),stop(input)]);assert.ok(responses.every(x=>x.status===200),JSON.stringify(responses));assert.equal(responses.filter(x=>!x.data.replayed).length,1);
  const grants=(await q("select mode,receipt->>'kind' kind,count(*)::int n from famo_competitions.trial_awards where competition_id=$1 group by 1,2 order by 1,2",[cycle.id])).rows;assert.deepEqual(grants,[{mode:'receiver',kind:'vip',n:10},{mode:'sender',kind:'coins',n:1},{mode:'sender',kind:'vip',n:1}]);
  const after=await snapshot();for(let i=0;i<11;i++){const a=after.find(x=>x.id===people[i].user.id),b=before.find(x=>x.id===a.id);assert.equal(a.coins,b.coins);if(i===10)assert.deepEqual(a,b);else{assert.equal(a.is_vip,true);assert.equal(Number(a.vip_number),i<2?4:i===2?2:1);assert.ok(Date.parse(a.vip_until)>Date.parse(b.vip_until||'2000-01-01'));}}
 });
 await check('higher and equal VIP extend by seven days; upgrade preserves all remaining active time',async()=>{
  const after=await snapshot();for(let i=0;i<3;i++){const a=after.find(x=>x.id===people[i].user.id),b=before.find(x=>x.id===a.id);const expected=(await q("select ($1::timestamptz+interval '7 days')::text expiry",[b.vip_until])).rows[0].expiry;assert.equal(Date.parse(a.vip_until),Date.parse(expected));}
 });
 await check('completed-grant replay never extends VIP twice and conflicting decision fails closed',async()=>{
  const after=await snapshot();assert.equal((await stop(input)).data.replayed,true);assert.deepEqual(await snapshot(),after);assert.equal((await stop({...input,decision:'cancel'})).status,409);assert.deepEqual(await snapshot(),after);
  const board=(await read()).data;assert.equal(board.final,true);assert.equal(board.rewards_granted,true);assert.equal(board.rows[10].rule_id,null);
 });
}catch(e){failure=e.stack;console.error(e);}finally{await f?.stop();fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,syntheticAccounts:true,realAuthAndREST:true,productionRewardsExecuted:false,checks,passed:checks.length,failure},null,2));if(failure)process.exitCode=1;}