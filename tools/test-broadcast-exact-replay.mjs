// Approved, bounded Cloud verification. No feature activation, financial writes or load test.
import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {Room,AudioSource,LocalAudioTrack,TrackPublishOptions,TrackSource,dispose} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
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

let host,viewer,hostRoom,viewerRoom,track,source;
const qa=JSON.parse(fs.readFileSync('.vercel/broadcast-replay-qa/config.json'));
const entry='supabase/functions/famo-live-events/index.ts',original=fs.readFileSync('.vercel/broadcast-replay-qa/original-index.ts','utf8');
let installed=false,bucketCreated=false;
const deploy=()=>cliRun(['functions','deploy','famo-live-events','--project-ref',project,'--use-api','--no-verify-jwt']);
const evidence=async kind=>{const {data,error}=await admin.storage.from(qa.bucket).download(kind+'.json');return error?null:JSON.parse(await data.text());};
const dbEvidence=id=>sql(`select state,viewer_count,peak_viewers,unique_viewers,started_at,ended_at,end_reason,(select count(*) from famo_private.broadcast_presence where broadcast_id='${id}') presence_rows,(select count(*) from famo_private.broadcast_media_jobs where broadcast_id='${id}' and kind='end') end_jobs,(select count(*) from famo_private.broadcast_media_jobs where broadcast_id='${id}' and done_at is null) pending_jobs from famo_private.broadcasts where id='${id}'`)[0];
const verify=async kind=>{
 let r;await wait(async()=>{r=await evidence(kind);return !!r;},'signed '+kind+' replay',95000);
 fs.writeFileSync(root+'/'+kind+'.json',JSON.stringify(r,null,2));
 check(r.complete&&!r.failure,kind+' exact delivery capture/replay completed');
 check(r.stages.every(s=>s.status? s.status===200:s.statuses.every(n=>n===200)),kind+' sequential and concurrent requests authenticated');
 check(r.stages.every(s=>JSON.stringify(s.db)===JSON.stringify(r.before))&&JSON.stringify(r.after)===JSON.stringify(r.before),kind+' database lifecycle/counts unchanged by exact duplicates');
 check(r.tamperedStatus>=400,kind+' original signature rejects changed payload');
 fs.writeFileSync(root+'/'+kind+'-sql.json',JSON.stringify(dbEvidence(qa.id),null,2));return r;
};
try{
 check(sql('select creation_enabled from famo_private.broadcast_config')[0].creation_enabled===false,'creation disabled before replay');
 for(let n=0;n<2;n++){
  const email=`famo-replay-qa-${run}-${n}@example.com`,password=randomUUID()+'Aa1!';
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:'Broadcast replay QA'}});if(error)throw error;
  const u={id:data.user.id};users.push(u);record();
  const updated=await admin.from('profiles').update({name:'Broadcast replay QA',avatar_url:'https://getfamo.com/branding/logo-primary.png'}).eq('id',u.id);if(updated.error)throw updated.error;
  u.client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);const login=await u.client.auth.signInWithPassword({email,password});if(login.error)throw login.error;u.token=login.data.session.access_token;
 }
 [host,viewer]=users;qa.hostId=host.id;
 const enroll=await fetch(url+'/functions/v1/creator-collaboration',{method:'POST',headers:{Authorization:'Bearer '+host.token,apikey:env.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'creator'})});assert.ok(enroll.ok);
 const made=await admin.storage.createBucket(qa.bucket,{public:false});if(made.error)throw made.error;bucketCreated=true;
 fs.copyFileSync('tools/broadcast-replay-probe.template.ts','supabase/functions/famo-live-events/replay-probe.ts');
 fs.writeFileSync('supabase/functions/famo-live-events/replay-qa-config.ts','export const qa='+JSON.stringify(qa)+';\n');
 fs.writeFileSync(entry,"import {replayProbe} from './replay-probe.ts';\n"+original.replace("  return new Response('{}',{headers});","  await replayProbe(req,raw,event,deps);\n  return new Response('{}',{headers});"));
 installed=true;deploy();console.log('Temporary QA-only probe deployed');
 broadcasts.push(qa.id);record();
 sql(`begin;insert into famo_private.broadcasts(id,host_id,request_id,title,visibility) values('${qa.id}','${host.id}','${randomUUID()}','Exact replay QA ${run}','unlisted');insert into famo_private.broadcast_members(broadcast_id,user_id,role) values('${qa.id}','${host.id}','host');insert into famo_private.broadcast_members(broadcast_id,user_id,role,identity) values('${qa.id}','${viewer.id}','viewer','${qa.viewerIdentity}');commit;`);
 const h=ok(await api(host,'join',{broadcastId:qa.id}));hostRoom=new Room();rooms.push(hostRoom);await hostRoom.connect(h.url,h.token);
 source=new AudioSource(48000,1);track=LocalAudioTrack.createAudioTrack('QA replay audio',source);await hostRoom.localParticipant.publishTrack(track,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE}));
 ok(await api(host,'start',{broadcastId:qa.id}));await wait(async()=>ok(await api(host,'read',{broadcastId:qa.id})).broadcast.state==='live','QA Live');
 const v=ok(await api(viewer,'join',{broadcastId:qa.id}));viewerRoom=new Room();rooms.push(viewerRoom);await viewerRoom.connect(v.url,v.token);
 const joined=await verify('participant_joined');check(joined.before.viewer_count===1&&joined.before.unique_viewers===1,'one viewer/presence after original plus five exact join replays');
 await viewerRoom.disconnect();const left=await verify('participant_left');
 check(left.eventId!==joined.eventId&&left.payloadHash!==joined.payloadHash&&left.before.viewer_count===0&&left.before.unique_viewers===1,'distinct real leave event changes connected count without dropping or double-counting identity');
 ok(await api(host,'end',{broadcastId:qa.id}));const ended=await verify('room_finished');
 const final=dbEvidence(qa.id);check(ended.eventId!==left.eventId&&final.state==='ended'&&Number(final.end_jobs)===1&&Number(final.pending_jobs)===0&&Number(final.presence_rows)===1,'one terminal record, one completed cleanup job, one presence row after finish replays');
 check(sql('select creation_enabled from famo_private.broadcast_config')[0].creation_enabled===false,'creation remains disabled');
 fs.writeFileSync(root+'/results.json',JSON.stringify({run,checks,completed:true,qaId:qa.id},null,2));
}catch(e){fs.writeFileSync(root+'/failure.json',JSON.stringify({run,error:e.message,checks},null,2));console.error('REPLAY GATE STOPPED: '+e.message);process.exitCode=1;}
finally{
 for(const r of rooms)try{await r.disconnect();}catch{}if(track)try{await track.close();}catch{}
 for(const id of broadcasts)try{await api(host,'end',{broadcastId:id});}catch{}
 for(const u of users)await admin.from('profiles').update({is_blocked:true}).eq('id',u.id);record();
 if(installed){fs.writeFileSync(entry,original);deploy();console.log('Final runtime restored; probe import absent');}
 for(const f of ['supabase/functions/famo-live-events/replay-probe.ts','supabase/functions/famo-live-events/replay-qa-config.ts'])if(fs.existsSync(f))fs.unlinkSync(f);
 if(bucketCreated){const removed=await admin.storage.from(qa.bucket).remove(['participant_joined.json','participant_left.json','room_finished.json']);if(removed.error)throw Error('QA evidence object cleanup failed');const deleted=await admin.storage.deleteBucket(qa.bucket);if(deleted.error)throw Error('QA evidence bucket cleanup failed');console.log('Temporary private evidence bucket removed');}
 await dispose();
}
