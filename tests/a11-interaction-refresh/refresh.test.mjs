import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startInteractionRefresh, readInteractionStatus } from '../../src/lib/interactionRefresh.js';
const flush = async () => { for (let i=0;i<8;i++) await Promise.resolve(); };
function harness(hidden=false) {
  const doc=new EventTarget(); doc.hidden=hidden;
  const win=new EventTarget(); const intervals=new Map(); let serial=0;
  const timers={setInterval(fn,ms){assert.equal(ms,15000);intervals.set(++serial,fn);return serial;},clearInterval(id){intervals.delete(id);}};
  const calls=[], values=[];
  const read=signal=>new Promise((resolve,reject)=>calls.push({resolve,reject,signal}));
  const stop=startInteractionRefresh({read,onValue:v=>values.push(v),documentTarget:doc,windowTarget:win,timers});
  return {calls,values,stop,intervals, tick(){for(const fn of intervals.values())fn();},
    hide(){doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));},
    show(){doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));},
    focus(){win.dispatchEvent(new Event('focus'));}};
}
test('mount immediately; interval exactly 15s; canonical false replaces true',async()=>{
 const h=harness(); assert.equal(h.calls.length,1);h.calls[0].resolve(true);await flush();
 h.tick();assert.equal(h.calls.length,2);h.calls[1].resolve(false);await flush();assert.deepEqual(h.values,[true,false]);h.stop();
});
test('hidden mount does not poll; visible return immediately resumes',async()=>{
 const h=harness(true);assert.equal(h.calls.length,0);assert.equal(h.intervals.size,0);h.focus();h.tick();assert.equal(h.calls.length,0);
 h.show();assert.equal(h.calls.length,1);h.calls[0].resolve(true);await flush();h.hide();assert.equal(h.intervals.size,0);h.tick();h.focus();assert.equal(h.calls.length,1);h.stop();
});
test('focus refresh and interval cannot overlap pending request',async()=>{
 const h=harness();h.focus();h.tick();h.tick();assert.equal(h.calls.length,1);
 h.calls[0].resolve(false);await flush();h.focus();assert.equal(h.calls.length,2);h.stop();
});
test('hide invalidates old response; visible return queues one fresh read',async()=>{
 const h=harness();h.hide();h.show();h.focus();assert.equal(h.calls.length,1);
 h.calls[0].resolve(true);await flush();assert.deepEqual(h.values,[]);assert.equal(h.calls.length,2);
 h.calls[1].resolve(false);await flush();assert.deepEqual(h.values,[false]);assert.equal(h.calls.length,2);h.stop();
});
test('response resolving hidden is ignored; return issues only one request',async()=>{
 const h=harness();h.hide();h.calls[0].resolve(true);await flush();assert.deepEqual(h.values,[]);
 h.show();h.calls[1].resolve(true);await flush();assert.equal(h.calls.length,2);assert.deepEqual(h.values,[true]);h.stop();
});
test('failure preserves last unavailable state and retries',async()=>{
 const h=harness();h.calls[0].resolve(false);await flush();h.tick();h.calls[1].reject(Error('network'));await flush();
 assert.deepEqual(h.values,[false]);h.tick();assert.equal(h.calls.length,3);h.stop();
});
test('failure also preserves last trusted available state',async()=>{
 const h=harness();h.calls[0].resolve(true);await flush();h.focus();h.calls[1].reject(Error('network'));await flush();
 assert.deepEqual(h.values,[true]);h.stop();
});
test('initial failure never publishes available',async()=>{
 const h=harness();h.calls[0].reject(Error('offline'));await flush();assert.deepEqual(h.values,[]);h.stop();
});
test('unmount aborts, clears timer/listeners and ignores response',async()=>{
 const h=harness();h.stop();assert.equal(h.calls[0].signal.aborted,true);assert.equal(h.intervals.size,0);
 h.calls[0].resolve(true);await flush();h.show();h.focus();h.tick();assert.equal(h.calls.length,1);assert.deepEqual(h.values,[]);
});
test('recipient/thread replacement cannot accept predecessor response',async()=>{
 const old=harness();old.stop();const next=harness();next.calls[0].resolve(false);old.calls[0].resolve(true);await flush();
 assert.deepEqual(old.values,[]);assert.deepEqual(next.values,[false]);next.stop();
});
function client(result) {return {rpc(name,args){assert.equal(name,'profile_interaction_status');assert.deepEqual(args,{p_id:'recipient'});return {abortSignal(signal){assert.ok(signal instanceof AbortSignal);return {maybeSingle:async()=>result};}};}};}
test('reader uses only canonical RPC and abort signal',async()=>{
 assert.equal(await readInteractionStatus(client({data:{interaction_available:true},error:null}),'recipient',new AbortController().signal),true);
 assert.equal(await readInteractionStatus(client({data:null,error:null}),'recipient',new AbortController().signal),false);
});
test('reader distinguishes RPC/malformed failures from canonical denial',async()=>{
 await assert.rejects(readInteractionStatus(client({data:null,error:Error('network')}),'recipient',new AbortController().signal));
 await assert.rejects(readInteractionStatus(client({data:{interaction_available:'true'},error:null}),'recipient',new AbortController().signal));
});
test('ChatPage active identity scope, reset, shared affordances; no profiles subscription',()=>{
 const s=fs.readFileSync(new URL('../../src/pages/ChatPage.jsx',import.meta.url),'utf8');
 assert.match(s,/if \(!currentUser\?\.id \|\| !recipientId \|\| !thread\?\.id\) return/);
 assert.match(s,/\[currentUser\?\.id, recipientId, thread\?\.id, routeParamId\]/);
 assert.match(s,/onValue: available => setOtherUserDND\(!available\)/);
 assert.doesNotMatch(s,/table: ['"]profiles['"]/);
 assert.match(s,/const isInputDisabled = !isChatUnlocked \|\| isBlocked \|\| blockedByOther \|\| otherUserDND/);
 assert.match(s,/disabled=\{isInputDisabled\}/);
 assert.match(s,/disabled=\{isInputDisabled \|\| isSending \|\| deliveryUncertain\}/);
 assert.match(s,/disabled=\{\(!inputValue.trim\(\) && !pendingContentShare\) \|\| isSending \|\| isInputDisabled\}/);
});

test('only intended ChatPage effect/import changes; original send and UI architecture exact',async()=>{
 const {execFileSync}=await import('node:child_process');
 const base=execFileSync('git',['show','d7e2c397ccc7b900562b85c2393b253b4a0101e9:src/pages/ChatPage.jsx'],{encoding:'utf8'}).replace(/\r\n/g,'\n');
 const current=fs.readFileSync(new URL('../../src/pages/ChatPage.jsx',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const strip=s=>s.replace(/^import .*profileInteraction.*;\n/m,'').replace(/^import .*interactionRefresh.*;\n/m,'').replace(/  \/\/ (?:Realtime is only an invalidation hint; private payload fields are not authority\.|Canonical interaction freshness only; no raw Profile events or authority\.)[\s\S]*?(?=\n\n  \/\/ ── Handlers)/,'');
 assert.equal(strip(current),strip(base));
});
