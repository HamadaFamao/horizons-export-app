import {useEffect,useRef,useState} from 'react';
import {Room,RoomEvent,Track} from 'livekit-client';
export default function useCollaborationMedia(){
 const [state,setState]=useState({status:'idle',people:[],mic:false,camera:false,error:'',audio:true});
 const roomRef=useRef(null),epoch=useRef(0),audio=useRef(new Map()),mounted=useRef(true);
 const emit=patch=>{if(mounted.current)setState(s=>({...s,...patch}));};
 const leave=async()=>{const generation=++epoch.current;const room=roomRef.current;roomRef.current=null;room?.removeAllListeners();for(const [track,el] of audio.current){track.detach(el);el.remove();}audio.current.clear();for(const p of room?.localParticipant.trackPublications.values()||[])p.track?.stop();await room?.disconnect(true);if(generation===epoch.current)emit({status:'idle',people:[],mic:false,camera:false});};
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;void leave();};},[]); // eslint-disable-line react-hooks/exhaustive-deps
 const snapshot=()=>{const r=roomRef.current;if(!r)return;emit({mic:r.localParticipant.isMicrophoneEnabled,camera:r.localParticipant.isCameraEnabled,audio:r.canPlaybackAudio,people:[r.localParticipant,...r.remoteParticipants.values()].map(p=>({identity:p.identity,camera:p.getTrackPublication(Track.Source.Camera)?.track,local:p===r.localParticipant,speaking:p.isSpeaking}))});};
 const device=async(kind,enabled)=>{const r=roomRef.current;if(!r)return;try{if(kind==='mic')await r.localParticipant.setMicrophoneEnabled(enabled);else await r.localParticipant.setCameraEnabled(enabled);if(roomRef.current===r){snapshot();emit({error:''});}}catch{if(roomRef.current===r)emit({error:kind==='mic'?'Microphone unavailable. Check browser permission.':'Camera unavailable. Check browser permission.'});}finally{if(roomRef.current!==r){for(const p of r.localParticipant.trackPublications.values())p.track?.stop();await r.disconnect(true);}}};
 const connect=async getToken=>{
  const generation=epoch.current+1;await leave();if(generation!==epoch.current||!mounted.current)return false;emit({status:'connecting',error:''});
  const r=new Room({adaptiveStream:true,dynacast:true,videoCaptureDefaults:{resolution:{width:640,height:360,frameRate:24}}});roomRef.current=r;
  for(const event of [RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.ActiveSpeakersChanged,RoomEvent.LocalTrackPublished,RoomEvent.LocalTrackUnpublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.AudioPlaybackStatusChanged])r.on(event,snapshot);
  r.on(RoomEvent.TrackSubscribed,track=>{if(track.kind===Track.Kind.Audio){const el=track.attach();el.autoplay=true;document.body.appendChild(el);audio.current.set(track,el);}snapshot();});
  r.on(RoomEvent.TrackUnsubscribed,track=>{const el=audio.current.get(track);if(el){track.detach(el);el.remove();audio.current.delete(track);}snapshot();});
  r.on(RoomEvent.Disconnected,()=>{void leave();});
  r.on(RoomEvent.Reconnecting,()=>emit({status:'reconnecting'}));r.on(RoomEvent.Reconnected,()=>emit({status:'connected'}));
  try{const credential=await getToken();if(generation!==epoch.current)return false;await r.connect(credential.url,credential.token);if(generation!==epoch.current){await r.disconnect(true);return false;}emit({status:'connected'});snapshot();return true;}
  catch(error){if(generation===epoch.current){await leave();emit({error:error.message||'Connection failed.'});}return false;}
 };
 return {...state,connect,leave,device,startAudio:async()=>{await roomRef.current?.startAudio();snapshot();}};
}
