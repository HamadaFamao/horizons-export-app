// Local SFU only. No cloud credentials, accounts, or Production calls.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AccessToken,RoomServiceClient} from '../.vercel/livekit-test-tools/node_modules/livekit-server-sdk/dist/index.js';
import {Room,RoomEvent,AudioSource,LocalAudioTrack,TrackPublishOptions,TrackSource,dispose} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
import {broadcastGrant,broadcastRoom} from '../supabase/functions/famo-live/core.mjs';
const name=broadcastRoom(randomUUID()),service=new RoomServiceClient('http://127.0.0.1:7880','devkey','secret'),host=new Room(),viewer=new Room();let guest=new Room();
const token=async(id,role,muted=false)=>{const t=new AccessToken('devkey','secret',{identity:id,ttl:60});t.addGrant(broadcastGrant(name,role,muted));return t.toJwt();};
const source=new AudioSource(48000,1),track=LocalAudioTrack.createAudioTrack('synthetic-guest',source);let heard=false;
viewer.on(RoomEvent.TrackSubscribed,()=>{heard=true;});
try{
 await host.connect('ws://127.0.0.1:7880',await token('host','host'));
 await viewer.connect('ws://127.0.0.1:7880',await token('viewer','viewer'));
 await guest.connect('ws://127.0.0.1:7880',await token('guest','guest'));
 await guest.localParticipant.publishTrack(track,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE}));
 const until=Date.now()+12000;while(!heard&&Date.now()<until)await new Promise(r=>setTimeout(r,100));assert.ok(heard);console.log('PASS real Guest publishes microphone; Viewer subscribes');
 let roster=await service.listParticipants(name);assert.equal(roster.find(x=>x.identity==='viewer').permission.canPublish,false);assert.equal(roster.find(x=>x.identity==='guest').permission.canPublish,true);console.log('PASS separate Viewer/Guest SFU permissions');
 await host.disconnect();roster=await service.listParticipants(name);assert.ok(roster.find(x=>x.identity==='guest').tracks.length);console.log('PASS Guest media survives Host transport disconnect');
 await service.removeParticipant(name,'guest');await guest.disconnect();
 guest=new Room();await guest.connect('ws://127.0.0.1:7880',await token('rotated-demoted','viewer'));roster=await service.listParticipants(name);assert.equal(roster.find(x=>x.identity==='rotated-demoted').permission.canPublish,false);assert.ok(!roster.find(x=>x.identity==='guest'));console.log('PASS removed publisher reconnects with rotated subscribe-only identity');
 await guest.disconnect();guest=new Room();await guest.connect('ws://127.0.0.1:7880',await token('mic-blocked','guest',true));roster=await service.listParticipants(name);const permission=roster.find(x=>x.identity==='mic-blocked').permission;assert.equal(permission.canPublish,true);assert.deepEqual(permission.canPublishSources,[1]);
 await assert.rejects(()=>guest.localParticipant.publishTrack(track,new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE})));roster=await service.listParticipants(name);assert.equal(roster.find(x=>x.identity==='mic-blocked').tracks.length,0);console.log('PASS SFU rejects microphone publication with camera-only permission');
 await service.deleteRoom(name);console.log('SOCIAL SFU: 5 checks passed; no Cloud revocation claim');
}finally{await host.disconnect();await guest.disconnect();await viewer.disconnect();await track.close();try{await service.deleteRoom(name);}catch{}await dispose();}

