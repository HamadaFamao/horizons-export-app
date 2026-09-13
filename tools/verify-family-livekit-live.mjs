// Real Auth + Family gateway + two LiveKit peers. Synthetic media only; no devices.
// Run explicitly against the configured Famo project. Creates and deletes its own fixtures.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { verifyScreenSharing } from './verify-family-screen-live.mjs';
import { Room,RoomEvent,AudioSource,AudioFrame,AudioStream,VideoSource,VideoFrame,VideoStream,LocalAudioTrack,LocalVideoTrack,TrackPublishOptions,TrackSource,TrackKind,VideoBufferType,SimulateScenarioKind,dispose } from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
const env=Object.fromEntries(['.env','.env.local'].flatMap(p=>fs.readFileSync(p,'utf8').split(/\r?\n/).filter(s=>/^[A-Z_]+=/.test(s)).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1).replace(/^['"]|['"]$/g,'')];})));
const url=env.VITE_SUPABASE_URL;assert.equal(new URL(url).hostname,'wymywyrdahtahkfxxkkt.supabase.co');
const options={auth:{persistSession:false,autoRefreshToken:false}};
const flow=process.argv.includes('--flow');
const screenSharing=process.argv.includes('--screen');
const preparation=screenSharing||flow||process.argv.includes('--preparation');
const release=screenSharing?'.vercel/family-screen-release':flow?'.vercel/family-flow-release':preparation?'.vercel/family-preparation-release':'.vercel/family-livekit-release';
const planId=randomUUID(),otherPlanId=randomUUID(),testTitle='Creative planning · preparation test';
// The checked-in local placeholder is not a credential. Read the existing linked
// project's key through the authenticated CLI into memory only; never log/store it.
const keys=JSON.parse(execFileSync(process.execPath,[`${process.env.APPDATA}/npm/node_modules/supabase/dist/supabase.js`,'projects','api-keys','--project-ref','wymywyrdahtahkfxxkkt','--output','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
const serviceKey=(Array.isArray(keys)?keys:keys.api_keys).find(k=>k.name==='service_role')?.api_key;
assert.ok(serviceKey,'Linked project service key is required for isolated fixtures');
const admin=createClient(url,serviceKey,options);
const runId=randomUUID(),familyId=randomUUID(),users=[],rooms=[],readers=[],sources=[];
let meetingId,createdFamily=false,passed=0;
const check=(ok,name)=>{assert.ok(ok,name);passed++;console.log('PASS '+name);};
const waitFor=async(predicate,label,ms=20000)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>ms)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,100));}};
const api=async(user,action='read',target=null,preparedPlan=null,extra={})=>{
  const res=await fetch(`${url}/functions/v1/family-meeting`,{method:'POST',headers:{'Content-Type':'application/json',apikey:env.VITE_SUPABASE_ANON_KEY,Authorization:`Bearer ${user?.token||env.VITE_SUPABASE_ANON_KEY}`},body:JSON.stringify({familyId,action,meetingId,target,...(preparedPlan?{planId:preparedPlan}:{}),...extra})});
  const body=await res.json();return {status:res.status,...body};
};
const assertApi=result=>{assert.equal(result.status,200,result.error||'HTTP '+result.status);return result;};
const prep=(user,fields={})=>user.client.rpc('family_meeting_preparation',{p_family_id:familyId,...fields});
const activity=async(user,seen=[])=>{const result=await user.client.rpc('family_activity',{p_family_id:familyId,p_seen:seen});if(result.error)throw result.error;return result.data;};
const prepared=async(user,fields={})=>{const result=await prep(user,fields);if(result.error)throw result.error;return result.data;};
try {
  for(const role of ['leader','member','outsider']){
    const email=`famo-livekit-${runId}-${role}@example.com`,password=randomUUID()+'Aa1!';
    const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:`Meeting Test ${role}`}});
    if(error)throw Error('Test account setup failed: '+error.message);
    const user={id:data.user.id,role};users.push(user);
    if(flow){const named=await admin.from('profiles').update({name:`Meeting Test ${role}`}).eq('id',user.id);if(named.error)throw named.error;}
    const client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);const login=await client.auth.signInWithPassword({email,password});if(login.error)throw Error('Fixture login failed: '+login.error.message);
    user.token=login.data.session.access_token;user.client=client;user.email=email;user.password=password;
  }
  fs.writeFileSync(release+'/test-fixture-ids.json',JSON.stringify({runId,familyId,users:users.map(u=>u.id)}));
  fs.writeFileSync(release+'/test-fixture-'+runId+'.json',JSON.stringify({runId,familyId,users:users.map(u=>u.id)}));
  const family=await admin.from('agencies').insert({id:familyId,name:`LiveKit regression ${runId}`,owner_user_id:users[0].id,is_active:true});if(family.error)throw Error('Fixture Family setup failed: '+family.error.message);createdFamily=true;
  const memberships=await admin.from('agency_memberships').insert(users.slice(0,2).map(u=>({agency_id:familyId,user_id:u.id})));if(memberships.error)throw Error('Fixture membership setup failed: '+memberships.error.message);
  check((await api(null)).status===401,'anonymous access rejected');
  check((await api(users[2])).error==='family_membership_required','outside Family denied');
  check((await api(users[1],'start')).error==='family_leader_required','member cannot start');
  const legacy=await fetch(url+'/functions/v1/livekit-token',{method:'POST',headers:{'Content-Type':'application/json',apikey:env.VITE_SUPABASE_ANON_KEY,Authorization:'Bearer '+users[0].token},body:JSON.stringify({room:'famo-family-meeting-'+randomUUID(),user:users[0].id})});check(legacy.status===403,'legacy voice issuer cannot mint Family room access');
  if(preparation){
    const fields={p_action:'create',p_plan_id:planId,p_title:'Weekly planning',p_starts_at:new Date(Date.now()+86400000).toISOString(),p_time_zone:'Europe/Oslo',p_mode:'scheduled'};
    const saved=await prepared(users[0],fields);check(saved.plans[0].title==='Weekly planning'&&saved.plans[0].time_zone==='Europe/Oslo','leader saves a titled timezone-aware invitation');
    check((await prepared(users[0],fields)).plans.length===1,'retry creates no duplicate invitation');
    check(assertApi(await api(users[0])).state.meeting===null,'scheduling does not start media or an active meeting');
    check((await prepared(users[1])).plans[0].id===planId,'member sees the same upcoming invitation');
    check((await prep(users[2])).error?.message==='family_membership_required','outsider cannot read invitations');
    check((await prep(users[1],{...fields,p_plan_id:randomUUID()})).error?.message==='family_leader_required','member cannot schedule meetings');
    const updated=await prepared(users[0],{...fields,p_action:'update',p_title:testTitle,p_revision:saved.plans[0].updated_at});check(updated.plans[0].title===testTitle,'leader can edit preparation before starting');
    const extra=await prepared(users[0],{...fields,p_plan_id:otherPlanId,p_title:'Later meeting'});const other=extra.plans.find(p=>p.id===otherPlanId);
    await prepared(users[0],{p_action:'cancel',p_plan_id:otherPlanId,p_revision:other.updated_at});check(!(await prepared(users[1])).plans.some(p=>p.id===otherPlanId),'cancel removes the invitation for all members');
    check((await api(users[0],'start',null,otherPlanId)).error==='meeting_plan_changed','cancelled invitation cannot start a room');
  }

  if(flow){
    const feed=await activity(users[1]);check(feed.plans.length===1&&feed.plans[0].id===planId&&feed.plans[0].pinned,'same record is pinned in Chat and listed in Events, including cancellation/retry');
    check(feed.plans[0].creator_name==='Meeting Test leader','announcement includes creator identity');
    check(feed.items.some(i=>i.unread&&i.kind==='meeting'),'scheduled meeting produces an unread badge');
    check((await activity(users[1],feed.items)).items.every(i=>!i.unread),'viewing announcement acknowledges only received versions');
    await users[1].client.auth.signOut();const login=await users[1].client.auth.signInWithPassword({email:users[1].email,password:users[1].password});if(login.error)throw login.error;users[1].token=login.data.session.access_token;
    check((await activity(users[1])).items.every(i=>!i.unread),'read badge persists after fresh login');
    check((await users[2].client.rpc('family_activity',{p_family_id:familyId})).error?.message==='family_membership_required','activity rejects outside Family');
    const chatResult=await users[0].client.rpc('get_or_create_agency_chat');if(chatResult.error)throw chatResult.error;
    const chatId=chatResult.data;
    const profileResult=await admin.from('profiles').select('profile_id').eq('id',users[0].id).single();if(profileResult.error)throw profileResult.error;
    const message=await users[0].client.from('agency_messages').insert({chat_id:chatId,sender_profile_id:profileResult.data.profile_id,content_type:'text',content:'Isolated meeting flow regression'}).select('id').single();if(message.error)throw message.error;
    const unread=await activity(users[1]);check(unread.items.some(i=>i.key==='message:'+message.data.id&&i.unread),'new Family message adds badge');
    check((await activity(users[1],unread.items)).items.every(i=>!i.unread),'reading Family messages clears badge');
    check(!(await activity(users[0])).items.some(i=>i.key==='message:'+message.data.id),'own messages do not create unread badges');
  }
  const start=assertApi(await api(users[0],'start',null,preparation?planId:null));meetingId=start.state.meeting.id;check(!!meetingId,'leader starts a shared active meeting');
  if(preparation){check(start.state.meeting.title===testTitle,'prepared title is visible inside the active meeting');check((await prepared(users[1])).plans[0].status==='live','invitation changes to Live Now for members');check(assertApi(await api(users[0],'start',null,planId)).state.meeting.id===meetingId,'prepared start retry keeps the same active room');}
  if(flow){const feed=await activity(users[1]);check(feed.plans[0].pinned&&feed.plans[0].meeting_id===meetingId&&feed.items.some(i=>i.stage==='live'&&i.unread),'start updates exact pinned invitation and restores live badge');await activity(users[1],feed.items);}
  check(assertApi(await api(users[1])).state.meeting.id===meetingId,'member sees Join meeting state');
  const creds=[];
  for(const user of users.slice(0,2))creds.push(assertApi(await api(user,'connect')));
  for(const c of creds){const claims=JSON.parse(Buffer.from(c.token.split('.')[1],'base64url'));check(claims.video.canPublishData===false&&!claims.video.roomAdmin&&claims.video.canPublishSources.every(s=>['microphone','camera'].includes(s)),'token restricts media sources and grants no administration');}
  let audioFrames=0,videoFrames=0,nonSilent=false;
  const listener=new Room();let speaker=new Room();rooms.push(listener,speaker);
  listener.on(RoomEvent.TrackSubscribed,track=>{
    const reader=(track.kind===TrackKind.KIND_AUDIO?new AudioStream(track):new VideoStream(track)).getReader();readers.push(reader);
    void (async()=>{try {for(;;){const {done,value}=await reader.read();if(done)break;if(track.kind===TrackKind.KIND_AUDIO){audioFrames++;nonSilent ||= value.data.some(v=>Math.abs(v)>100);}else videoFrames++;}}catch{ /* Stream closes on moderation/disconnect. */ }})();
  });
  await listener.connect(creds[0].url,creds[0].token,{autoSubscribe:true});await speaker.connect(creds[1].url,creds[1].token,{autoSubscribe:true});
  await waitFor(()=>listener.remoteParticipants.size===1,'remote participant');check(true,'two authenticated peers connect and participant list updates');
  const audio=new AudioSource(48000,1),video=new VideoSource(160,90);sources.push(audio,video);
  let microphone=LocalAudioTrack.createAudioTrack('Regression microphone',audio),camera=LocalVideoTrack.createVideoTrack('Regression camera',video);
  const micOptions=new TrackPublishOptions();micOptions.source=TrackSource.SOURCE_MICROPHONE;await speaker.localParticipant.publishTrack(microphone,micOptions);
  const cameraOptions=new TrackPublishOptions();cameraOptions.source=TrackSource.SOURCE_CAMERA;await speaker.localParticipant.publishTrack(camera,cameraOptions);
  for(let frame=0;frame<130;frame++){
    const samples=Int16Array.from({length:960},(_,i)=>Math.round(6000*Math.sin(2*Math.PI*440*(frame*960+i)/48000)));
    await audio.captureFrame(new AudioFrame(samples,48000,1,960));
    if(frame%5===0)video.captureFrame(new VideoFrame(new Uint8Array(160*90*4).fill(130),160,90,VideoBufferType.RGBA));
    await new Promise(r=>setTimeout(r,20));
  }
  await waitFor(()=>audioFrames>5&&videoFrames>2&&nonSilent,'received audio and camera frames');
  check(true,`voice transported and decoded (${audioFrames} audio frames, non-silent)`);check(true,`camera transported and decoded (${videoFrames} video frames)`);
  check(assertApi(await api(users[0])).state.participants.filter(p=>p.connection==='connected').length===2,'gateway reports both connected participants');
  if(screenSharing)await verifyScreenSharing({users,listener,speaker,api,assertApi,check,waitFor,rooms,readers,sources,admin,familyId});
  let left=false;speaker.once(RoomEvent.Disconnected,()=>{left=true;});assertApi(await api(users[1],'leave'));await waitFor(()=>left,'voluntary leave');check(true,'Leave disconnects media even before local teardown');
  if(screenSharing)check(assertApi(await api(users[0])).state.screen.active===null&&!([...listener.remoteParticipants.keys()].some(id=>id.startsWith('family-screen:'))),'presenter departure removes only their screen and microphone/camera connection');
  const rejoin=assertApi(await api(users[1],'connect'));speaker=new Room();rooms.push(speaker);await speaker.connect(rejoin.url,rejoin.token,{autoSubscribe:true});check(true,'member can immediately rejoin after leaving');
  const audioAgain=new AudioSource(48000,1),videoAgain=new VideoSource(160,90);sources.push(audioAgain,videoAgain);microphone=LocalAudioTrack.createAudioTrack('Rejoined microphone',audioAgain);camera=LocalVideoTrack.createVideoTrack('Rejoined camera',videoAgain);await speaker.localParticipant.publishTrack(microphone,micOptions);await speaker.localParticipant.publishTrack(camera,cameraOptions);
  let reconnected=false;speaker.on(RoomEvent.Reconnected,()=>{reconnected=true;});
  await speaker.simulateScenario(SimulateScenarioKind.SIMULATE_SIGNAL_RECONNECT);await waitFor(()=>reconnected,'signal reconnect');check(true,'LiveKit reconnect restores the participant');
  check((await api(users[1],'end')).error==='family_leader_required','member cannot end active meeting');
  assertApi(await api(users[0],'mute',users[1].id));
  await waitFor(()=>listener.remoteParticipants.get(users[1].id)?.trackPublications.get(microphone.sid)?.muted || !listener.remoteParticipants.get(users[1].id)?.trackPublications.has(microphone.sid),'leader mute');
  check(true,'leader mute changes remote microphone state');
  const muted=assertApi(await api(users[1],'connect'));const grants=JSON.parse(Buffer.from(muted.token.split('.')[1],'base64url')).video;
  check(JSON.stringify(grants.canPublishSources)==='["camera"]','muted rejoin token cannot publish microphone');
  let removed=false;speaker.on(RoomEvent.Disconnected,()=>{removed=true;});
  assertApi(await api(users[0],'remove',users[1].id));await waitFor(()=>removed,'removed peer disconnect');check(true,'leader removal disconnects the real peer');
  check((await api(users[1],'connect')).error==='meeting_removed','removed member cannot obtain another token');
  const stale=new Room();rooms.push(stale);let rejected=false;try{await stale.connect(creds[1].url,creds[1].token);}catch{rejected=true;}check(rejected,'removed peer cannot reconnect with an already-issued token');
  let ended=false;listener.on(RoomEvent.Disconnected,()=>{ended=true;});assertApi(await api(users[0],'end'));await waitFor(()=>ended,'end disconnect');check(true,'ending meeting disconnects the remaining real peer');
  check(assertApi(await api(users[1])).state.meeting===null,'all members return to waiting state');
  const refresh=await users[0].client.auth.refreshSession();check(!refresh.error,'session refresh succeeds');users[0].token=refresh.data.session.access_token;check(assertApi(await api(users[0])).state.meeting===null,'refreshed session sees ended meeting');
  await users[0].client.auth.signOut();const fresh=await users[0].client.auth.signInWithPassword({email:users[0].email,password:users[0].password});if(fresh.error)throw fresh.error;users[0].token=fresh.data.session.access_token;check(assertApi(await api(users[0])).state.role==='leader','fresh login retains canonical Family role');
  if(flow){const feed=await activity(users[1]);check(feed.plans[0].status==='finished'&&!feed.plans[0].pinned&&!feed.items.some(i=>i.kind==='meeting'),'end removes pin and meeting badge while preserving the Event title');}
  if(preparation){
    const finished=(await prepared(users[0])).plans[0];check(finished.status==='finished'&&finished.title===testTitle,'fresh login preserves the finished meeting title and invitation status');
    check((await api(users[0],'start',null,planId)).error==='meeting_plan_changed','finished invitation cannot create another meeting');
    const transfer=await admin.from('agencies').update({owner_user_id:users[1].id}).eq('id',familyId);if(transfer.error)throw transfer.error;
    check((await prepared(users[0])).role==='member'&&(await prepared(users[1])).role==='leader','ownership is fresh in preparation without signing out');
    const fields={p_action:'create',p_plan_id:randomUUID(),p_title:'Next leader plan',p_time_zone:'UTC',p_mode:'now'};
    check((await prep(users[0],fields)).error?.message==='family_leader_required','previous leader cannot prepare meetings');
    check((await prepared(users[1],fields)).plans.some(p=>p.title==='Next leader plan'),'new leader can prepare meetings immediately');
    const restore=await admin.from('agencies').update({owner_user_id:users[0].id}).eq('id',familyId);if(restore.error)throw restore.error;
  }
  console.log(`LIVE RESULT: ${passed} passed; synthetic audio/video over LiveKit Cloud; no hardware capture.`);
} finally {
  for(const reader of readers)await reader.cancel().catch(()=>{});
  for(const room of rooms)await room.disconnect().catch(()=>{});
  for(const source of sources)await source.close().catch(()=>{});
  if(meetingId&&users[0])await api(users[0],'end').catch(()=>{});
  if(createdFamily){const removed=await admin.from('agencies').delete().eq('id',familyId).eq('name',`LiveKit regression ${runId}`);if(removed.error){process.exitCode=1;console.error('Family fixture cleanup requires follow-up using the saved fixture IDs:',removed.error.message);}}
  for(const user of users){await user.client?.auth.signOut().catch(()=>{});const deleted=await admin.auth.admin.deleteUser(user.id);if(deleted.error){process.exitCode=1;console.error('Auth fixture cleanup failed:',deleted.error.message);}else if(!process.exitCode){const removed=await admin.from('profiles').delete().eq('id',user.id);if(removed.error){process.exitCode=1;console.error('Profile fixture cleanup failed:',removed.error.message);}}}
  await dispose();console.log(process.exitCode?'Fixture cleanup needs verification.':'Fixture cleanup finished.');
}
