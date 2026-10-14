import {test} from 'node:test';import assert from 'node:assert/strict';import {createProtectedIdentitySource} from '../../src/features/competitions/protected-identity-source.js';
const viewer='11111111-1111-4111-8111-111111111111',cycle='22222222-2222-4222-8222-222222222222',asset='33333333-3333-4333-8333-333333333333',src='/competition-identity-media/'+cycle+'/sender/'+viewer+'/'+asset+'.png';
const source=()=>createProtectedIdentitySource({accessToken:'same-verified-token',viewerId:viewer,origin:'https://getfamo.com'});
const png=()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10,0]),{headers:{'content-type':'image/png'}});
test('one transient metadata error reissues the same protected GET with original credentials',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',async(u,o)=>{calls.push({u,o});return calls.length===1?new Response('{}',{status:503}):Response.json({available:true,viewer_id:viewer,identities:[]});});
 const s=source(),value=await s.read([viewer],{competitionId:cycle,mode:'sender'});assert.equal(value.available,true);assert.equal(calls.length,2);assert.equal(calls[0].u,calls[1].u);for(const c of calls)assert.equal(c.o.headers.Authorization,'Bearer same-verified-token');
});
test('image retries do not cache completed bytes or extend the total deadline',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>++calls===1?new Response('{}',{status:503}):png());const s=source();assert.ok(await s.getAvatar(src) instanceof Blob);assert.equal(calls,2);await s.getAvatar(src);assert.equal(calls,3);
});
test('denials and opaque media never retry',async t=>{
 for(const status of [401,403,404]){let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('{}',{status});});await assert.rejects(source().getAvatar(src),{status});assert.equal(calls,1);}
});
test('repeated outage stops after two attempts and never returns old bytes',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('{}',{status:503});});await assert.rejects(source().getAvatar(src),{status:503});assert.equal(calls,2);
});
test('account cancellation during backoff prevents another upstream read',async t=>{
 let calls=0;const c=new AbortController();t.mock.method(globalThis,'fetch',async()=>{calls++;queueMicrotask(()=>c.abort());return new Response('{}',{status:503});});await assert.rejects(source().getAvatar(src,{signal:c.signal}),{name:'AbortError'});assert.equal(calls,1);
});
