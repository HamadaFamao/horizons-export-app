import {test} from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {emitDiagnostic,observed,observeIdentityHTTP} from '../../server/security/rest-candidate/diagnostics.mjs';
test('diagnostics cannot serialize identity tokens URLs claims or exception text',()=>{
 const out=[];emitDiagnostic({stage:'member_auth',outcome:'failed',elapsedMs:3,code:'42501',token:'private-token',name:'private-name',url:'private-url',status:503},x=>out.push(JSON.parse(x)));
 assert.deepEqual(out,[{event:'FAMO_IDENTITY_DIAGNOSTIC',stage:'member_auth',outcome:'failed',elapsedMs:3,code:'42501',status:503}]);
 emitDiagnostic({stage:'private-name',outcome:'failed',elapsedMs:3},x=>out.push(x));assert.equal(out.length,1);
});
test('observation preserves values failures and every actual invocation',async()=>{
 let calls=0;const out=[],ok=observed('rpc',async()=>++calls,x=>out.push(x));assert.equal(await ok(),1);assert.equal(await ok(),2);
 const error=Object.assign(Error('private-token'),{code:'42501'}),bad=observed('rpc',async()=>{throw error},x=>out.push(JSON.parse(x)));
 await assert.rejects(bad(),e=>e===error);assert.equal(out.at(-1).code,'42501');assert.ok(!JSON.stringify(out).includes('private-token'));
});
test('HTTP diagnostic records actual response finish without changing the handler',async()=>{
 const res=new EventEmitter();res.statusCode=200;const out=[];
 await observeIdentityHTTP(async(req,response)=>{response.statusCode=503;response.emit('finish')},x=>out.push(JSON.parse(x)))({url:'/private-route'},res);
 assert.equal(out[0].status,503);assert.equal(out[0].outcome,'failed');assert.ok(!JSON.stringify(out).includes('private-route'));
});

test('request timings are numeric-only and isolated between concurrent requests',async()=>{
 const out=[];const operation=observed('rpc',async value=>{await new Promise(r=>setTimeout(r,value));return 'secret-name';});
 const run=async count=>{const res=new EventEmitter();res.statusCode=200;await observeIdentityHTTP(async()=>{for(let i=0;i<count;i++)await operation(i);res.emit('finish');},x=>out.push(JSON.parse(x)))({authorization:'secret-token'},res);};
 await Promise.all([run(1),run(3)]);assert.deepEqual(out.map(x=>x.timings.rpc.count).sort(),[1,3]);for(const x of out){assert(Number.isFinite(x.timings.rpc.totalMs));assert(Number.isFinite(x.timings.rpc.maxMs));assert.deepEqual(Object.keys(x.timings.rpc).sort(),['count','maxMs','totalMs']);}assert(!JSON.stringify(out).includes('secret'));
});
test('timing serialization drops unknown labels and nonnumeric payloads',()=>{const out=[];emitDiagnostic({stage:'identity_http',elapsedMs:2,timings:{secret:{count:1,totalMs:2,maxMs:2},rpc:{count:1,totalMs:'token',maxMs:1},member_auth:{count:2,totalMs:3,maxMs:2,token:'private'}}},x=>out.push(JSON.parse(x)));assert.deepEqual(out[0].timings,{member_auth:{count:2,totalMs:3,maxMs:2}});});
