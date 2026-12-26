import { Room, RoomEvent, Track, DisconnectReason, createLocalVideoTrack } from 'livekit-client';
import i18n from '@/i18n';
import { MEETING_BACKGROUNDS, prepareMeetingBackground } from './familyMeetingBackground.js';

export const emptyMedia = { status:'idle',participants:[],screens:[],error:null,devicePending:'',canPlayAudio:true,mutedByLeader:false,background:'none',facingMode:'user' };
export function mediaError(error, device) {
  if (['NotAllowedError','PermissionDeniedError','SecurityError'].includes(error?.name)) return `${device}_denied`;
  if (['NotFoundError','DevicesNotFoundError'].includes(error?.name)) return `${device}_missing`;
  return device ? `${device}_failed` : 'connection_failed';
}

const KNOWN_MEDIA_MESSAGE_KEYS = new Set([
  'microphone_denied',
  'camera_denied',
  'microphone_missing',
  'camera_missing',
  'microphone_failed',
  'camera_failed',
  'background_unsupported',
  'background_failed',
  'connection_failed',
  'disconnected',
  'duplicate',
  'removed',
  'ended',
  'joining',
  'reconnecting',
]);

export function mediaMessage(code) {
  const knownKey = KNOWN_MEDIA_MESSAGE_KEYS.has(code) ? code : 'connection_failed';
  return i18n.t(`s4.familyCore.mediaMessages.${knownKey}`);
}

// Owns every track/listener/audio element. Credentials stay in memory for this join.
export function createMeetingMedia({ onState, onDisconnected = () => {}, createRoom = () => new Room({adaptiveStream:true,dynacast:true,videoCaptureDefaults:{resolution:{width:640,height:360,frameRate:24}},publishDefaults:{videoCodec:'vp8',simulcast:true}}), captureCamera=()=>createLocalVideoTrack({resolution:{width:640,height:360,frameRate:24}}),prepareBackground=prepareMeetingBackground, page = document }) {
  let room = null, epoch = 0, state = {...emptyMedia}, disposed = false;
  const audio = new Map();
  const pendingCameras = new Set();
  const emit = patch => { state={...state,...patch}; if (!disposed) onState(state); };
  const snapshot = () => {
    if (!room) return;
    const people = [room.localParticipant,...room.remoteParticipants.values()];
    emit({canPlayAudio:room.canPlaybackAudio,screens:people.filter(p=>p.identity?.startsWith('family-screen:')).map(p=>({identity:p.identity,track:p.getTrackPublication(Track.Source.ScreenShare)?.track || null})),participants:people.filter(p=>p.identity && !p.identity.startsWith('family-screen:')).map(p=>{
      let metadata={}; try {metadata=JSON.parse(p.metadata||'{}');} catch { /* An empty profile remains a valid participant. */ }
      return {user_id:p.identity,name:p.name,role:metadata.role,avatar_url:metadata.avatar_url,microphone:p.isMicrophoneEnabled,camera:p.isCameraEnabled,speaking:p.isSpeaking && p.isMicrophoneEnabled,audioTrack:p.getTrackPublication(Track.Source.Microphone)?.track || null,videoTrack:p.getTrackPublication(Track.Source.Camera)?.track || null};
    })});
  };
  const detach = track => { const el=audio.get(track); if(el){track.detach(el);el.remove();audio.delete(track);} };
  const clean = current => {
    current?.removeAllListeners();
    for(const track of audio.keys()) detach(track);
    for(const publication of current?.localParticipant.trackPublications.values() || []) {publication.track?.stop();void publication.track?.stopProcessor?.().catch(()=>{});}
    for(const track of pendingCameras){track.stop();void track.stopProcessor?.().catch(()=>{});}pendingCameras.clear();
  };
  async function leave(message = null) {
    ++epoch;
    const previous=room;room=null;clean(previous);
    emit({...emptyMedia,status:message?'disconnected':'idle',error:message});
    await previous?.disconnect(true);
  }
  async function device(kind, enabled) {
    const current=room, generation=epoch;
    if (!current || state.status!=='connected' || state.devicePending || (kind==='microphone' && state.mutedByLeader && enabled)) return;
    emit({devicePending:kind,error:null});
    try {
      if(kind==='microphone') await current.localParticipant.setMicrophoneEnabled(enabled);
      else if(enabled && state.background!=='none') {
        const old=current.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
        if(old){await current.localParticipant.unpublishTrack(old);old.stop();await old.stopProcessor?.();}
        const track=await captureCamera();
        pendingCameras.add(track);
        try {
          if(generation!==epoch){track.stop();return;}
          try{await prepareBackground(track,state.background);}catch(error){throw new Error(error.message==='background_unsupported'?'background_unsupported':'background_failed');}
          if(generation!==epoch){track.stop();await track.stopProcessor?.();return;}
          await current.localParticipant.publishTrack(track,{source:Track.Source.Camera});
        }catch(error){track.stop();await track.stopProcessor?.();throw error;}
        finally{pendingCameras.delete(track);}
      } else await current.localParticipant.setCameraEnabled(enabled);
      if(generation!==epoch){clean(current);await current.disconnect(true);return;}
      snapshot();
    } catch(error) {if(generation===epoch)emit({error:['background_unsupported','background_failed'].includes(error?.message)?error.message:mediaError(error,kind)});}
    finally {if(generation===epoch)emit({devicePending:''});}
  }
  async function background(value) {
    if(!MEETING_BACKGROUNDS.includes(value)||state.devicePending)return false;
    const current=room,generation=epoch;
    if(!current||state.status!=='connected')return false;
    emit({devicePending:'background',error:null});
    const wasOn=current.localParticipant.isCameraEnabled;
    try {
      const track=current.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if(track){await current.localParticipant.unpublishTrack(track);track.stop();await track.stopProcessor?.();}
      if(generation!==epoch)return false;
      emit({background:value,devicePending:''});snapshot();
      if(wasOn)await device('camera',true);
      return true;
    }catch {if(generation===epoch)emit({error:'background_failed'});return false;}
    finally {if(generation===epoch)emit({devicePending:''});}
  }
  async function connect(getCredentials) {
    const generation=epoch+1;
    await leave();
    if(disposed || generation!==epoch)return false;
    emit({status:'connecting'});
    const current=createRoom();room=current;
    const valid=()=>generation===epoch && !disposed;
    const update=()=>{if(valid())snapshot();};
    for(const event of [RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.ActiveSpeakersChanged,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.TrackPublished,RoomEvent.TrackUnpublished,RoomEvent.LocalTrackPublished,RoomEvent.LocalTrackUnpublished,RoomEvent.AudioPlaybackStatusChanged]) current.on(event,update);
    current.on(RoomEvent.TrackSubscribed,track=>{
      if(!valid())return;
      if(track.kind===Track.Kind.Audio && !audio.has(track)){const el=track.attach();el.autoplay=true;el.setAttribute('playsinline','');page.body.appendChild(el);audio.set(track,el);}
      snapshot();
    });
    current.on(RoomEvent.TrackUnsubscribed,track=>{detach(track);update();});
    current.on(RoomEvent.ConnectionStateChanged,status=>{if(valid() && status!=='disconnected'){emit({status});snapshot();}});
    current.on(RoomEvent.ParticipantPermissionsChanged,()=>{
      if(!valid())return;
      const permitted=current.localParticipant.permissions?.canPublishSources;
      emit({mutedByLeader:!!permitted?.length && !permitted.includes(2)});snapshot();
    });
    current.on(RoomEvent.Disconnected,reason=>{
      if(!valid())return;
      const error=reason===DisconnectReason.DUPLICATE_IDENTITY?'duplicate':reason===DisconnectReason.PARTICIPANT_REMOVED?'removed':reason===DisconnectReason.ROOM_DELETED?'ended':'disconnected';
      void leave(error);onDisconnected(error);
    });
    try {
      const credential=await getCredentials();
      if(!valid()){clean(current);await current.disconnect(true);return false;}
      emit({mutedByLeader:credential.state?.participants?.find(p=>p.user_id===credential.identity)?.muted_by_leader===true});
      await current.connect(credential.url,credential.token);
      if(!valid()){clean(current);await current.disconnect(true);return false;}
      emit({status:'connected',error:null});snapshot();
      // Joining asks only for microphone access in the background so seat entry is instant.
      if(!state.mutedByLeader) void device('microphone',true);
      return valid();
    } catch(error) {
      if(valid()){await leave('connection_failed');return false;}
      clean(current);await current.disconnect(true);return false;
    }
  }
  async function switchCamera() {
    const current = room, generation = epoch;
    if (!current || state.status !== 'connected' || state.devicePending) return false;
    const nextFacing = state.facingMode === 'environment' ? 'user' : 'environment';
    emit({ devicePending: 'camera', error: null });
    try {
      const old = current.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (old) {
        await current.localParticipant.unpublishTrack(old);
        old.stop();
        await old.stopProcessor?.();
      }
      const track = await createLocalVideoTrack({
        facingMode: nextFacing,
        resolution: { width: 640, height: 360, frameRate: 24 },
      });
      if (generation !== epoch) { track.stop(); return false; }
      if (state.background !== 'none') {
        await prepareBackground(track, state.background).catch(() => {});
      }
      await current.localParticipant.publishTrack(track, { source: Track.Source.Camera });
      emit({ facingMode: nextFacing });
      snapshot();
      return true;
    } catch (error) {
      if (generation === epoch) emit({ error: mediaError(error, 'camera') });
      return false;
    } finally {
      if (generation === epoch) emit({ devicePending: '' });
    }
  }
  return {connect,leave,device,background,switchCamera,async startAudio(){try{await room?.startAudio();snapshot();}catch{emit({canPlayAudio:false});}},setLeaderMuted(value){if(value!==state.mutedByLeader)emit({mutedByLeader:value});if(value && room?.localParticipant.isMicrophoneEnabled)void device('microphone',false);},dispose(){disposed=true;void leave();}};
}
