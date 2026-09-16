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
 check(sql('select creation_enabled from famo_private.broadcast_config')[0].creation_enabled===false,'creation disabled before boundary verification');
 for(let n=0;n<2;n++){
  const email=`famo-boundary-qa-${run}-${n}@example.com`,password=randomUUID()+'Aa1!';
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:'Broadcast boundary QA'}});if(error)throw error;
  const u={id:data.user.id};users.push(u);record();
  const updated=await admin.from('profiles').update({name:'Broadcast boundary QA',avatar_url:'https://getfamo.com/branding/logo-primary.png'}).eq('id',u.id);if(updated.error)throw updated.error;
  u.client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);const login=await u.client.auth.signInWithPassword({email,password});if(login.error)throw login.error;u.token=login.data.session.access_token;
 }
 [host,viewer]=users;
 const enroll=await fetch(url+'/functions/v1/creator-collaboration',{method:'POST',headers:{Authorization:'Bearer '+host.token,apikey:env.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'creator'})});assert.ok(enroll.ok);
 const id=randomUUID();broadcasts.push(id);record();
 sql(`begin;insert into famo_private.broadcasts(id,host_id,request_id,title,visibility) values('${id}','${host.id}','${randomUUID()}','Private Cloud QA ${run}','private');insert into famo_private.broadcast_members(broadcast_id,user_id,role) values('${id}','${host.id}','host');commit;`);
 const h=ok(await api(host,'join',{broadcastId:id}));hostRoom=new Room();rooms.push(hostRoom);await hostRoom.connect(h.url,h.token);
 source=new AudioSource(48000,1);track=LocalAudioTrack.createAudioTrack('QA private audio',source);await hostRoom.localParticipant.publishTrack(track,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE}));
 ok(await api(host,'start',{broadcastId:id}));await wait(async()=>ok(await api(host,'read',{broadcastId:id})).broadcast.state==='live','private broadcast live');
 check((await api(viewer,'join',{broadcastId:id})).error==='broadcast_unavailable','Private direct link denies non-invited viewer');
 check(!ok(await api(viewer,'discover')).broadcasts.some(b=>b.id===id),'Private broadcast excluded from Discover');
 ok(await api(host,'allow',{broadcastId:id,userId:viewer.id}));const v=ok(await api(viewer,'join',{broadcastId:id}));check(claims(v.token).video.canPublish===false,'Private invited viewer token stays subscribe-only');
 viewerRoom=new Room();rooms.push(viewerRoom);let disconnected=false;viewerRoom.on(RoomEvent.Disconnected,()=>{disconnected=true;});await viewerRoom.connect(v.url,v.token);
 await wait(async()=>ok(await api(host,'read',{broadcastId:id})).broadcast.viewer_count===1,'private viewer connected');
 const fresh=ok(await api(viewer,'join',{broadcastId:id}));ok(await api(host,'revoke',{broadcastId:id,userId:viewer.id}));
 await wait(()=>disconnected,'revoked viewer disconnected');check(true,'Private revoke removes actual Cloud connection');
 check((await api(viewer,'join',{broadcastId:id})).error==='broadcast_unavailable','Private revoke blocks fresh token');
 assert.ok(claims(fresh.token).exp>Date.now()/1000);const replay=new Room();rooms.push(replay);let rejected=false;try{await replay.connect(fresh.url,fresh.token);}catch{rejected=true;}check(rejected,'Private revoke rejects still-valid old token on Cloud');
 await hostRoom.disconnect();await track.close();track=null;
 // No API reads/ticks during timeout: observe DB only so Cron/Cloud do the work.
 await wait(()=>sql(`select state from famo_private.broadcasts where id='${id}'`)[0].state==='reconnecting','autonomous Cloud disconnect detection');
 const grace=sql(`select disconnect_deadline from famo_private.broadcasts where id='${id}'`)[0].disconnect_deadline;
 console.log('Waiting for real recovery deadline: '+grace);
 await wait(()=>sql(`select state from famo_private.broadcasts where id='${id}'`)[0].state==='ended','autonomous 90-second expiration',125000);
 check(true,'Cloud/Cron ends expired recovery without client polling or manual settlement');
 await wait(()=>sql(`select count(*)::int pending from famo_private.broadcast_media_jobs where broadcast_id='${id}' and done_at is null`)[0].pending===0,'autonomous cleanup');check(true,'Cloud/Cron acknowledges actual cleanup after expiration');
 const ended=sql(`select state,end_reason,ended_at,(select count(*) from famo_private.broadcast_media_jobs where broadcast_id='${id}' and kind='end') end_jobs from famo_private.broadcasts where id='${id}'`)[0];
 ok(await api(host,'end',{broadcastId:id}));ok(await api(host,'end',{broadcastId:id}));
 const repeated=sql(`select state,end_reason,ended_at,(select count(*) from famo_private.broadcast_media_jobs where broadcast_id='${id}' and kind='end') end_jobs from famo_private.broadcasts where id='${id}'`)[0];
 check(JSON.stringify(ended)===JSON.stringify(repeated),'Repeated End preserves terminal state and single cleanup job');
 check((await api(host,'join',{broadcastId:id})).error==='broadcast_ended','Expired recovery cannot issue fresh host credentials');
 const before=sql('select webhook_seen_at from famo_private.broadcast_config')[0].webhook_seen_at;
 const forged=await fetch(url+'/functions/v1/famo-live-events',{method:'POST',headers:{'Content-Type':'application/webhook+json',Authorization:'invalid-signature'},body:JSON.stringify({id:randomUUID(),event:'room_started',room:{name:'famo-live-'+id}})});
 check(!forged.ok,'Forged webhook rejected');
 check(sql(`select state from famo_private.broadcasts where id='${id}'`)[0].state==='ended','Forged webhook cannot resurrect ended broadcast');
 fs.writeFileSync(root+'/auth-probe.json',JSON.stringify({status:forged.status,webhookBefore:before,webhookAfter:sql('select webhook_seen_at from famo_private.broadcast_config')[0].webhook_seen_at}));
 check(sql('select creation_enabled from famo_private.broadcast_config')[0].creation_enabled===false,'creation remains disabled after boundary verification');
 fs.writeFileSync(root+'/results.json',JSON.stringify({run,checks,completed:true,note:'Private authorization, actual revoke, autonomous recovery expiry, invalid webhook and repeat End; exact signed webhook replay remains separate'},null,2));
}catch(e){fs.writeFileSync(root+'/failure.json',JSON.stringify({run,error:e.message,checks},null,2));console.error('CLOUD GATE STOPPED: '+e.message);process.exitCode=1;}
finally{for(const r of rooms)try{await r.disconnect();}catch{}if(track)try{await track.close();}catch{}for(const id of broadcasts)try{await api(host,'end',{broadcastId:id});}catch{}for(const u of users)await admin.from('profiles').update({is_blocked:true}).eq('id',u.id);record();await dispose();}
