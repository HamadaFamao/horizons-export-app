import {createPodiumReader} from '../../server/security/rest-candidate/podium-reader.mjs';
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';import {installTrial} from './trial-release.fixture.mjs';
const out='docs/competitions/evidence/trial-2026-10-14';fs.mkdirSync(out,{recursive:true});let f,failure,installation;const checks=[];
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
try{
 f=await fullAuthFixture({a11FullComposition:true,installCompetition:async db=>{installation=await installTrial(db);},initialCycleDate:'2030-01-07',authAlgorithm:'HS256'});
 const q=(s,p)=>f.db.pool.query(s,p);
 const login=async name=>(await f.auth('/token?grant_type=password',{data:f.credentials[name]})).data;
 let editor=await login('editor'),ordinary=await login('ordinary');
 const rpc=async(name,data,token=editor.access_token)=>{const r=await fetch(f.restURL+'/rpc/'+name,{method:'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(12000)});return {status:r.status,data:await r.json()};};
 const admin=(op,input={},token)=>rpc('competition_trial_admin',{p_op:op,p_input:input},token);
 const settings=(op,input={})=>rpc('competition_admin_settings',{p_op:op,p_input:input});
 const read=(op,input={},token=ordinary.access_token)=>rpc('competition_public_read',{p_op:op,p_input:input},token);
 await q("insert into public.staff_user_permissions(user_id,can_manage_rewards) values($1,true) on conflict(user_id) do update set can_manage_rewards=true",[f.users.editor.id]);
 const tiers=[[1,1,10000,4],[2,2,8000,3],[3,3,5000,2],[4,10,3000,1]].map(([rank_from,rank_to,amount,tier])=>({mode:'sender',rank_from,rank_to,rewards:[{kind:'coins',amount},{kind:'vip',tier,days:7}]}));
 const cfg={title:'Big Heart test',banner:{image_url:'',alt:''},eligibility_text:'Trial; cancel without awards; Staff excluded.',leaderboard_display_limit:50,reward_tiers:tiers};
 let cycle,payload,successfulGiftInput;
 await check('save Sender-only awards and exact 44000 promotional budget; ordinary users cannot publish',async()=>{
 const r=await settings('defaults',{expectedRevision:0,expectedPool:[],gift_pool:[{gift_id:2,enabled:true,rotation_order:0}],configuration:cfg});assert.equal(r.status,200,JSON.stringify(r));
 payload={requestId:randomUUID(),giftId:2,expectedRevision:1,coinsBudget:44000};
 assert.equal((await admin('start',payload,ordinary.access_token)).status,403);
 assert.equal((await admin('start',{...payload,coinsBudget:43999})).status,400);assert.equal((await admin('start',{...payload,actor:f.users.editor.id})).status,400);assert.equal((await admin('start',{...payload,settled_at:new Date().toISOString()})).status,400);
 assert.equal((await read('list',{},null)).data.competitions.length,0);
 });
 await check('publish starts immediately, frozen awards, one cycle after lost response and retry',async()=>{
 const r=await admin('start',payload);assert.equal(r.status,200,JSON.stringify(r));cycle=r.data.draft;assert.equal(cycle.state,'active');assert.equal(cycle.is_trial,true);assert.equal(cycle.reward_tiers.length,4);
 assert.equal((await admin('start',payload)).data.competition_id,cycle.id);
 assert.equal((await admin('start',{...payload,giftId:1})).status,409);
 assert.equal((await q('select count(*)::int n from famo_competitions.trial_publications')).rows[0].n,1);
 assert.equal((await settings('workspace')).data.weekly_settings.launch_enabled,false);
 const publicCycle=(await read('list',{},null)).data.competitions[0];assert.equal(publicCycle.id,cycle.id);assert.equal(publicCycle.gift_snapshot.name_en,'Star');assert.equal(publicCycle.gift_snapshot.cost,20);
 });
 await check('real successful Gift source, same Sender/Receiver timestamp and idempotent replay',async()=>{
 // Disposable test balances and product quality switch; no authority function or guard is replaced.
 await q("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
 await q('update public.wallets set coins=100000 where user_id=$1',[f.users.ordinary.id]);
 const signup=await f.auth('/signup',{data:{email:'receiver@competition.test',password:randomUUID()+'!Aa9'}});assert.equal(signup.status,200);
 const requestId=randomUUID(),giftInput={p_request_id:requestId,p_operation:'profile',p_payload:{p_gift_id:2,p_receiver_id:signup.data.user.id}};
 successfulGiftInput=giftInput;
 const before=(await q('select coins from public.wallets where user_id=$1',[f.users.ordinary.id])).rows[0]?.coins;assert.equal(before,100000);
 const sent=await rpc('send_gift_request',giftInput,ordinary.access_token);assert.equal(sent.status,200,JSON.stringify(sent));assert.equal(sent.data.replayed,false);
 const facts=(await q('select accepted_at::text,quantity from famo_competitions.accepted_gift_entries where competition_id=$1',[cycle.id])).rows;assert.equal(facts.length,1);assert.equal(facts[0].quantity,1);
 assert.equal((await rpc('send_gift_request',giftInput,ordinary.access_token)).data.replayed,true);
 const board=(await read('leaderboard',{competitionId:cycle.id,mode:'sender'})).data;assert.equal(board.rows[0].score,'1');assert.equal(board.my_entry.user_id,f.users.ordinary.id);
 const receivers=(await read('leaderboard',{competitionId:cycle.id,mode:'receiver'})).data;assert.equal(receivers.rows[0].score,'1');assert.equal(receivers.rows[0].last_accepted_at,board.rows[0].last_accepted_at);assert.equal(receivers.rows[0].rule_id,null);
 assert.equal((await q('select coins from public.wallets where user_id=$1',[f.users.ordinary.id])).rows[0].coins,before-20);
 assert.deepEqual((await q('select accepted_at::text,quantity from famo_competitions.accepted_gift_entries where competition_id=$1',[cycle.id])).rows,facts);
 });
 await check('photo prefetch reader uses actual public board with member token and string ranks',async()=>{
  const readPodium=createPodiumReader({publishableKey:'sb_publishable_synthetic'},(url,options)=>fetch(f.restURL+'/rpc/competition_public_read',options));
  const board=await readPodium('Bearer '+ordinary.access_token,cycle.id,'sender');assert.equal(board.user_id,f.users.ordinary.id);assert.equal(board.rows[0].rank,'1');assert.equal(board.rows[0].user_id,f.users.ordinary.id);
 });
 await check('Staff history exclusions and live permission revocation use existing authority',async()=>{
 await q("update public.profiles set staff_role='moderator' where id=$1",[f.users.ordinary.id]);
 assert.equal((await read('leaderboard',{competitionId:cycle.id,mode:'sender'})).data.rows.length,0);
 await q("update public.profiles set staff_role=null where id=$1",[f.users.ordinary.id]);
 assert.equal((await read('leaderboard',{competitionId:cycle.id,mode:'sender'})).data.rows.length,0,'Prior Staff history is not restored as eligible points');
 await q('update public.staff_user_permissions set can_manage_rewards=false where user_id=$1',[f.users.editor.id]);
 assert.equal((await admin('cancel',{competitionId:cycle.id,expectedRevision:cycle.revision})).status,403);
 await q('update public.staff_user_permissions set can_manage_rewards=true where user_id=$1',[f.users.editor.id]);
 });
 await check('cancellation is durable, retry-safe, closes attribution and awards nothing',async()=>{
 const input={competitionId:cycle.id,expectedRevision:cycle.revision};const r=await admin('cancel',input);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.draft.state,'cancelled');assert.equal((await admin('cancel',input)).status,200);
 assert.equal((await read('leaderboard',{competitionId:cycle.id,mode:'sender'})).status,404);
 assert.equal((await q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
 assert.equal((await q('select closed_at is not null closed from famo_competitions.acceptance_windows where competition_id=$1',[cycle.id])).rows[0].closed,true);
 });
 await check('Gift survives cancellation without attribution; failed Gift gets no acceptance timestamp',async()=>{
 const before=(await q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[cycle.id])).rows[0].n;
 const sent=await rpc('send_gift_request',{...successfulGiftInput,p_request_id:randomUUID()},ordinary.access_token);assert.equal(sent.status,200,JSON.stringify(sent));
 assert.equal((await q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[cycle.id])).rows[0].n,before);
 await q('update public.wallets set coins=0 where user_id=$1',[f.users.ordinary.id]);
 const facts=(await q('select count(*)::int n from famo_gift_acceptance.groups')).rows[0].n;
 const failed=await rpc('send_gift_request',{...successfulGiftInput,p_request_id:randomUUID()},ordinary.access_token);assert.notEqual(failed.status,200,JSON.stringify(failed));
 assert.equal((await q('select count(*)::int n from famo_gift_acceptance.groups')).rows[0].n,facts);
 });
 await check('another trial may start in same week; normal calendar and production launch stay guarded',async()=>{
 const r=await admin('start',{...payload,requestId:randomUUID()});assert.equal(r.status,200,JSON.stringify(r));assert.notEqual(r.data.competition_id,cycle.id);
 await admin('cancel',{competitionId:r.data.competition_id,expectedRevision:r.data.draft.revision});
 assert.equal((await settings('drafts',{cycleDate:cycle.cycle_date,overrideId:2})).status,200);
 assert.equal((await q('select count(*)::int n from famo_competitions.cycles where is_trial')).rows[0].n,2);
 assert.equal((await q('select count(*)::int n from famo_competitions.cycles where not is_trial and series_id=$1',[cycle.series_id])).rows[0].n,1);
 });
 await check('logout and account blocking revoke public board reads; cutoff remains half-open',async()=>{
 assert.equal((await q("select famo_competitions.acceptance_in_window('2030-01-01','2030-01-02','2030-01-02') ok")).rows[0].ok,false);
 assert.equal((await q("select famo_competitions.acceptance_in_window('2030-01-01','2030-01-02','2030-01-01') ok")).rows[0].ok,true);
 await f.auth('/logout',{token:ordinary.access_token,method:'POST'});
 assert.equal((await read('list')).data.code,'28000');
 });
await q("update famo_competitions.cycles set state='cancelled',cancellation_reason='local_fixture_complete' where series_id=$1 and not is_trial and state='draft'",[cycle.series_id]);
if(process.env.COMPETITION_TRIAL_BROWSER==='1')await (await import('./trial-release-browser.mjs')).runTrialBrowser({f,out,check});
}catch(e){failure=e.message;console.error(e);}finally{await f?.stop();fs.writeFileSync(out+'/sql-auth-results.json',JSON.stringify({localOnly:true,realAuth:true,installation,checks,passed:checks.length,failure},null,2));if(failure)process.exitCode=1;}
