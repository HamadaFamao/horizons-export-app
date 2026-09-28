import test from 'node:test';
import assert from 'node:assert/strict';
import {sharedControl} from '../../supabase/functions/_shared/pk-shared-control.mjs';

const e={id:'export-a',pk_id:'pk-a',generation:9,roster_revision:2,room_name:'unique-export-a'};
const s={slot:1,source_epoch:3,broadcast_id:'original-a',host_id:'actor-a',host_identity:'host-a',host_sid:'PA_a',publications:[]};

test('ambiguous removal targets only the export and persists unknown; retry never resends',async()=>{
 let state='RESERVED';const calls=[];
 const db=async(action,b)=>{
  if(action==='prepare')return {state};
  if(action==='dispatch'){state='DISPATCHED';return {dispatchKey:'key'};}
  if(action==='unknown'){assert.equal(b.chain.generation,9);state='UNKNOWN';return {};}
  throw Error('unexpected '+action);
 };
 const c=sharedControl({db,provider:async(action,b)=>{calls.push({action,b});throw Error('lost ACK');}});
 await assert.rejects(c.execute(e,s,'REMOVE','op-a'),/lost ACK/);
 await assert.rejects(c.execute(e,s,'REMOVE','op-a'),/unresolved/);
 assert.deepEqual(calls,[{action:'RemoveParticipant',b:{room:e.room_name,identity:s.host_identity}}]);
 assert.equal(state,'UNKNOWN');
});

test('provider ACK followed by database outage leaves dispatch fenced without replay',async()=>{
 let state='RESERVED',calls=0;
 const c=sharedControl({db:async action=>{
  if(action==='prepare')return {state};
  if(action==='dispatch'){state='DISPATCHED';return {dispatchKey:'key'};}
  if(action==='result')throw Error('database unavailable');
  throw Error('unexpected '+action);
 },provider:async()=>{calls++;}});
 await assert.rejects(c.execute(e,s,'REMOVE','op-a'),/database unavailable/);
 await assert.rejects(c.execute(e,s,'REMOVE','op-a'),/unresolved/);
 assert.equal(calls,1);assert.equal(state,'DISPATCHED');
});

test('fresh source/session mismatch never dispatches forwarding',async()=>{
 let reads=0,forward=0,unknown=0;
 const c=sharedControl({db:async action=>{
  if(action==='authorize_source')return {};
  if(action==='prepare')return {state:'RESERVED'};
  if(action==='dispatch')return {dispatchKey:'key'};
  if(action==='unknown'){unknown++;return {};}
  throw Error('unexpected '+action);
 },provider:async action=>{
  if(action==='GetParticipant')return {identity:s.host_identity,sid:++reads===1?'PA_old':'PA_new',tracks:[]};
  if(action==='ForwardParticipant')forward++;
 }});
 await assert.rejects(c.execute(e,{...s,state:'EMPTY'},'FORWARD','op-a'),/source_changed/);
 assert.equal(forward,0);assert.equal(unknown,1);
});

test('ambiguous export deletion never marks capacity/resources closed',async()=>{
 const actions=[];
 const c=sharedControl({db:async a=>{actions.push(a);},provider:async(a,b)=>{
  assert.equal(a,'DeleteRoom');assert.equal(b.room,e.room_name);throw Error('unknown deletion');
 }});
 await assert.rejects(c.close(e),/unknown deletion/);assert.deepEqual(actions,['closing']);
});
