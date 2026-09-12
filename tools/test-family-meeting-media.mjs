import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { RoomEvent, Track, DisconnectReason } from 'livekit-client';
import { createMeetingMedia, mediaError, mediaMessage } from '../src/lib/familyMeetingMedia.js';
import { meetingRequest,roomName,sources } from '../supabase/functions/family-meeting/core.mjs';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
  const states=[],rooms=[];let credential;
  const person={identity:id(1),name:'Member',trackPublications:new Map(),getTrackPublication:()=>null,isMicrophoneEnabled:false,isCameraEnabled:false,permissions:{canPublishSources:[1,2]}};
  const createRoom=()=>{
    const room=new EventEmitter();Object.assign(room,{localParticipant:{...person},remoteParticipants:new Map(),canPlaybackAudio:true,connect:async()=>{},disconnect:async()=>{room.disconnected=true;},startAudio:async()=>{room.canPlaybackAudio=true;}});
    room.localParticipant.setMicrophoneEnabled=async value=>{room.localParticipant.isMicrophoneEnabled=value;};
    room.localParticipant.setCameraEnabled=async value=>{room.localParticipant.isCameraEnabled=value;};rooms.push(room);return room;
  };
  const media=createMeetingMedia({createRoom,onState:s=>states.push(s),page:{body:{appendChild:()=>{}}}});
  const connect=()=>media.connect(()=>Promise.resolve(credential||{url:'wss://test',token:'test',identity:id(1),state:{participants:[]}}));
  return {media,rooms,states,connect,setCredential:c=>{credential=c;}};
}
test('join enables microphone only; camera is opt-in, live track/speaking states update',async()=>{
  const f=fixture();await f.connect();const r=f.rooms[0];assert.equal(r.localParticipant.isMicrophoneEnabled,true);assert.equal(r.localParticipant.isCameraEnabled,false);
  await f.media.device('camera',true);assert.equal(f.states.at(-1).participants[0].camera,true);
  r.localParticipant.isSpeaking=true;r.emit(RoomEvent.ActiveSpeakersChanged,[]);assert.equal(f.states.at(-1).participants[0].speaking,true);await f.media.leave();
});
test('microphone denial preserves connected listening and camera denial remains recoverable',async()=>{
  const f=fixture();const p=f.media.connect(async()=>{f.rooms[0].localParticipant.setMicrophoneEnabled=async()=>{throw {name:'NotAllowedError'};};return {url:'wss://test',token:'test'};});await p;
  assert.equal(f.states.at(-1).status,'connected');assert.equal(f.states.at(-1).error,'microphone_denied');
  f.rooms[0].localParticipant.setCameraEnabled=async()=>{throw {name:'NotFoundError'};};await f.media.device('camera',true);assert.equal(f.states.at(-1).error,'camera_missing');f.media.dispose();
});
test('leave during credential retrieval never connects or starts capture',async()=>{
  const f=fixture();let resolve;const join=f.media.connect(()=>new Promise(r=>{resolve=r;}));await tick();let connected=false;f.rooms[0].connect=async()=>{connected=true;};await f.media.leave();resolve({url:'wss://test',token:'test'});assert.equal(await join,false);assert.equal(connected,false);assert.equal(f.rooms[0].disconnected,true);
});
test('two overlapping connect requests keep only the most recent room',async()=>{
  const f=fixture();const one=f.connect(),two=f.connect();const results=await Promise.all([one,two]);assert.deepEqual(results,[false,true]);assert.equal(f.rooms.length,1);f.media.dispose();
});
test('leaving while device permission is pending stops a late arriving track',async()=>{
  const f=fixture();await f.connect();const r=f.rooms[0];let resolve,stopped=0;r.localParticipant.setCameraEnabled=()=>new Promise(done=>{resolve=()=>{r.localParticipant.trackPublications.set('camera',{track:{stop:()=>stopped++}});done();};});
  const camera=f.media.device('camera',true);await f.media.leave();resolve();await camera;assert.ok(stopped>0);assert.equal(f.states.at(-1).status,'idle');
});
test('audio attachment is detached on unsubscribe and all tracks/listeners stop on unmount',async()=>{
  const f=fixture();await f.connect();let removed=0,detached=0,stopped=0;const track={kind:Track.Kind.Audio,attach:()=>({setAttribute(){},remove(){removed++;}}),detach(){detached++;}};
  const r=f.rooms[0];r.emit(RoomEvent.TrackSubscribed,track);r.emit(RoomEvent.TrackUnsubscribed,track);assert.equal(removed,1);assert.equal(detached,1);
  r.localParticipant.trackPublications.set('mic',{track:{stop:()=>stopped++}});f.media.dispose();assert.equal(stopped,1);assert.equal(r.eventNames().length,0);
});
test('reconnect preserves controls and removal/duplicate/end have distinct feedback',async()=>{
  for(const [reason,code] of [[DisconnectReason.PARTICIPANT_REMOVED,'removed'],[DisconnectReason.DUPLICATE_IDENTITY,'duplicate'],[DisconnectReason.ROOM_DELETED,'ended']]){const f=fixture();await f.connect();const r=f.rooms[0];r.emit(RoomEvent.ConnectionStateChanged,'reconnecting');assert.equal(f.states.at(-1).status,'reconnecting');r.emit(RoomEvent.ConnectionStateChanged,'connected');r.emit(RoomEvent.Disconnected,reason);assert.equal(f.states.at(-1).error,code);assert.equal(r.disconnected,true);}
});
test('leader mute cannot be re-enabled locally and permission changes are reflected',async()=>{
  const f=fixture();f.setCredential({url:'wss://test',token:'test',identity:id(1),state:{participants:[{user_id:id(1),muted_by_leader:true}]}});await f.connect();assert.equal(f.rooms[0].localParticipant.isMicrophoneEnabled,false);await f.media.device('microphone',true);assert.equal(f.rooms[0].localParticipant.isMicrophoneEnabled,false);await f.media.device('camera',true);assert.equal(f.rooms[0].localParticipant.isCameraEnabled,true);f.media.dispose();
});
test('friendly media messages do not reveal device exceptions',()=>{assert.equal(mediaError({name:'NotAllowedError'},'camera'),'camera_denied');assert.match(mediaMessage('microphone_denied'),/still listen/);assert.match(mediaMessage('camera_missing',true),/كاميرا/);});
function gateway(){const calls=[],signed=[];let jobs=[],state={role:'leader',meeting:{id:id(10)},self:{joined:true},participants:[{user_id:id(1),role:'leader',muted_by_leader:false},{user_id:id(2),role:'member',muted_by_leader:false}]};
  const deps={actor:id(1),body:{familyId:id(20)},db:async args=>{calls.push(['db',args]);if(args.p_ack?.length)jobs=[];return {state,jobs};},live:async(method,args)=>{calls.push([method,args]);return method==='ListParticipants'?{participants:state.participants.map(p=>({identity:p.user_id}))}:{};},sign:async grant=>{signed.push(grant);return 'test-token';}};
  return {deps,calls,signed,setJobs:value=>{jobs=value;},setState:value=>{state=value;},get state(){return state;}};
}
test('gateway rejects invalid inputs and no identity comes from the request body',async()=>{
  const f=gateway();await assert.rejects(meetingRequest({...f.deps,actor:null}),/authentication/);await assert.rejects(meetingRequest({...f.deps,body:{familyId:id(20),action:'screen_share'}}),/action_invalid/);assert.deepEqual(f.calls,[]);
  await meetingRequest({...f.deps,body:{familyId:id(20),action:'connect',meetingId:id(10),actor:id(99)}});assert.equal(f.signed[0].identity,id(1));assert.equal(f.signed[0].room,roomName(id(10)));assert.deepEqual(sources(true),[1]);assert.deepEqual(sources(false),[1,2]);
});
test('membership is checked before any LiveKit request or token issuance',async()=>{const f=gateway();f.deps.db=async()=>{throw new Error('family_membership_required');};await assert.rejects(meetingRequest(f.deps),/membership/);assert.deepEqual(f.calls,[]);assert.deepEqual(f.signed,[]);});
test('durable end revokes every participant before deleting the room, then acknowledges',async()=>{
  const f=gateway();f.setJobs([{id:id(30),meeting_id:id(10),action:'end',targets:[id(1),id(2)]}]);f.setState({...f.state,meeting:null,participants:[]});await meetingRequest(f.deps);
  const calls=f.calls.filter(c=>c[0]!=='db');assert.deepEqual(calls.map(c=>c[0]),['RemoveParticipant','RemoveParticipant','DeleteRoom']);assert.ok(calls[0][1].revokeTokenTs>Date.now()/1000);assert.ok(f.calls.some(c=>c[0]==='db'&&c[1].p_ack?.includes(id(30))));
});
test('failed LiveKit delivery is never acknowledged and retry can complete it',async()=>{
  const f=gateway();f.setJobs([{id:id(30),meeting_id:id(10),action:'remove',targets:[id(2)]}]);const live=f.deps.live;f.deps.live=async()=>{throw new Error('meeting_media_unavailable');};await assert.rejects(meetingRequest(f.deps),/unavailable/);assert.ok(!f.calls.some(c=>c[0]==='db'&&c[1].p_ack?.length));f.deps.live=live;await meetingRequest(f.deps);assert.ok(f.calls.some(c=>c[0]==='RemoveParticipant'));
});
test('token issuance fails closed if meeting ends while signing',async()=>{const f=gateway();f.deps.sign=async()=>{f.setState({...f.state,meeting:null,self:{joined:false}});return 'never-return-this';};await assert.rejects(meetingRequest({...f.deps,body:{familyId:id(20),action:'connect',meetingId:id(10)}}),/meeting_changed/);});
test('a closed media connection disappears immediately despite an unexpired metadata lease',async()=>{const f=gateway();f.deps.live=async()=>({participants:[]});const result=await meetingRequest(f.deps);assert.deepEqual(result.state.participants,[]);assert.equal(result.state.self.joined,false);});
