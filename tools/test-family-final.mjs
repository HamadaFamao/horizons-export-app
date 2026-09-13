import test from 'node:test';
import assert from 'node:assert/strict';
import {completionRequest} from '../supabase/functions/family-meeting-assets/completion.mjs';
import {createTemporaryRecording,temporaryRecordingSupported,recordingMime} from '../src/lib/temporaryMeetingRecording.js';
const id='00000000-0000-4000-8000-000000000001';
test('delete API requires explicit confirmation and valid scoped item before any mutation',async()=>{
 let called=false;const rpc=async()=>{called=true;};
 for(const body of [{kind:'meeting',confirmed:false},{kind:'anything',confirmed:true},{kind:'file',confirmed:true}])await assert.rejects(()=>completionRequest({actor:id,body:{action:'archive_delete',familyId:id,meetingId:id,operationId:id,...body},rpc}),/meeting_action_invalid/);
 assert.equal(called,false);
});
test('deletion removes storage before finalizing metadata and retries same operation after failure',async()=>{
 const events=[],body={familyId:id,meetingId:id,operationId:id,kind:'meeting',action:'archive_delete',confirmed:true};
 let fail=true;const rpc=async(_,args)=>{events.push(args.p_finish?'finish':args.p_operation);return {paths:['owned/file'],finished:false};};
 const remove=async paths=>{events.push(paths);if(fail)throw Error('offline');};
 await assert.rejects(()=>completionRequest({body,actor:id,rpc,remove}),/offline/);assert.ok(!events.includes('finish'));
 fail=false;await completionRequest({body,actor:id,rpc,remove});assert.deepEqual(events,[id,['owned/file'],id,['owned/file'],'finish']);
});
test('temporary recording API validates session and uses authenticated actor',async()=>{
 let args;await completionRequest({body:{familyId:id,meetingId:id,action:'temporary_start',sessionId:id},actor:id,rpc:async(_,input)=>{args=input;}});assert.equal(args.p_actor,id);assert.equal(args.p_action,'start');
 await assert.rejects(()=>completionRequest({body:{familyId:id,meetingId:id,action:'temporary_start'},actor:id}),/meeting_action_invalid/);
});
function environment(){
 const events=[],nodes=[],meetingTrack={readyState:'live',stop(){throw Error('Must not stop a meeting track');}};
 class Stream{constructor(tracks){this.tracks=tracks;}getTracks(){return this.tracks;}getVideoTracks(){return this.tracks.filter(t=>t.kind==='video');}getAudioTracks(){return this.tracks.filter(t=>t.kind==='audio');}}
 class Recorder{static isTypeSupported(type){return type==='video/webm';}constructor(stream,options){this.state='inactive';this.mimeType=options.mimeType;assert.equal(stream.getTracks().length,2);}start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable({data:new Blob(['media'])});queueMicrotask(()=>this.onstop());}}
 class Audio{resume(){return Promise.resolve();}createMediaStreamDestination(){return {stream:new Stream([{kind:'audio'}])};}createMediaStreamSource(){const n={connect(){events.push('connect');},disconnect(){events.push('disconnect');}};nodes.push(n);return n;}close(){events.push('audio close');return Promise.resolve();}}
 const canvas={captureStream(){return new Stream([{kind:'video',stop(){events.push('canvas stop');}}]);},getContext(){return {fillRect(){},fillText(){},drawImage(){}};}};
 const env={MediaRecorder:Recorder,AudioContext:Audio,HTMLCanvasElement:{prototype:canvas},MediaStream:Stream,Blob,URL:{createObjectURL(){events.push('blob');return 'blob:local';},revokeObjectURL(){events.push('revoke');}},document:{createElement(type){return type==='canvas'?canvas:{muted:true,readyState:2,videoWidth:640,videoHeight:360,play(){return Promise.resolve();},pause(){events.push('pause');}};}}};
 return {env,events,meetingTrack};
}
test('RAM recorder composites camera and microphone and releases only its own resources',async()=>{
 const {env,events,meetingTrack}=environment(),states=[];assert.equal(temporaryRecordingSupported(env),true);assert.equal(recordingMime(env.MediaRecorder),'video/webm');
 const recording=createTemporaryRecording({env,onState:s=>states.push(s),snapshot:()=>({participants:[{name:'Member',camera:true,microphone:true,videoTrack:{mediaStreamTrack:meetingTrack},audioTrack:{mediaStreamTrack:meetingTrack}}]})});
 await recording.start();recording.stop();await new Promise(r=>setImmediate(r));assert.equal(states.at(-1).status,'ready');assert.equal(states.at(-1).url,'blob:local');assert.ok(events.includes('connect'));assert.ok(events.includes('canvas stop'));assert.ok(events.includes('audio close'));recording.dispose();assert.ok(events.includes('revoke'));
});
test('leaving before final recorder callback discards bytes instead of recreating preview',async()=>{
 const {env}=environment(),states=[];const recording=createTemporaryRecording({env,onState:s=>states.push(s),snapshot:()=>({participants:[]})});await recording.start();recording.stop();recording.discard();await new Promise(r=>setImmediate(r));assert.equal(states.at(-1).status,'idle');assert.equal(states.some(s=>s.url),false);recording.dispose();
});
test('unsupported recording browser fails cleanly before capture',async()=>{assert.equal(temporaryRecordingSupported({}),false);await assert.rejects(()=>createTemporaryRecording({env:{},onState(){},snapshot(){}}).start(),/recording_unsupported/);});
