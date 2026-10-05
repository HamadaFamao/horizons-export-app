import assert from 'node:assert/strict';
import {loadPostEngagement,mergePostEngagement} from '../../src/lib/postEngagement.js';
let calls=[];let fail=false;
const client={
 rpc:async(name,args)=>{calls.push([name,args]);return fail?{error:Error('unavailable')}:{data:args.p_post_ids.filter(id=>id!=='99').map(id=>({post_id:id,like_count:'7',comment_count:'3'}))};},
 from:table=>{
  assert.equal(table,'post_likes');
  return {select:fields=>{
   assert.equal(fields,'post_id');
   return {eq:(field,id)=>{
    assert.equal(field,'user_id');assert.equal(id,'self');
    return {in:async(_field,ids)=>({data:ids.includes('1')?[{post_id:1}]:[]})};
   }};
  }};
 }
};
let tests=0;const test=async(name,fn)=>{await fn();tests++;console.log('PASS FRONTEND '+name);};
await test('total counts separate from own-like',async()=>{const rows=await loadPostEngagement(client,[1,2],'self');assert.deepEqual(rows.get('1'),{like_count:7,comment_count:3,is_liked:true});assert.equal(rows.get('2').is_liked,false);});
await test('anonymous counts require no like row request',async()=>{assert.equal((await loadPostEngagement({...client,from:()=>assert.fail('anonymous own-row query')},[1],null)).get('1').like_count,7);});
await test('deduplicates IDs',async()=>{calls=[];await loadPostEngagement(client,[1,'1',2],null);assert.deepEqual(calls[0][1].p_post_ids,['1','2']);});
await test('chunks at server limit',async()=>{calls=[];await loadPostEngagement(client,Array.from({length:205},(_,i)=>i+1),null);assert.deepEqual(calls.map(c=>c[1].p_post_ids.length),[100,100,5]);});
await test('empty input makes no request',async()=>{calls=[];assert.equal((await loadPostEngagement(client,[],null)).size,0);assert.equal(calls.length,0);});
await test('omitted visibility result never becomes false zero',async()=>{const map=await loadPostEngagement(client,[1,99,2],null);assert.deepEqual(mergePostEngagement([{id:2},{id:99},{id:1}],map).map(p=>p.id),[2,1]);});
await test('reader failure not masked as empty counts',async()=>{fail=true;await assert.rejects(loadPostEngagement(client,[1],null),/unavailable/);fail=false;});
await test('preserves post identity/presentation/order',async()=>{const row={id:1,caption:'original',is_saved:true};assert.deepEqual(mergePostEngagement([row],new Map([['1',{like_count:7,comment_count:3,is_liked:false}]])),[{...row,like_count:7,comment_count:3,is_liked:false}]);});
console.log(`FRONTEND TOTAL ${tests} PASS`);
