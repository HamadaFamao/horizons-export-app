import test from 'node:test';
import assert from 'node:assert/strict';
import { giftRequest, giftRequestBatch } from '../src/lib/giftRequest.js';
import { roomLockRequest } from '../src/lib/roomLockRequest.js';
const values=new Map();
globalThis.sessionStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
test('uncertain gift result retains operation ID and does not confuse recipients',async()=>{
 const calls=[];let succeed=false;
 const client={rpc:async(name,payload)=>{calls.push({name,...payload});return succeed?{data:{result:{success:true},replayed:true},error:null}:{error:{message:'Network lost'},data:null};}};
 const payload={p_receiver_id:'receiver',p_gift_id:2};
 await giftRequest(client,'actor','send_profile_gift',payload);succeed=true;
 assert.equal((await giftRequest(client,'actor','send_profile_gift',payload)).replayed,true);
 assert.equal(calls[0].p_request_id,calls[1].p_request_id);
 await giftRequest(client,'actor','send_profile_gift',payload);
 assert.notEqual(calls[1].p_request_id,calls[2].p_request_id);
 assert.equal(calls[0].name,'send_gift_request');assert.equal(calls[0].p_operation,'profile');
});
test('gift payload ordering is stable across retries',async()=>{
 const calls=[];const client={rpc:async(_,p)=>{calls.push(p);return {error:{message:'Network'},data:null};}};
 await giftRequest(client,'actor2','send_post_gift',{p_post_id:3,p_gift_id:1});
 await giftRequest(client,'actor2','send_post_gift',{p_gift_id:1,p_post_id:3});
 assert.equal(calls[0].p_request_id,calls[1].p_request_id);
});
test('room gift helper uses current local auth session without trusting it for backend authorization',async()=>{
 const client={auth:{getSession:async()=>({data:{session:{user:{id:'actor3'}}}})},rpc:async(_,p)=>({data:{result:p.p_operation,replayed:false}})};
 assert.equal((await giftRequest(client,null,'frontend_send_live_room_gift',{p_room_id:'room',p_receiver_id:'receiver',p_gift_id:1})).data,'room');
});
test('room lock preserves uncertain operation and never stores the PIN',async()=>{
 const a=await roomLockRequest('actor','room',true,24,'7392');const b=await roomLockRequest('actor','room',true,24,'7392');
 assert.equal(a.id,b.id);assert.ok(!values.get('famo:room-lock:actor:room').includes('7392'));
 b.confirm();assert.notEqual((await roomLockRequest('actor','room',true,24,'7392')).id,b.id);
});
test('partial multi-recipient retry replays confirmed gifts instead of charging again',async()=>{
 const seen=new Set();let fail=true,charged=0,delivered=0;
 const client={rpc:async(_,p)=>{
  const replayed=seen.has(p.p_request_id);
  if(!replayed){seen.add(p.p_request_id);charged++;}
  if(p.p_payload.p_receiver_id==='second'&&fail)return {data:null,error:{message:'Response lost'}};
  return {data:{result:{success:true},replayed},error:null};
 }};
 const payloads=['first','second'].map(p_receiver_id=>({p_receiver_id,p_gift_id:1}));
 const options={balance:200,totalCost:200,onDelivered:()=>delivered++};
 await assert.rejects(()=>giftRequestBatch(client,'batch-actor','send_profile_gift',payloads,options),error=>error.message==='Response lost');
 assert.equal(charged,2);fail=false;
 await giftRequestBatch(client,'batch-actor','send_profile_gift',[...payloads].reverse(),{...options,balance:0});
 assert.equal(charged,2);assert.equal(delivered,1);
 await giftRequestBatch(client,'batch-actor','send_profile_gift',payloads,options);
 assert.equal(charged,4);
});
test('fresh multi-recipient intent still checks full estimated balance before sending',async()=>{
 let calls=0;const client={rpc:async()=>{calls++;}};
 await assert.rejects(()=>giftRequestBatch(client,'low-balance','send_profile_gift',[{p_receiver_id:'r',p_gift_id:1}],{balance:99,totalCost:100}),/Not enough coins/);
 assert.equal(calls,0);
});
test('concurrent duplicate multi-recipient submit runs one request per recipient',async()=>{
 let calls=0;const client={rpc:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,20));return {data:{result:{success:true},replayed:false}};}};
 const payloads=['a','b'].map(p_receiver_id=>({p_receiver_id,p_gift_id:1}));
 await Promise.all([giftRequestBatch(client,'concurrent','send_profile_gift',payloads),giftRequestBatch(client,'concurrent','send_profile_gift',[...payloads].reverse())]);
 assert.equal(calls,2);
});
