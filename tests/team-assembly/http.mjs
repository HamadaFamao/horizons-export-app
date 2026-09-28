import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,pkHandler} from '../../supabase/functions/famo-live-pk/http.mjs';
const id='00000000-0000-4000-8000-000000000001';
test('Team commands use the existing strict envelope and cannot activate media',()=>{
 for(const action of ['team_read','team_create'])assert.equal(validate({action,broadcastId:id,...(action==='team_create'?{requestId:id}:{})}).isMedia,false);
 const body={action:'team_accept',broadcastId:id,requestId:id,pkId:id,revision:1,slot:'B1',invitationId:id};
 assert.equal(validate(body).payload.slot,'B1');
 for(const change of [{slot:'A1'},{revision:-1},{actorId:id},{diagnosticMode:true},{action:'team_ready'},{invitationId:'not-an-id'}])assert.throws(()=>validate({...body,...change}),/pk_invalid/);
 assert.throws(()=>validate({action:'team_create',broadcastId:id}),/pk_invalid/);
});
test('Actor always comes from authenticated session, never request payload',async()=>{
 let calls=0;const handler=pkHandler(()=>({authenticate:async token=>token==='valid'?id:null,event:()=>{},command:async(actor,action)=>{calls++;assert.equal(actor,id);assert.equal(action,'team_read');return {enabled:true};}}));
 const request=(body,token)=>new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)});
 assert.equal((await handler(request({action:'team_read',broadcastId:id},'bad'))).status,401);
 assert.equal((await handler(request({action:'team_read',broadcastId:id,actorId:id},'valid'))).status,400);
 assert.equal((await handler(request({action:'team_read',broadcastId:id},'valid'))).status,200);
 assert.equal(calls,1);
});

test('Unified lobby envelope rejects client authority and invalid 2+2 mapping',()=>{
 const body={action:'lobby_assign',broadcastId:id,pkId:id,requestId:id,revision:2,teamA:[id,'00000000-0000-4000-8000-000000000002']};
 assert.equal(validate(body).isMedia,false);
 for(const patch of [{teamA:[id,id]},{teamA:[id]},{teamA:['invalid',id]},{authority:{}},{mode:'team2v2'},{revision:undefined}])assert.throws(()=>validate({...body,...patch}),/pk_invalid/);
 assert.equal(validate({action:'lobby_discover',broadcastId:id}).action,'lobby_discover');
});
