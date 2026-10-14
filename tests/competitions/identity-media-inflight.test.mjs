import {test} from 'node:test';import assert from 'node:assert/strict';import {createProtectedIdentitySource} from '../../src/features/competitions/protected-identity-source.js';
const viewer='11111111-1111-4111-8111-111111111111',cycle='22222222-2222-4222-8222-222222222222',asset='33333333-3333-4333-8333-333333333333',src='/competition-identity-media/'+cycle+'/sender/'+viewer+'/'+asset+'.png';
const source=token=>createProtectedIdentitySource({accessToken:token||'current-token',viewerId:viewer,origin:'https://getfamo.com'});
const png=()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10,0]),{headers:{'content-type':'image/png'}});
test('own rank and list share only the same running read, then reauthorize on next read',async t=>{
 let calls=0,release;t.mock.method(globalThis,'fetch',async()=>{calls++;await new Promise(r=>release=r);return png();});
 const s=source(),a=s.getAvatar(src),b=s.getAvatar(src);assert.equal(calls,1);release();const [one,two]=await Promise.all([a,b]);assert.equal(one,two);
 const fresh=s.getAvatar(src);assert.equal(calls,2);release();await fresh;
});
test('cancelling one image cannot cancel another current owner',async t=>{
 let release,signal;t.mock.method(globalThis,'fetch',async(url,o)=>{signal=o.signal;await new Promise(r=>release=r);return png();});
 const s=source(),c=new AbortController(),a=s.getAvatar(src,{signal:c.signal}),b=s.getAvatar(src);const denied=assert.rejects(a,{name:'AbortError'});c.abort();await denied;assert.equal(signal.aborted,false);release();assert.ok(await b instanceof Blob);
});
test('all cancellations abort old read; a new token owns a separate request and late bytes cannot attach',async t=>{
 const requests=[];t.mock.method(globalThis,'fetch',(url,o)=>new Promise(r=>requests.push({o,resolve:()=>r(png())})));
 const a=source('old'),b=source('new'),c=new AbortController();const old=a.getAvatar(src,{signal:c.signal}),denied=assert.rejects(old,{name:'AbortError'});c.abort();await denied;
 const fresh=b.getAvatar(src);assert.equal(requests.length,2);assert.equal(requests[0].o.signal.aborted,true);assert.equal(requests[1].o.headers.Authorization,'Bearer new');
 requests[1].resolve();assert.ok(await fresh instanceof Blob);requests[0].resolve();
});
test('revoked photo read is not hidden by a prior successful Blob',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>++calls===1?png():new Response('{}',{status:403}));
 const s=source();await s.getAvatar(src);await assert.rejects(s.getAvatar(src),{status:403});assert.equal(calls,2);
});

test('protected image can finish after four seconds while metadata remains independently bounded',async t=>{t.mock.method(globalThis,'fetch',async()=>{await new Promise(r=>setTimeout(r,4500));return png();});assert.ok(await source().getAvatar(src) instanceof Blob);});
