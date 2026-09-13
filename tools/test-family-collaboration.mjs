import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Track,RoomEvent} from 'livekit-client';
import {createMeetingMedia} from '../src/lib/familyMeetingMedia.js';
import {prepareMeetingBackground,backgroundMode} from '../src/lib/familyMeetingBackground.js';
import {createMeetingScreen} from '../src/lib/familyMeetingScreen.js';
import {meetingFilesRequest} from '../supabase/functions/family-meeting-assets/core.mjs';
import {meetingRecordingRequest,recordingEvent,recordingView} from '../supabase/functions/family-meeting-assets/recording.mjs';
import {meetingRequest,roomName} from '../supabase/functions/family-meeting/core.mjs';
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('background options are limited to the four requested effects and None',async()=>{
  assert.deepEqual(backgroundMode('blur'),{mode:'background-blur',blurRadius:12});
  for(const mode of ['office','studio','family-room'])assert.equal(backgroundMode(mode).imagePath,`/meeting-backgrounds/${mode}.svg`);
  await assert.rejects(()=>prepareMeetingBackground({},'premium'),/background_invalid/);
});
test('processor uses self-hosted assets and fails closed on unsupported browsers',async()=>{
  await assert.rejects(()=>prepareMeetingBackground({},'blur',async()=>({supportsBackgroundProcessors:()=>false})),/background_unsupported/);
  let options,attached;
  await prepareMeetingBackground({setProcessor:async p=>{attached=p;options.onFrameProcessed();options.onFrameProcessed();options.onFrameProcessed();}},'office',async()=>({supportsBackgroundProcessors:()=>true,BackgroundProcessor:o=>{options=o;return {id:1};}}),async()=>{});
  assert.equal(options.assetPaths.modelAssetPath,'/meeting-backgrounds/selfie_segmenter.tflite');assert.equal(attached.id,1);
});
test('background setup waits for processed frames before allowing camera publication',async()=>{
  let frame,ready=false;
  const setup=prepareMeetingBackground({setProcessor:async()=>{}},'blur',async()=>({supportsBackgroundProcessors:()=>true,BackgroundProcessor:options=>{frame=options.onFrameProcessed;return {destroy:async()=>{}};}})).then(()=>{ready=true;});
  await tick();frame();frame();await tick();assert.equal(ready,false);frame();await setup;assert.equal(ready,true);
});
function cameraFixture(prepare) {
  const states=[],room=new EventEmitter();let publication=null,captured=0;
  const track={stop(){this.stopped=true;},stopProcessor:async()=>{},kind:Track.Kind.Video};
  const person={identity:uid(1),trackPublications:new Map(),isCameraEnabled:false,getTrackPublication:()=>publication,setMicrophoneEnabled:async()=>{},setCameraEnabled:async value=>{person.isCameraEnabled=value;},unpublishTrack:async()=>{publication=null;person.isCameraEnabled=false;},publishTrack:async t=>{publication={track:t};person.isCameraEnabled=true;}};
  Object.assign(room,{localParticipant:person,remoteParticipants:new Map(),connect:async()=>{},disconnect:async()=>{},canPlaybackAudio:true});
  const media=createMeetingMedia({onState:s=>states.push(s),createRoom:()=>room,page:{},captureCamera:async()=>{captured++;return track;},prepareBackground:prepare});
  return{media,states,track,room,person,get captured(){return captured;}};
}
test('camera is published only after background preparation and failures stop capture',async()=>{
  let ready=false;const f=cameraFixture(async()=>{ready=true;});await f.media.connect(async()=>({url:'fixture',token:'test'}));await f.media.background('studio');
  const publish=f.person.publishTrack;f.person.publishTrack=async(...args)=>{assert.equal(ready,true);return publish(...args);};
  await f.media.device('camera',true);assert.equal(f.captured,1);assert.equal(f.person.isCameraEnabled,true);f.media.dispose();
  const failed=cameraFixture(async()=>{throw Error('background_unsupported');});await failed.media.connect(async()=>({}));await failed.media.background('blur');await failed.media.device('camera',true);assert.equal(failed.track.stopped,true);assert.equal(failed.person.isCameraEnabled,false);assert.equal(failed.states.at(-1).error,'background_unsupported');failed.media.dispose();
});
test('leaving while background processing loads stops the late track without publishing',async()=>{
  let resolve;const f=cameraFixture(()=>new Promise(r=>{resolve=r;}));await f.media.connect(async()=>({}));await f.media.background('blur');const pending=f.media.device('camera',true);await tick();await f.media.leave();resolve();await pending;assert.equal(f.track.stopped,true);assert.equal(f.person.isCameraEnabled,false);
});
test('self-sharing survives a poll before its server grant exists, but still needs authorization',async()=>{
  let resolve;const track=new EventEmitter();Object.assign(track,{kind:Track.Kind.Video,stop(){this.stopped=true;},mediaStreamTrack:{readyState:'live'}});
  const room=new EventEmitter();Object.assign(room,{connect:async()=>{},disconnect:async()=>{},localParticipant:{publishTrack:async()=>{room.published=true;}}});
  const screen=createMeetingScreen({onState:()=>{},supported:()=>true,capture:async()=>[track],createRoom:()=>room});
  const pending=screen.accept({id:uid(5),provisional:true},()=>new Promise(r=>{resolve=r;}));await tick();screen.sync({active:null,invitation:null});assert.equal(track.stopped,undefined);assert.equal(room.published,undefined);resolve({});assert.equal(await pending,true);screen.sync({active:null});assert.equal(track.stopped,true);
});
test('file download authorization precedes URL signing; arbitrary paths are ignored',async()=>{
  let signed=false;const deps={actor:uid(1),body:{familyId:uid(2),meetingId:uid(3),action:'download',fileId:uid(4),path:'other/private'},db:async()=>{throw Error('family_membership_required');},storage:{download:async()=>{signed=true;}}};await assert.rejects(()=>meetingFilesRequest(deps),/family_membership_required/);assert.equal(signed,false);
  deps.db=async()=>({path:'authorized/path',name:'notes.pdf'});deps.storage.download=async(path,name)=>{assert.equal(path,'authorized/path');assert.equal(name,'notes.pdf');return 'signed';};assert.equal((await meetingFilesRequest(deps)).url,'signed');
});
test('untrusted recorder names cannot bypass room membership enforcement',async()=>{
  const removed=[];const state={role:'leader',meeting:{id:uid(2)},participants:[{user_id:uid(1)}],self:{joined:true}};
  await meetingRequest({actor:uid(1),body:{familyId:uid(3)},db:async()=>({state,jobs:[]}),live:async(method,body)=>{if(method==='ListParticipants')return {participants:[{identity:uid(1)},{identity:'real-recorder',kind:2},{identity:'EGRESS-fake',kind:0}]};if(method==='RemoveParticipant')removed.push(body.identity);return{};},sign:async()=>{}});
  assert.deepEqual(removed,['EGRESS-fake']);
});
const event=(status='EGRESS_ACTIVE')=>({egressId:'EG_test',roomName:roomName(uid(2)),status,updatedAt:'100',roomComposite:{fileOutputs:[{filepath:`${uid(1)}/${uid(2)}/${uid(3)}.mp4`}]},fileResults:status==='EGRESS_COMPLETE'?[{filename:`${uid(1)}/${uid(2)}/${uid(3)}.mp4`,size:'500',duration:'3000000000'}]:[]});
test('recording events bind room and output to the same meeting and require a saved file',()=>{
  assert.equal(recordingEvent(event()).p_recording_id,uid(3));assert.equal(recordingEvent(event('EGRESS_COMPLETE')).p_duration,3);
  assert.equal(recordingEvent({...event(),roomName:roomName(uid(9))}),null);
  assert.equal(recordingEvent({...event('EGRESS_COMPLETE'),fileResults:[]}).p_status,'failed');
});
test('recording views never expose provider identifiers or storage paths',()=>{
  const view=recordingView({ended:false,recordings:[{id:uid(3),status:'ready',egress_id:'private',storage_key:'private'}]},true);
  assert.equal(view.recordings[0].downloadable,false);assert.ok(!JSON.stringify(view).includes('private'));
});
test('unconfigured recording cannot start and no provider request is made before membership',async()=>{
  let provider=false;const deps={actor:uid(4),body:{familyId:uid(1),meetingId:uid(2),action:'recording_start',recordingId:uid(3)},available:false,db:async()=>({recordings:[],ended:false}),live:async()=>{provider=true;},egress:{},update:async()=>{}};
  await assert.rejects(()=>meetingRecordingRequest(deps),/recording_not_configured/);assert.equal(provider,false);
  deps.db=async()=>{throw Error('family_membership_required');};await assert.rejects(()=>meetingRecordingRequest(deps),/family_membership_required/);assert.equal(provider,false);
});
test('recording start reserves once, uses actual roster, and reconciles provider status',async()=>{
  const calls=[],record={id:uid(3),status:'starting',storage_key:`${uid(1)}/${uid(2)}/${uid(3)}.mp4`,created_at:new Date().toISOString()};
  const deps={actor:uid(4),body:{familyId:uid(1),meetingId:uid(2),action:'recording_start',recordingId:uid(3)},available:true,
    db:async args=>{calls.push(args);return {recordings:[record],ended:false,started:args.p_action==='start'};},
    live:async()=>({participants:[{identity:uid(4)}]}),egress:{start:async(room,path)=>{assert.equal(room,roomName(uid(2)));assert.equal(path,record.storage_key);return event();},list:async()=>[event()]},update:async args=>{record.status=args.p_status;}};
  const view=await meetingRecordingRequest(deps);assert.deepEqual(calls.find(c=>c.p_action==='start').p_connected,[uid(4)]);assert.equal(view.recordings[0].status,'active');
});
test('ambiguous recording start does not retry provider start or advertise success',async()=>{
  let starts=0;const record={id:uid(3),status:'starting',storage_key:'path',created_at:new Date().toISOString()};
  const deps={actor:uid(4),body:{familyId:uid(1),meetingId:uid(2),action:'recording_start',recordingId:uid(3)},available:true,db:async args=>({recordings:[record],ended:false,started:args.p_action==='start'}),live:async()=>({participants:[{identity:uid(4)}]}),egress:{start:async()=>{starts++;throw Error('timeout');}},update:async()=>{}};
  await assert.rejects(()=>meetingRecordingRequest(deps),/recording_start_pending/);assert.equal(starts,1);
});
