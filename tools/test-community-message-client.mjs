import {test} from 'node:test';
import assert from 'node:assert/strict';
import {communityMessageRequest,communityMessageError} from '../src/lib/communityGlobalMessage.js';
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};};
test('retry retains request across remount rather than double charging',()=>{const s=storage();const a=communityMessageRequest(s,'alice','room','hello',()=> 'request-a');const b=communityMessageRequest(s,'alice','room','hello',()=> 'request-b');assert.deepEqual(a,b);});
test('different accounts never share request IDs',()=>{const s=storage();assert.notEqual(communityMessageRequest(s,'alice','room','hello',()=> 'a').requestId,communityMessageRequest(s,'bob','room','hello',()=> 'b').requestId);});
test('changed message or room gets a new intent',()=>{const s=storage();communityMessageRequest(s,'a','room','hello',()=> 'a');assert.equal(communityMessageRequest(s,'a','room','next',()=> 'b').requestId,'b');assert.equal(communityMessageRequest(s,'a','other','next',()=> 'c').requestId,'c');});
test('storage unavailable still returns a request for in-memory retry',()=>{const s={getItem(){throw Error('denied');},setItem(){throw Error('denied');}};assert.equal(communityMessageRequest(s,'a','room','hello',()=> 'a').requestId,'a');});
test('database and network internals are not exposed to users',()=>{assert.ok(!communityMessageError({message:'relation secret_table missing'}).includes('secret_table'));assert.match(communityMessageError({message:'insufficient_coins'}),/100 Coins/);assert.match(communityMessageError({error:'cooldown'}),/five minutes/);});
