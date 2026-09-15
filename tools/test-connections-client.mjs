import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync('src/lib/connections.js','utf8').replace(/^import .*;\r?\n/gm,'').replaceAll('export ','');
function fixture(){
 const win=new EventTarget(),doc=new EventTarget();doc.hidden=false;
 const jobs=new Map(),channels=[],calls=[];let seq=0,response={data:{success:true,following:true}};
 const supabase={rpc:async(...args)=>{calls.push(args);return response;},channel:()=>{const ch={on(_event,filter,fn){ch.filter=filter;ch.receive=fn;return ch;},subscribe(fn){ch.status=fn;return ch;}};channels.push(ch);return ch;},removeChannel:async ch=>{ch.removed=true;}};
 const later=(fn,delay)=>{jobs.set(++seq,{fn,delay});return seq;},clear=id=>jobs.delete(id);
 const api=new Function('supabase','window','document','setTimeout','clearTimeout','setInterval','clearInterval','crypto',source+';return {connectionCommand,setConnectionFollow,watchConnections,connectionError};')(supabase,win,doc,later,clear,later,clear,{randomUUID:()=>String(seq)});
 return{...api,win,doc,jobs,channels,calls,respond:r=>response=r,flush:async delay=>{const selected=[...jobs].filter(([,j])=>j.delay===delay);for(const[id,j]of selected){jobs.delete(id);await j.fn();}}};
}
test('Follow sends desired state, not a toggle, and announces only successful mutations',async()=>{const f=fixture();let n=0;f.win.addEventListener('famo:connections',()=>n++);await f.setConnectionFollow('peer',false);assert.deepEqual(f.calls[0],['connections_v1',{p_action:'follow',p_body:{target:'peer',following:false}}]);assert.equal(n,1);f.respond({error:{message:'denied'}});await assert.rejects(()=>f.setConnectionFollow('peer',true),/denied/);assert.equal(n,1);});
test('Invalid RPC responses fail closed',async()=>{const f=fixture();f.respond({data:null});await assert.rejects(()=>f.connectionCommand('list'),/invalid_response/);});
test('Realtime is filtered, debounced and catches up after subscription',async()=>{const f=fixture();let n=0;const stop=f.watchConnections(['a','b','a'],()=>n++);assert.equal(f.channels[0].filter.filter,'user_id=in.(a,b)');f.channels[0].status('SUBSCRIBED');f.channels[0].receive();f.channels[0].receive();await f.flush(100);assert.equal(n,1);stop();assert.equal(f.channels[0].removed,true);assert.equal(f.jobs.size,0);});
test('Failed Realtime channel reconnects and refreshes after reconnect',async()=>{const f=fixture();let n=0;const stop=f.watchConnections(['a'],()=>n++);f.channels[0].status('CHANNEL_ERROR');await f.flush(1000);assert.equal(f.channels.length,2);assert.equal(f.channels[0].removed,true);f.channels[1].status('SUBSCRIBED');await f.flush(100);assert.equal(n,1);stop();});
test('Hidden tabs avoid polling and resume on foreground or connectivity',async()=>{const f=fixture();let n=0;const stop=f.watchConnections(['a'],()=>n++);f.doc.hidden=true;f.channels[0].receive();await f.flush(100);assert.equal(n,0);f.doc.hidden=false;f.doc.dispatchEvent(new Event('visibilitychange'));f.win.dispatchEvent(new Event('online'));await f.flush(100);assert.equal(n,1);stop();});
test('Unmount cancels retry and local event listeners',async()=>{const f=fixture();const stop=f.watchConnections(['a'],()=>assert.fail('late refresh'));f.channels[0].status('TIMED_OUT');stop();f.win.dispatchEvent(new Event('famo:connections'));assert.equal(f.jobs.size,0);await f.flush(1000);assert.equal(f.channels.length,1);});
