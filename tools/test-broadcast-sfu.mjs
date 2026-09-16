// Local loopback SFU only. Never reads project credentials or contacts Production.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import fs from 'node:fs';
import {AccessToken,RoomServiceClient,WebhookReceiver} from '../.vercel/livekit-test-tools/node_modules/livekit-server-sdk/dist/index.js';
import {Room,RoomEvent,AudioSource,LocalAudioTrack,TrackPublishOptions,TrackSource,dispose} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';
import {broadcastGrant,broadcastRoom} from '../supabase/functions/famo-live/core.mjs';
const name=broadcastRoom(randomUUID()),service=new RoomServiceClient('http://127.0.0.1:7880','devkey','secret');
const token=async(identity,role)=>{const t=new AccessToken('devkey','secret',{identity,ttl:60});t.addGrant(broadcastGrant(name,role));return t.toJwt();};
const wait=async(fn,label)=>{const until=Date.now()+12000;while(Date.now()<until){if(await fn())return;await new Promise(r=>setTimeout(r,100));}throw Error(label+' timed out');};
let host=new Room();const viewer=new Room(),source=new AudioSource(48000,1),badSource=new AudioSource(48000,1),checks=[];
const track=LocalAudioTrack.createAudioTrack('synthetic-host',source),bad=LocalAudioTrack.createAudioTrack('forbidden-viewer',badSource);
const options=new TrackPublishOptions({source:TrackSource.SOURCE_MICROPHONE});let subscribed=false,viewerDisconnected=false;
viewer.on(RoomEvent.TrackSubscribed,()=>{subscribed=true;});viewer.on(RoomEvent.Disconnected,()=>{viewerDisconnected=true;});
try{
 await host.connect('ws://127.0.0.1:7880',await token('host','host'));
 await viewer.connect('ws://127.0.0.1:7880',await token('viewer','viewer'));
 let roster=await service.listParticipants(name);assert.equal(roster.length,2);assert.equal(roster.find(p=>p.identity==='viewer').permission.canPublish,false);checks.push('real viewer SFU grant is subscribe-only');
 await host.localParticipant.publishTrack(track,options);await wait(()=>subscribed,'host track subscription');checks.push('host publishes synthetic audio and viewer subscribes over real WebRTC');
 await assert.rejects(viewer.localParticipant.publishTrack(bad,options),/permission|publicat|publish|allowed/i);roster=await service.listParticipants(name);assert.equal(roster.find(p=>p.identity==='viewer').tracks.length,0);
 assert.ok(fs.readFileSync('.vercel/broadcast-livekit/server.log','utf8').split('\n').some(line=>line.includes(name)&&line.includes('no permission to publish track')));checks.push('viewer actual publish blocked: SFU permission-denied log, zero tracks, SDK timeout rejection');
 await host.disconnect();await wait(async()=>!(await service.listParticipants(name)).some(p=>p.identity==='host'),'host leave');host=new Room();await host.connect('ws://127.0.0.1:7880',await token('host','host'));assert.equal((await service.listParticipants(name)).length,2);checks.push('host reconnects to same SFU room without extra participant');
 await service.deleteRoom(name);await wait(()=>viewerDisconnected,'ended room disconnect');checks.push('server DeleteRoom disconnects viewer');
 const body=JSON.stringify({event:'participant_joined',room:{name}}),signed=new AccessToken('devkey','secret',{ttl:60});signed.sha256=createHash('sha256').update(body).digest('base64');const jwt=await signed.toJwt(),receiver=new WebhookReceiver('devkey','secret');
 assert.equal((await receiver.receive(body,jwt)).room.name,name);await assert.rejects(receiver.receive(body+' ',jwt));await assert.rejects(receiver.receive(body,'invalid'));checks.push('actual SDK accepts signed webhook and rejects tampered body/invalid JWT');
 fs.writeFileSync('.vercel/broadcast-sfu-results.json',JSON.stringify({checks,cloudRevocation:'NOT tested: local SFU is not LiveKit Cloud',realDevices:'NOT tested'},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
}finally{await Promise.allSettled([host.disconnect(),viewer.disconnect()]);await Promise.allSettled([track.close(),bad.close()]);dispose();}
