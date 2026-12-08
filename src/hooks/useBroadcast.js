import {endBroadcast} from '@/lib/endBroadcast';
import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {watchCollaborationSignals} from '@/lib/collaborationRealtime';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {recordBroadcastDiagnostic} from '@/lib/broadcastDiagnostics';
export default function useBroadcast(id,userId){
 const [state,setState]=useState(null),[error,setError]=useState(''),[syncError,setSyncError]=useState(''),[busy,setBusy]=useState(false),[realtime,setRealtime]=useState(false),[actionState,setActionState]=useState(null);
 const epoch=useRef(0),pending=useRef(false),lock=useRef(false),queued=useRef(false),latestRefresh=useRef(null),mounted=useRef(true),realtimeRef=useRef(false);
 const terminal=useRef(false);
 const invalidate=useCallback(()=>{epoch.current++;},[]);
 const refresh=useCallback(async()=>{
  if(terminal.current)return null;
  if(pending.current||lock.current){queued.current=true;return null;}
  pending.current=true;const ticket=epoch.current;
  try{const s=await broadcast('read',{broadcastId:id});if(ticket===epoch.current){terminal.current=s.broadcast?.state==='ended';setState(s);setError('');setSyncError('');recordBroadcastDiagnostic('presence',s.presence?.connected?'confirmed':'unconfirmed',s.broadcast?.observed_at?Date.now()-Date.parse(s.broadcast.observed_at):0);}return s;}
  catch{if(ticket===epoch.current)setSyncError('Audience updates are delayed. Your media connection is separate. Retry sync.');return null;}
  finally{pending.current=false;if(queued.current&&!lock.current&&mounted.current){queued.current=false;queueMicrotask(()=>latestRefresh.current?.());}}
 },[id]);
 latestRefresh.current=refresh;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{invalidate();terminal.current=false;setState(null);setError('');setSyncError('');let active=true,timer;const poll=async()=>{if(!document.hidden)await refresh();if(active&&!terminal.current)timer=setTimeout(poll,realtimeRef.current?8000:4000);};void poll();const wake=()=>{if(document.visibilityState==='visible')void refresh();};document.addEventListener('visibilitychange',wake);window.addEventListener('online',wake);return()=>{active=false;invalidate();clearTimeout(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake);};},[refresh,userId,invalidate]);
 useEffect(()=>{
  let timer,last=0;
  const trigger=()=>{if(timer||document.hidden||terminal.current)return;timer=setTimeout(()=>{timer=null;last=Date.now();void refresh();},Math.max(0,120-(Date.now()-last)));};
  const stopBroadcastSig=watchCollaborationSignals(supabase,id,trigger,connected=>{realtimeRef.current=connected;setRealtime(connected);recordBroadcastDiagnostic('realtime',connected?'connected':'reconnecting');},{table:'broadcast_signals',key:'broadcast_id',channelSuffix:'state',revisionKey:'revision'});const stopInviteSig=userId?watchCollaborationSignals(supabase,userId,trigger,()=>{},{table:'creator_invitation_signals',key:'user_id',channelSuffix:'live-invite-'+id,revisionKey:'revision'}):()=>{};
  return()=>{stopBroadcastSig();stopInviteSig();realtimeRef.current=false;clearTimeout(timer);};
 },[id,userId,refresh]);
 const act=useCallback(async(action,body={})=>{
  if(lock.current){if(action==='end'){setError('');setActionState({action,status:'pending',at:Date.now()});const ticket=++epoch.current;try{const s=await endBroadcast(broadcast,id);if(ticket===epoch.current&&s?.broadcast){terminal.current=s.broadcast.state==='ended';setState(s);setSyncError('');setActionState({action,status:'success',at:Date.now()});}return s;}catch(e){if(ticket===epoch.current){setError(broadcastMessage(e));setActionState({action,status:'error',at:Date.now()});}return null;}}return null;}lock.current=true;setBusy(true);setError('');setActionState({action,status:'pending',at:Date.now()});const ticket=++epoch.current;
  try{const s=await (action==='end'?endBroadcast(broadcast,id):broadcast(action,{...body,broadcastId:id}));if(ticket===epoch.current){if(s.broadcast){terminal.current=s.broadcast.state==='ended';setState(s);}else queued.current=true;setSyncError('');setActionState({action,status:'success',at:Date.now()});}return ticket===epoch.current?s:null;}
  catch(e){if(ticket===epoch.current){setError(broadcastMessage(e));setActionState({action,status:'error',at:Date.now()});}return null;}
  finally{lock.current=false;setBusy(false);if(queued.current&&mounted.current){queued.current=false;queueMicrotask(()=>latestRefresh.current?.());}}
 },[id]);
 const clearError=useCallback(()=>{setError('');},[]);
 return {state,error,syncError,realtime,busy,actionState,act,refresh,clearError};
}
