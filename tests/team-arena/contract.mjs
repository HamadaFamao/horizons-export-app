import test from 'node:test';import assert from 'node:assert/strict';
import {arenaPreparation,teamArenaCommand} from '../../supabase/functions/famo-live-pk/arena.mjs';
import {teamCommand} from '../../supabase/functions/famo-live-pk/team.mjs';
import {validate,pkHandler} from '../../supabase/functions/famo-live-pk/http.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),at=Date.parse('2026-09-29T00:00:00Z');
function snapshot(){return {enabled:true,server_time:new Date(at).toISOString(),assemblies:[{id:uid(10),mode:'team2v2',state:'media_pending',revision:5,team_config_revision:2,duration_seconds:60,team_countdown_id:uid(20),team_countdown_until:new Date(at-1000).toISOString(),setup_until:new Date(at+60000).toISOString(),starts_at:null,ends_at:null,result:null,closed_at:null,slots:['A1','A2','B1','B2'].map((slot,i)=>({slot,status:'accepted',team_side:i<2?'A':'B',host_id:uid(i+1),broadcast_id:uid(i+101),name:'Host '+i,avatar_url:'/avatar.svg',level:4,host_sid:'PA_source'+i,host_identity:'host_'+i,context_generation:1,source_observed_at:new Date(at).toISOString(),ready_at:new Date(at-1000).toISOString(),waiting_reason:null,ready_contract:{revision:4,configRevision:2,hostSid:'PA_source'+i,identity:'host_'+i,contextGeneration:1}}))}]};}
const project=s=>arenaPreparation(s,uid(1),uid(101),uid(10),at);
test('frozen real roster becomes a bounded inert DTO without transport/economic authority',()=>{
 const m=project(snapshot());assert.equal(m.hosts.length,4);assert.equal(m.validForMs,3000);assert.deepEqual(m.media,{state:'disabled',export:null,observer:null});assert.deepEqual(m.scoring,{state:'inactive',teamTotals:null});assert.equal(m.battle.startsAt,null);assert.equal(m.hosts.every(h=>h.contribution===null),true);assert.doesNotMatch(JSON.stringify(m),/PA_source|host_identity|ready_contract|token|room_name/);
 const s=snapshot();s.assemblies[0].slots.forEach(q=>{q.team_side=q.team_side==='A'?'B':'A';});assert.equal(project(s).hosts[0].side,'B');
});
test('1v1, premature/terminal/expired state and malformed 2+2 roster fail closed',()=>{
 for(const change of [{mode:'1v1'},{state:'assembled'},{state:'team_countdown'},{state:'battle'},{result:{}},{closed_at:'ended'},{starts_at:new Date(at).toISOString()},{ends_at:new Date(at+1000).toISOString()},{setup_until:new Date(at).toISOString()},{team_countdown_until:new Date(at+1000).toISOString()},{revision:0},{unified_lobby:true,lobby_phase:'arranging'}]){const s=snapshot();Object.assign(s.assemblies[0],change);assert.throws(()=>project(s),/pk_arena_unavailable/);}
 for(const mutate of [s=>s.slots.pop(),s=>s.slots.push(s.slots[0]),s=>s.slots[1].host_id=s.slots[0].host_id,s=>s.slots[1].broadcast_id=s.slots[0].broadcast_id,s=>s.slots[1].slot=s.slots[0].slot,s=>s.slots[1].team_side='B',s=>s.slots[1].status='pending',s=>s.slots[1].team_side=null]){const s=snapshot();mutate(s.assemblies[0]);assert.throws(()=>project(s),/pk_arena_unavailable/);}
});
test('actor/original/PK binding and fresh Ready SID/context/revisions are required',()=>{
 const s=snapshot();assert.throws(()=>arenaPreparation(s,uid(6),uid(106),uid(10),at));assert.throws(()=>arenaPreparation(s,uid(1),uid(102),uid(10),at));assert.throws(()=>arenaPreparation(s,uid(1),uid(101),uid(11),at));
 for(const patch of [{host_sid:'PA_newSession'},{context_generation:2},{waiting_reason:'host_waiting'},{ready_contract:null},{source_observed_at:new Date(at-5001).toISOString()},{source_observed_at:new Date(at+1001).toISOString()}]){const v=snapshot();Object.assign(v.assemblies[0].slots[0],patch);assert.throws(()=>project(v));}
 for(const patch of [{revision:3},{configRevision:1},{identity:'old'},{hostSid:'PA_old'},{contextGeneration:2}]){const v=snapshot();Object.assign(v.assemblies[0].slots[0].ready_contract,patch);assert.throws(()=>project(v));}
 for(const patch of [{enabled:false},{server_time:new Date(at-5001).toISOString()},{server_time:new Date(at+1001).toISOString()}])assert.throws(()=>project({...snapshot(),...patch}));
});
test('default gate does no database/provider work and client cannot turn it on',async()=>{
 let count=0;const c=teamArenaCommand({command:()=>{count++;throw Error('unexpected');}});
 await assert.rejects(c(uid(1),'team_arena_read',{broadcastId:uid(101),pkId:uid(10)}),/pk_arena_unavailable/);assert.equal(count,0);
 for(const extra of [{enabled:true},{mode:'team2v2'},{authority:{}},{hosts:[]},{team:'A'},{score:7},{revision:5},{requestId:uid(2)}])assert.throws(()=>validate({action:'team_arena_read',broadcastId:uid(101),pkId:uid(10),...extra}),/pk_invalid/);
 assert.throws(()=>validate({action:'team_arena_read',broadcastId:uid(101)}));
});
test('wrapper reuses fresh existing Stage B provider path; unrelated 1v1 passes through exactly',async()=>{
 const calls=[],s=snapshot();const c=teamArenaCommand({enabled:()=>true,now:()=>at,command:teamCommand({now:()=>new Date(at).toISOString(),participant:async(room,identity)=>{calls.push({room,identity});return {identity,sid:'PA_source'+identity.slice(-1)};},command:async(actor,action,body)=>{if(action==='team_probe')return {sources:s.assemblies[0].slots.map(q=>({broadcastId:q.broadcast_id,identity:q.host_identity}))};assert.equal(action,'team_read');assert.equal(body.authority.sources.length,4);return s;}})});
 assert.equal((await c(uid(1),'team_arena_read',{broadcastId:uid(101),pkId:uid(10)})).pkId,uid(10));assert.equal(calls.length,4);
 const passthrough=teamArenaCommand({command:async(...args)=>args});const args=[uid(1),'invite',{duration:60,rivalId:uid(2)}];assert.deepEqual(await passthrough(...args),args);
 await assert.rejects(teamArenaCommand({enabled:()=>true,command:async()=>{throw Error('pk_unavailable');}})(uid(1),'team_arena_read',{broadcastId:uid(101),pkId:uid(10)}),/pk_unavailable/);
});
test('HTTP retains authenticated actor and refuses media/score/client authority',async()=>{
 const c=teamArenaCommand({enabled:()=>true,now:()=>at,command:async()=>snapshot()});
 const handler=pkHandler(()=>({authenticate:async t=>t==='valid'?uid(1):null,event:()=>{},command:c,media:{request:()=>{throw Error('unexpected media');}}}));
 const req=(extra={},token='valid')=>new Request('https://local.invalid',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action:'team_arena_read',broadcastId:uid(101),pkId:uid(10),...extra})});
 assert.equal((await handler(req({},'invalid'))).status,401);assert.equal((await handler(req({actorId:uid(2)}))).status,400);const r=await handler(req());assert.equal(r.status,200);assert.equal((await r.json()).media.state,'disabled');
});
