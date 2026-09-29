import test from 'node:test';import assert from 'node:assert/strict';
import {teamMediaPreparationCommand} from '../../supabase/functions/famo-live-pk/preparation.mjs';
import {createMediaPreparationReader} from '../../src/lib/teamMediaPreparation.mjs';
import {validate,pkHandler} from '../../supabase/functions/famo-live-pk/http.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),at=Date.parse('2026-09-29T00:00:00Z'),body={broadcastId:uid(101),pkId:uid(10),requestId:uid(1000),expectedRevision:5,expectedConfigRevision:2};
const snapshot=()=>({enabled:true,server_time:new Date(at).toISOString(),assemblies:[{id:uid(10),mode:'team2v2',state:'media_pending',revision:5,team_config_revision:2,duration_seconds:60,team_countdown_id:uid(20),team_countdown_until:new Date(at-1000).toISOString(),setup_until:new Date(at+60000).toISOString(),starts_at:null,ends_at:null,slots:['A1','A2','B1','B2'].map((slot,i)=>({slot,status:'accepted',team_side:i<2?'A':'B',host_id:uid(i+1),broadcast_id:uid(i+101),host_identity:'host_'+i,host_sid:'PA_'+i,context_generation:1,source_observed_at:new Date(at).toISOString(),ready_at:new Date(at).toISOString(),waiting_reason:null,ready_contract:{revision:4,configRevision:2,hostSid:'PA_'+i,identity:'host_'+i,contextGeneration:1}}))}]});
function deps(extra={}){return {enabled:()=>true,now:()=>at,command:async()=>snapshot(),db:async(a,op,b)=>({actor:a,operation:op,body:b}),participant:async(room,identity)=>({identity,sid:'PA_'+identity.slice(-1),tracks:[{sid:'TR_cam',type:1,source:1}]}),...extra};}
test('D2 default OFF and strict client authority boundary',async()=>{
 let calls=0;const c=teamMediaPreparationCommand(deps({enabled:()=>false,db:()=>calls++,command:()=>calls++}));await assert.rejects(c(uid(1),'team_media_prepare',body),/pk_preparation_unavailable/);assert.equal(calls,0);
 for(const field of ['authority','mode','sources','hostSid','contextGeneration','exportId','observerId','rosterRevision','score','starts_at']){assert.throws(()=>validate({action:'team_media_prepare',...body,[field]:'forged'}),/pk_invalid/);await assert.rejects(teamMediaPreparationCommand(deps())(uid(1),'team_media_prepare',{...body,[field]:'forged'}),/pk_invalid/);}
 assert.throws(()=>validate({action:'team_media_preparation_read',...body}),/pk_invalid/);
});
test('D2 derives fresh source publications; no forwarding/token/provider mutations',async()=>{
 const r=await teamMediaPreparationCommand(deps())(uid(1),'team_media_prepare',body);assert.equal(r.operation,'prepare');assert.equal(r.body.authority.sources.length,4);assert.equal(r.body.authority.sources[0].hostSid,'PA_0');assert.equal(r.body.authority.sources[0].publications[0].sid,'TR_cam');
 const c=teamMediaPreparationCommand(deps({participant:async()=>({sid:'PA_old',identity:'host_0',tracks:[]})}));await assert.rejects(c(uid(1),'team_media_prepare',body),/pk_source_changed/);
 const read=await c(uid(1),'team_media_preparation_read',{pkId:body.pkId,broadcastId:body.broadcastId});assert.deepEqual(read.body.authority.sources,[]);assert.equal(read.operation,'read');
 const cancel=await teamMediaPreparationCommand(deps({command:()=>{throw Error('unexpected');},participant:()=>{throw Error('unexpected');}}))(uid(1),'team_media_preparation_cancel',{pkId:body.pkId,broadcastId:body.broadcastId,requestId:body.requestId,expectedPreparationId:uid(2000)});assert.equal(cancel.operation,'cancel');
});
test('1v1 passthrough and HTTP auth remain unchanged',async()=>{
 const args=[uid(1),'invite',{rivalId:uid(2),duration:60}];assert.deepEqual(await teamMediaPreparationCommand(deps({command:async(...a)=>a}))(...args),args);
 const h=pkHandler(()=>({authenticate:async()=>null,event:()=>{},command:()=>{throw Error('unexpected');}}));const r=await h(new Request('https://local.invalid',{method:'POST',headers:{Authorization:'Bearer invalid'},body:JSON.stringify({action:'team_media_prepare',...body})}));assert.equal(r.status,401);
});
test('source failure invalidates read but does not admit a prepare; shared capacity errors stay safe',async()=>{
 const c=teamMediaPreparationCommand(deps({db:()=>{throw Error('shared_capacity');}}));await assert.rejects(c(uid(1),'team_media_prepare',body),/pk_preparation_capacity/);
 for(const patch of [{revision:8},{team_config_revision:8},{state:'battle'},{mode:'1v1'}]){const s=snapshot();Object.assign(s.assemblies[0],patch);if(patch.revision||patch.team_config_revision)await assert.rejects(teamMediaPreparationCommand(deps({command:async()=>s}))(uid(1),'team_media_prepare',body));}
});
test('D2 reader fences late success, errors, revision mismatch, expiry and media activation',async()=>{
 const selection={pkId:uid(10),broadcastId:uid(101),revision:5,configRevision:2};let resolve,t=at;
 const model={version:1,pkId:uid(10),preparationId:uid(2000),rosterRevision:5,configRevision:2,media:'disabled',battle:'not_started',scoring:'inactive',state:'PREPARED',prepared:true,canPrepare:false,canCancel:true,validForMs:3000};
 const reader=createMediaPreparationReader({read:()=>new Promise(r=>{resolve=r;}),now:()=>t});const stale=reader.refresh(selection);reader.invalidate();resolve(model);assert.deepEqual(await stale,{ignored:true});
 for(const patch of [{rosterRevision:6},{configRevision:3},{media:'active'},{battle:'battle'},{scoring:'active'},{state:'ACTIVE'},{validForMs:0},{validForMs:3001},{validForMs:'invalid'},{prepared:'true'},{canPrepare:'true'}])assert.equal((await createMediaPreparationReader({read:async()=>({...model,...patch}),now:()=>t}).refresh(selection)).value,null);
 const delayed=createMediaPreparationReader({read:async()=>{t+=3001;return model;},now:()=>t});assert.equal((await delayed.refresh(selection)).value,null);
});
