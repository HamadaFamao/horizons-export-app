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
