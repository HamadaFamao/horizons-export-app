import fs from 'node:fs';import assert from 'node:assert/strict';import {build} from 'esbuild';
import {loadPublicIdentity,attachPublicIdentity,attachCommentIdentity,PUBLIC_IDENTITY_FIELDS} from '../../src/lib/publicIdentity.js';
const results=[];async function test(name,fn){await fn();results.push({name,result:'PASS'});console.log('PASS '+name);}
let calls=[],fail=false;
const identities=[{id:'a',name:'Alice',profile_id:100},{id:'b',name:'Bob',profile_id:200}];
const client = {
 from(table) {
  assert.equal(table,'v_user_profile_public');
  return { select(fields) {
   assert.equal(fields,PUBLIC_IDENTITY_FIELDS);
   return { async in(key,ids) {
    assert.equal(key,'id'); calls.push(ids);
    return fail ? {error:Error('denied')} : {data:identities.filter(x=>ids.includes(x.id))};
   }};
  }};
 }
};
await test('deduplication/empty input bounded requests',async()=>{assert.equal((await loadPublicIdentity(client,[])).size,0);assert.equal(calls.length,0);await loadPublicIdentity(client,['a','a',null,'b']);assert.deepEqual(calls,[['a','b']]);});
await test('large identity lists chunk at 100',async()=>{calls=[];await loadPublicIdentity(client,Array.from({length:205},(_,i)=>String(i)));assert.deepEqual(calls.map(x=>x.length),[100,100,5]);});
await test('row ordering counters and missing identity preserved',async()=>{const rows=[{id:8,user_id:'b',like_count:9},{id:7,user_id:'hidden',like_count:4},{id:6,user_id:'a',like_count:2}];const r=await attachPublicIdentity(client,rows);assert.deepEqual(r.map(x=>[x.id,x.like_count,x.profiles?.name??null]),[[8,9,'Bob'],[7,4,null],[6,2,'Alice']]);assert(!('profiles' in rows[0]));});
await test('reply authors separate from parent; thread content/order unchanged',async()=>{const rows=[{id:1,user_id:'a',content:'parent',replies:[{id:3,user_id:'b',content:'reply'},{id:2,user_id:'hidden',content:'second'}]}];const r=await attachCommentIdentity(client,rows);assert.equal(r[0].profiles.name,'Alice');assert.deepEqual(r[0].replies.map(x=>[x.id,x.content,x.profiles?.name??null]),[[3,'reply','Bob'],[2,'second',null]]);assert(!('profiles' in rows[0]));});
await test('referral label joins do not alter commission values',async()=>{const r=await attachPublicIdentity(client,[{id:1,referred_user_id:'b',commission_coins:77,commission_rate:0.03}],'referred_user_id');assert.equal(r[0].profiles.name,'Bob');assert.equal(r[0].commission_coins,77);assert.equal(r[0].commission_rate,0.03);});
await test('reader error propagates; no broad fallback',async()=>{fail=true;await assert.rejects(attachPublicIdentity(client,[{user_id:'a'}]),/denied/);fail=false;});
let log=[];globalThis.__a11client={rpc:async(name,args)=>{log.push([name,args]);return {data:name==='get_post_save_counts'?[{post_id:10,save_count:4}]:[{post_id:10,like_count:8,comment_count:3},{post_id:9,like_count:6,comment_count:2}]};},from:table=>{assert.notEqual(table,'profiles');assert.notEqual(table,'post_shares');let ids;const q={};for(const m of ['select','eq','in','lte','order','range'])q[m]=(...args)=>{log.push([table,m,...args]);if(m==='in')ids=args[1];return q;};q.then=(ok,bad)=>Promise.resolve({data:table==='posts'?[{id:10,user_id:'a',post_gifts:[{count:2}]},{id:9,user_id:'b',post_gifts:[{count:0}]}]:table==='v_user_profile_public'?identities.filter(x=>ids.includes(x.id)):table==='post_likes'?[{post_id:9}]:[]}).then(ok,bad);return q;}};
const built=await build({entryPoints:['src/lib/homeApi.js'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'local-client',setup(b){b.onResolve({filter:/supabaseClient/},()=>({path:'client',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const supabase=globalThis.__a11client;'}));}}]});const {loadHomePosts}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'));
await test('actual Home totals/own-like/identity/save/Gift count coexist',async()=>{const r=await loadHomePosts({offset:12,limit:2,userId:'self',before:'2026-10-05',postId:10});assert.deepEqual(r.posts.map(p=>[p.id,p.user_name,p.like_count,p.comment_count,p.is_liked]),[[10,'Alice',8,3,false],[9,'Bob',6,2,true]]);assert.equal(r.posts[0].save_count,4);assert.equal(r.posts[0].gift_count,2);assert.equal(r.hasMore,true);});
await test('actual Home filters ordering pagination unchanged',()=>{for(const x of [['posts','range',12,13],['posts','eq','is_public',true],['posts','eq','is_active',true],['posts','eq','visibility','public'],['posts','eq','id',10],['posts','lte','created_at','2026-10-05']])assert(log.some(y=>JSON.stringify(x)===JSON.stringify(y)));assert.deepEqual(log.filter(x=>x[0]==='posts'&&x[1]==='order').map(x=>x[2]),['created_at','id']);assert(!log.find(x=>x[0]==='posts'&&x[1]==='select')[2].includes('profiles'));});
await test('six consumers removed profile embeds; mutation and share contracts untouched',()=>{for(const file of ['src/lib/homeApi.js','src/components/profile/ProfileCollection.jsx','src/components/PostCard.jsx','src/components/AgentDashboard.jsx','src/pages/MatchesPage.jsx','src/pages/BlockedUsersPage.jsx']){const s=fs.readFileSync(file,'utf8');assert(!/profiles!|profiles:user_id|profiles:referred_user_id|profiles_user_[ab]:/.test(s),file);assert(!s.includes('add_post_share'),file);}const card=fs.readFileSync('src/components/PostCard.jsx','utf8');assert(card.includes("rpc('add_post_comment'"));assert(card.includes(".select('*, replies:post_comments(id, user_id, content, created_at)')"));});
delete globalThis.__a11client;fs.writeFileSync(new URL('./results.json',import.meta.url),JSON.stringify({results,scope:'Actual adapter execution with mocked SDK; not browser or Cloud acceptance'},null,2)+'\n');console.log(results.length+'/'+results.length+' PASS');
