import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createChatInvalidator,roomBroadcastFields,readCanonicalChat} from '../../src/lib/messageAuthority.js';
import {mergeMessage} from '../../src/lib/sharedContent.js';
let count=0;
const test=async(name,run)=>{await run();console.log('PASS '+name);count++;};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{resolve,reject,promise};};
const page=fs.readFileSync(new URL('../../src/pages/LiveRoomPage.jsx',import.meta.url),'utf8');
const chat=fs.readFileSync(new URL('../../src/pages/ChatPage.jsx',import.meta.url),'utf8');
const modal=fs.readFileSync(new URL('../../src/components/ChatGiftModal.jsx',import.meta.url),'utf8');
const helper=fs.readFileSync(new URL('../../src/lib/giftUIHelpers.js',import.meta.url),'utf8');
await test('spoofed hints have no direct authority; duplicate hints coalesce',async()=>{
 const wait=deferred();let calls=0,state={chat_disabled:false,messages:['trusted']};
 const gate=createChatInvalidator({roomId:'a',isCurrent:()=>true,read:()=>{calls++;return wait.promise;},apply:v=>{state=v;}});
 const one=gate.hint({room_id:'a',chat_disabled:true,messages:[]});const two=gate.hint({room_id:'a'});
 assert.equal(one,two);await Promise.resolve();assert.equal(calls,1);assert.deepEqual(state,{chat_disabled:false,messages:['trusted']});
 wait.resolve({chat_disabled:false,messages:['canonical']});await one;assert.deepEqual(state.messages,['canonical']);gate.stop();
});
for(const reason of ['room-change','leave','unmount','denied'])await test(reason+' response cannot replace trusted state',async()=>{
 const d=deferred();let current=true,applied=0;
 const g=createChatInvalidator({roomId:'a',isCurrent:()=>current,read:()=>d.promise,apply:()=>applied++});
 const p=g.hint({room_id:'a'});await Promise.resolve();
 if(reason==='room-change')current=false;else if(reason==='denied')d.reject(Error('42501'));else g.stop();
 if(reason!=='denied')d.resolve({chat_disabled:true});await p;assert.equal(applied,0);
});
await test('wrong or missing room ignored; re-entry new context works',async()=>{
 let n=0;const g=createChatInvalidator({roomId:'b',isCurrent:()=>true,read:async()=>true,apply:()=>n++});
 await g.hint({room_id:'a'});await g.hint({});assert.equal(n,0);await g.hint({room_id:'b'});assert.equal(n,1);g.stop();
});
await test('approved identity and protected fields filtered; lifecycle retained',()=>{
 const trusted={id:'a',owner_user_id:'host',chat_disabled:true};
 const safe=roomBroadcastFields({room_id:'a',id:'b',owner_user_id:'viewer',chat_disabled:false,gift_counters_reset_at:'future',messages:[],roomGiftMessages:[],is_active:false,background_url:'bg',action:'ban'});
 assert.deepEqual({...trusted,...safe},{...trusted,room_id:'a',is_active:false,background_url:'bg',action:'ban'});
});
await test('nested fields cannot flatten into protected state',()=>{
 const trusted={id:'a',owner_user_id:'host',chat_disabled:true};
 const next={...trusted,...roomBroadcastFields({settings:{chat_disabled:false},room:{id:'b'},chat_state:{chat_disabled:false}})};
 assert.equal(next.chat_disabled,true);assert.equal(next.id,'a');assert.equal(next.owner_user_id,'host');
 assert.doesNotMatch(page,/room\??\.settings\??\.chat_disabled|room\??\.room\??\.id/);
});
await test('canonical read admission before and after; exact room and Gift readback',async()=>{
 let admissions=0;const tables=[];
 const client={rpc:async()=>{admissions++;return{data:true};},from:name=>{tables.push(name);const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,gte:()=>q,single:async()=>({data:{id:'a',chat_disabled:true}}),then:resolve=>Promise.resolve({data:[{id:1}]}).then(resolve)};return q;}};
 assert.deepEqual(await readCanonicalChat(client,'a'),{chat_disabled:true,gifts:[{id:1}]});assert.equal(admissions,2);assert.deepEqual(tables,['live_rooms','v_live_room_gift_events_full']);
});
await test('canonical denial does not even query message state',async()=>{
 await assert.rejects(()=>readCanonicalChat({rpc:async()=>({data:false}),from:()=>{throw Error('unexpected');}},'a'),/admission denied/);
});
await test('actual handlers only invalidate protected state',()=>{
 for(const event of ['chat_cleared','chat_toggled']) {
  const start=page.indexOf('ch.on("broadcast", { event: "'+event+'" }');const block=page.slice(start,page.indexOf('});',start)+3);
  assert.match(block,/chatInvalidatorRef.current\?\.hint\(payload\)/);assert.doesNotMatch(block,/setMessages|setRoomGiftMessages|setRoom\(/);
 }
 assert.match(page,/\.\.\.roomBroadcastFields\(payload\)/);assert.doesNotMatch(page,/\.\.\.prev, \.\.\.payload/);
 assert.match(page,/const leaveRoomPresence = async \(\) => \{[\s\S]{0,180}chatInvalidatorRef.current\?\.stop\(\)/);
});
await test('Gift settlement UI never inserts a duplicate envelope',async()=>{
 for(const s of [helper,modal])assert.doesNotMatch(s,/insertGiftMessage|SENT_GIFT_JSON:/);
 const start=helper.indexOf('export async function handleGiftSendSuccess');const end=helper.indexOf('/**',start);
 const fn=new Function(helper.slice(start,end).replace('export ','')+';return handleGiftSendSuccess;')();
 let success=0,closed=0,wallet;
 await fn({result:{sender_wallet:{coins:5,gems:7}},showToast:()=>success++,setWallet:v=>wallet=v,setShowGiftModal:()=>closed++,language:'en',onGiftMessageCreated:()=>{throw Error('unexpected client row');}});
 assert.equal(success,1);assert.equal(closed,1);assert.equal(wallet.coins,5);
});
await test('all unverifiable legacy Gift bodies are ordinary; no fabricated type proof',()=>{
 assert.doesNotMatch(chat,/const isGift|CHAT_GIFT_PARSE_ERROR|✓ You sent a gift|includes\('SENT_GIFT|startsWith\('🎁/);
 assert.match(chat,/Legacy Gift bodies have no server-owned transaction linkage/);
});
await test('Realtime and refresh canonical Gift row dedupe without fake ids',()=>{
 const row={id:42,body:'SENT_GIFT_JSON:{"giftName":"Rose"}',sender_id:'sender'};
 const once=mergeMessage([],row);assert.equal(mergeMessage(once,{...row}).length,1);
 assert.doesNotMatch(chat,/sender_id === currentUser.id && !isGiftMessage/);
});
await test('optional note unavailable; settled modal callback cannot purchase twice',()=>{
 assert.match(modal,/Gift note \(temporarily unavailable\)/);assert.match(modal,/disabled\s+placeholder="Notes are temporarily unavailable/);
 assert.match(chat,/if \(giftData\?\.sent\) \{[\s\S]*?return;/);
 assert.match(modal,/if \(settled\) \{/);
});
console.log('COMPANION TOTAL '+count+' PASS');
