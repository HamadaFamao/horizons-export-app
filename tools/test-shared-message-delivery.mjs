import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { sharedContent, messageAttachment, mergeMessage } from '../src/lib/sharedContent.js';
import { readShareAttempt, createShareAttempt, clearShareAttempt, deliverSharedMessage } from '../src/lib/sharedMessageDelivery.js';
const content = { version: 1, kind: 'post', id: '60' };
const storage = () => { const data = new Map(); return { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) }; };
test('root cause: real installed Supabase RPC builder is thenable, not a Promise with catch', () => {
  const client = createClient('https://example.test', 'fixture', { auth: { persistSession: false } });
  const builder = client.rpc('add_post_share');
  assert.equal(typeof builder.then, 'function');
  assert.equal(typeof builder.catch, 'undefined');
  assert.throws(() => builder.catch(() => {}), TypeError);
});
test('new attachment references identity only; generated legacy share renders as a card', () => {
  assert.deepEqual(sharedContent({ ...content, caption: 'secret', media_url: 'private' }), content);
  assert.deepEqual(messageAttachment({ body: 'Famo post\nhttps://getfamo.com/post/60' }), { content, text: '' });
  assert.equal(messageAttachment({ body: 'Unrelated text https://getfamo.com/post/60' }), null);
  assert.equal(messageAttachment({ body: 'Famo post\nhttps://getfamo.com.evil.test/post/60' }), null);
  assert.deepEqual(messageAttachment({ shared_content: content, body: 'Hello\n\nFamo post\nhttps://getfamo.com/post/60' }), { content, text: 'Hello' });
});
test('invalid attachment IDs are rejected', () => {
  for (const value of [{kind:'post',id:'../admin'}, {kind:'post',id:'0'}, {kind:'room',id:'5'}, {kind:'live',id:'12'}]) assert.equal(sharedContent(value), null);
});
test('retry retains request identity and original payload until acknowledged', () => {
  const s = storage();
  const first = createShareAttempt('sender', 'thread', content, 'Hello', s);
  assert.deepEqual(readShareAttempt('sender','thread',s),first);
  assert.deepEqual(createShareAttempt('sender','thread',{...content,id:'61'},'changed',s),first);
  clearShareAttempt('sender','thread',s);
  assert.notEqual(createShareAttempt('sender','thread',content,'Hello',s).requestId,first.requestId);
  clearShareAttempt('sender','thread',s);
});
test('different actor/thread cannot reuse another pending request', () => {
  const s = storage();
  assert.notEqual(createShareAttempt('a','t',content,'',s).requestId,createShareAttempt('b','t',content,'',s).requestId);
  assert.equal(readShareAttempt('a','other',s),null);
  clearShareAttempt('a','t',s);clearShareAttempt('b','t',s);
});
test('unavailable sessionStorage cannot turn persistence acknowledgement into an error', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('storage blocked'); } });
  try {
    const attempt = createShareAttempt('private-browser','thread',content,'');
    assert.equal(readShareAttempt('private-browser','thread').requestId,attempt.requestId);
    assert.doesNotThrow(()=>clearShareAttempt('private-browser','thread'));
  } finally { if(descriptor) Object.defineProperty(globalThis,'sessionStorage',descriptor);else delete globalThis.sessionStorage; }
});
const client = (rpc, row) => ({ rpc, from: () => { const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:row})};return q; } });
test('successful thenable RPC is awaited without .catch error', async () => {
  const c = client(() => ({then: resolve => resolve({data:{message:{id:1}}})}));
  assert.equal((await deliverSharedMessage(c,'a','t',{requestId:'r',content,text:''})).id,1);
});
test('committed message with lost response is success after confirmation', async () => {
  const c = client(async()=>{throw new Error('network response lost');},{id:42});
  assert.equal((await deliverSharedMessage(c,'a','t',{requestId:'r',content,text:''})).id,42);
});
test('unconfirmed network outcome does not falsely claim persistence failure', async () => {
  const c = client(async()=>{throw new Error('offline');},null);
  await assert.rejects(()=>deliverSharedMessage(c,'a','t',{requestId:'r',content,text:''}), e => e.deliveryUncertain && !e.message.includes('Failed to send'));
});
test('backend rejection is distinguished from unconfirmed delivery', async () => {
  const c=client(async()=>({error:{code:'42501'}}),null);
  await assert.rejects(()=>deliverSharedMessage(c,'a','t',{requestId:'r',content,text:''}),e=>!e.deliveryUncertain);
});
test('Realtime before HTTP, HTTP before Realtime, numeric/string IDs render once', () => {
  assert.equal(mergeMessage(mergeMessage([], {id:42}),{id:'42'}).length,1);
  assert.equal(mergeMessage(mergeMessage([], {id:'42'}),{id:42}).length,1);
});
