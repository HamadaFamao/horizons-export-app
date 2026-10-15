import test from 'node:test';import assert from 'node:assert/strict';import {createRESTMemberCaller} from '../../server/security/rest-candidate/rest-client.mjs';
const principal={userId:'u',sessionId:'s',expiresAt:2000000000},seriesId='11111111-1111-4111-8111-111111111111';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
const tick=()=>new Promise(r=>setImmediate(r));
test('read joins both independent gates twice and never exposes the first projection',async()=>{
 const v=[deferred(),deferred()],d=[deferred(),deferred()];let verifies=0,rpcs=0,done=false;
 const call=createRESTMemberCaller({seriesId,verify:()=>++verifies===1?principal:v[verifies-2].promise,rpc:()=>d[rpcs++].promise});
 const job=call('Bearer token','identities').then(x=>{done=true;return x});await tick();
 assert.equal(verifies,2);assert.equal(rpcs,1);d[0].resolve({old:true});await tick();assert.equal(verifies,2);assert.equal(done,false);
 v[0].resolve(principal);await tick();assert.equal(verifies,3);assert.equal(rpcs,2);
 v[1].resolve(principal);await tick();assert.equal(done,false);d[1].resolve({fresh:true});assert.deepEqual(await job,{fresh:true});
});
for(const stage of [1,2])for(const gate of ['provider','database','principal'])test('no disclosure on '+gate+' failure at stage '+stage,async()=>{
 let v=0,d=0;const call=createRESTMemberCaller({seriesId,verify:async()=>{v++;if(v===stage+1){if(gate==='provider')throw Error('revoked');if(gate==='principal')return {...principal,sessionId:'changed'}}return principal},rpc:async()=>{d++;if(d===stage&&gate==='database')throw Error('blocked');return {private:true}}});
 await assert.rejects(call('Bearer token','avatar_object'));assert.equal(d,stage);
});
test('mutation DB write still waits for the second provider check',async()=>{const gate=deferred();let v=0,d=0;const call=createRESTMemberCaller({seriesId,verify:()=>++v===1?principal:gate.promise,rpc:async()=>{d++;return {ok:true}}});const job=call('Bearer token','delete_avatar');await tick();assert.equal(d,0);gate.resolve(principal);assert.deepEqual(await job,{ok:true});assert.equal(v,2);assert.equal(d,1)});
test('initial auth failure starts no DB request',async()=>{const call=createRESTMemberCaller({seriesId,verify:async()=>{throw Error('signed out')},rpc:async()=>assert.fail()});await assert.rejects(call('Bearer token','identities'))});
test('fixed-delay read spends three independent stages rather than five serial stages',async t=>{
 let v=0,d=0;const wait=()=>new Promise(r=>setTimeout(r,60));const call=createRESTMemberCaller({seriesId,verify:async()=>{v++;await wait();return principal},rpc:async()=>{d++;await wait();return {ok:true}}});
 const at=performance.now();await call('Bearer token','identities');const elapsed=performance.now()-at;t.diagnostic(JSON.stringify({elapsedMs:Math.round(elapsed),serialMinimumMs:300,verifications:v,databaseReads:d}));assert.equal(v,3);assert.equal(d,2);
});
