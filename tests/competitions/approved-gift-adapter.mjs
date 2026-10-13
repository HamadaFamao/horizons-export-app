// Presentation race tests only. Authorization is tested against real providers separately.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import fs from 'node:fs';
import {createApprovedGiftActivityAdapter} from '../../src/lib/createApprovedGiftActivityAdapter.js';
import {approvedGlobalGiftActivity,installLocalApprovedGiftActivity} from '../../src/lib/approvedGlobalGiftActivity.js';
const results=[];const check=async(name,fn)=>{await fn();results.push({name,passed:true});console.log('PASS '+name);};
const id='00000000-0000-0000-0000-000000000001',id2='00000000-0000-0000-0000-000000000002';
const session=(user,n=1)=>({user:{id:user},access_token:'a.'+Buffer.from(JSON.stringify({session_id:user,iat:n})).toString('base64url')+'.b'});
function lab(){
 let auth,channel,resolveRead;const reads=[],channels=[],output=[],state={session:session('A')},removed=[];
 const client={supabaseUrl:'http://127.0.0.1:7777',auth:{onAuthStateChange(fn){auth=fn;return {data:{subscription:{unsubscribe(){state.stopped=true;}}}};},async getSession(){return {data:{session:state.session}};}},
  realtime:{async setAuth(){}},rpc(){reads.push(1);return new Promise(r=>resolveRead=r);},
  channel(){channel={on(_type,_filter,cb){this.cb=cb;return this;},subscribe(cb){this.status=cb;cb('SUBSCRIBED');}};channels.push(channel);return channel;},
  removeChannel(c){removed.push(c);return Promise.resolve();}};
 const adapter=createApprovedGiftActivityAdapter({client,origin:client.supabaseUrl,pollMs:60000});
 let resets=0;const stop=adapter.subscribe(p=>output.push(p),{onReset:()=>resets++});
 return {client,adapter,stop,output,reads,channels,removed,state,change:s=>{state.session=s;auth('SIGNED_IN',s);},
  resolve:data=>resolveRead({data}),resets:()=>resets};
}
const gift=(event=id)=>({event_id:'approved:'+event,source:'server-approved-gift-v1',ts:Date.now(),gift_name:'Synthetic'});
await check('deployment remains unavailable and cannot be locally enabled from a production entry',async()=>{
 assert.equal(approvedGlobalGiftActivity.status,'unavailable');assert.equal(approvedGlobalGiftActivity.publish,undefined);
 assert.throws(()=>installLocalApprovedGiftActivity({}),/local_gift_activity_entry_required/);
 assert.throws(()=>createApprovedGiftActivityAdapter({client:{supabaseUrl:'https://example.com'},origin:'http://127.0.0.1:7777'}),/local_gift_activity_origin_required/);
});
await check('opaque Realtime data causes a server read; never renders its payload',async()=>{
 const t=lab();try{await delay(0);t.resolve([]);await delay(0);
  t.channels.at(-1).cb({new:{id,sender_name:'FORGED',gift_name:'FORGED'}});
  assert.equal(t.output.length,0);t.resolve([gift()]);await delay(0);assert.equal(t.output[0].gift_name,'Synthetic');
 }finally{t.stop();}
});
await check('account change discards an old in-flight response and resets presentation',async()=>{
 const t=lab();try{await delay(0);const old=t.resolve;t.change(session('B'));old([gift()]);await delay(0);
  assert.equal(t.output.length,0);assert.ok(t.resets()>=2);assert.ok(t.removed.length);
  t.resolve([gift(id2)]);await delay(0);assert.equal(t.output[0].event_id,'approved:'+id2);
 }finally{t.stop();}
});
await check('token refresh preserves event deduplication and removes the old channel',async()=>{
 const t=lab();try{await delay(0);t.resolve([gift()]);await delay(0);
  t.change(session('A',2));await delay(0);t.resolve([gift()]);await delay(0);
  assert.equal(t.output.length,1);assert.equal(t.channels.length,2);assert.equal(t.removed.length,1);
 }finally{t.stop();}
});
await check('logout and unsubscribe reject late responses',async()=>{
 const t=lab();await delay(0);t.change(null);t.resolve([gift()]);await delay(0);assert.equal(t.output.length,0);
 t.stop();assert.equal(t.state.stopped,true);
});
await check('stale and invalid DTOs are not displayed',async()=>{
 const t=lab();try{await delay(0);t.resolve([{...gift(),ts:Date.now()-16000},{...gift(id2),source:'client-broadcast'}]);await delay(0);assert.equal(t.output.length,0);}finally{t.stop();}
});
fs.mkdirSync('docs/competitions/evidence/approved-gift-realtime-2026-10-13',{recursive:true});
fs.writeFileSync('docs/competitions/evidence/approved-gift-realtime-2026-10-13/adapter.json',JSON.stringify({scope:'presentation unit tests, not Security evidence',results},null,2));
