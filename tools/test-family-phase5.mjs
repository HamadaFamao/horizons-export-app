import test from 'node:test';
import assert from 'node:assert/strict';
import {noteLinks,meetingDuration} from '../src/lib/meetingNotes.js';
import {uploadMeetingFile} from '../src/lib/familyMeetingAssets.js';
import {meetingFilesRequest} from '../supabase/functions/family-meeting-assets/core.mjs';
import {invitationStatus} from '../src/lib/familyMeetingPreparation.js';
const id='00000000-0000-4000-8000-000000000001';
test('notes detect plain URLs and preserve text without executable schemes',()=>{
 const parts=noteLinks('See https://github.com/famo, www.figma.com and javascript:alert(1) <b>hello</b>');
 assert.deepEqual(parts.filter(x=>x.href).map(x=>x.href),['https://github.com/famo','https://www.figma.com/']);
 assert.equal(parts.map(x=>x.text).join(''),'See https://github.com/famo, www.figma.com and javascript:alert(1) <b>hello</b>');
 assert.equal(noteLinks('data:text/html,test').some(x=>x.href),false);
 assert.equal(noteLinks('https://example.com/a_(b)').find(x=>x.href).href,'https://example.com/a_(b)');
});
test('countdown progresses across day hour minute boundaries and Live Now',()=>{
 const now=Date.parse('2026-09-13T09:00:00Z'),plan={status:'scheduled',starts_at:new Date(now+25*3600000).toISOString()};
 assert.match(invitationStatus(plan,now,false,'UTC').detail,/1 day 1h/);
 assert.match(invitationStatus(plan,now+20*3600000,false,'UTC').detail,/5h 0m/);
 assert.match(invitationStatus(plan,now+24*3600000+40*60000,false,'UTC').detail,/20 minutes/);
 assert.equal(invitationStatus({...plan,status:'live'},now).label,'Live Now');
});
test('meeting duration handles short and multi-hour meetings',()=>{assert.equal(meetingDuration(20),'Under a minute');assert.equal(meetingDuration(7260),'2h 1m');assert.equal(meetingDuration(null),'Under a minute');});
test('retry finalizes the same uploaded object after an ambiguous response',async()=>{
 const calls=[],client={functions:{invoke:async(_, {body})=>{calls.push(body);return {data:body.action==='file_reserve'?{id,path:'fixed-path'}:{files:[{id}]}};}},storage:{from:()=>({upload:async()=>({error:{message:'already exists'}})})}};
 const file={name:'Plan.pdf',size:20};assert.equal((await uploadMeetingFile(client,{familyId:id,meetingId:id,file,uploadId:id})).files[0].id,id);
 assert.equal(calls[0].fileId,id);assert.equal(calls[0].action,'file_reserve');assert.equal(calls[1].action,'finalize');
});
test('unsupported uploads fail before contacting Storage',async()=>{await assert.rejects(()=>uploadMeetingFile({}, {familyId:id,meetingId:id,file:{name:'script.exe',size:10},uploadId:id}),/meeting_file_invalid/);});
test('notes gateway rejects malformed requests before database and forwards canonical actor',async()=>{
 let args;const collaboration=async input=>{args=input;return {version:1};};
 await meetingFilesRequest({body:{familyId:id,meetingId:id,action:'notes_save',content:'- https://notion.so',version:0},actor:id,collaboration});assert.equal(args.p_actor,id);assert.equal(args.p_payload.version,0);
 await assert.rejects(()=>meetingFilesRequest({body:{familyId:id,meetingId:id,action:'notes_save',content:'x',version:-1},actor:id,collaboration}),/meeting_notes_invalid/);
 await assert.rejects(()=>meetingFilesRequest({body:{familyId:id,meetingId:'invalid',action:'card'},actor:id,collaboration}),/meeting_action_invalid/);
});
