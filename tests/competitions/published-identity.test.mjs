import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createProtectedIdentitySource} from '../../src/features/competitions/protected-identity-source.js';

// Transport fixtures only: these tests do not assert real Auth, RLS or media authorization.
const viewer='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const cycle='33333333-3333-4333-8333-333333333333',asset='44444444-4444-4444-8444-444444444444';
const media='/competition-identity-media/'+cycle+'/sender/'+other+'/'+asset+'.png';
const uniqueMedia=i=>media.replace(other,'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'));
const origin='https://getfamo.com',service='https://wymywyrdahtahkfxxkkt.supabase.co';
const bundled=await build({stdin:{contents:"export {createPublicCompetitionRPC} from './src/features/competitions/public-rpc-api.js'; export {createCompetitionAdminAPI} from './src/features/competitions/admin-api.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.DEV':'false','import.meta.env.VITE_SUPABASE_URL':JSON.stringify(service),'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('public-test-key')}});
const {createPublicCompetitionRPC,createCompetitionAdminAPI}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const board={available:true,user_id:viewer,rows:[{user_id:other,rank:'1',score:'9007199254740993',rule_id:'tier',display_name:'raw profile',avatar_url:'https://unsafe.test/x.png'}],my_entry:{user_id:viewer,rank:'53',score:'1'},final:true};
const projection=(id=viewer)=>({available:true,viewer_id:id,identities:[{user_id:other,visible:true,display_name:' نور ',avatar_url:media,email:'must-not-leak'}]});
const source=(token='token-a',id=viewer)=>createProtectedIdentitySource({accessToken:token,viewerId:id,origin});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const png=()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10,0]),{headers:{'content-type':'image/png'}});
function mock(t,handler){t.mock.method(globalThis,'fetch',handler);}

for(const mode of ['sender','receiver'])test('published '+mode+' binds current identity without changing score or own rank',async t=>{
 const calls=[];mock(t,async(url,options)=>{calls.push({url,options});return url.startsWith(service)?json(board):json(projection());});
 const api=createPublicCompetitionRPC({accessToken:'token-a',userId:viewer,identitySource:source()});
 const result=await api.getLeaderboard(cycle,mode);
 assert.equal(result.rows[0].display_name,'نور');assert.equal(result.rows[0].email,undefined);
 assert.equal(result.rows[0].score,'9007199254740993');assert.equal(result.my_entry.rank,'53');assert.equal(result.final,true);
 assert.equal(result.identity_state,'available');assert.equal(calls.length,2);
 assert.equal(calls[1].url,origin+'/api/competitions/identity/competitions/'+cycle+'/leaderboards/'+mode+'/identities');
 assert.equal(calls[1].options.headers.Authorization,'Bearer token-a');assert.equal(calls[1].options.credentials,'omit');
 assert.equal(calls[1].options.cache,'no-store');assert.equal(calls[1].options.redirect,'error');assert.equal(calls[1].options.referrerPolicy,'no-referrer');
 assert.equal(calls[1].options.body,undefined); // Server derives participants; client sends no user directory query.
});

test('Admin uses the same projection and requires its existing server permissions',async t=>{
 mock(t,async(url,options)=>url.includes('competition_admin_settings')?json({code:'42501'},403):url.startsWith(service)?json(board):json(projection()));
 const denied=[];const api=createCompetitionAdminAPI({endpoint:'supabase-settings',accessToken:'token-a',userId:viewer,identitySource:source(),onDenied:s=>denied.push(s)});
 assert.equal((await api.getLeaderboard(cycle,'sender')).rows[0].display_name,'نور');
 await assert.rejects(api.getPermissions(),{status:403});assert.deepEqual(denied,[403]);
});

test('missing, signed-out, or foreign-viewer sources never disclose raw board identity',async t=>{
 let calls=0;mock(t,async()=>{calls++;return json(board);});
 for(const identitySource of [null,{viewerId:other,read:()=>assert.fail('foreign source called')}]){
  const api=createPublicCompetitionRPC({accessToken:'token-a',userId:viewer,identitySource});
  const r=await api.getLeaderboard(cycle,'sender');assert.equal(api.liveIdentities,false);assert.equal(r.rows[0].display_name,null);assert.equal(r.rows[0].avatar_url,null);
 }
 assert.equal(calls,2);
 const api=createPublicCompetitionRPC({identitySource:source()});assert.equal(api.liveIdentities,false);assert.equal(api.getCompetitorAvatar,null);
});

test('hidden/deleted/missing identity decisions have an indistinguishable opaque row',async t=>{
 let identities=[];mock(t,async url=>url.startsWith(service)?json(board):json({...projection(),identities}));
 const api=createPublicCompetitionRPC({accessToken:'token-a',userId:viewer,identitySource:source()});
 for(const next of [[],[{user_id:other,visible:false,reason:'blocked'}],[{user_id:other,visible:false,reason:'deleted'}]]){
  identities=next;const r=await api.getLeaderboard(cycle,'sender');assert.equal(r.rows[0].display_name,null);assert.equal(r.rows[0].avatar_url,null);assert.equal(r.rows[0].reason,undefined);
 }
});

test('foreign-viewer, duplicate and unexpected identity responses fail closed',async t=>{
 let reply;mock(t,async url=>url.startsWith(service)?json(board):json(reply));
 const api=createPublicCompetitionRPC({accessToken:'token-a',userId:viewer,identitySource:source()});
 for(const candidate of [projection(other),{...projection(),identities:[...projection().identities,...projection().identities]},{...projection(),identities:[{...projection().identities[0],user_id:asset}]}]){
  reply=candidate;const r=await api.getLeaderboard(cycle,'sender');assert.equal(r.identity_state,'unavailable');assert.equal(r.rows[0].display_name,null);
 }
});

test('a cancelled old account request cannot reattach after the next account resolves',async t=>{
 let release,entered;const ready=new Promise(r=>entered=r),wait=new Promise(r=>release=r);const controller=new AbortController();
 mock(t,async(url,options)=>url.startsWith(service)?json({...board,user_id:options.headers.Authorization==='Bearer token-b'?other:viewer}):json(projection(other)));
 const a=createPublicCompetitionRPC({accessToken:'token-a',userId:viewer,identitySource:{viewerId:viewer,read:async()=>{entered();await wait;return projection();}}});
 const b=createPublicCompetitionRPC({accessToken:'token-b',userId:other,identitySource:source('token-b',other)});
 const pending=a.getLeaderboard(cycle,'sender',{signal:controller.signal});await ready;controller.abort();
 await assert.rejects(pending,{name:'AbortError'});const fresh=await b.getLeaderboard(cycle,'receiver');release();assert.equal(fresh.rows[0].display_name,'نور');
});

test('token renewal creates an independent protected media credential',async t=>{
 const tokens=[];mock(t,async(url,options)=>{tokens.push(options.headers.Authorization);return png();});
 const before=source(),after=source('renewed');await before.getAvatar(media);await after.getAvatar(media);
 assert.deepEqual(tokens,['Bearer token-a','Bearer renewed']);
});

for(const status of [401,403])test('identity and media '+status+' invalidate the owning adapter',async t=>{
 mock(t,async url=>url.startsWith(service)?json(board):json({},status));const denied=[];
 const api=createPublicCompetitionRPC({accessToken:'token-a',userId:viewer,identitySource:source(),onDenied:s=>denied.push(s)});
 assert.equal((await api.getLeaderboard(cycle,'sender')).identity_state,'unavailable');
 await assert.rejects(api.getCompetitorAvatar(media),{status});assert.deepEqual(denied,[status,status]);
});

test('protected transport rejects off-origin endpoints, query credentials and invalid contexts before a request',async t=>{
 mock(t,()=>assert.fail('invalid request fetched'));
 for(const endpoint of ['https://other.test/api/competitions/identity','//other.test/api/competitions/identity','/api/competitions/identity?token=x','/api/competitions/identity#x','/auth/v1/logout','/__competition_local/api'])
  assert.throws(()=>createProtectedIdentitySource({accessToken:'token',viewerId:viewer,origin,endpoint}));
 const api=source();for(const path of ['https://getfamo.com'+media,media+'?token=x','/competition-identity-media/../secret.png',media.replace('.png','.svg')])assert.throws(()=>api.getAvatar(path));
 assert.throws(()=>api.read([other],{competitionId:'../private',mode:'sender'}));assert.throws(()=>api.read([other],{competitionId:cycle,mode:'other'}));
 assert.throws(()=>api.read(Array(52).fill(other),{competitionId:cycle,mode:'sender'}));
 const controller=new AbortController();controller.abort();await assert.rejects(api.getAvatar(media,{signal:controller.signal}),{name:'AbortError'});
});

test('protected PNG fetch bounds bytes, validates MIME/signature and rejects redirects/truncation',async t=>{
 let reply;mock(t,async()=>reply);const api=source();
 const bad=[new Response('html',{headers:{'content-type':'text/html'}}),new Response('not png',{headers:{'content-type':'image/png'}}),
  new Response(new Uint8Array(65537),{headers:{'content-type':'image/png'}}),new Response('x',{headers:{'content-type':'image/png','content-length':'65537'}}),
  new Response('x',{headers:{'content-type':'image/png','content-length':'8'}}),new Response('x',{headers:{'content-type':'image/png','content-length':'-1'}})];
 const redirect=png();Object.defineProperty(redirect,'redirected',{value:true});bad.push(redirect);
 for(const candidate of bad){reply=candidate;await assert.rejects(api.getAvatar(media));}
 reply=png();const result=await api.getAvatar(media);assert.equal(result.type,'image/png');assert.equal(result.size,9);
});

test('stream overflow cancels remaining bytes and metadata is also bounded',async t=>{
 let cancelled=false;mock(t,async()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(65537));},cancel(){cancelled=true;}}),{headers:{'content-type':'image/png'}}));
 await assert.rejects(source().getAvatar(media));assert.equal(cancelled,true);
 t.mock.restoreAll();mock(t,async()=>new Response(' '.repeat(262145),{headers:{'content-type':'application/json'}}));
 await assert.rejects(source().read([other],{competitionId:cycle,mode:'sender'}));
});

test('Top 50 plus own avatar complete without overflowing the identity service concurrency',async t=>{
 let active=0,peak=0,completed=0;mock(t,async()=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,1));active--;completed++;return png();});
 const api=source(),images=await Promise.all(Array.from({length:51},(_,i)=>api.getAvatar(uniqueMedia(i))));
 assert.equal(completed,51);assert.equal(images.length,51);assert.equal(peak,3);
});

test('account cancellation removes queued images and a new account owns an independent queue',async t=>{
 const releases=[],seen=[];mock(t,async(url,options)=>{seen.push(options.headers.Authorization);if(options.headers.Authorization==='Bearer token-a')await new Promise(r=>releases.push(r));return png();});
 const old=source(),fresh=source('token-b',other),controller=new AbortController();
 const pending=Promise.allSettled(Array.from({length:5},(_,i)=>old.getAvatar(uniqueMedia(i),{signal:controller.signal})));
 assert.equal(releases.length,3);controller.abort();assert.equal((await fresh.getAvatar(media)).type,'image/png');
 releases.forEach(r=>r());assert.ok((await pending).every(r=>r.status==='rejected'));
 assert.deepEqual(seen,['Bearer token-a','Bearer token-a','Bearer token-a','Bearer token-b']);
});
