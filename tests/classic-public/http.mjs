import assert from 'node:assert/strict';
import {classicLiveCapabilities} from '../../src/lib/classicLiveCapabilities.js';
import {broadcastRequest,broadcastGrant,broadcastRoom,reconcileBroadcast} from '../../supabase/functions/famo-live/core.mjs';
import {broadcastHandler} from '../../supabase/functions/famo-live/http.mjs';
const id='00000000-0000-4000-8000-000000000008';
assert.equal(classicLiveCapabilities('normal',{actorId:'normal',classicEligible:true,pkEligible:false,musicEligible:false}).classicEligible,true);
assert.equal(classicLiveCapabilities('other',{actorId:'normal',classicEligible:true}).classicEligible,false);
assert.equal(classicLiveCapabilities('normal',null).classicEligible,false);
for(const role of ['host','guest'])assert.deepEqual(broadcastGrant(broadcastRoom(id),role).canPublishSources,[1,2]);
assert.equal(broadcastGrant(broadcastRoom(id),'viewer').canPublish,false);
let provider=0,signed=0,seen;
const deps={db:async(actor,action,body)=>{seen={actor,action,body};return action==='capabilities'?{classicEligible:true,pkEligible:false,musicEligible:false}:{broadcast:{id,state:'ended'},retirementOnly:true};},worker:async()=>({jobs:[]}),live:async()=>{provider++;},sign:async()=>{signed++;}};
const handler=broadcastHandler(()=>({...deps,admin:{auth:{getUser:async()=>({data:{user:{id:'normal'}},error:null})}}}));
const response=await handler(new Request('http://localhost/',{method:'POST',headers:{Authorization:'Bearer local-test-only'},body:JSON.stringify({action:'capabilities',actor:'qa',classic_public_enabled:true,qa_test:true,role:'host'})}));
assert.equal((await response.json()).classicEligible,true);assert.equal(seen.actor,'normal');
for(const key of ['actor','qa_test','classic_public_enabled','role'])assert.equal(seen.body[key],undefined);
await broadcastRequest({...deps,actor:'normal',body:{action:'end',broadcastId:id}});
assert.equal(provider,0);assert.equal(signed,0);
for(const user of [null,{id:'anonymous',is_anonymous:true}]){
 const denied=broadcastHandler(()=>({...deps,admin:{auth:{getUser:async()=>({data:{user},error:null})}}}));
 const r=await denied(new Request('http://localhost/',{method:'POST',headers:{Authorization:'Bearer local-test-only'},body:'{"action":"capabilities"}'}));
 assert.equal(r.status,401);assert.equal((await r.json()).error,'broadcast_auth_required');
}
// Targeted worker reconciliation removes only denied original identity, not the room.
const calls=[];
await reconcileBroadcast({id,force:true,worker:async action=>action==='claim'?{lease:'local',members:[]}:
 action==='sync'?{ended:false,remove:['denied-exact'],members:[]}: {},live:async(action,args)=>{calls.push({action,args});return action==='ListParticipants'?{participants:[]}:{};}});
assert.equal(calls.some(x=>x.action==='DeleteRoom'),false);
assert.equal(calls.filter(x=>x.action==='RemoveParticipant').length,1);assert.equal(calls.find(x=>x.action==='RemoveParticipant').args.identity,'denied-exact');
console.log('PASS normal capability/JWT identity/input isolation, C/M-only grants, retirement without credentials, targeted reconciliation');
