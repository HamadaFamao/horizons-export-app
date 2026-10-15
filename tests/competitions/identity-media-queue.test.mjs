import {test} from 'node:test';import assert from 'node:assert/strict';import {createProtectedIdentitySource} from '../../src/features/competitions/protected-identity-source.js';
const viewer='11111111-1111-4111-8111-111111111111',cycle='22222222-2222-4222-8222-222222222222';
const path=i=>'/competition-identity-media/'+cycle+'/sender/'+viewer+'/33333333-3333-4333-8333-'+String(i).padStart(12,'0')+'.png';
const png=()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10,0]),{headers:{'content-type':'image/png'}});
test('three podium photos start together, fourth waits, metadata retains a slot',async t=>{
 const jobs=[];t.mock.method(globalThis,'fetch',(u,o)=>new Promise(resolve=>jobs.push({u,o,resolve})));
 const s=createProtectedIdentitySource({viewerId:viewer,accessToken:'fixture-token',origin:'https://getfamo.com'});
 const first=[1,2,3,4].map(i=>s.getAvatar(path(i)));assert.equal(jobs.length,3);
 const metadata=s.read([],{competitionId:cycle,mode:'sender'});assert.equal(jobs.length,4);assert(jobs[3].u.endsWith('/identities'));
 jobs[3].resolve(Response.json({available:true,viewer_id:viewer,identities:[]}));await metadata;
 jobs[0].resolve(png());await first[0];assert.equal(jobs.length,5);for(const i of [1,2,4])jobs[i].resolve(png());await Promise.all(first);
});
test('cancelled tab queue never starts old requests or contaminates a fresh tab',async t=>{
 const jobs=[];t.mock.method(globalThis,'fetch',(u,o)=>new Promise((resolve,reject)=>{const abort=()=>reject(new DOMException('Aborted','AbortError'));o.signal.addEventListener('abort',abort,{once:true});jobs.push({u,resolve:()=>{o.signal.removeEventListener('abort',abort);resolve(png());}});}));
 const s=createProtectedIdentitySource({viewerId:viewer,accessToken:'fixture-token',origin:'https://getfamo.com'}),c=new AbortController();
 const old=Array.from({length:10},(_,i)=>s.getAvatar(path(i+1),{signal:c.signal}));const settled=Promise.allSettled(old);assert.equal(jobs.length,3);c.abort();assert((await settled).every(r=>r.status==='rejected'));
 await new Promise(r=>setImmediate(r));assert.equal(jobs.length,3);const fresh=s.getAvatar(path(11));assert.equal(jobs.length,4);jobs[3].resolve();await fresh;
});
