// Approved, bounded Cloud verification. No feature activation, financial writes or load test.
import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {Room,RoomEvent,AudioSource,LocalAudioTrack,TrackPublishOptions,TrackSource,dispose} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
const root='.vercel/broadcast-social-cloud-'+Date.now(),project='wymywyrdahtahkfxxkkt',cli=`${process.env.APPDATA}/npm/node_modules/supabase/dist/supabase.js`;fs.mkdirSync(root,{recursive:true});console.log('Evidence: '+root);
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
let host,mod,guest,viewer,outsider,id,hostRoom;const tracks=[];
const command=async(u,a,b={})=>ok(await api(u,a,{broadcastId:id,...b}));
const denied=async(u,a,b={},expected)=>{const r=await api(u,a,{broadcastId:id,...b});assert.notEqual(r.http,200,a+' unexpectedly allowed');if(expected)assert.equal(r.error,expected);};
const connect=async(u,publish=false,credential)=>{const c=credential||await command(u,'join'),r=new Room();rooms.push(r);await r.connect(c.url,c.token);if(publish){const track=LocalAudioTrack.createAudioTrack('Phase B QA synthetic audio',new AudioSource(48000,1));tracks.push(track);await r.localParticipant.publishTrack(track,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE}));}return {room:r,c};};
const read=()=>command(host,'read');
const fixture=visibility=>{const bid=randomUUID();broadcasts.push(bid);record();sql(`begin;insert into famo_private.broadcasts(id,host_id,request_id,title,visibility,qa_test) values('${bid}','${host.id}','${randomUUID()}','Isolated Phase B QA ${run}','${visibility}',true);insert into famo_private.broadcast_members(broadcast_id,user_id,role) values('${bid}','${host.id}','host');commit;`);return bid;};
const noReplay=async(c,label)=>{assert.ok(claims(c.token).exp>Date.now()/1000,'Replay token expired before probe');const r=new Room();rooms.push(r);let rejected=false;try{await r.connect(c.url,c.token);}catch{rejected=true;}check(rejected,label);};
try{
 check(sql('select creation_enabled from famo_private.broadcast_config')[0].creation_enabled===false,'ordinary creation disabled');
 for(let n=0;n<5;n++){const email=`famo-social-qa-${run}-${n}@example.com`,password=randomUUID()+'Aa1!';const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:'Phase B QA '+n}});if(error)throw Error('QA account creation failed');const u={id:data.user.id};users.push(u);record();const p=await admin.from('profiles').update({name:'Phase B QA '+n,avatar_url:'https://getfamo.com/branding/logo-primary.png'}).eq('id',u.id);if(p.error)throw Error('QA profile preparation failed');u.client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);const login=await u.client.auth.signInWithPassword({email,password});if(login.error)throw Error('QA login failed');u.token=login.data.session.access_token;}
 [host,mod,guest,viewer,outsider]=users;
 sql(`begin;insert into famo_private.broadcast_qa_accounts(user_id,expires_at) values ${users.slice(0,4).map(u=>`('${u.id}',now()+interval '45 minutes')`).join(',')};update famo_private.broadcast_config set phase_b_qa_enabled=true where singleton=true;commit;`);
 const enrollment=await fetch(url+'/functions/v1/creator-collaboration',{method:'POST',headers:{Authorization:'Bearer '+host.token,apikey:env.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'creator'})});check(enrollment.ok,'existing Creator enrollment works');
 id=fixture('public');
 for(const action of ['read','join','chat_read','join_audience','guest_request','moderator_set'])await denied(outsider,action,{userId:outsider.id,enabled:true},'broadcast_unavailable');
 check(!ok(await api(outsider,'discover')).broadcasts.some(b=>b.id===id),'QA hidden from outsider Discover and direct actions');
 const gateway=await outsider.client.rpc('broadcast_gateway',{p_actor:host.id,p_action:'read',p_body:{broadcastId:id}});check(!!gateway.error,'ordinary JWT cannot spoof trusted gateway actor');
 const signal=await outsider.client.from('broadcast_signals').select('*').eq('broadcast_id',id);check(!signal.error&&signal.data.length===0,'QA Realtime signal RLS hidden from outsider');
 const h=await connect(host,true);hostRoom=h.room;await command(host,'start');await wait(async()=> (await read()).broadcast.state==='live','Host Cloud media');

 const v=await connect(viewer);const vt=LocalAudioTrack.createAudioTrack('forbidden viewer QA',new AudioSource(48000,1));tracks.push(vt);await assert.rejects(()=>v.room.localParticipant.publishTrack(vt,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE})));check(true,'Cloud SFU actually rejects Preview publishing');
 for(const a of ['moderator_set','guest_mute','audience_ban','stage_delegate','end'])await denied(viewer,a,{userId:host.id,enabled:true},'broadcast_host_required');check(true,'Preview cannot invoke protected moderation or stage actions');
 await Promise.all([command(viewer,'join_audience'),connect(viewer)]);await wait(async()=>{const s=await read();return s.watching===0&&s.joined===1;},'simultaneous Joined and reconnect');check(true,'simultaneous Preview transition and replacement connection retain one presence');
 await connect(mod);await command(mod,'join_audience');await command(host,'moderator_set',{userId:mod.id,enabled:true});await connect(guest);await command(guest,'join_audience');let gs=await command(guest,'guest_request');await command(host,'guest_accept',{invitationId:gs.requests.find(x=>x.user_id===guest.id&&x.status==='pending').id});let g=await connect(guest);const fresh=await command(guest,'join');const t=LocalAudioTrack.createAudioTrack('publish race QA',new AudioSource(48000,1));tracks.push(t);
 const race=await Promise.allSettled([g.room.localParticipant.publishTrack(t,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE})),command(mod,'guest_mute',{userId:guest.id})]);assert.equal(race[1].status,'fulfilled');await noReplay(fresh,'concurrent microphone publish/mute revokes still-valid old credential');gs=await command(guest,'read');check(gs.self.mic_blocked===true&&gs.self.role==='guest','publish/mute race leaves blocked microphone and same Guest seat');
 g=await connect(guest);const blocked=LocalAudioTrack.createAudioTrack('race blocked QA',new AudioSource(48000,1));tracks.push(blocked);await assert.rejects(()=>g.room.localParticipant.publishTrack(blocked,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE})));check(true,'post-race Cloud SFU continues denying microphone');
 await command(viewer,'join_audience');await v.room.disconnect();await command(host,'chat_send',{text:'recover missed history',requestId:randomUUID()});await connect(viewer);check((await command(viewer,'chat_read')).messages.some(x=>x.body==='recover missed history'),'reconnected Joined account recovers missed Chat history');
 fs.writeFileSync(root+'/results.json',JSON.stringify({run,checks,completed:true},null,2));
}catch(e){fs.writeFileSync(root+'/failure.json',JSON.stringify({run,error:e.message,checks},null,2));console.error('CLOUD GATE STOPPED: '+e.message);process.exitCode=1;}
finally{
 for(const r of rooms)try{await r.disconnect();}catch{}for(const t of tracks)try{await t.close();}catch{}
 for(const bid of broadcasts)try{await api(host,'end',{broadcastId:bid});}catch{}
 if(broadcasts.length)sql(`begin;${broadcasts.map(bid=>`select famo_private.broadcast_end('${bid}','qa_cleanup');`).join('')}commit;`);
 try{await wait(()=>sql('select count(*)::int n from famo_private.broadcast_media_jobs where done_at is null')[0].n===0,'final cleanup',60000);}catch{console.error('Pending cleanup requires review');process.exitCode=1;}
 sql(`begin;update famo_private.broadcast_config set phase_b_qa_enabled=false,creation_enabled=false where singleton=true;delete from famo_private.broadcast_qa_accounts;${broadcasts.length?`update famo_private.broadcast_members set moderator=false,joined_at=null,role=case when role='host' then 'host' else 'viewer' end,seat=null where broadcast_id in (${broadcasts.map(x=>`'${x}'`).join(',')}) and not admitted;`:''}commit;`);
 for(const u of users){await admin.removeAllChannels();await u.client?.removeAllChannels();await admin.from('profiles').update({is_blocked:true}).eq('id',u.id);}
 record();await dispose();
}
