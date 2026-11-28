import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
const compiled=await build({entryPoints:['src/features/competitions/public-rpc-api.js'],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env':'{}'}});
const {createPublicCompetitionRPC}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const factory=onDenied=>createPublicCompetitionRPC({accessToken:'original-member-token',userId:'viewer',onDenied,url:'https://wymywyrdahtahkfxxkkt.supabase.co',key:'public-key'});
test('network failure retries only the exact read RPC and preserves original token signal and body',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',async(u,o)=>{calls.push({u,o});if(calls.length===1)throw new TypeError('network failure');return Response.json({available:true,user_id:'viewer',competitions:[]});});
 assert.equal((await factory().listCompetitions()).available,true);assert.equal(calls.length,2);assert.equal(calls[0].u,calls[1].u);assert.equal(calls[0].o.body,calls[1].o.body);assert.equal(calls[0].o.signal,calls[1].o.signal);for(const c of calls){assert.equal(c.o.headers.Authorization,'Bearer original-member-token');assert.equal(JSON.parse(c.o.body).p_op,'list');}
});
test('one server outage can recover but repeated outage stops after two reads',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>++calls===1?Response.json({error:'unavailable'},{status:503}):Response.json({available:true,user_id:'viewer'}));assert.equal((await factory().getCompetition('cycle')).available,true);assert.equal(calls,2);
 calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({error:'unavailable'},{status:503});});await assert.rejects(factory().listCompetitions(),{status:503});assert.equal(calls,2);
});
test('permission denial and foreign viewer never retry or bypass owning-session invalidation',async t=>{
 for(const [http,code,status] of [[401,null,401],[403,null,403],[503,'42501',403],[503,'28000',401]]){
  let calls=0,denied;t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({code},{status:http});});await assert.rejects(factory(x=>denied=x).listCompetitions(),{status});assert.equal(calls,1);assert.equal(denied,status);
 }
 let calls=0,denied;t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({user_id:'foreign'});});await assert.rejects(factory(x=>denied=x).listCompetitions());assert.equal(calls,1);assert.equal(denied,401);
});
test('account cancellation during retry backoff prevents any second read',async t=>{
 const controller=new AbortController();let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;queueMicrotask(()=>controller.abort());throw new TypeError('network failure');});await assert.rejects(factory().listCompetitions({signal:controller.signal}),{name:'AbortError'});assert.equal(calls,1);
});
test('read deadline is a surfaced failure instead of leaving the UI indefinitely refreshing',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});t.mock.method(globalThis,'fetch',async(u,o)=>new Promise((_,reject)=>o.signal.addEventListener('abort',()=>reject(o.signal.reason),{once:true})));
 const promise=factory().listCompetitions();const rejected=assert.rejects(promise,{status:503});t.mock.timers.tick(15000);await rejected;
});
test('transient lock conflict, 57014 statement timeout, and non-JSON 502 gateway errors recover on retry',async t=>{
 for(const makeFail of [
  ()=>Response.json({code:'PT409',message:'competition_busy_retry'},{status:409}),
  ()=>Response.json({code:'57014',message:'statement timeout'},{status:500}),
  ()=>new Response('<html>Bad Gateway</html>',{status:502,headers:{'content-type':'text/html'}}),
 ]){
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;return calls===1?makeFail():Response.json({available:true,user_id:'viewer',competitions:[]});});
  const res=await factory().listCompetitions();
  assert.equal(res.available,true);
  assert.equal(calls,2);
 }
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({code:'57014',message:'statement timeout'},{status:500});});
 await assert.rejects(factory().listCompetitions(),{status:500});
 assert.equal(calls,2);
});
