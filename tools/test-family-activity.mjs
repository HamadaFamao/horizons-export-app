import test from 'node:test';
import assert from 'node:assert/strict';
import { watchFamilyActivity, unreadActivity, FAMILY_CHAT_PATH, FAMILY_EVENTS_PATH } from '../src/lib/familyActivity.js';
function fixture() {
  const pending=[],calls=[],states=[],listeners=new Map(); let tick,aborted=false;
  const page={hidden:false,addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n)};
  const view={...page,setInterval:f=>{tick=f;return 1;},clearInterval:()=>{},setTimeout:()=>2,clearTimeout:()=>{}};
  const client={rpc:(name,args)=>({abortSignal:signal=>{signal.addEventListener('abort',()=>{aborted=true;});calls.push({name,...args});return new Promise(resolve=>pending.push(resolve));}})};
  const controller=watchFamilyActivity({client,familyId:'family',onState:s=>states.push(s),page,view});
  return {controller,page,calls,states,listeners,tick:()=>tick(),aborted:()=>aborted,async reply(data,error=null){pending.shift()({data,error});await new Promise(r=>setImmediate(r));}};
}
const item={key:'meeting:1',version:'scheduled',kind:'meeting',unread:true};
test('activity badges count only unread items for their destination',()=>{
  const state={items:[item,{key:'message:2',kind:'message',unread:true},{key:'invitation:3',kind:'invitation',unread:true},{...item,unread:false}]};
  assert.equal(unreadActivity(state).length,3);assert.equal(unreadActivity(state,['meeting']).length,1);assert.equal(unreadActivity(state,['message','meeting']).length,2);
  assert.equal(FAMILY_CHAT_PATH,'/profile?space=family-chat');assert.equal(FAMILY_EVENTS_PATH,'/profile?space=family-events');
});
test('acknowledgements serialize after polls and retain exactly the observed version',async()=>{
  const f=fixture();f.controller.seen([item]);assert.equal(f.calls.length,1);
  await f.reply({items:[item]});assert.deepEqual(f.calls[1].p_seen,[{key:item.key,version:'scheduled'}]);
  f.tick();await f.reply({items:[{...item,version:'live'}]});assert.equal(f.calls[2].p_seen.length,0);await f.reply({items:[{...item,version:'live'}]});
  assert.equal(f.states.at(-1).items[0].version,'live');f.controller.stop();
});
test('hidden pages neither poll nor acknowledge; foreground resumes queued reads',async()=>{
  const f=fixture();await f.reply({items:[item]});f.page.hidden=true;f.controller.seen([item]);f.tick();assert.equal(f.calls.length,1);
  f.page.hidden=false;f.listeners.get('visibilitychange')();assert.equal(f.calls[1].p_seen.length,1);await f.reply({items:[]});f.controller.stop();
});
test('failed reads clear stale private data, retain pending acknowledgements and retry',async()=>{
  const f=fixture();await f.reply({items:[item]});f.controller.seen([item]);await f.reply(null,{message:'network'});
  assert.deepEqual(f.states.at(-1).items,[]);f.tick();assert.equal(f.calls[2].p_seen[0].key,item.key);await f.reply({items:[]});f.controller.stop();
});
test('unmount/account change aborts in-flight activity and ignores late responses',async()=>{
  const f=fixture();f.controller.stop();await f.reply({items:[item]});assert.equal(f.states.length,0);assert.equal(f.aborted(),true);assert.equal(f.listeners.size,0);
});
