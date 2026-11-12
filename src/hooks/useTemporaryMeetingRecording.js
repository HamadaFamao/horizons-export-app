import {useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {callMeetingAssets} from '@/lib/familyMeetingAssets';
import {createTemporaryRecording,temporaryRecordingSupported} from '@/lib/temporaryMeetingRecording';

export default function useTemporaryMeetingRecording(familyId,userId,state){
 const meetingId=state.data?.meeting?.id,connected=state.media?.status==='connected';
 const latest=useRef(state);latest.current=state;
 const [server,setServer]=useState(null),[local,setLocal]=useState({status:'idle'}),[error,setError]=useState(null),[pending,setPending]=useState(false);
 const owner=useRef(null),actions=useRef(null);
 useEffect(()=>{
  setServer(null);setLocal({status:'idle'});setError(null);setPending(false);
  if(!familyId||!meetingId||!userId)return;
  let alive=true,busy=false,sequence=0,session=null,started=false,hadCapture=false,leaseDeadline=0;
  const api=(action,id=session)=>callMeetingAssets(supabase,{familyId,meetingId,action,sessionId:id});
  const endLease=()=>{const id=session;session=null;started=false;if(id)void api('temporary_stop',id).catch(()=>{});};
  const capture=createTemporaryRecording({snapshot:()=>{
   const view=latest.current,active=view.data?.screen?.active;
   const track=view.screenMedia?.grantId===active?.id?view.screenMedia.track:view.media?.screens?.find(s=>s.identity===active?.identity)?.track;
   return {title:view.data?.meeting?.title,participants:view.media?.participants||[],screen:track?{track,name:active?.name}:null};
  },onState:value=>{if(alive){setLocal(previous=>({...previous,...value}));if(['stopping','ready','failed'].includes(value.status))endLease();}}});
  owner.current=capture;
  const poll=async()=>{
   if(busy)return;busy=true;const version=sequence;
   try{const result=await api(started?'temporary_heartbeat':'temporary_read');if(!alive||version!==sequence)return;
    setServer(result);leaseDeadline=Date.parse(result.expires_at)||0;
    if((started&&result.session_id!==session)||(hadCapture&&!result.can_record)){capture.discard();session=null;started=false;hadCapture=false;setLocal({status:'idle'});setError(result.premium===false?'recording_premium_required':'recording_changed');}
   }catch(e){if(alive){setError(e.message);if(started){capture.stop('interrupted');endLease();}}}finally{busy=false;}
  };
  actions.current={async start(){
   if(busy||started||latest.current.media?.status!=='connected')return;
   busy=true;sequence++;session=crypto.randomUUID();setPending(true);setError(null);
   try{const result=await api('temporary_start');if(!alive)return;
    setServer(result);leaseDeadline=Date.parse(result.expires_at)||0;
    if(!result.can_record||result.session_id!==session)throw Error('recording_changed');
    await capture.start();if(!alive)return;started=true;hadCapture=true;
   }catch(e){endLease();if(alive)setError(e.message);}finally{busy=false;if(alive)setPending(false);}
  },stop(){sequence++;capture.stop();endLease();},discard(){capture.discard();}};
  const hidden=()=>{if(document.hidden&&started){capture.stop('interrupted');endLease();setError('recording_background_paused');}};
  const watchdog=setInterval(()=>{if(started&&(latest.current.media?.status!=='connected'||Date.now()>=leaseDeadline)){capture.stop('interrupted');endLease();setError('recording_interrupted');}},500);
  const timer=setInterval(poll,2500);void poll();document.addEventListener('visibilitychange',hidden);
  return()=>{alive=false;sequence++;endLease();capture.dispose();owner.current=null;actions.current=null;clearInterval(timer);clearInterval(watchdog);document.removeEventListener('visibilitychange',hidden);};
 },[familyId,meetingId,userId]);
 useEffect(()=>{if(['idle','disconnected'].includes(state.media?.status)){actions.current?.stop();owner.current?.discard();}},[state.media?.status]);
 return {server,local,error,pending,supported:temporaryRecordingSupported(),connected,start:()=>actions.current?.start(),stop:()=>actions.current?.stop(),discard:()=>actions.current?.discard()};
}
