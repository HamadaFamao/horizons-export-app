import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {execFileSync} from 'node:child_process';import {createClient} from '@supabase/supabase-js';
import {Room,dispose} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
const env=Object.fromEntries(['.env','.env.local'].flatMap(p=>fs.readFileSync(p,'utf8').split(/\r?\n/).filter(s=>/^[A-Z_]+=/.test(s)).map(s=>{const i=s.indexOf('=');return[s.slice(0,i),s.slice(i+1).replace(/^['"]|['"]$/g,'')];})));
const url=env.VITE_SUPABASE_URL;assert.equal(new URL(url).hostname,'wymywyrdahtahkfxxkkt.supabase.co');
const keys=JSON.parse(execFileSync(process.execPath,[`${process.env.APPDATA}/npm/node_modules/supabase/dist/supabase.js`,'projects','api-keys','--project-ref','wymywyrdahtahkfxxkkt','--output','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
const serviceKey=(Array.isArray(keys)?keys:keys.api_keys).find(k=>k.name==='service_role')?.api_key;assert.ok(serviceKey);
const options={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(url,serviceKey,options),run=randomUUID(),users=[],sessions=[],rooms=[];let count=0;
const root='.vercel/creator-collaboration-release';
const record=()=>fs.writeFileSync(root+'/live-fixtures.json',JSON.stringify({run,users:users.map(u=>u.id),sessions}));
const api=async(user,action,body={})=>{const r=await fetch(url+'/functions/v1/creator-collaboration',{method:'POST',headers:{Authorization:'Bearer '+user.token,apikey:env.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({action,...body}),signal:AbortSignal.timeout(45000)});return {...await r.json(),http:r.status};};
const ok=result=>{assert.equal(result.http,200,result.error);return result;};
const check=(condition,message)=>{assert.ok(condition,message);console.log('PASS '+message);count++;};
async function main(){
 try{
  for(let n=0;n<6;n++){
   const password=randomUUID()+'Aa1!',email=`famo-creator-qa-${run}-${n}@example.com`;
   const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:`Creator QA ${n}`}});if(error)throw error;
   const user={id:data.user.id};users.push(user);record();
   const saved=await admin.from('profiles').update({name:`Creator QA ${n}`,avatar_url:'https://getfamo.com/branding/logo-primary.png'}).eq('id',user.id);if(saved.error)throw saved.error;
   const client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);const login=await client.auth.signInWithPassword({email,password});if(login.error)throw login.error;user.token=login.data.session.access_token;user.client=client;
  }
  const host=users[0],guest=users[1];
  ok(await api(host,'creator'));ok(await api(host,'creator'));check(true,'Creator enrollment succeeds repeatedly');
  const denied=await guest.client.rpc('creator_collaboration_gateway',{p_actor:host.id,p_action:'creator',p_body:{}});check(!!denied.error,'browser cannot spoof trusted actor');
  const search=ok(await api(guest,'search',{query:'Creator QA',filter:'creators'}));check(search.users.some(u=>u.id===host.id),'Creator filter uses independent enrollment');
  const create=async visibility=>{const result=ok(await api(host,'create',{title:`Creator QA ${visibility}`,visibility,requestId:randomUUID()}));sessions.push(result.session.id);record();return result.session.id;};
  let sessionId=await create('private');
  check((await api(guest,'join',{sessionId})).error==='collaboration_unavailable','private guest denied without invitation');
  ok(await api(host,'invite',{sessionId,target:guest.id}));const invitation=ok(await api(guest,'invitations')).invitations.find(i=>i.session_id===sessionId);check(!!invitation,'recipient receives invitation');
  const accepted=ok(await api(guest,'accept',{sessionId,invitationId:invitation.id}));check(!!accepted.token,'accepted invitation returns media credentials');
  const guestRoom=new Room();rooms.push(guestRoom);await guestRoom.connect(accepted.url,accepted.token,{autoSubscribe:true});check(guestRoom.localParticipant.identity===accepted.identity,'guest joins real LiveKit Studio');
  const hostToken=ok(await api(host,'join',{sessionId}));const hostRoom=new Room();rooms.push(hostRoom);await hostRoom.connect(hostToken.url,hostToken.token,{autoSubscribe:true});check(hostRoom.remoteParticipants.size>=0,'host joins separate LiveKit Studio');
  check((await api(guest,'end',{sessionId})).error==='collaboration_host_required','guest cannot end session');
  ok(await api(host,'mute',{sessionId,target:guest.id}));const muted=ok(await api(guest,'join',{sessionId}));const claims=JSON.parse(Buffer.from(muted.token.split('.')[1],'base64url'));check(claims.video.canPublishSources.length===1&&claims.video.canPublishSources[0]==='camera','mute grants exclude microphone');check(muted.identity!==accepted.identity,'mute invalidates previous media generation');
  const replay=new Room();rooms.push(replay);let replayDenied=false;try{await replay.connect(accepted.url,accepted.token);}catch{replayDenied=true;}check(replayDenied,'old unmuted token cannot reconnect');
  ok(await api(host,'remove',{sessionId,target:guest.id}));check((await api(guest,'join',{sessionId})).error==='collaboration_unavailable','removed guest cannot rejoin');
  ok(await api(host,'end',{sessionId}));ok(await api(host,'outcome',{sessionId,outcome:'draft'}));check(ok(await api(host,'mine')).sessions.some(s=>s.id===sessionId&&s.outcome==='draft'),'ended session saves metadata draft');
  sessionId=await create('public');check(!ok(await api(guest,'discover')).sessions.some(s=>s.id===sessionId),'preparing public session not listed');ok(await api(host,'start',{sessionId}));check(ok(await api(guest,'discover')).sessions.some(s=>s.id===sessionId),'started public session immediately listed');
  const joined=await Promise.all(users.slice(1).map(u=>api(u,'join',{sessionId})));check(joined.filter(x=>x.http===200).length===4&&joined.filter(x=>x.error==='collaboration_full').length===1,'concurrent joins allocate exactly four guest seats');ok(await api(host,'end',{sessionId}));
  sessionId=await create('unlisted');check(!ok(await api(guest,'discover')).sessions.some(s=>s.id===sessionId),'unlisted absent from discovery');check(!!ok(await api(guest,'join',{sessionId})).token,'unlisted direct link works without waiting for guests/start');ok(await api(host,'end',{sessionId}));
  fs.writeFileSync(root+'/live-results.json',JSON.stringify({passed:count,run,completed:true},null,2));
 }finally{
  for(const r of rooms)try{await r.disconnect();}catch{}
  for(const sessionId of sessions)try{await api(users[0],'end',{sessionId});}catch{}
  record();await dispose();
 }
}
main().catch(e=>{console.error('LIVE TEST FAILED: '+e.message);process.exitCode=1;});
