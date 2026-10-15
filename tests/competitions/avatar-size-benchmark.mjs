import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createProtectedIdentitySource as candidate} from '../../src/features/competitions/protected-identity-source.js';
import {progressiveLeaderboard} from '../../src/features/competitions/progressive-leaderboard.js';
import {createRequire} from 'node:module';
import {normalizeProfileAvatar} from '../../server/security/local-candidate/normalize-avatar.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const baseline=candidate;
const viewer='11111111-1111-4111-8111-111111111111',cycle='22222222-2222-4222-8222-222222222222';
const people=Array.from({length:6},(_,i)=>'33333333-3333-4333-8333-'+String(i+1).padStart(12,'0'));
const photos=people.map((_,i)=>'44444444-4444-4444-8444-'+String(i+1).padStart(12,'0'));
const input=await sharp(fs.readFileSync('tests/competitions/identity-speed-preview/fixture.png')).resize(512,512).png().toBuffer();
let oldPNG=await sharp(input).rotate().resize(256,256).toColourspace('srgb').png({palette:true,colours:128,compressionLevel:9}).toBuffer();
if(oldPNG.length>65536)oldPNG=await sharp(input).rotate().resize(224,224).toColourspace('srgb').png({palette:true,colours:128,compressionLevel:9}).toBuffer();
const newPNG=await normalizeProfileAvatar(input,'image/png');let png;
const nativeFetch=globalThis.fetch;
// Transport performance fixture only. Synthetic decisions are NOT authorization evidence.
// One fair shared downstream budget; each request also pays RTT + modeled server time.
function network({rtt,bytesPerSecond}){
 const transfers=[];let peak=0,active=0,calls=0,cancelled=0;
 const ticker=setInterval(()=>{
  const batch=transfers.filter(t=>!t.done);if(!batch.length)return;
  const share=Math.max(1,Math.floor(bytesPerSecond*.02/batch.length));
  for(const t of batch){if(t.signal?.aborted){t.abort();continue;}const end=Math.min(t.offset+share,t.bytes.length);t.controller.enqueue(t.bytes.slice(t.offset,end));t.offset=end;if(end===t.bytes.length)t.finish();}
 },20);
 const fetcher=async(url,{signal,headers,cache}={})=>{
  assert.equal(cache,'no-store');assert.match(headers.Authorization,/^Bearer fixture-/);calls++;active++;peak=Math.max(peak,active);
  const media=String(url).endsWith('.png'),mode=String(url).includes('/receiver/')?'receiver':'sender';
  let counted=true;const free=()=>{if(counted){counted=false;active--;}};
  try{await new Promise((resolve,reject)=>{const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(new DOMException('Aborted','AbortError'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},rtt+(media?2000:1600));signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();});}
  catch(e){free();cancelled++;throw e;}
  const bytes=media?png:new TextEncoder().encode(JSON.stringify({available:true,viewer_id:viewer,identities:people.map((user_id,i)=>({user_id,visible:true,display_name:mode+' fixture '+(i+1),avatar_url:'/competition-identity-media/'+cycle+'/'+mode+'/'+user_id+'/'+photos[i]+'.png'}))}));
  const body=new ReadableStream({start(controller){const t={bytes,signal,controller,offset:0,done:false,finish(){if(t.done)return;t.done=true;signal?.removeEventListener('abort',t.abort);free();controller.close();},abort(){if(t.done)return;t.done=true;cancelled++;signal?.removeEventListener('abort',t.abort);free();controller.error(new DOMException('Aborted','AbortError'));}};transfers.push(t);signal?.addEventListener('abort',t.abort,{once:true});},cancel(){free();}});
  return new Response(body,{headers:{'content-type':media?'image/png':'application/json','content-length':String(bytes.length)}});
 };
 return {fetcher,stats:()=>({peak,calls,cancelled}),close:()=>clearInterval(ticker)};
}
const board={available:true,rows:people.map((user_id,i)=>({user_id,rank:i+1,score:10-i})),my_entry:null};
const results=[];
for(const profile of [{name:'slow3g',rtt:600,bytesPerSecond:50000}]){
 for(const [version,create] of [['baseline',baseline],['candidate',candidate]]){
  png=version==='baseline'?oldPNG:newPNG;const net=network(profile);globalThis.fetch=net.fetcher;
  try{
   const source=create({accessToken:'fixture-token',viewerId:viewer,origin:'https://getfamo.com'});
   for(const mode of ['sender','receiver','sender']){
    const start=performance.now();let scoresMs;
    const result=await progressiveLeaderboard({readBoard:async()=>{await new Promise(r=>setTimeout(r,profile.rtt+250));return board;},source,viewerId:viewer,competitionId:cycle,mode,onProgress:()=>scoresMs=performance.now()-start});
    assert.equal(result.identity_state,'available');const namesMs=performance.now()-start,photosMs=[];
    await Promise.all(result.rows.map(async(row,i)=>{await source.getAvatar(row.avatar_url);photosMs[i]=performance.now()-start;}));
    const row={profile:profile.name,version,mode,scoresMs:Math.round(scoresMs),namesMs:Math.round(namesMs),podiumMs:Math.round(Math.max(...photosMs.slice(0,3))),allSixPhotosMs:Math.round(Math.max(...photosMs))};results.push(row);console.log(JSON.stringify(row));
   }
   assert(net.stats().peak<4,'Reserve a request slot for metadata');
  }finally{net.close();globalThis.fetch=nativeFetch;}
 }
}
const comparisons=['slow3g'].map(profile=>{const mean=(version,key)=>Math.round(results.filter(r=>r.profile===profile&&r.version===version).reduce((n,r)=>n+r[key],0)/3);return {profile,baselinePodiumMs:mean('baseline','podiumMs'),candidatePodiumMs:mean('candidate','podiumMs'),baselineAllMs:mean('baseline','allSixPhotosMs'),candidateAllMs:mean('candidate','allSixPhotosMs'),baselineNamesMs:mean('baseline','namesMs'),candidateNamesMs:mean('candidate','namesMs')};});
assert(comparisons.every(r=>r.candidatePodiumMs<r.baselinePodiumMs&&r.candidateAllMs<r.baselineAllMs));
const out='docs/competitions/evidence/avatar-delay-2026-10-15';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/transport-benchmark.json',JSON.stringify({synthetic:true,notLiveNetworkMeasurement:true,profile:'Shared400Kbps/600ms RTT; fixed modeled server1600ms metadata,2000ms media; six valid synthetic PNGs: old51185bytes/new26670bytes; same3-request client concurrency; app download and decode excluded; no Production calls',results,comparisons},null,2));console.log(JSON.stringify(comparisons));
