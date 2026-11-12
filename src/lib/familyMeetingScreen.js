import { Room, RoomEvent, Track, TrackEvent, createLocalScreenTracks } from 'livekit-client';

export const emptyScreen = {status:'idle',grantId:null,track:null,message:null};
export const screenSupported = () => typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
export function screenMessage(code,ar=false) {
  const messages={
    choosing:['Choose a screen, window, or browser tab to share.','اختار شاشة أو نافذة أو تبويب للمشاركة.'],
    connecting:['Connecting your shared screen…','جاري توصيل شاشتك…'],
    sharing:['Screen sharing started.','بدأت مشاركة الشاشة.'],
    stopped:['Screen sharing stopped. Your meeting continues.','مشاركة الشاشة توقفت. اللقاء مستمر.'],
    leader_stopped:['The meeting host stopped screen sharing. Your meeting continues.','المسؤول عن اللقاء أوقف مشاركة الشاشة. اللقاء مستمر.'],
    switched:['The meeting host switched the presenter.','المسؤول عن اللقاء بدّل مقدّم الشاشة.'],
    presenter_disconnected:['The presenter disconnected. The meeting continues.','اتصال مقدّم الشاشة انقطع. اللقاء مستمر.'],
    disconnected:['Screen sharing disconnected. Your microphone and camera are unchanged.','اتصال مشاركة الشاشة انقطع. الميكروفون والكاميرا زي ما هم.'],
    denied:['Screen sharing was cancelled or permission was denied. Nothing was shared. You can ask the leader for another invitation.','مشاركة الشاشة اتلغت أو الإذن اترفض. مفيش حاجة اتشاركت. تقدر تطلب دعوة جديدة من القائد.'],
    cancelled:['Screen selection was cancelled. Nothing was shared.','اختيار الشاشة اتلغى. مفيش حاجة اتشاركت.'],
    unsupported:['This browser cannot share its screen. Join from a supported desktop browser to present. You can still watch here.','المتصفح ده مش بيدعم مشاركة شاشته. استخدم متصفح كمبيوتر مدعوم للتقديم. تقدر تتفرج من هنا.'],
    failed:['Screen sharing could not start. Your meeting continues. Ask the leader for another invitation to try again.','مشاركة الشاشة مش قادرة تبدأ. اللقاء مستمر. اطلب دعوة جديدة من القائد وحاول تاني.'],
    meeting_media_unavailable:['We couldn’t reach the meeting service. Try again in a moment.','مش قادرين نوصل لخدمة اللقاء دلوقتي. حاول تاني بعد لحظات.'],
    family_leader_required:['The Leader and connected Moderators can manage sharing invitations.','القائد والمشرفون المتصلون يقدروا يديروا دعوات المشاركة.'],
    family_membership_required:['Your Family access changed. Return to Family Headquarters.','صلاحية دخولك للعيلة اتغيّرت. ارجع لمقر العيلة.'],
    meeting_changed:['This meeting ended or changed. Return to Studio.','اللقاء انتهى أو اتغيّر. ارجع للاستوديو.'],
    screen_invitation_changed:['This invitation expired or changed. Nothing new was shared.','الدعوة انتهت أو اتغيّرت. مفيش شاشة جديدة اتشاركت.'],
    screen_invitation_required:['Wait for the Family Leader to invite you to share.','استنى دعوة قائد العيلة لمشاركة شاشتك.'],
    screen_already_sharing:['This participant is already presenting.','المشارك ده بيقدّم شاشته بالفعل.'],
    expired:['The screen-sharing invitation expired.','دعوة مشاركة الشاشة انتهت.'],
    declined:['The screen-sharing invitation was declined.','دعوة مشاركة الشاشة اترفضت.'],
    replaced:['A new screen-sharing invitation was sent.','تم إرسال دعوة جديدة لمشاركة الشاشة.'],
    leader_changed:['Screen sharing stopped because the Family Leader changed.','مشاركة الشاشة توقفت بسبب تغيير قائد العيلة.'],
    meeting_ended:['The meeting and screen sharing have ended.','اللقاء ومشاركة الشاشة انتهوا.'],
  };
  return (messages[code] || messages.failed)[ar?1:0];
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
