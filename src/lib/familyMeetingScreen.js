import { Room, RoomEvent, Track, TrackEvent, createLocalScreenTracks } from 'livekit-client';
import i18n from '@/i18n';

export const emptyScreen = {status:'idle',grantId:null,track:null,message:null};
export const screenSupported = () => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

const SCREEN_MESSAGE_KEYS = new Set([
  'choosing',
  'connecting',
  'sharing',
  'stopped',
  'leader_stopped',
  'switched',
  'presenter_disconnected',
  'disconnected',
  'denied',
  'cancelled',
  'unsupported',
  'failed',
  'meeting_media_unavailable',
  'family_leader_required',
  'family_membership_required',
  'meeting_changed',
  'screen_invitation_changed',
  'screen_invitation_required',
  'screen_already_sharing',
  'expired',
  'declined',
  'replaced',
  'leader_changed',
  'meeting_ended',
]);

export function screenMessage(code) {
  const key = code && SCREEN_MESSAGE_KEYS.has(code) ? code : 'failed';
  return i18n.t(`s4.familyMeet.screenMessages.${key}`);
}

// Capture starts synchronously in the Accept click's user activation. Only an
// accepted server invitation can obtain a screen-only publisher credential.
export function createMeetingScreen({onState,onFinished=()=>{},capture=()=>createLocalScreenTracks({audio:false,resolution:{width:1920,height:1080,frameRate:15}}),createRoom=()=>new Room({dynacast:true}),supported=screenSupported}) {
  let generation=0,room=null,tracks=[],disposed=false,provisional=false,state={...emptyScreen};
  const emit=patch=>{state={...state,...patch};if(!disposed)onState(state);};
  const clean=async()=>{
    const previous=room;room=null;previous?.removeAllListeners();
    for(const track of tracks){track.removeAllListeners?.();track.stop();}tracks=[];
    try{await previous?.disconnect(true);}catch{/* Local capture is already stopped. */}
  };
  function stop(message='stopped',notify=true) {
    const id=state.grantId;++generation;provisional=false;
    void clean();emit({...emptyScreen,message});
    if(id && notify)void onFinished(id);
  }
  async function accept(invitation,getCredential) {
    if(disposed || state.grantId || !invitation)return false;
    if(!supported()){emit({message:'unsupported'});return false;}
    const epoch=++generation,valid=()=>epoch===generation&&!disposed;
    provisional=invitation.provisional===true;
    emit({status:'choosing',grantId:invitation.id,message:null});
    try {
      const captured=await capture();
      if(!valid()){captured.forEach(t=>t.stop());return false;}
      tracks=captured;
      const video=tracks.find(t=>t.kind===Track.Kind.Video);
      if(!video)throw new Error('No screen track');
      video.on(TrackEvent.Ended,()=>{if(valid())stop();});
      if(video.mediaStreamTrack?.readyState==='ended'){stop('cancelled');return false;}
      emit({status:'connecting'});
      const credential=await getCredential(invitation.id);
      if(!valid()){if(invitation.provisional)void onFinished(invitation.id);return false;}
      provisional=false;
      const current=createRoom();room=current;
      current.on(RoomEvent.Disconnected,()=>{if(valid())stop('disconnected');});
      current.on(RoomEvent.Reconnecting,()=>{if(valid())stop('disconnected');});
      await current.connect(credential.url,credential.token,{autoSubscribe:false});
      if(!valid()){await current.disconnect(true);return false;}
      await current.localParticipant.publishTrack(video,{source:Track.Source.ScreenShare,simulcast:false,videoCodec:'vp8',screenShareEncoding:{maxBitrate:2500000,maxFramerate:15}});
      if(!valid()){await current.disconnect(true);return false;}
      emit({status:'sharing',track:video,message:'sharing'});return true;
    } catch(error) {
      if(valid())stop(error?.message==='screen_invitation_changed'?'screen_invitation_changed':['NotAllowedError','SecurityError','PermissionDeniedError'].includes(error?.name)?'denied':error?.name==='AbortError'?'cancelled':'failed');
      return false;
    }
  }
  return {accept,stop,sync(view){if(!provisional && state.grantId && view && view.active?.id!==state.grantId && view.invitation?.id!==state.grantId)stop(view.event?.reason || 'stopped',false);},dispose(){disposed=true;stop('stopped');}};
}
