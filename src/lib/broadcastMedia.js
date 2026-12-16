// Isolated adapter using the existing LiveKit transport and permission philosophy.
// Constructor injection permits media/reconnect tests without real devices.
import {recordBroadcastDiagnostic} from './broadcastDiagnostics.js';
import {DisconnectReason,VideoPresets} from 'livekit-client';
const isMobileDevice=doc=>{const view=doc?.defaultView;return Boolean(view&&(view.matchMedia?.('(pointer: coarse)')?.matches||(Number(view.innerWidth||0)>0&&view.innerWidth<=768)||/Android|iPhone|iPad|iPod|Mobile/i.test(view.navigator?.userAgent||'')));};
import {HOST_NAVIGATION_GRACE_MS} from './liveUx.js';
import {MEETING_BACKGROUNDS} from './familyMeetingBackground.js';
import {prepareLiveBackground} from './liveBackground.js';
import {VOICE_FILTERS} from './voiceFilters.js';
import {createStageAudioProcessor} from './stageAudioProcessor.js';
import {RoomMusicPlayer} from './roomMusic.js';
import {needsVideoFilterProcessor,normalizeVideoFilter,originalVideoFilter} from './liveVideoFilter.js';
import {createVideoFilterBinding} from './liveVideoFilterBinding.js';
import {playSynthesizedSfx} from './liveSoundboard.js';
export function createBroadcastMedia({Room,RoomEvent,Track,document,onChange,onSuspend,onNavigation,preferences={},musicPlayer=new RoomMusicPlayer(),prepareBackground=prepareLiveBackground,captureCamera=async options=>(await import('livekit-client')).createLocalVideoTrack(options)}){
 let room=null,generation=0,privacyEpoch=0,captureEpoch=0,presentationActive=true,host=false,micBlocked=false,disposed=false,facing=preferences.facing||'user',facingInitialized=!!preferences.facing,intendedCamera=!!preferences.intendedCamera,intendedMic=!!preferences.intendedMic,remoteMuted=false;const audio=new Map();
 const setRemoteMuted=muted=>{remoteMuted=Boolean(muted);for(const el of audio.values())el.muted=remoteMuted;emit({remoteMuted});};
 const emit=patch=>{if(!disposed){if(patch.status)recordBroadcastDiagnostic('media',patch.status);onChange(patch);}};
 let navigation=null,sleepingStop=Promise.resolve(),owner=false,viewing=true,navigationAllowed=false,navigationRecoveryEnabled=false;
 let credentialIdentity=null,transportConnected=false,returning=false;
 let classic=false,backgroundValue='none';const pendingCameras=new Set();
 let videoFilter=originalVideoFilter();
 const filters=createVideoFilterBinding({current:()=>!disposed&&(classic||backgroundValue==='none')&&host&&!!room&&presentationActive&&!document.hidden,onChange:patch=>{videoFilter=patch.videoFilter;emit({...patch,mirrorCssFallback:false});snapshot();},onSample:sample=>emit({videoFilterSample:sample})});
 const setVideoFilter=async value=>{
  if((!classic&&backgroundValue!=='none')||!host||!room||disposed||document.hidden||!presentationActive)return false;
  const normalized=normalizeVideoFilter(value);
  videoFilter=normalized;emit({videoFilter,mirrorCssFallback:false});
  const track=room.localParticipant.isCameraEnabled?room.localParticipant.getTrackPublication(Track.Source.Camera)?.track:null;
  const applied=await filters.apply(track,videoFilter);
  if(!applied&&normalized.mirror){videoFilter={...videoFilter,mirror:true};emit({videoFilter,mirrorCssFallback:true});}
  return applied;
 };
 let audioEffect='none',audioProcessor=null,musicEpoch=0,musicAllowed=false,autoDucking=true,duckTimer=null;
 const clearVoiceDuck=()=>{if(duckTimer){clearTimeout(duckTimer);duckTimer=null;}musicPlayer.setVoiceDucked?.(false);emit({musicDucked:false});};
 const stopMusic=()=>{++musicEpoch;clearVoiceDuck();audioProcessor?.attachMusic(null);void musicPlayer.stop();emit({musicTitle:null,musicPlaying:false,musicSongId:null});};
 const trace=status=>recordBroadcastDiagnostic('lifecycle',status,0,{hidden:!!document.hidden,sleeping:!!navigation,camera:!!room?.localParticipant.isCameraEnabled,mic:!!room?.localParticipant.isMicrophoneEnabled,intendedCamera,intendedMic,owner,background:backgroundValue!=='none',navigationAllowed,cameraEnded:room?.localParticipant.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack?.readyState==='ended',micEnded:room?.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack?.readyState==='ended',standalone:!!document.defaultView?.matchMedia?.('(display-mode: standalone)').matches});
 const cancelNavigation=(notify=true)=>{if(navigation&&notify)Promise.resolve(onNavigation?.('end',navigation.requestId)).catch(()=>trace('navigation_end_failed'));navigation=null;emit({sleeping:false});};
 const sleep=()=>{++privacyEpoch;const r=room;stopTracks(r);emit({camera:false,mic:false,sleeping:true,tracks:[]});sleepingStop=r?Promise.allSettled([r.localParticipant.setCameraEnabled(false),r.localParticipant.setMicrophoneEnabled(false)]):Promise.resolve();};
 const beginNavigation=(internal=true)=>{if(!navigationRecoveryEnabled||!owner||!room||navigation||!navigationAllowed)return;if(internal)viewing=false;navigation={requestId:crypto.randomUUID(),room,until:Date.now()+HOST_NAVIGATION_GRACE_MS,camera:intendedCamera,mic:intendedMic};navigation.confirmed=Promise.resolve(onNavigation?.('start',navigation.requestId)).then(()=>{trace('navigation_start_confirmed');return true;},()=>{trace('navigation_start_failed');emit({error:'Could not confirm Sleeping. Reconnect to check your Live status.'});return false;});emit({sleeping:true});if(internal)sleep();};
 const returnNavigation=async()=>{
  trace('return_attempt');
  const intent=navigation;if(!intent||returning||!transportConnected)return;await sleepingStop;
  if(navigation!==intent||room!==intent.room||disposed)return;
  if(Date.now()>=intent.until){cancelNavigation(false);await suspend('navigation-expired');return;}
  if(document.hidden||!viewing)return;
  const returnRoom=room,returnGeneration=generation;
  returning=intent;
  try{
  await intent.confirmed;
  if(navigation!==intent||document.hidden||!viewing||!transportConnected||room!==returnRoom||generation!==returnGeneration)return;
  try{await onNavigation?.('end',intent.requestId);trace('navigation_end_confirmed');}catch{trace('navigation_end_failed');emit({error:'Return could not be confirmed. Retry your connection before resuming media.'});return;}
  // Android may lose LiveKit while the authoritative end request is in flight.
  // Keep the intent for the replacement transport; never consume it on a dead room.
  if(navigation!==intent||document.hidden||!viewing||!transportConnected||room!==returnRoom||generation!==returnGeneration)return;
  const restoreEpoch=privacyEpoch;cancelNavigation(false);
  for(const [kind,wanted,name] of [['camera',intent.camera,'camera'],['mic',intent.mic,'microphone']]){
   if(!wanted||room!==intent.room||document.hidden)continue;
   const enabled=kind==='camera'?room.localParticipant.isCameraEnabled:room.localParticipant.isMicrophoneEnabled;
   const track=room.localParticipant.getTrackPublication(kind==='camera'?Track.Source.Camera:Track.Source.Microphone)?.track;
   const endedTrack=track?.mediaStreamTrack?.readyState==='ended';
   if(enabled&&!endedTrack)continue;
   let permission='unknown';try{permission=(await document.defaultView?.navigator?.permissions?.query({name}))?.state||'unknown';}catch{/* Query support alone does not establish a capture restriction. */}
   trace(kind+'_permission_'+(['granted','prompt','denied'].includes(permission)?permission:'unknown'));
   if(room!==intent.room||privacyEpoch!==restoreEpoch||document.hidden)break;
   if(permission==='granted'||permission==='unknown'){
    if(endedTrack)try{await intent.room.localParticipant.unpublishTrack(track,true);}catch{emit({error:'Media could not resume. Tap Camera or Mic to retry.'});continue;}
    if(room===intent.room&&privacyEpoch===restoreEpoch&&!document.hidden)await device(kind,true);
   }
   else emit({error:'Welcome back. Tap Camera or Mic to resume; permission requires confirmation.'});
  }
  trace('return_result');
  }finally{returning=false;if(navigation&&transportConnected&&(navigation!==intent||room!==returnRoom||generation!==returnGeneration)&&!document.hidden&&viewing)void returnNavigation();}
 };
 const snapshot=()=>{if(!room)return;applyRemoteQualityCap(room);const people=[room.localParticipant,...room.remoteParticipants.values()];emit({mic:room.localParticipant.isMicrophoneEnabled,camera:room.localParticipant.isCameraEnabled,screenSharing:Boolean(room.localParticipant.isScreenShareEnabled),audio:room.canPlaybackAudio,facing,intendedCamera,intendedMic,tracks:people.map(p=>{const publication=p.getTrackPublication(Track.Source.Camera),track=publication?.track;const sp=Track.Source.ScreenShare?p.getTrackPublication(Track.Source.ScreenShare):null,st=sp?.track;return {identity:p.identity,local:p===room.localParticipant,camera:!!p.isCameraEnabled,mic:!!p.isMicrophoneEnabled,track:publication?.isMuted||track?.isMuted||track?.mediaStreamTrack?.readyState==='ended'?null:track,screenTrack:sp?.isMuted||st?.isMuted||st?.mediaStreamTrack?.readyState==='ended'?null:st};})});};
 const applyRemoteQualityCap=targetRoom=>{
  if(!targetRoom)return;
  const remoteCams=[];
  for(const p of targetRoom.remoteParticipants.values()){
   for(const pub of p.trackPublications.values()){
    if(pub.kind==='video'&&pub.source!=='screen_share')remoteCams.push(pub);
   }
  }
  if(remoteCams.length>=3){for(const pub of remoteCams)pub.setVideoQuality?.(0);}
 };
 // Stop capture synchronously before any network operation. Invalidate in-flight
 // getUserMedia/restart requests too; their late tracks must never resume capture.
 const stopTracks=r=>{void filters.stop();stopMusic();for(const track of pendingCameras)track.stop();for(const p of r?.localParticipant.trackPublications.values()||[]){if(p.track?.mediaStreamTrack)p.track.mediaStreamTrack.enabled=false;p.track?.stop();}};
 const stopPublishing=async()=>{
  navigationAllowed=false;cancelNavigation();
  ++privacyEpoch;const r=room;intendedCamera=false;intendedMic=false;stopTracks(r);
  emit({mic:false,camera:false,intendedCamera:false,intendedMic:false});
  if(r)await Promise.allSettled([r.localParticipant.setCameraEnabled(false),r.localParticipant.setMicrophoneEnabled(false),r.localParticipant.setScreenShareEnabled?.(false)]);
  if(room===r&&r)snapshot();
 };
 const suspend=async(reason='context-left')=>{
  navigationAllowed=false;cancelNavigation(!reason.startsWith('navigation'));
  ++privacyEpoch;const r=room;stopTracks(r);emit({mic:false,camera:false,suspended:true,suspendReason:reason,tracks:[]});
  if(!r||!host)return;
  const notification=onSuspend?.(reason);
  await Promise.allSettled([r.localParticipant.setCameraEnabled(false),r.localParticipant.setMicrophoneEnabled(false),r.localParticipant.setScreenShareEnabled?.(false),notification]);
  if(room===r){snapshot();emit({mic:false,camera:false,suspended:true,suspendReason:reason});}
 };
 // Returning to Home keeps the Viewer transport, but its detached presentation is
 // navigation again, not an ongoing background suspension. Never resume publishers.
 const restoreRetainedViewer=()=>{if(!host&&!viewing&&room&&transportConnected&&!document.hidden)emit({suspended:true,suspendReason:'navigation',tracks:[]});};
 const visibility=()=>{trace(document.hidden?'visibility_hidden':'visibility_visible');if(document.hidden){if(returning&&navigation===returning)cancelNavigation(false);beginNavigation(false);if(navigation&&Date.now()<navigation.until)sleep();else void suspend('background');}else if(viewing)void returnNavigation();else restoreRetainedViewer();trace('visibility_result');};
 const pagehide=()=>{trace('pagehide');if(returning&&navigation===returning)cancelNavigation(false);beginNavigation(false);if(navigation&&Date.now()<navigation.until)sleep();else void suspend('pagehide');trace('pagehide_result');};
 document.addEventListener?.('visibilitychange',visibility);
 document.defaultView?.addEventListener('pagehide',pagehide);
 const disconnect=async(preserveSleeping=false)=>{if(!preserveSleeping){navigationAllowed=false;cancelNavigation();}transportConnected=false;const epoch=++generation;const previous=room;stopTracks(previous);room=null;previous?.removeAllListeners();for(const [track,el]of audio){track.detach(el);el.remove();}audio.clear();remoteMuted=false;await previous?.disconnect(true);if(epoch===generation)emit({status:'idle',tracks:[],activeSpeakers:[],mic:false,camera:false,remoteMuted:false,mirrorCssFallback:false});};
 const connect=async credential=>{
  const preserved=navigation&&credentialIdentity===credential.self?.identity?navigation:null;
  const epoch=generation+1;await disconnect(!!preserved);if(disposed||generation!==epoch)return false;classic=credential.broadcast?.stage_presentation?.mode==='classic';backgroundValue=classic?'none':credential.background||credential.setup?.background||'none';emit({background:backgroundValue,mirrorCssFallback:false});credentialIdentity=credential.self?.identity;owner=credential.self?.role==='host';navigationAllowed=owner&&!credential.broadcast?.host_away&&!credential.self?.media_suspended;host=['host','guest'].includes(credential.self?.role);micBlocked=!!credential.self?.mic_blocked;if(!facingInitialized){facing=credential.setup?.camera_facing||facing;facingInitialized=true;}
  musicAllowed=credential.self?.music_allowed===true;
  const mobile=isMobileDevice(document);
  const captureResolution=mobile?{width:854,height:480,frameRate:20}:{width:960,height:540,frameRate:24};
  const simLayers=mobile?[VideoPresets?.h180].filter(Boolean):[VideoPresets?.h180,VideoPresets?.h360].filter(Boolean);
  const r=new Room({adaptiveStream:true,dynacast:true,reconnectPolicy:{nextRetryDelayInMs:ctx=>{const delays=[400,1000,2000,3500,5000];return ctx.retryCount<delays.length?delays[ctx.retryCount]:null;}},videoCaptureDefaults:{resolution:captureResolution,facingMode:facing},publishDefaults:{videoEncoding:mobile?{maxBitrate:650_000,maxFramerate:20}:{maxBitrate:1_200_000,maxFramerate:24},simulcast:true,...(simLayers.length?{videoSimulcastLayers:simLayers}:{}),degradationPreference:'balanced'}});room=r;if(preserved)preserved.room=r;emit({status:'connecting',quality:'unknown',error:'',disconnectReason:''});
  const current=()=>room===r&&generation===epoch&&!disposed;
  for(const event of [RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.TrackPublished,RoomEvent.TrackUnpublished,RoomEvent.LocalTrackUnpublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.AudioPlaybackStatusChanged])r.on(event,()=>{if(current())snapshot();});
  if(RoomEvent.ActiveSpeakersChanged)r.on(RoomEvent.ActiveSpeakersChanged,speakers=>{if(!current())return;emit({activeSpeakers:(speakers||[]).map(s=>s.identity).filter(Boolean)});if(!owner||!autoDucking||!musicPlayer.isPlaying){if(!autoDucking)clearVoiceDuck();return;}const hostSpeaking=speakers.some(s=>s===r.localParticipant||s.identity===r.localParticipant.identity);if(hostSpeaking){if(duckTimer){clearTimeout(duckTimer);duckTimer=null;}musicPlayer.setVoiceDucked?.(true);emit({musicDucked:true});}else if(!duckTimer){duckTimer=setTimeout(()=>{duckTimer=null;if(current()){musicPlayer.setVoiceDucked?.(false);emit({musicDucked:false});}},600);}});
  if(RoomEvent.ParticipantPermissionsChanged)r.on(RoomEvent.ParticipantPermissionsChanged,(_previous,participant)=>{if(!current()||participant!==r.localParticipant)return;const p=participant.permissions;if(p?.canPublish===false||(Array.isArray(p?.canPublishSources)&&p.canPublishSources.length>0&&!p.canPublishSources.includes(0))){musicAllowed=false;stopMusic();}else if(p?.canPublishSources?.includes(0))musicAllowed=true;});
  r.on(RoomEvent.LocalTrackPublished,()=>{if(!current())return;if(!presentationActive||document.hidden||captureEpoch!==privacyEpoch)stopTracks(r);snapshot();});
  r.on(RoomEvent.TrackSubscribed,(track)=>{if(!current())return;if(track.kind===Track.Kind.Audio){const el=track.attach();el.autoplay=true;el.muted=remoteMuted;document.body.appendChild(el);audio.set(track,el);}snapshot();});
  r.on(RoomEvent.TrackUnsubscribed,track=>{const el=audio.get(track);if(el){track.detach(el);el.remove();audio.delete(track);}if(current())snapshot();});
  r.on(RoomEvent.Reconnecting,()=>{if(current()){transportConnected=false;emit({status:'reconnecting'});}});
  if(RoomEvent.ConnectionQualityChanged)r.on(RoomEvent.ConnectionQualityChanged,(quality,participant)=>{if(current()){recordBroadcastDiagnostic('media_quality',String(quality));if(participant===r.localParticipant)emit({quality:String(quality)});}});
  r.on(RoomEvent.Reconnected,()=>{if(current()){transportConnected=true;emit({status:'connected',disconnectReason:''});snapshot();if(!document.hidden&&viewing)void returnNavigation();else restoreRetainedViewer();}});
  r.on(RoomEvent.Disconnected,reason=>{if(current()){const name=DisconnectReason[reason];const reasonName=typeof name==='string'?name.toLowerCase():'unknown_reason';recordBroadcastDiagnostic('transport_disconnect',reasonName);trace('transport_disconnected');const next=generation+1;void disconnect(!!navigation).then(()=>{if(generation===next&&!room)emit({status:'disconnected',disconnectReason:reasonName});});}});
  try{await r.connect(credential.url,credential.token);if(!current()){await r.disconnect(true);return false;}transportConnected=true;emit({status:'connected'});snapshot();if(preserved&&!document.hidden&&viewing)await returnNavigation();return true;}
  catch{if(current()){await disconnect();emit({status:'disconnected',error:'Could not connect. Rejoin to try again.'});}return false;}
 };
 const device=async(kind,enabled)=>{
  if(!enabled)++privacyEpoch;
  const r=room,ticket=privacyEpoch;if(!r||!host||(enabled&&(!presentationActive||document.hidden))||(kind==='mic'&&enabled&&micBlocked))return false;
  if(enabled)captureEpoch=ticket;
  let backgroundWarning='';
  try{if(kind==='mic'){
   // A manual microphone mute does not mute the independent music publication.
   audioProcessor=enabled&&audioEffect!=='none'?createStageAudioProcessor(audioEffect):null;
   await r.localParticipant.setMicrophoneEnabled(enabled,audioProcessor?{processor:audioProcessor}:undefined);
  }else if(kind==='camera'){
   if(!enabled)await filters.stop();
   if(enabled&&backgroundValue!=='none'){
    const old=r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    if(old){await r.localParticipant.unpublishTrack(old);old.stop();await old.stopProcessor?.();}
    const track=await captureCamera({facingMode:facing,resolution:{width:640,height:360,frameRate:24}});pendingCameras.add(track);
    try{
     if(room!==r||ticket!==privacyEpoch||document.hidden){track.stop();return false;}
     try{await prepareBackground(track,backgroundValue,{current:()=>room===r&&ticket===privacyEpoch&&!document.hidden,onSample:fps=>recordBroadcastDiagnostic('background','sample',Math.round(fps*1000)),onFailure:()=>{recordBroadcastDiagnostic('background','fallback_failed');emit({error:'Background could not stop safely. Camera paused; tap Camera to retry.'});snapshot();},onFallback:fps=>{recordBroadcastDiagnostic('background','slow_fallback',Math.round(fps*1000));emit({error:'Background is too slow on this device. Your original camera is continuing.'});snapshot();}});}catch{await track.stopProcessor?.();backgroundWarning='Background unavailable on this device. Using your original camera.';}
     if(room!==r||ticket!==privacyEpoch||document.hidden){track.stop();await track.stopProcessor?.();return false;}
     await r.localParticipant.publishTrack(track,{source:Track.Source.Camera});
    }catch(error){track.stop();await track.stopProcessor?.();throw error;}finally{pendingCameras.delete(track);}
   }else if(enabled&&(classic||backgroundValue==='none')&&needsVideoFilterProcessor(videoFilter)){
    const desired=videoFilter;
    const old=r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    if(old){await r.localParticipant.setCameraEnabled(true,{facingMode:facing});const ok=await filters.apply(old,desired);if(!ok&&desired.mirror){videoFilter={...videoFilter,mirror:true};emit({videoFilter,mirrorCssFallback:true});}}
    else {
     const filterRes=isMobileDevice(document)?{width:854,height:480,frameRate:20}:{width:960,height:540,frameRate:24};
     const track=await captureCamera({facingMode:facing,resolution:filterRes});pendingCameras.add(track);
     try{
      if(room!==r||ticket!==privacyEpoch||disposed||document.hidden||!presentationActive){track.stop();return false;}
      const ok=await filters.apply(track,desired);
      if(!ok&&desired.mirror){videoFilter={...videoFilter,mirror:true};emit({videoFilter,mirrorCssFallback:true});}
      if(room!==r||ticket!==privacyEpoch||disposed||document.hidden||!presentationActive){track.stop();await filters.stop();return false;}
      await r.localParticipant.publishTrack(track,{source:Track.Source.Camera});
     }catch(error){track.stop();await filters.stop();throw error;}finally{pendingCameras.delete(track);}
    }
   }else await r.localParticipant.setCameraEnabled(enabled,enabled?{facingMode:facing}:undefined);
  }else return false;
   if(room!==r||disposed||ticket!==privacyEpoch||!presentationActive||document.hidden){stopTracks(r);await Promise.allSettled([r.localParticipant.setCameraEnabled(false),r.localParticipant.setMicrophoneEnabled(false)]);return false;}if(kind==='camera')intendedCamera=enabled;else intendedMic=enabled;if(enabled)navigationAllowed=true;snapshot();emit({error:backgroundWarning,...(enabled?{suspended:false}: {})});return true;
  }catch(error){trace(kind+'_'+({NotAllowedError:'permission_denied',NotReadableError:'device_unavailable',AbortError:'aborted'}[error?.name]||'capture_failed'));if(room===r)emit({error:kind==='mic'?'Microphone unavailable. Check permission, then try again.':'Camera unavailable. Check permission, then try again.'});return false;}
 };
 const switchCamera=async()=>{
  if(!room||!host||!presentationActive||document.hidden||!room.localParticipant.isCameraEnabled)return;const r=room,ticket=privacyEpoch;
  const track=r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;if(!track?.restartTrack)return;
  // LiveKit replaces, rather than merges, restart options. Keep the current
  // Classic capture quality while releasing the previous camera's device ID.
  const next=facing==='user'?'environment':'user';
  const options=classic?{...track.constraints,deviceId:undefined,facingMode:next}:{facingMode:next};
  try{await track.restartTrack(options);if(room!==r||disposed||ticket!==privacyEpoch||!presentationActive||document.hidden){track.stop();return;}facing=next;snapshot();emit({error:''});}catch{emit({error:'Camera switching is not available on this device. Your current camera is unchanged.'});}
 };
 const background=async value=>{
  if(!MEETING_BACKGROUNDS.includes(value)||(classic&&value!=='none')||!host||!room)return false;
  const r=room,wasOn=r.localParticipant.isCameraEnabled;
  const old=r.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
  ++privacyEpoch;if(old){await r.localParticipant.unpublishTrack(old);old.stop();await old.stopProcessor?.();}
  backgroundValue=value;emit({background:value});
  if(wasOn&&room===r&&!document.hidden&&presentationActive)return device('camera',true);
  snapshot();return true;
 };
 const effect=async value=>{
  if(!host||micBlocked||!VOICE_FILTERS.some(f=>f.id===value))return false;
  audioEffect=value;emit({audioEffect:value});
  const r=room,ticket=privacyEpoch,track=r?.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
  if(!r?.localParticipant.isMicrophoneEnabled||!track)return true;
  if(document.hidden||!presentationActive)return false;
  try{audioProcessor=createStageAudioProcessor(value);await track.setProcessor(audioProcessor);
   if(room!==r||ticket!==privacyEpoch||document.hidden){await track.stopProcessor();return false;}return true;
  }catch{emit({error:'Audio effect unavailable. Your microphone controls are unchanged.'});return false;}
 };
 const canPlay=()=>room&&host&&musicAllowed&&!micBlocked&&!document.hidden&&presentationActive&&!disposed;
 const playMusic=async(song,playlist=[])=>{
  if(!canPlay()||!song?.file_url)return false;
  stopMusic();const r=room,attempt=musicEpoch;captureEpoch=privacyEpoch;
  if(!await musicPlayer.playSong(song.file_url,r))return false;
  if(room!==r||attempt!==musicEpoch||!canPlay()){stopMusic();return false;}
  musicPlayer.onEnded=()=>{const next=playlist.findIndex(s=>s.id===song.id)+1;if(next>0&&next<playlist.length&&canPlay())void playMusic(playlist[next],playlist);else stopMusic();};emit({musicTitle:song.title,musicSongId:song.id,musicPlaying:true});return true;
 };
 const musicControl=async(action,value)=>{
  if(action==='stop'){stopMusic();return true;}
  if(!canPlay())return false;
  if(action==='pause')musicPlayer.pause();
  else if(action==='resume'){await musicPlayer.resume();if(!canPlay()){stopMusic();return false;}}
  else if(action==='seek')musicPlayer.seekTo(Math.max(0,Math.min(Number(value)||0,musicPlayer.getDuration())));
  else if(action==='volume')musicPlayer.setVolume(Math.max(0,Math.min(1,Number(value)||0)));
  else return false;
  emit({musicPlaying:musicPlayer.isPlaying});return true;
 };
 const musicStatus=()=>({currentTime:musicPlayer.getCurrentTime(),duration:musicPlayer.getDuration(),playing:musicPlayer.isPlaying});
 const setAutoDucking=enabled=>{autoDucking=Boolean(enabled);if(!autoDucking)clearVoiceDuck();emit({autoDucking});};
 const playSoundboard=async sfxId=>{
  if(!room||!host||document.hidden||!presentationActive||disposed)return false;
  return musicPlayer.playSoundboardFx?.(sfxId,playSynthesizedSfx)??false;
 };
 const screenShare=async enabled=>{
  if(!room||!owner||document.hidden||!presentationActive||disposed)return false;
  if(enabled&&typeof document?.defaultView?.navigator?.mediaDevices?.getDisplayMedia!=='function'){
   emit({error:'Screen sharing is not supported on this device/browser.'});
   return false;
  }
  try{
   await room.localParticipant.setScreenShareEnabled(Boolean(enabled),enabled?{audio:true,resolution:{width:1280,height:720,frameRate:24}}:undefined);
   snapshot();
   emit({error:''});
   return true;
  }catch(err){
   if(err?.name!=='AbortError'&&err?.name!=='NotAllowedError')emit({error:'Could not toggle screen share right now.'});
   snapshot();
   return false;
  }
 };
 // Read-only, publication-bound telemetry. Does not change capture/encoding or expose the Room.
 const progressEpochs=new Map();let progressSequence=0;
 const sourceProgress=async()=>{
  const r=room;if(!r||r.state!=='connected'||document.hidden)return null;
  const tracks=[];
  for(const publication of r.localParticipant.trackPublications.values()){
   if(publication.isMuted||!publication.track)continue;
   const report=await publication.track.getRTCStatsReport?.();
   const samples=[];report?.forEach(s=>{if(s.type==='outbound-rtp'&&!s.isRemote&&typeof s.mid==='string'&&Number.isSafeInteger(s.packetsSent))samples.push(s);});
   // The provider publication MID is checked again by the authenticated server gateway.
   const sample=samples.sort((a,b)=>(b.packetsSent||0)-(a.packetsSent||0))[0];
   if(sample){
    const key=JSON.stringify([r.localParticipant.sid,publication.trackSid,sample.mid,sample.id,sample.ssrc]);
    let previous=progressEpochs.get(publication.trackSid);
    if(!previous||previous.key!==key||sample.packetsSent<previous.packets)previous={key,epoch:crypto.randomUUID()};
    previous.packets=sample.packetsSent;progressEpochs.set(publication.trackSid,previous);
    tracks.push({sid:publication.trackSid,mid:sample.mid,packets:sample.packetsSent,senderEpoch:previous.epoch,sequence:++progressSequence});
   }
  }
  const current=new Set(tracks.map(t=>t.sid));for(const sid of progressEpochs.keys())if(!current.has(sid))progressEpochs.delete(sid);
  return room===r?{hostSid:r.localParticipant.sid,tracks:tracks.slice(0,3)}:null;
 };

 return {sourceProgress,connect,disconnect,device,background,switchCamera,setVideoFilter,effect,playMusic,stopMusic,musicControl,musicStatus,playSoundboard,setAutoDucking,screenShare,setRemoteMuted,suspend,stopPublishing,beginNavigation,setNavigationRecoveryEnabled:value=>{navigationRecoveryEnabled=!!value;},setPresentationActive:active=>{viewing=active;presentationActive=active;if(active&&remoteMuted)setRemoteMuted(false);if(!active)void suspend('navigation');else if(!host&&room&&transportConnected&&!document.hidden){snapshot();emit({suspended:false,suspendReason:null});}else void returnNavigation();},startAudio:async()=>{try{await room?.startAudio();snapshot();}catch{emit({error:'Tap Enable sound to allow audio playback.'});}},dispose:()=>{clearVoiceDuck();document.removeEventListener?.('visibilitychange',visibility);document.defaultView?.removeEventListener('pagehide',pagehide);disposed=true;void disconnect().finally(()=>musicPlayer.cleanup());}};
}


