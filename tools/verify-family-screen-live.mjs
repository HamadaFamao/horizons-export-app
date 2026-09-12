import {randomUUID} from 'node:crypto';
import {Room,RoomEvent,VideoSource,VideoFrame,VideoStream,LocalVideoTrack,TrackPublishOptions,TrackSource,VideoBufferType} from '../.vercel/livekit-test-tools/node_modules/@livekit/rtc-node/dist/index.js';

// Real Family RPCs/Auth and LiveKit Cloud, using synthetic pixels (no device capture).
export async function verifyScreenSharing({users,listener,speaker,api,assertApi,check,waitFor,rooms,readers,sources,admin,familyId}) {
  const [leader,member,outsider]=users;
  const call=(user,action,grantId=null,target=null)=>api(user,action,target,null,{grantId});
  const invite=async target=>assertApi(await call(leader,'screen_invite',null,target.id)).state.screen.invitation;
  const accept=async(user,invitation)=>assertApi(await call(user,'screen_accept',invitation.id));
  const options=new TrackPublishOptions();options.source=TrackSource.SOURCE_SCREENSHARE;
  const makeTrack=()=>{const source=new VideoSource(640,360);sources.push(source);return {source,track:LocalVideoTrack.createVideoTrack('Synthetic Family presentation',source)};};
  check((await call(member,'screen_invite',null,leader.id)).error==='family_leader_required','member cannot invite a screen share');
  check((await call(outsider,'screen_accept',randomUUID())).error==='family_membership_required','outsider cannot accept or discover sharing');
  check((await call(member,'screen_accept',randomUUID())).error==='screen_invitation_changed','member cannot mint an uninvited screen credential');
  const unauthorized=makeTrack();let denied=false;try{await speaker.localParticipant.publishTrack(unauthorized.track,options);}catch{denied=true;}check(denied,'LiveKit denies screen publication on the ordinary microphone/camera connection');
  let invitation=await invite(member);
  check(assertApi(await api(member)).state.screen.invitation.id===invitation.id,'member receives the leader invitation');
  check((await call(leader,'screen_accept',invitation.id)).error==='screen_invitation_required','leader cannot accept on behalf of another participant');
  check(assertApi(await call(member,'screen_decline',invitation.id)).state.screen.invitation===null,'Not Now declines without starting a screen');
  check((await call(member,'screen_accept',invitation.id)).error==='screen_invitation_changed','declined invitation cannot be reused');
  invitation=await invite(member);let credential=await accept(member,invitation);
  const grant=JSON.parse(Buffer.from(credential.token.split('.')[1],'base64url')).video;
  check(JSON.stringify(grant.canPublishSources)==='["screen_share"]'&&!grant.canSubscribe&&!grant.canPublishData&&!grant.roomAdmin,'screen credential cannot publish microphone, camera, audio, data or administer the room');
  let screenFrames=0;
  const observe=(track,publication,person)=>{
    if(!person.identity.startsWith('family-screen:'))return;
    const reader=new VideoStream(track).getReader();readers.push(reader);
    void(async()=>{try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.frame.width===640&&value.frame.height===360)screenFrames++;}}catch{/* Stop/switch closes the stream. */}})();
  };
  listener.on(RoomEvent.TrackSubscribed,observe);
  const publish=async credential=>{
    const room=new Room();rooms.push(room);await room.connect(credential.url,credential.token,{autoSubscribe:false});const {source,track}=makeTrack();await room.localParticipant.publishTrack(track,options);
    const previous=screenFrames;
    for(let i=0;i<25;i++){source.captureFrame(new VideoFrame(new Uint8Array(640*360*4).fill(165),640,360,VideoBufferType.RGBA));await new Promise(r=>setTimeout(r,70));}
    // The leader's main connection receives even its own separate screen publisher.
    await waitFor(()=>screenFrames>previous,'decoded shared screen frames');return room;
  };
  let publisher=await publish(credential);
  const active=assertApi(await api(leader)).state;
  check(active.screen.active.id===invitation.id&&active.screen.active.status==='sharing','shared screen is active with the correct presenter');
  check(active.participants.length===2,'screen connection does not duplicate participant cards or counts');
  check(screenFrames>0,`screen pixels transported and decoded (${screenFrames} frames at 640x360)`);
  check((await call(member,'screen_stop',randomUUID())).error==='screen_invitation_changed','stale stop does not affect the current screen');
  let stopped=false;publisher.once(RoomEvent.Disconnected,()=>{stopped=true;});assertApi(await call(leader,'screen_stop',invitation.id));await waitFor(()=>stopped,'leader stops screen');
  check(listener.remoteParticipants.has(member.id)&&speaker.remoteParticipants.has(leader.id),'leader stops the screen while both ordinary meeting connections remain');
  const revoked=new Room();rooms.push(revoked);let rejected=false;try{await revoked.connect(credential.url,credential.token);}catch{rejected=true;}check(rejected,'revoked screen token cannot reconnect within Cloud revocation buffer');
  invitation=await invite(member);credential=await accept(member,invitation);publisher=await publish(credential);
  const selfInvite=await invite(leader);check(assertApi(await api(member)).state.screen.active.id===invitation.id,'existing screen stays while next presenter considers invitation');
  const next=await accept(leader,selfInvite);await waitFor(()=>!listener.remoteParticipants.has(credential.identity),'previous screen removed before next presenter');
  check((await call(member,'screen_accept',invitation.id)).error==='screen_invitation_changed','superseded invitation cannot regain screen permission');
  publisher=await publish(next);let view=assertApi(await api(leader)).state;
  check(view.screen.active.user_id===leader.id&&[...listener.remoteParticipants.keys()].filter(id=>id.startsWith('family-screen:')).length===1,'switch has exactly one presenter, including leader self-invitation');
  check(view.participants.length===2,'screen switching preserves ordinary participants');
  await publisher.disconnect();view=assertApi(await call(leader,'screen_stop',selfInvite.id)).state;check(view.screen.active===null,'presenter can stop independently and meeting continues');
  invitation=await invite(member);credential=await accept(member,invitation);publisher=await publish(credential);
  const transfer=await admin.from('agencies').update({owner_user_id:member.id}).eq('id',familyId);if(transfer.error)throw transfer.error;
  check(assertApi(await api(member)).state.screen.active===null,'ownership transfer revokes previous leader screen consent');
  check((await call(leader,'screen_invite',null,member.id)).error==='family_leader_required','previous leader cannot invite after ownership transfer');
  const restore=await admin.from('agencies').update({owner_user_id:leader.id}).eq('id',familyId);if(restore.error)throw restore.error;
  // Main leave and meeting end below exercise cleanup with a currently active share.
  invitation=await invite(member);credential=await accept(member,invitation);await publish(credential);
  check(assertApi(await api(leader)).state.screen.active.user_id===member.id,'presenter is active before testing primary connection departure');
  listener.off(RoomEvent.TrackSubscribed,observe);
}
