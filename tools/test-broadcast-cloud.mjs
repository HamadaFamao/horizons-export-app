// Approved, bounded Cloud verification. No feature activation, financial writes or load test.
import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {Room,RoomEvent,AudioSource,LocalAudioTrack,TrackPublishOptions,TrackSource,dispose} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
const root='.vercel/broadcast-cloud-'+Date.now(),project='wymywyrdahtahkfxxkkt',cli=`${process.env.APPDATA}/npm/node_modules/supabase/dist/supabase.js`;fs.mkdirSync(root,{recursive:true});console.log('Evidence: '+root);
const env=Object.fromEntries(['.env','.env.local'].flatMap(p=>fs.readFileSync(p,'utf8').split(/\r?\n/).filter(s=>/^[A-Z_]+=/.test(s)).map(s=>{const i=s.indexOf('=');return[s.slice(0,i),s.slice(i+1).replace(/^['"]|['"]$/g,'')];})));
const url=env.VITE_SUPABASE_URL;assert.equal(new URL(url).hostname,project+'.supabase.co');
const cliRun=args=>execFileSync(process.execPath,[cli,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const sql=q=>{const f=root+'/query.sql';fs.writeFileSync(f,q);try{return JSON.parse(cliRun(['db','query','--linked','--project-ref',project,'--file',f,'--output','json'])).rows;}finally{fs.unlinkSync(f);}};
const keys=JSON.parse(cliRun(['projects','api-keys','--project-ref',project,'--output','json']));const key=(Array.isArray(keys)?keys:keys.api_keys).find(k=>k.name==='service_role')?.api_key;assert.ok(key);
const options={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(url,key,options),run=randomUUID(),users=[],broadcasts=[],rooms=[],checks=[];
const record=()=>fs.writeFileSync(root+'/fixtures.json',JSON.stringify({run,users:users.map(u=>u.id),broadcasts},null,2));
const check=(ok,label)=>{assert.ok(ok,label);checks.push(label);console.log('PASS '+label);fs.writeFileSync(root+'/results.json',JSON.stringify({run,checks,completed:false},null,2));};
const api=async(user,action,body={})=>{const r=await fetch(url+'/functions/v1/famo-live',{method:'POST',headers:{Authorization:'Bearer '+user.token,apikey:env.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({action,...body}),signal:AbortSignal.timeout(45000)});return {...await r.json(),http:r.status};};
const ok=r=>{assert.equal(r.http,200,r.error);return r;};
const wait=async(fn,label,ms=35000)=>{const deadline=Date.now()+ms;while(Date.now()<deadline){if(await fn())return;await new Promise(r=>setTimeout(r,1800));}throw Error(label+' timeout');};
const claims=t=>JSON.parse(Buffer.from(t.split('.')[1],'base64url'));
let host,viewer,hostRoom,viewerRoom,track,source;
try{
 check(sql('select creation_enabled from famo_private.broadcast_config;')[0].creation_enabled===false,'creation remains disabled before verification');
 for(let n=0;n<2;n++){const email=`famo-broadcast-qa-${run}-${n}@example.com`,password=randomUUID()+'Aa1!';const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:'Broadcast QA '+n}});if(error)throw error;const u={id:data.user.id};users.push(u);record();const profile=await admin.from('profiles').update({name:'Broadcast QA '+n,avatar_url:'https://getfamo.com/branding/logo-primary.png'}).eq('id',u.id);if(profile.error)throw profile.error;u.client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);const login=await u.client.auth.signInWithPassword({email,password});if(login.error)throw login.error;u.token=login.data.session.access_token;}
 [host,viewer]=users;
 const enrollment=await fetch(url+'/functions/v1/creator-collaboration',{method:'POST',headers:{Authorization:'Bearer '+host.token,apikey:env.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'creator'})});check(enrollment.ok,'existing Creator enrollment remains operational');
 check((await api(host,'create',{title:'Blocked creation probe',visibility:'public',requestId:randomUUID()})).error==='broadcast_disabled','ordinary Creator create rejected by disabled gate');
 const denied=await viewer.client.rpc('broadcast_gateway',{p_actor:host.id,p_action:'mine',p_body:{}});check(!!denied.error,'ordinary client cannot invoke trusted-actor gateway');
 const id=randomUUID();broadcasts.push(id);record();
 // Explicit QA fixture only: no public create bypass/RPC/grant is introduced.
 sql(`begin;insert into famo_private.broadcasts(id,host_id,request_id,title,visibility) values('${id}','${host.id}','${randomUUID()}','Infrastructure verification ${run}','unlisted');insert into famo_private.broadcast_members(broadcast_id,user_id,role) values('${id}','${host.id}','host');commit;`);
 const heartbeatBefore=sql('select worker_seen_at from famo_private.broadcast_config;')[0].worker_seen_at;
 await wait(()=>sql('select worker_seen_at from famo_private.broadcast_config;')[0].worker_seen_at>heartbeatBefore,'actual Cron to Edge heartbeat');check(true,'actual Cron → pg_net → Edge worker execution');
 const h=ok(await api(host,'join',{broadcastId:id}));fs.writeFileSync(root+'/media-origin.json',JSON.stringify({url:h.url},null,2));console.log('Cloud origin: '+h.url);check(claims(h.token).video.canPublish===true,'Host token permits publishing');
 const webhookBefore=sql('select webhook_seen_at from famo_private.broadcast_config;')[0].webhook_seen_at;
 hostRoom=new Room();rooms.push(hostRoom);await hostRoom.connect(h.url,h.token);source=new AudioSource(48000,1);track=LocalAudioTrack.createAudioTrack('QA synthetic audio',source);await hostRoom.localParticipant.publishTrack(track,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE}));
 await wait(()=>{const seen=sql('select webhook_seen_at from famo_private.broadcast_config;')[0].webhook_seen_at;return !!seen&&(!webhookBefore||seen>webhookBefore);},'genuine Cloud signed webhook');check(true,'genuine LiveKit Cloud webhook accepted and acknowledged in database');
 ok(await api(host,'start',{broadcastId:id}));await wait(async()=>ok(await api(host,'read',{broadcastId:id})).broadcast.state==='live','trusted actual host media');check(true,'Cloud Host media makes same broadcast Live');
 const v=ok(await api(viewer,'join',{broadcastId:id,role:'host',host_id:viewer.id}));check(claims(v.token).video.canPublish===false&&claims(v.token).video.canSubscribe===true,'Viewer grant subscribe-only despite forged client role');
 viewerRoom=new Room();rooms.push(viewerRoom);let subscribed=false;viewerRoom.on(RoomEvent.TrackSubscribed,()=>{subscribed=true;});await viewerRoom.connect(v.url,v.token);await wait(()=>subscribed,'Cloud viewer receives host track');check(true,'real Cloud viewer subscribes to Host media');
 const forbiddenSource=new AudioSource(48000,1),forbidden=LocalAudioTrack.createAudioTrack('forbidden',forbiddenSource);try{await assert.rejects(viewerRoom.localParticipant.publishTrack(forbidden,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE})));check(true,'Cloud SFU rejects Viewer publish attempt');}finally{await forbidden.close();}
 await wait(async()=>ok(await api(host,'read',{broadcastId:id})).broadcast.viewer_count===1,'deduplicated viewer count');check(true,'trusted Cloud observation counts one viewer');
 await hostRoom.disconnect();await track.close();
 let recovery;
 await wait(async()=>{recovery=ok(await api(host,'read',{broadcastId:id}));return recovery.broadcast.state==='reconnecting';},'Cloud disconnect detected');
 const deadline=sql(`select disconnect_deadline,observed_at from famo_private.broadcasts where id='${id}'`)[0];
 const grace=(Date.parse(deadline.disconnect_deadline)-Date.parse(deadline.observed_at))/1000;
 check(grace>80&&grace<=90.1,'Cloud host disconnect establishes 90-second recovery window');
 const resume=ok(await api(host,'join',{broadcastId:id}));
 hostRoom=new Room();rooms.push(hostRoom);await hostRoom.connect(resume.url,resume.token);source=new AudioSource(48000,1);track=LocalAudioTrack.createAudioTrack('QA recovered audio',source);await hostRoom.localParticipant.publishTrack(track,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE}));
 await wait(async()=>{const state=ok(await api(host,'read',{broadcastId:id}));return state.broadcast.id===id&&state.broadcast.state==='live';},'same identity Cloud recovery');check(true,'Cloud recovery returns the same broadcast identity to Live');
 const freshHost=ok(await api(host,'join',{broadcastId:id})),freshViewer=ok(await api(viewer,'join',{broadcastId:id}));
 ok(await api(host,'end',{broadcastId:id}));
 for(const c of [freshHost,freshViewer]){assert.ok(claims(c.token).exp>Date.now()/1000,'revocation probe must use an unexpired token');const replay=new Room();rooms.push(replay);let rejected=false;try{await replay.connect(c.url,c.token);}catch{rejected=true;}check(rejected,'Cloud rejects unexpired ended '+c.self.role+' token');}
 check((await api(host,'join',{broadcastId:id})).error==='broadcast_ended','ended broadcast cannot issue new Host credentials');
 check(sql('select creation_enabled from famo_private.broadcast_config;')[0].creation_enabled===false,'creation remains disabled after verification');
 fs.writeFileSync(root+'/results.json',JSON.stringify({run,checks,completed:true,note:'Bounded Cloud worker/media/recovery/end checks only; complete visibility and actual webhook/dedup gate still pending'},null,2));
}catch(e){fs.writeFileSync(root+'/failure.json',JSON.stringify({run,error:e.message,checks},null,2));console.error('CLOUD GATE STOPPED: '+e.message);process.exitCode=1;
}finally{for(const r of rooms)try{await r.disconnect();}catch{}if(track)try{await track.close();}catch{}for(const id of broadcasts)try{await api(host,'end',{broadcastId:id});}catch{}for(const u of users)await admin.from('profiles').update({is_blocked:true}).eq('id',u.id);record();await dispose();}
