import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createIdentityTransport} from '../../server/security/hosted-candidate/identity-transport.mjs';
import {readIdentityStream} from '../../src/features/competitions/protected-identity-stream.js';
import {createRESTMemberCaller,createRESTMediaReader} from '../../server/security/rest-candidate/rest-client.mjs';
import {createProtectedIdentitySource} from '../../src/features/competitions/protected-identity-source.js';
import {normalizeCompetitorIdentities,redactCompetitorIdentities} from '../../src/features/competitions/identities.js';
import {createPodiumReader} from '../../server/security/rest-candidate/podium-reader.mjs';
const cycle='22222222-2222-4222-8222-222222222222',viewer='11111111-1111-4111-8111-111111111111';
const ids=Array.from({length:6},(_,i)=>'33333333-3333-4333-8333-'+String(i+1).padStart(12,'0'));
const src=i=>`/competition-identity-media/${cycle}/sender/${ids[i]}/44444444-4444-4444-8444-444444444444.png`;
const value=()=>({available:true,viewer_id:viewer,identities:ids.map((user_id,i)=>({user_id,visible:true,display_name:'Synthetic',avatar_url:src(i)}))});
const png=fs.readFileSync(new URL('./tab-speed-preview/candidate.png',import.meta.url));
const accept='application/vnd.famo.identity-preview+json';
async function run({deny=false,slow=false,wrongViewer=false,negotiated=true,missing=false,finalHidden=false,progressive=false}={}){
 const calls=[],p={userId:viewer,sessionId:'session',expiresAt:2000000000};let read=false;
 const readMedia=createRESTMediaReader({seriesId:cycle,verify:async()=>p,rpc:async(_,a)=>{calls.push(a.p_input.target);return deny&&read?null:{kind:'profile',asset_id:a.p_input.asset,reference:a.p_input.target}}});
 const h=createIdentityTransport({call:async(a,b,c,options)=>{options.onAuthorizedRead?.(value());await new Promise(r=>setTimeout(r,10));return finalHidden?{...value(),identities:[]}:value()},readMedia,readPodium:async()=>({user_id:wrongViewer?ids[0]:viewer,rows:[{user_id:ids[4],rank:'1'},{user_id:ids[2],rank:2},{user_id:ids[5],rank:3},{user_id:ids[0],rank:4}]}),store:{},profileStore:{read:async()=>{read=true;if(slow)await new Promise(r=>setTimeout(r,1600));if(missing)throw Error('storage');return png}},origin:'https://getfamo.com',validateRequest:()=>true});
 let body,status,headers={},ended,lines='',firstAt;const start=performance.now();
 await h({url:`/api/competitions/identity/competitions/${cycle}/leaderboards/sender/identities`,method:'GET',headers:{authorization:'Bearer fixture',...(negotiated?{accept:progressive?'application/vnd.famo.identity-progressive+json':accept}:{})}},{destroyed:false,setHeader:(k,v)=>headers[k]=v,writeHead:(s,h)=>{status=s;Object.assign(headers,h)},write:b=>{lines+=b;firstAt??=performance.now()-start;},end:b=>{if(b)body=JSON.parse(b);ended=performance.now()-start}});
 if(lines){const frames=lines.trim().split('\n').map(x=>JSON.parse(x));body={...frames[0],avatar_previews:frames.slice(1).filter(x=>x.data)};}return{body,status,headers,calls,ended,lines,firstAt};
}
test('bundle uses ranked top three, not UUID order, and retains image before/after fences',async()=>{
 const r=await run();assert.equal(r.status,200);assert.equal(r.headers['Cache-Control'],'private, no-store');assert.match(r.headers.Vary,/Accept/);
 assert.deepEqual(new Set(r.body.avatar_previews.map(x=>x.src)),new Set([src(4),src(2),src(5)]));assert.equal(r.calls.length,6);assert(r.calls.every(id=>[ids[4],ids[2],ids[5]].includes(id)));
});
for(const opts of [{deny:true},{missing:true},{wrongViewer:true}])test('denied/replaced/missing/wrong-viewer previews cannot disclose bytes '+JSON.stringify(opts),async()=>{const r=await run(opts);assert.deepEqual(r.body.avatar_previews,[]);});
test('legacy JSON never starts image work',async()=>{const r=await run({negotiated:false});assert.equal(r.body.avatar_previews,undefined);assert.equal(r.calls.length,0)});
test('slow image does not hold metadata; every image streams only after its fences',async()=>{const r=await run({slow:true});assert(r.firstAt<500);assert(r.ended>=1600);});
test('preparation cannot bypass final metadata privacy decision',async()=>{const r=await run({finalHidden:true});assert.deepEqual(r.body.identities,[]);assert.deepEqual(r.body.avatar_previews,[]);assert(r.calls.length>0)});
test('stream delivers names before bytes, no cross-request Blob cache; redaction clears previews',async t=>{
 const r=await run();let release;const firstLine=r.lines.slice(0,r.lines.indexOf('\n')+1),tail=r.lines.slice(firstLine.length);const encoder=new TextEncoder();
 t.mock.method(globalThis,'fetch',async()=>new Response(new ReadableStream({start(c){c.enqueue(encoder.encode(firstLine));release=()=>{c.enqueue(encoder.encode(tail));c.close()}}}),{headers:{'content-type':'application/x-ndjson'}}));
 const s=createProtectedIdentitySource({viewerId:viewer,accessToken:'fixture',origin:'https://getfamo.com'}),signal=new AbortController();
 const v=await s.read(ids,{signal:signal.signal,competitionId:cycle,mode:'sender'});signal.abort();const rows=normalizeCompetitorIdentities(v,ids,viewer);
 assert(rows.get(ids[4]).avatar_preview instanceof Promise);let received=false;const bytes=rows.get(ids[4]).avatar_preview.then(b=>{received=true;return b});await Promise.resolve();assert.equal(received,false);release();assert.equal((await bytes).type,'image/webp');
 assert.equal(redactCompetitorIdentities({rows:[rows.get(ids[4])]}).rows[0].avatar_preview,null);
});
for(const mutation of ['viewer','opaque','oversize','invalid','wrongSource','truncated','duplicate','overflow'])test('stream rejects invalid preview '+mutation,async()=>{
 const r=await run(),lines=r.lines.trim().split('\n').map(x=>JSON.parse(x));const target=lines[0].identities.find(x=>x.avatar_url===lines[1].src);
 if(mutation==='viewer')lines[0].viewer_id=ids[0];if(mutation==='opaque')target.visible=false;if(mutation==='oversize')lines[1].data='a'.repeat(21849);if(mutation==='invalid')lines[1].data='not/webp';if(mutation==='wrongSource')lines[1].src=src(0).replace('/sender/','/receiver/');if(mutation==='duplicate')lines.push(lines[1]);
 let text=lines.map(x=>JSON.stringify(x)+'\n').join('');if(mutation==='truncated')text=text.slice(0,-1);if(mutation==='overflow')text+='a'.repeat(262144);
 const stream=readIdentityStream(new Response(text),{viewerId:viewer});await assert.rejects(stream.done);await stream.metadata.catch(()=>{});
});
test('metadata preparation occurs only after successful first checks and retains final checks',async()=>{
 let providers=0,rpcs=0,prepared=false;const p={userId:viewer,sessionId:'s',expiresAt:2000000000};
 const call=createRESTMemberCaller({seriesId:cycle,verify:async()=>{providers++;return p},rpc:async()=>{rpcs++;if(rpcs===2){assert(prepared);throw Object.assign(Error('revoked'),{status:403})}return value()}});
 await assert.rejects(call('Bearer member','identities',{}, {onAuthorizedRead:()=>{assert.equal(providers,2);assert.equal(rpcs,1);prepared=true}}));assert.equal(providers,3);assert.equal(rpcs,2);
});
test('podium hint reader uses original member and fixed read-only RPC with no redirects/cache',async()=>{
 const reader=createPodiumReader({publishableKey:'sb_publishable_fixture'},async(u,o)=>{assert.equal(u,'https://wymywyrdahtahkfxxkkt.supabase.co/rest/v1/rpc/competition_public_read');assert.equal(o.headers.Authorization,'Bearer member');assert.equal(o.cache,'no-store');assert.equal(o.redirect,'error');assert.deepEqual(JSON.parse(o.body),{p_op:'leaderboard',p_input:{competitionId:cycle,mode:'sender'}});return Response.json({available:true,rows:[]})});assert.deepEqual(await reader('Bearer member',cycle,'sender'),{available:true,rows:[]});
});
test('oversized or redirected public hint cannot enable previews',async()=>{
 const reader=createPodiumReader({publishableKey:'sb_publishable_fixture'},async()=>new Response('a'.repeat(65537)));await assert.rejects(reader('Bearer member',cycle,'sender'));
});

test('three prepared photos reserve existing service capacity; excess requests cannot amplify work',async()=>{
 let release;const gate=new Promise(r=>release=r);let reads=0;
 const h=createIdentityTransport({call:async(a,b,c,o)=>{o?.onAuthorizedRead?.(value());return value()},readPodium:async()=>({user_id:viewer,rows:ids.slice(0,3).map((user_id,i)=>({user_id,rank:String(i+1)}))}),readMedia:async()=>{reads++;await gate;return Buffer.from('fixture')},store:{},origin:'https://getfamo.com',validateRequest:()=>true});
 const response=()=>({destroyed:false,setHeader(){},writeHead(s){this.status=s},write(){},end(){}});
 const first=h({url:`/api/competitions/identity/competitions/${cycle}/leaderboards/sender/identities`,method:'GET',headers:{accept}},response());await new Promise(r=>setImmediate(r));assert.equal(reads,3);
 const excess=response();await h({url:src(4),method:'GET',headers:{accept:'image/webp, image/png'}},excess);assert.equal(excess.status,429);assert.equal(reads,3);release();await first;
});

test('tab metadata waits behind prepared photos without increasing concurrency or losing identity',async()=>{
 let release;const gate=new Promise(r=>release=r);let reads=0,metadata=0;
 const h=createIdentityTransport({call:async(a,b,c,o)=>{metadata++;o?.onAuthorizedRead?.(value());return value()},readPodium:async()=>({user_id:viewer,rows:ids.slice(0,3).map((user_id,i)=>({user_id,rank:i+1}))}),readMedia:async()=>{reads++;await gate;return Buffer.from('fixture')},store:{},origin:'https://getfamo.com',validateRequest:()=>true});
 const response=()=>({destroyed:false,setHeader(){},writeHead(s){this.status=s},write(){},end(){}});
 const req={url:`/api/competitions/identity/competitions/${cycle}/leaderboards/sender/identities`,method:'GET',headers:{accept}};
 const first=h(req,response());await new Promise(r=>setImmediate(r));assert.equal(reads,3);
 const next=response();let complete=false;const second=h({...req,headers:{}},next).then(()=>{complete=true});await new Promise(r=>setImmediate(r));assert.equal(metadata,1);assert.equal(complete,false);assert.equal(reads,3);
 release();await Promise.all([first,second]);assert.equal(next.status,200);assert.equal(metadata,2);
});

test('metadata waiters are bounded; a disconnected waiter releases its queue position',async()=>{
 const {EventEmitter}=await import('node:events');let release;const gate=new Promise(r=>release=r);let running=0,peak=0;
 const h=createIdentityTransport({call:async()=>{running++;peak=Math.max(peak,running);await gate;running--;return value()},origin:'https://getfamo.com',validateRequest:()=>true});
 const response=()=>Object.assign(new EventEmitter(),{destroyed:false,setHeader(){},writeHead(s){this.status=s},end(){}});
 const req={url:`/api/competitions/identity/competitions/${cycle}/leaderboards/sender/identities`,method:'GET',headers:{}};
 const jobs=Array.from({length:4},()=>h(req,response()));await new Promise(r=>setImmediate(r));const waiters=Array.from({length:4},response);jobs.push(...waiters.map(r=>h(req,r)));await new Promise(r=>setImmediate(r));const excess=response();await h(req,excess);assert.equal(excess.status,429);
 waiters[0].destroyed=true;waiters[0].emit('close');const replacement=response();jobs.push(h(req,replacement));release();await Promise.all(jobs);assert.equal(peak,4);assert.equal(replacement.status,200);
});
test('metadata queue timeout is bounded and returns retryable 503 without starting another authority read',async()=>{
 let release;const gate=new Promise(r=>release=r);let calls=0;const h=createIdentityTransport({call:async()=>{calls++;await gate;return value()},origin:'https://getfamo.com',validateRequest:()=>true});
 const response=()=>({destroyed:false,setHeader(){},writeHead(s){this.status=s},end(){}}),req={url:`/api/competitions/identity/competitions/${cycle}/leaderboards/sender/identities`,method:'GET',headers:{}};
 const jobs=Array.from({length:4},()=>h(req,response()));await new Promise(r=>setImmediate(r));const pending=response();await h(req,pending);assert.equal(pending.status,503);assert.equal(calls,4);release();await Promise.all(jobs);
});

// Same production image fences, exercised for both representations.
test('progressive stream emits all small previews before any original-quality refinement',async()=>{
 const r=await run({progressive:true}),frames=r.lines.trim().split('\n').map(JSON.parse);assert.equal(frames.length,7);assert.equal(frames[0].preview_version,2);assert.equal(r.calls.length,6);
 assert(frames.slice(1,4).every(f=>!f.upgrade));assert(frames.slice(4).every(f=>f.upgrade));
 const stream=readIdentityStream(new Response(r.lines),{viewerId:viewer});const metadata=await stream.metadata;await stream.done;
 for(const row of metadata.identities.filter(r=>r.avatar_preview)){const small=await row.avatar_preview,full=await row.avatar_preview.refinement;assert(small.size<full.size*.5);}
});
for(const reason of ['deny','finalHidden','wrongViewer','missing'])test('progressive bytes retain denial fences '+reason,async()=>{const r=await run({progressive:true,[reason]:true});assert.equal(r.body.avatar_previews.length,0);});
for(const mutation of ['early','duplicate','version','foreign','oversize'])test('progressive refinement rejects '+mutation,async()=>{
 const r=await run({progressive:true}),frames=r.lines.trim().split('\n').map(JSON.parse);
 if(mutation==='early'){const f=frames.splice(4,1)[0];frames.splice(1,0,f);}if(mutation==='duplicate')frames.push(frames[4]);if(mutation==='version')frames[0].preview_version=3;if(mutation==='foreign')frames[4].src=src(0);if(mutation==='oversize')frames[4].data='a'.repeat(21849);
 const stream=readIdentityStream(new Response(frames.map(f=>JSON.stringify(f)+'\n').join('')),{viewerId:viewer});await assert.rejects(stream.done);await stream.metadata.catch(()=>{});
});
test('truncated refinement rejects upgrade while retaining only already-authorized preview',async()=>{
 const r=await run({progressive:true}),frames=r.lines.trim().split('\n');const stream=readIdentityStream(new Response(frames.slice(0,4).join('\n')+'\n'),{viewerId:viewer});const v=await stream.metadata;await stream.done;
 for(const row of v.identities.filter(r=>r.avatar_preview)){assert((await row.avatar_preview).size>0);await assert.rejects(row.avatar_preview.refinement);}
});
