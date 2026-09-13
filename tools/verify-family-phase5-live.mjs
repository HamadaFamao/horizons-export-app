// Explicit disposable Auth/Family fixtures; never uses real member accounts.
// The legacy moderator guard requires Leader context for deletion and exposes no
// DELETE policy. After this script, execute its bounded cleanup.sql through the
// authorized database connector and verify zero remaining fixture rows.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {Room,dispose} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
const env=Object.fromEntries(['.env','.env.local'].flatMap(p=>fs.readFileSync(p,'utf8').split(/\r?\n/).filter(s=>/^[A-Z_]+=/.test(s)).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1).replace(/^['"]|['"]$/g,'')];})));
const url=env.VITE_SUPABASE_URL;assert.equal(new URL(url).hostname,'wymywyrdahtahkfxxkkt.supabase.co');
const keys=JSON.parse(execFileSync(process.execPath,[`${process.env.APPDATA}/npm/node_modules/supabase/dist/supabase.js`,'projects','api-keys','--project-ref','wymywyrdahtahkfxxkkt','--output','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
const serviceKey=(Array.isArray(keys)?keys:keys.api_keys).find(k=>k.name==='service_role')?.api_key;
const options={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(url,serviceKey,options);
const runId=randomUUID(),familyId=randomUUID(),name=`Phase 5 regression ${runId}`,users=[],rooms=[],paths=[];
let meetingId,created=false,passed=0;
const check=(ok,message)=>{assert.ok(ok,message);passed++;console.log('PASS '+message);};
const request=async(user,fn,body)=>{const response=await fetch(`${url}/functions/v1/${fn}`,{method:'POST',headers:{'Content-Type':'application/json',apikey:env.VITE_SUPABASE_ANON_KEY,Authorization:`Bearer ${user?.token||env.VITE_SUPABASE_ANON_KEY}`},body:JSON.stringify({familyId,meetingId,...body})});return {status:response.status,...await response.json()};};
const api=(user,action='read',extra={})=>request(user,'family-meeting',{action,...extra});
const assets=(user,action='list',extra={})=>request(user,'family-meeting-assets',{action,...extra});
const ok=result=>{assert.equal(result.status,200,result.error||'HTTP '+result.status);return result;};
const connect=async user=>{const credential=ok(await api(user,'connect'));const room=new Room();rooms.push(room);await room.connect(credential.url,credential.token,{autoSubscribe:true});return room;};
try{
 for(const role of ['leader','moderator','member','outsider']){
  const email=`famo-collaboration-${runId}-${role}@example.com`,password=randomUUID()+'Aa1!';
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:'Collaboration Test '+role}});if(error)throw error;
  const user={id:data.user.id,role,email,password};users.push(user);const client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);user.client=client;
  const login=await client.auth.signInWithPassword({email,password});if(login.error)throw login.error;user.token=login.data.session.access_token;
 }
 fs.writeFileSync('.vercel/family-phase5-release/test-fixture-ids.json',JSON.stringify({runId,familyId,users:users.map(u=>u.id)}));
 fs.writeFileSync('.vercel/family-phase5-release/cleanup.sql',`begin;\nselect set_config('request.jwt.claims','${JSON.stringify({sub:users[0].id,role:'authenticated'})}',true);\ndelete from public.agency_chat_admins where agency_id='${familyId}' and exists(select 1 from public.agencies where id='${familyId}' and name='${name}');\ndelete from public.agencies where id='${familyId}' and name='${name}';\ndelete from public.profiles where id in (${users.map(u=>`'${u.id}'`).join(',')}) and not exists(select 1 from public.agencies where id='${familyId}');\ncommit;\n`);
 const inserted=await admin.from('agencies').insert({id:familyId,name,owner_user_id:users[0].id,is_active:true});if(inserted.error)throw inserted.error;created=true;
 const joined=await admin.from('agency_memberships').insert(users.slice(0,3).map(u=>({agency_id:familyId,user_id:u.id})));if(joined.error)throw joined.error;
 const assigned=await users[0].client.rpc('set_family_moderator',{p_family_id:familyId,p_user_id:users[1].id,p_enabled:true});if(assigned.error)throw assigned.error;
 const [leader,moderator,member,outsider]=users;
 meetingId=ok(await api(leader,'start')).state.meeting.id;
 let leaderRoom=await connect(leader);const moderatorRoom=await connect(moderator);await connect(member);
 check(ok(await api(moderator)).state.can_manage===false,'Moderator has no host controls while Leader is connected');
 check((await api(moderator,'end')).error==='family_leader_required','server denies moderator ending while Leader is present');
 const requested=ok(await api(member,'screen_request')).state.screen.requests[0];
 check(!!requested,'member can request screen sharing');
 check((await api(member,'screen_start_self',{grantId:randomUUID()})).error==='family_leader_required','member cannot grant themselves screen sharing');
 check((await api(member,'screen_accept',{grantId:requested.id})).error==='screen_invitation_required','unapproved request cannot get a screen token');
 check(ok(await api(moderator,'screen_approve',{grantId:requested.id})).state.screen.invitation.id===requested.id,'Moderator approves screen requests alongside Leader');const accepted=ok(await api(member,'screen_accept',{grantId:requested.id}));
 check(!!accepted.token&&accepted.state.screen.active.user_id===member.id,'approved member gets the unique screen publisher token');
 ok(await api(member,'screen_stop',{grantId:requested.id}));
 const self=ok(await api(leader,'screen_start_self',{grantId:randomUUID()}));check(!!self.token&&self.state.screen.active.user_id===leader.id,'Leader can Share My Screen without inviting themselves');
 ok(await api(leader,'screen_stop',{grantId:self.state.screen.active.id}));
 await api(leader,'leave');await leaderRoom.disconnect();
 check(ok(await api(moderator)).state.can_manage===true,'connected Moderator gets meeting controls after Leader leaves');
 const second=ok(await api(member,'screen_request')).state.screen.requests[0];ok(await api(moderator,'screen_approve',{grantId:second.id}));
 check(ok(await api(member)).state.screen.invitation.id===second.id,'Moderator can approve a request while Leader is away');
 ok(await api(member,'screen_decline',{grantId:second.id}));
  const preparation=await moderator.client.rpc('family_meeting_preparation',{p_family_id:familyId,p_action:'create',p_plan_id:randomUUID(),p_title:'Unauthorized settings',p_time_zone:'UTC',p_mode:'now'});
  check(preparation.error?.message==='family_leader_required','Moderator receives no broader Family preparation management rights');
  const familyManagement=await moderator.client.rpc('set_family_moderator',{p_family_id:familyId,p_user_id:member.id,p_enabled:true});
  check(familyManagement.error?.message==='family_leader_required','meeting Moderator cannot appoint Family Moderators');
 leaderRoom=await connect(leader);check(ok(await api(moderator)).state.can_manage===false,'Leader rejoining immediately takes back meeting controls');
 const bytes=Buffer.from('%PDF-1.4\nSynthetic collaboration test file\n%%EOF\n');
 const uploadId=randomUUID();const reserved=ok(await assets(member,'file_reserve',{fileId:uploadId,name:'Meeting test.pdf',size:bytes.length}));check(ok(await assets(member,'file_reserve',{fileId:uploadId,name:'Meeting test.pdf',size:bytes.length})).id===reserved.id,'upload retry reuses the same meeting file');paths.push(reserved.path);
 const denied=await outsider.client.storage.from('family-meeting-files').upload(reserved.path,bytes,{contentType:'application/octet-stream'});check(!!denied.error,'outside user cannot upload to a reserved file path');
 const upload=await member.client.storage.from('family-meeting-files').upload(reserved.path,bytes,{contentType:'application/octet-stream',upsert:false});if(upload.error)throw upload.error;
 check(ok(await assets(leader)).files.some(f=>f.id===reserved.id),'completed upload appears automatically without finalize call');
 const download=ok(await assets(moderator,'download',{fileId:reserved.id}));const response=await fetch(download.url);const received=Buffer.from(await response.arrayBuffer());
 check(response.ok&&createHash('sha256').update(received).digest('hex')===createHash('sha256').update(bytes).digest('hex'),'authorized member downloads exact private file bytes');
 check(response.headers.get('content-disposition')?.includes('attachment'),'file is served as attachment, not inline active content');
 const direct=await member.client.storage.from('family-meeting-files').download(reserved.path);check(!!direct.error,'direct Storage read is denied; download requires fresh Family authorization');
 check((await assets(outsider,'download',{fileId:reserved.id})).error==='family_membership_required','outside Family cannot obtain file download URL');

 check(ok(await api(moderator)).state.can_moderate===true,'Moderator retains moderation alongside Leader');
 const notes=ok(await assets(leader,'notes_save',{content:'Planning\n- https://github.com/famo',version:0}));check(notes.version===1,'Leader saves shared notes');
 check((await assets(member,'notes_save',{content:'forged',version:1})).error==='meeting_editor_required','Member cannot edit shared notes');
 check(ok(await assets(member,'notes_read')).content.includes('https://github.com'),'Member reads plain-text URL notes');
 const conflict=ok(await assets(moderator,'notes_save',{content:'Moderator version',version:0}));check(conflict.conflict===true&&conflict.version===1,'concurrent notes preserve original and report a conflict');
 check(ok(await assets(moderator,'notes_save',{content:'Moderator version',version:1})).version===2,'Moderator can save notes');
 check(ok(await assets(moderator,'notes_save',{content:'Moderator version',version:1})).version===2,'repeated notes save is idempotent');
 check((await assets(outsider,'notes_read')).error==='family_membership_required','outsider cannot read notes');
 ok(await assets(moderator,'file_hide',{fileId:reserved.id}));check(ok(await assets(member)).files.length===0,'Moderator can hide file without deleting storage');
 check((await assets(member,'download',{fileId:reserved.id})).error==='meeting_file_changed','hidden file cannot receive a new member download URL');
 ok(await assets(moderator,'file_rename',{fileId:reserved.id,name:'Reviewed.pdf'}));ok(await assets(moderator,'file_restore',{fileId:reserved.id}));check(ok(await assets(member)).files[0].name==='Reviewed.pdf','Moderator restores and renames same file');
 check((await assets(member,'file_hide',{fileId:reserved.id})).error==='meeting_editor_required','Member cannot manage shared files');
 check(ok(await assets(leader,'recording_read')).available===false,'recording remains explicitly unavailable until storage approval');
 check((await assets(leader,'recording_start',{recordingId:randomUUID()})).error==='recording_not_configured','unapproved Egress cannot start or receive credentials');
 const hook=await fetch(url+'/functions/v1/family-meeting-recording-hook',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});check(hook.status===401,'unsigned recording callback is rejected');
 ok(await api(leader,'end'));const archive=ok(await assets(member,'archive'));
 check(archive.meetings.some(m=>m.id===meetingId&&m.files===1),'ended meeting appears once in Archive with its original shared file');
 const card=ok(await assets(member,'card'));check(card.id===meetingId&&card.participants.length===3&&card.notes_version===2&&card.files===1&&!!card.ended_at,'finished card has canonical meeting participants files notes and duration');check(ok(await assets(member,'notes_read')).content==='Moderator version','notes remain available after meeting ends');
 const refresh=await member.client.auth.refreshSession();if(refresh.error)throw refresh.error;member.token=refresh.data.session.access_token;check(ok(await assets(member,'archive')).meetings[0].id===meetingId,'Archive survives session refresh');
 await member.client.auth.signOut();const fresh=await member.client.auth.signInWithPassword({email:member.email,password:member.password});if(fresh.error)throw fresh.error;member.token=fresh.data.session.access_token;check(!!ok(await assets(member,'download',{fileId:reserved.id})).url,'fresh login retains private archive download access');
 const departure=await admin.from('agency_memberships').update({left_at:new Date().toISOString()}).eq('agency_id',familyId).eq('user_id',member.id);if(departure.error)throw departure.error;check((await assets(member,'download',{fileId:reserved.id})).error==='family_membership_required','leaving Family immediately revokes new download URLs');
 await moderatorRoom.disconnect();meetingId=ok(await api(moderator,'start')).state.meeting.id;await connect(moderator);check(!!meetingId,'Moderator can start an empty meeting when Leader is away');ok(await api(moderator,'end'));
 console.log(`PHASE 5 LIVE RESULT: ${passed} passed. Recording storage intentionally disabled; no physical devices used.`);
}finally{
 for(const room of rooms)await room.disconnect().catch(()=>{});
 if(meetingId&&users[0])await api(users[0],'end').catch(()=>{});
 if(paths.length){const removed=await admin.storage.from('family-meeting-files').remove(paths);if(removed.error){console.error('File cleanup failed');process.exitCode=1;}}
 for(const user of users){await user.client?.auth.signOut().catch(()=>{});const deleted=await admin.auth.admin.deleteUser(user.id);if(deleted.error){console.error('Auth cleanup failed');process.exitCode=1;}}
 await dispose();console.log(created?'Media stopped, file objects removed and sessions revoked. Run the saved cleanup.sql to remove the guarded Family/profile fixture rows.':'No Family fixture was created.');
}
