import test from 'node:test';
import assert from 'node:assert/strict';
import {createRESTMediaReader} from '../../server/security/rest-candidate/rest-client.mjs';
const p={userId:'user',sessionId:'session',expiresAt:2000000000};
const object={kind:'profile',asset_id:'asset',reference:'profile.png'};
const seriesId='11111111-1111-4111-8111-111111111111';
const tick=()=>new Promise(r=>setImmediate(r));
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}};
test('image bytes remain held until fresh provider and database post-read fences both pass',async()=>{
 let v=0,d=0,read=0,done=false;const provider=defer(),database=defer();
 const media=createRESTMediaReader({seriesId,verify:async()=>++v===3?provider.promise:p,rpc:async()=>++d===2?database.promise:object});
 const result=media('Bearer a','avatar_object',{},async()=>{read++;return Buffer.from('secret')}).then(x=>{done=true;return x});
 await tick();assert.equal(read,1);assert.equal(v,3);assert.equal(d,2);assert.equal(done,false);
 database.resolve(object);await tick();assert.equal(done,false);provider.resolve(p);assert.equal((await result).toString(),'secret');
});
for(const stage of ['initial','before','after'])for(const failure of ['auth','principal','database']){
 if(stage==='initial'&&failure!=='auth')continue;
 test(`${failure} denial at ${stage} releases no image`,async()=>{
  let v=0,d=0,read=0;const at=stage==='initial'?1:stage==='before'?2:3;
  const media=createRESTMediaReader({seriesId,verify:async()=>{v++;if(v===at&&failure==='auth')throw Error('revoked');return v===at&&failure==='principal'?{...p,sessionId:'other'}:p},rpc:async()=>{d++;if(d===(stage==='before'?1:2)&&failure==='database')throw Error('blocked');return object}});
  await assert.rejects(media('Bearer a','avatar_object',{},async()=>{read++;return Buffer.from('private')}));
  assert.equal(read,stage==='after'?1:0);if(stage==='initial')assert.equal(d,0);
 });
}
for(const change of ['kind','asset_id','reference','object_key','sha256','deleted'])test('changed '+change+' during read is not released',async()=>{
 let d=0;const media=createRESTMediaReader({seriesId,verify:async()=>p,rpc:async()=>++d===1?object:change==='deleted'?null:{...object,[change]:'different'}});
 await assert.rejects(media('Bearer a','avatar_object',{},async()=>Buffer.from('old')),e=>e.status===404);
});
test('different concurrent requests and retries get independent principals and fences',async()=>{
 const calls=[];const media=createRESTMediaReader({seriesId,verify:async auth=>{calls.push(auth);return {...p,userId:auth}},rpc:async(_,args)=>({...object,reference:args.p_actor})});
 for(let i=0;i<2;i++)assert.deepEqual(await Promise.all(['a','b'].map(a=>media(a,'avatar_object',{},async before=>before.reference))),['a','b']);
 assert.equal(calls.filter(a=>a==='a').length,6);assert.equal(calls.filter(a=>a==='b').length,6);
});
test('unsupported mutation never invokes provider, database or callback',async()=>{
 const media=createRESTMediaReader({seriesId,verify:()=>assert.fail(),rpc:()=>assert.fail()});
 await assert.rejects(media('Bearer a','delete_avatar',{},()=>assert.fail()));
});
test('absent image does not start Storage',async()=>{
 const media=createRESTMediaReader({seriesId,verify:async()=>p,rpc:async()=>null});
 await assert.rejects(media('Bearer a','avatar_object',{},()=>assert.fail()),e=>e.status===404);
});
