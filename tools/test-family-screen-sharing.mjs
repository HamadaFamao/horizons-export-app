import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {RoomEvent,Track,TrackEvent} from 'livekit-client';
import {createMeetingScreen,screenMessage} from '../src/lib/familyMeetingScreen.js';
import {createMeetingMedia} from '../src/lib/familyMeetingMedia.js';
import {screenMeetingRequest} from '../supabase/functions/family-meeting/screen.mjs';
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(overrides={}) {
  const states=[],finished=[],rooms=[];
  const track=new EventEmitter();Object.assign(track,{kind:Track.Kind.Video,stopped:false,stop(){this.stopped=true;},mediaStreamTrack:{readyState:'live'}});
  let captured=false;
  const controller=createMeetingScreen({onState:s=>states.push(s),onFinished:id=>finished.push(id),supported:()=>true,capture:()=>{captured=true;return Promise.resolve([track]);},createRoom:()=>{
    const room=new EventEmitter();Object.assign(room,{connect:async()=>{},disconnect:async()=>{room.disconnected=true;},localParticipant:{publishTrack:async(t,o)=>{room.published={t,o};}}});rooms.push(room);return room;
  },...overrides});
  const credential=async()=>({url:'wss://fixture',token:'screen-only'});
  return{controller,states,finished,rooms,track,credential,get captured(){return captured;}};
}
test('Accept calls the picker within the click, then connects a screen-only publisher',async()=>{
  const f=fixture();const p=f.controller.accept({id:uid(10)},f.credential);assert.equal(f.captured,true);assert.equal(f.states[0].status,'choosing');assert.equal(await p,true);assert.equal(f.rooms[0].published.o.source,Track.Source.ScreenShare);assert.equal(f.states.at(-1).track,f.track);f.controller.stop();assert.equal(f.track.stopped,true);assert.equal(f.finished[0],uid(10));
});
test('denied and cancelled capture give clear feedback and release the invitation',async()=>{
  for(const [name,message] of [['NotAllowedError','denied'],['AbortError','cancelled']]){const f=fixture({capture:async()=>{throw {name};}});assert.equal(await f.controller.accept({id:uid(10)},f.credential),false);assert.equal(f.states.at(-1).message,message);assert.equal(f.rooms.length,0);assert.equal(f.finished.length,1);}
});
test('unsupported browsers can watch without ever opening a picker or requesting a grant',async()=>{
  const f=fixture({supported:()=>false});await f.controller.accept({id:uid(10)},()=>assert.fail('No token'));assert.equal(f.captured,false);assert.equal(f.states.at(-1).message,'unsupported');assert.match(screenMessage('unsupported'),/still watch/);
});
test('cancelling while the picker is open stops every late capture track',async()=>{
  let resolve;const f=fixture({capture:()=>new Promise(r=>{resolve=r;})});const p=f.controller.accept({id:uid(10)},()=>assert.fail('No token'));f.controller.stop();resolve([f.track]);assert.equal(await p,false);assert.equal(f.track.stopped,true);assert.equal(f.rooms.length,0);
});
test('unmount during credential request releases grant and never connects a late screen',async()=>{
  let resolve;const f=fixture();const p=f.controller.accept({id:uid(10)},()=>new Promise(r=>{resolve=r;}));await tick();f.controller.dispose();resolve(await f.credential());assert.equal(await p,false);assert.equal(f.track.stopped,true);assert.equal(f.rooms.length,0);assert.equal(f.finished.length,1);
});
test('browser Stop sharing stops the publisher and preserves independent meeting transport',async()=>{
  const f=fixture();await f.controller.accept({id:uid(10)},f.credential);f.track.emit(TrackEvent.Ended);assert.equal(f.states.at(-1).message,'stopped');assert.equal(f.rooms[0].disconnected,true);assert.equal(f.finished.length,1);
});
test('server revocation stops capture without reissuing a stale stop request',async()=>{
  const f=fixture();await f.controller.accept({id:uid(10)},f.credential);f.controller.sync({active:null,invitation:null,event:{reason:'leader_stopped'}});assert.equal(f.track.stopped,true);assert.equal(f.states.at(-1).message,'leader_stopped');assert.equal(f.finished.length,0);
});
test('screen reconnect/disconnect releases screen permission while main A/V stays independent',async()=>{
  for(const event of [RoomEvent.Disconnected,RoomEvent.Reconnecting]){const f=fixture();await f.controller.accept({id:uid(10)},f.credential);f.rooms[0].emit(event);assert.equal(f.track.stopped,true);assert.equal(f.states.at(-1).message,'disconnected');assert.equal(f.finished.length,1);}
});
test('double acceptance opens only one picker; stale permission failure stops capture',async()=>{
  const f=fixture();const one=f.controller.accept({id:uid(10)},async()=>{throw Error('screen_invitation_changed');});assert.equal(await f.controller.accept({id:uid(10)},f.credential),false);assert.equal(await one,false);assert.equal(f.track.stopped,true);assert.equal(f.states.at(-1).message,'screen_invitation_changed');
});
test('screen-only peers never inflate participant counts and their track is available to the stage',async()=>{
  const room=new EventEmitter(),states=[];const track={};
  Object.assign(room,{localParticipant:{identity:uid(1),trackPublications:new Map(),getTrackPublication:()=>null,setMicrophoneEnabled:async()=>{}},remoteParticipants:new Map([['screen',{identity:'family-screen:'+uid(10),getTrackPublication:source=>source===Track.Source.ScreenShare?{track}:null}]]),connect:async()=>{},disconnect:async()=>{},canPlaybackAudio:true});
  const media=createMeetingMedia({onState:s=>states.push(s),createRoom:()=>room,page:{body:{appendChild(){}}}});await media.connect(async()=>({url:'wss://fixture',token:'main'}));assert.equal(states.at(-1).participants.length,1);assert.equal(states.at(-1).screens[0].track,track);media.dispose();
});

function gateway() {
  const calls=[],signed=[];let view={active:null,invitation:{id:uid(10),user_id:uid(2)},event:null,jobs:[]};
  const state={role:'member',meeting:{id:uid(20)},self:{joined:true},participants:[{user_id:uid(1),role:'leader'},{user_id:uid(2),role:'member'}]};
  const deps={body:{familyId:uid(100),meetingId:uid(20),action:'screen_accept',grantId:uid(10)},actor:uid(2),db:async()=>({state,jobs:[]}),screenDb:async args=>{
    calls.push(['screen',args]);if(args.p_action==='accept')view={...view,active:{id:uid(10),user_id:uid(2),identity:'family-screen:'+uid(10),name:'Member'},invitation:null};
    if(args.p_ack?.length)view={...view,jobs:view.jobs.filter(j=>!args.p_ack.includes(j.id))};return structuredClone(view);
  },live:async(method,args)=>{calls.push([method,args]);return method==='ListParticipants'?{participants:state.participants.map(p=>({identity:p.user_id}))}:{};},sign:async grant=>{signed.push(grant);return 'screen-token';}};
  return{deps,calls,signed,state,get view(){return view;},set view(v){view=v;}};
}
test('screen token is issued only for the accepted recipient and unique screen identity',async()=>{
  const f=gateway(),r=await screenMeetingRequest(f.deps);assert.equal(r.token,'screen-token');assert.equal(f.signed[0].screen,true);assert.equal(f.signed[0].identity,'family-screen:'+uid(10));assert.notEqual(f.signed[0].identity,f.deps.actor);assert.equal(r.state.participants.length,2);
});
test('revocation completes before issuing next presenter token, including explicit Cloud cutoff',async()=>{
  const f=gateway();f.view={...f.view,jobs:[{id:uid(9),meeting_id:uid(20),identity:'family-screen:'+uid(9)}]};await screenMeetingRequest(f.deps);const removal=f.calls.find(c=>c[0]==='RemoveParticipant');assert.equal(removal[1].identity,'family-screen:'+uid(9));assert.ok(removal[1].revokeTokenTs>=Math.floor(Date.now()/1000));assert.ok(f.calls.findIndex(c=>c[0]==='RemoveParticipant')<f.calls.findIndex(c=>c[0]==='screen'&&c[1].p_action==='accept'));
});
test('failed delivery never grants a second presenter and keeps durable revocation pending',async()=>{
  const f=gateway();f.view={...f.view,jobs:[{id:uid(9),meeting_id:uid(20),identity:'family-screen:'+uid(9)}]};f.deps.live=async()=>{throw Error('offline');};await assert.rejects(()=>screenMeetingRequest(f.deps),/offline/);assert.equal(f.signed.length,0);assert.equal(f.view.jobs.length,1);
});
test('a concurrent stop during token signing prevents the credential from escaping',async()=>{
  const f=gateway();f.deps.sign=async()=>{f.view={...f.view,active:null};return 'stale';};await assert.rejects(()=>screenMeetingRequest(f.deps),/screen_invitation_changed/);
});
test('accepted presenter identity survives roster enforcement; unknown screen peers are removed',async()=>{
  const f=gateway();f.deps.body.action='read';f.view={...f.view,invitation:null,active:{id:uid(10),identity:'family-screen:'+uid(10),user_id:uid(2)}};
  f.deps.live=async(method,args)=>{f.calls.push([method,args]);return method==='ListParticipants'?{participants:[{identity:uid(1)},{identity:uid(2)},{identity:'family-screen:'+uid(10),tracks:[{source:3}]},{identity:'family-screen:'+uid(9)}]}:{};};await screenMeetingRequest(f.deps);
  const removed=f.calls.filter(c=>c[0]==='RemoveParticipant').map(c=>c[1].identity);assert.deepEqual(removed,['family-screen:'+uid(9)]);assert.deepEqual(f.calls.find(c=>c[0]==='screen')[1].p_screens,[uid(10)]);
});
test('invalid actions and unauthenticated actors never reach the screen database or signer',async()=>{
  for(const change of [{actor:uid(999),body:{familyId:uid(100),action:'screen_hack'}},{actor:'invalid'}]){const f=gateway();await assert.rejects(()=>screenMeetingRequest({...f.deps,...change}),/invalid|authentication_required/);assert.equal(f.signed.length,0);assert.equal(f.calls.length,0);}
});
