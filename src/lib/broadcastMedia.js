// Isolated adapter using the existing LiveKit transport and permission philosophy.
// Constructor injection permits media/reconnect tests without real devices.
export function createBroadcastMedia({Room,RoomEvent,Track,document,onChange}){
 let room=null,generation=0,host=false,micBlocked=false,disposed=false,facing='user';const audio=new Map();
 const emit=patch=>{if(!disposed)onChange(patch);};
 const snapshot=()=>{if(!room)return;const people=[room.localParticipant,...room.remoteParticipants.values()];emit({mic:room.localParticipant.isMicrophoneEnabled,camera:room.localParticipant.isCameraEnabled,audio:room.canPlaybackAudio,tracks:people.map(p=>({identity:p.identity,local:p===room.localParticipant,track:p.getTrackPublication(Track.Source.Camera)?.track}))});};
 const disconnect=async()=>{const epoch=++generation;const previous=room;room=null;previous?.removeAllListeners();for(const [track,el]of audio){track.detach(el);el.remove();}audio.clear();for(const publication of previous?.localParticipant.trackPublications.values()||[])publication.track?.stop();await previous?.disconnect(true);if(epoch===generation)emit({status:'idle',tracks:[],mic:false,camera:false});};
 const connect=async credential=>{
  const epoch=generation+1;await disconnect();if(disposed||generation!==epoch)return false;host=['host','guest'].includes(credential.self?.role);micBlocked=!!credential.self?.mic_blocked;facing='user';
  const r=new Room({adaptiveStream:true,dynacast:true,videoCaptureDefaults:{resolution:{width:1280,height:720,frameRate:24},facingMode:'user'}});room=r;emit({status:'connecting',error:''});
  const current=()=>room===r&&generation===epoch&&!disposed;
  for(const event of [RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.LocalTrackPublished,RoomEvent.LocalTrackUnpublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.AudioPlaybackStatusChanged])r.on(event,()=>{if(current())snapshot();});
  r.on(RoomEvent.TrackSubscribed,(track)=>{if(!current())return;if(track.kind===Track.Kind.Audio){const el=track.attach();el.autoplay=true;document.body.appendChild(el);audio.set(track,el);}snapshot();});
  r.on(RoomEvent.TrackUnsubscribed,track=>{const el=audio.get(track);if(el){track.detach(el);el.remove();audio.delete(track);}if(current())snapshot();});
  r.on(RoomEvent.Reconnecting,()=>{if(current())emit({status:'reconnecting'});});
  r.on(RoomEvent.Reconnected,()=>{if(current()){emit({status:'connected'});snapshot();}});
  r.on(RoomEvent.Disconnected,()=>{if(current()){const next=generation+1;void disconnect().then(()=>{if(generation===next&&!room)emit({status:'disconnected'});});}});
  try{await r.connect(credential.url,credential.token);if(!current()){await r.disconnect(true);return false;}emit({status:'connected'});snapshot();return true;}
  catch{if(current()){await disconnect();emit({status:'disconnected',error:'Could not connect. Rejoin to try again.'});}return false;}
 };
 const device=async(kind,enabled)=>{
  const r=room;if(!r||!host||(kind==='mic'&&enabled&&micBlocked))return false;
  try{if(kind==='mic')await r.localParticipant.setMicrophoneEnabled(enabled);else if(kind==='camera')await r.localParticipant.setCameraEnabled(enabled);else return false;
   if(room!==r||disposed){for(const p of r.localParticipant.trackPublications.values())p.track?.stop();return false;}snapshot();emit({error:''});return true;
  }catch{if(room===r)emit({error:kind==='mic'?'Microphone unavailable. Check permission, then try again.':'Camera unavailable. Check permission, then try again.'});return false;}
 };
 const switchCamera=async()=>{
  if(!room||!host||!room.localParticipant.isCameraEnabled)return;const r=room;
  const track=r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;if(!track?.restartTrack)return;
  const next=facing==='user'?'environment':'user';try{await track.restartTrack({facingMode:next});if(room!==r||disposed){track.stop();return;}facing=next;snapshot();emit({error:''});}catch{emit({error:'Camera switching is not available on this device. Your current camera is unchanged.'});}
 };
 return {connect,disconnect,device,switchCamera,startAudio:async()=>{try{await room?.startAudio();snapshot();}catch{emit({error:'Tap Enable sound to allow audio playback.'});}},dispose:()=>{disposed=true;void disconnect();}};
}
