import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCompetitorIdentities,normalizeCompetitorIdentities,safeCompetitorAvatar,redactCompetitorIdentities} from '../../src/features/competitions/identities.js';
const board={available:true,rows:[{user_id:'a',rank:'1',score:'9007199254740993',rule_id:'tier',display_name:'raw must disappear',avatar_url:'https://untrusted.invalid/a.png'}],
 my_entry:{user_id:'me',rank:'53',score:'1'},final:true};
const response=identities=>({available:true,viewer_id:'me',identities});
const person={user_id:'a',visible:true,display_name:'  نور  ',avatar_url:'/competition-identity-media/nour.svg',email:'never-return@example.test',coins:999};
const source=value=>({viewerId:'me',read:async()=>value});
test('missing authority fails closed while exact ranks, scores and own row remain',async()=>{
 const result=await readCompetitorIdentities(board,{viewerId:'me'});
 assert.equal(result.identity_state,'unavailable');assert.equal(result.rows[0].display_name,null);
 assert.equal(result.rows[0].score,'9007199254740993');assert.equal(result.my_entry.rank,'53');assert.equal(result.final,true);
});
test('visible identities are a whitelist and requested only for visible rows plus own rank',async()=>{
 let ids;const result=await readCompetitorIdentities(board,{viewerId:'me',source:{viewerId:'me',read:async requested=>{ids=requested;return response([person]);}}});
 assert.deepEqual(ids,['a','me']);assert.equal(result.rows[0].display_name,'نور');
 assert.equal(result.rows[0].avatar_url,person.avatar_url);assert.equal(result.my_entry.display_name,null);
 assert.equal(result.rows[0].email,undefined);assert.equal(result.rows[0].coins,undefined);
});
test('blocked, deleted and missing decisions have one indistinguishable opaque presentation',()=>{
 for(const identities of [[],[{...person,visible:false,reason:'blocked'}],[{...person,visible:false,reason:'deleted'}]])
  assert.equal(normalizeCompetitorIdentities(response(identities),['a'],'me').size,0);
});
test('foreign viewer, foreign IDs, duplicate IDs and overlong projections fail closed',async()=>{
 for(const value of [{...response([person]),viewer_id:'other'},response([{...person,user_id:'foreign'}]),response([person,person]),{available:false}]){
  const r=await readCompetitorIdentities(board,{viewerId:'me',source:source(value)});
  assert.equal(r.identity_state,'unavailable');assert.equal(r.rows[0].display_name,null);
 }
});
test('source bound to another account is never invoked',async()=>{
 const r=await readCompetitorIdentities(board,{viewerId:'me',source:{viewerId:'other',read:()=>{throw Error('must not run');}}});
 assert.equal(r.identity_state,'unavailable');
});
test('unsafe media and third-party tracking URLs are rejected; approved origins need explicit opt in',()=>{
 for(const url of ['//evil.invalid/a.png','javascript:alert(1)','data:image/svg+xml,a','http://example.test/a.png',
  'https://evil.invalid/a.png','/auth/v1/logout','/competition-identity-media/../secret.png','/competition-identity-media/%2e%2e/a.png',
  '/competition-identity-media/a.svg?secret=1','https://name:pass@media.test/a.png'])
  assert.equal(safeCompetitorAvatar(url),null,url);
 assert.equal(safeCompetitorAvatar('/competition-identity-media/nour.svg'),'/competition-identity-media/nour.svg');
 assert.equal(safeCompetitorAvatar('https://media.test/a.png',['https://media.test']),'https://media.test/a.png');
});
test('blank, overlong and directional control names do not leak an avatar',()=>{
 for(const name of ['', ' '.repeat(5),'x'.repeat(161),'ab\u202eexe','a\nname'])
  assert.equal(normalizeCompetitorIdentities(response([{...person,display_name:name}]),['a'],'me').size,0);
});
test('identity read failure preserves rankings without retaining personal details',async()=>{
 const r=await readCompetitorIdentities(board,{viewerId:'me',source:{viewerId:'me',read:async()=>{throw Error('unavailable');}}});
 assert.deepEqual(r.rows,redactCompetitorIdentities(board).rows);assert.equal(r.identity_state,'unavailable');
});
test('cancellation rejects even when a source ignores AbortSignal; late completion cannot reattach',async()=>{
 let release,entered;const ready=new Promise(r=>entered=r),wait=new Promise(r=>release=r),controller=new AbortController();
 const pending=readCompetitorIdentities(board,{viewerId:'me',signal:controller.signal,source:{viewerId:'me',read:async()=>{entered();await wait;return response([person]);}}});
 await ready;controller.abort();await assert.rejects(pending,{name:'AbortError'});release();
});
test('identity source session denial invalidates its owning read session',async()=>{
 for(const status of [401,403]){
  let denied;
  const r=await readCompetitorIdentities(board,{viewerId:'me',onDenied:s=>{denied=s;},source:{viewerId:'me',read:async()=>{throw Object.assign(Error('Denied'),{status});}}});
  assert.equal(denied,status);assert.equal(r.identity_state,'unavailable');
 }
});
test('timeout falls back to opaque identities without waiting indefinitely for a source',async()=>{
 const r=await readCompetitorIdentities(board,{viewerId:'me',source:{viewerId:'me',read:()=>new Promise(()=>{})}});
 assert.equal(r.identity_state,'unavailable');assert.equal(r.rows[0].display_name,null);
});
test('Top 50 plus own rank is the maximum batch and self duplicate is deduplicated',async()=>{
 let ids;const rows=Array.from({length:50},(_,n)=>({user_id:'u'+n,rank:String(n+1),score:'1'}));
 await readCompetitorIdentities({...board,rows,my_entry:rows[0]},{viewerId:'me',source:{viewerId:'me',read:async a=>{ids=a;return response([]);}}});
 assert.equal(ids.length,50);
 const r=await readCompetitorIdentities({...board,rows:[...rows,{user_id:'extra1'},{user_id:'extra2'}]},{viewerId:'me',source:source(response([]))});
 assert.equal(r.identity_state,'unavailable');
});
test('visible identities with profile_hidden keep display name and avatar while blocking profile link',()=>{
 const map=normalizeCompetitorIdentities(response([{...person,profile_hidden:true}]),['a'],'me');
 assert.equal(map.get('a').display_name,'نور');
 assert.equal(map.get('a').avatar_url,person.avatar_url);
 assert.equal(map.get('a').profile_hidden,true);
 assert.equal(map.get('a').profile_path,null);
});
