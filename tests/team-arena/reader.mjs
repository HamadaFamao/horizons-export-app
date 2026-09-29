import test from 'node:test';import assert from 'node:assert/strict';import {createArenaReader} from '../../src/lib/teamArenaPreparation.mjs';
const selection={pkId:'pk',revision:4,configRevision:2},model={version:1,presentationOnly:true,pkId:'pk',rosterRevision:4,configRevision:2,state:'media_pending',media:{state:'disabled'},battle:{state:'not_started'},scoring:{state:'inactive'},validForMs:3000};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
test('older success/failure cannot override newer read or a different selection',async()=>{
 const queue=[deferred(),deferred(),deferred()],r=createArenaReader({read:()=>queue.shift().promise,now:()=>100});r.select(selection);
 const first=queue[0],second=queue[1],third=queue[2],a=r.refresh(),b=r.refresh();second.resolve(model);assert.equal((await b).model,model);first.reject(Error('late'));assert.deepEqual(await a,{ignored:true});
 const c=r.refresh();r.select({...selection,revision:5});third.resolve(model);assert.deepEqual(await c,{ignored:true});
});
test('hidden/disposed generation ignores late responses, and fresh resume works',async()=>{
 const pending=deferred();let first=true;const r=createArenaReader({read:()=>first?(first=false,pending.promise):Promise.resolve(model),now:()=>100});r.select(selection);const a=r.refresh();r.invalidate();pending.resolve(model);assert.deepEqual(await a,{ignored:true});assert.equal((await r.refresh()).model,model);
});
test('uncertain, changed or expired response clears the presentation',async()=>{
 for(const patch of [{pkId:'other'},{rosterRevision:3},{configRevision:1},{presentationOnly:false},{media:{state:'ready'}},{battle:{state:'battle'}},{scoring:{state:'active'}},{validForMs:5000}]){const r=createArenaReader({read:async()=>({...model,...patch}),now:()=>100});r.select(selection);assert.equal((await r.refresh()).model,null);}
 let now=100;const r=createArenaReader({read:async()=>{now=3200;return model;},now:()=>now});r.select(selection);assert.equal((await r.refresh()).model,null);
 const bad=createArenaReader({read:async()=>{throw Error('denied');}});bad.select(selection);assert.equal((await bad.refresh()).model,null);
});
