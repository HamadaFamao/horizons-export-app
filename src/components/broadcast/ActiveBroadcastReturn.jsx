import {endBroadcast} from '@/lib/endBroadcast';
import React,{useEffect,useRef,useState} from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {useAuth} from '@/contexts/AuthContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import {broadcastMediaSessions as sessions} from '@/lib/broadcastMediaSessions';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {registerLiveSwitchPrompt} from '@/lib/liveContext';
import {livePreviewLease} from '@/lib/livePreviewLease';
import BroadcastVideo from './BroadcastVideo';
import {restoreRetainedViewer} from '@/lib/retainedViewerRestore';
import './live-context.css';
export default function ActiveBroadcastReturn(){
 const {t}=useTranslation();
 const {user}=useAuth(),location=useLocation(),navigate=useNavigate();
 const {classicEligible}=useClassicLiveEligibility();
 const [context,setContext]=useState(null),[dialog,setDialog]=useState(null),[intent,setIntent]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[,render]=useState(0);
 const pending=useRef(null),mounted=useRef(true),lock=useRef(false),updates=useRef(0);
 const restoreAttempt=useRef(null),latest=useRef(null);
 latest.current={actor:user?.id,context,path:location.pathname};
 useEffect(()=>{
  if(!classicEligible||location.pathname!=='/'||context?.phase!=='active'||context.role!=='viewer'||context.state!=='live')return;
  const source=latest.current.context,key=user.id+':'+source.broadcastId+':'+source.generation;let controller=new AbortController();
  const current=()=>!lock.current&&!document.hidden&&latest.current.actor===user.id&&latest.current.path==='/'&&latest.current.context?.phase==='active'&&latest.current.context?.role==='viewer'&&latest.current.context?.broadcastId===source.broadcastId&&latest.current.context?.generation===source.generation;
  const restore=()=>{if(!current()||sessions.retained(user.id)||restoreAttempt.current===key)return;restoreAttempt.current=key;
   void restoreRetainedViewer({actor:user.id,context:source,request:broadcast,sessions,current,signal:controller.signal}).catch(()=>{});
  };
  const visibility=()=>{if(document.hidden)controller.abort();else{if(controller.signal.aborted)controller=new AbortController();restore();}};
  restore();document.addEventListener('visibilitychange',visibility);
  return()=>{controller.abort();document.removeEventListener('visibilitychange',visibility);};
 },[classicEligible,user?.id,context?.broadcastId,context?.generation,context?.phase,context?.role,context?.state,location.pathname]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;pending.current?.resolve(null);};},[]);
 useEffect(()=>sessions.subscribe(()=>render(n=>n+1)),[]);
 useEffect(()=>{sessions.clearExcept(user?.id);setContext(null);let active=true,hasActiveContext=false,timer=null;
  const refresh=async()=>{if(!user?.id||document.hidden||lock.current)return;const ticket=updates.current;try{const r=await broadcast('context_read');if(active&&ticket===updates.current&&!lock.current){const terminal=r.retirementOnly||r.context?.state==='ended';if(terminal&&r.context?.broadcastId)await sessions.retire(user.id,r.context.broadcastId);else if(!r.context&&latest.current.context?.broadcastId)await sessions.retire(user.id,latest.current.context.broadcastId);const nextCtx=terminal?null:r.context;hasActiveContext=Boolean(nextCtx);setContext(nextCtx);}}catch{/* Unknown is never an admission grant. */}finally{if(active&&!document.hidden){clearTimeout(timer);timer=setTimeout(refresh,hasActiveContext?5000:30000);}}};
  void refresh();document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);};
 },[user?.id,location.pathname]);
 useEffect(()=>registerLiveSwitchPrompt((current,destination)=>new Promise(resolve=>{
  if(pending.current){resolve(null);return;}
  pending.current={resolve,current,destination,operationId:current.phase==='switching'?current.operationId:crypto.randomUUID()};setContext(current);setIntent({...current});setError('');setDialog('switch');
 })),[]);
 const cancel=()=>{if(lock.current)return;pending.current?.resolve(null);pending.current=null;setDialog(null);setError('');};
 const confirm=async()=>{if(lock.current||!user)return;lock.current=true;updates.current++;setBusy(true);setError('');
  try{
   const result=await broadcast('context_read'),fresh=result.context;
   if(dialog==='leave'&&intent?.broadcastId&&(!fresh||fresh.broadcastId===intent.broadcastId&&fresh.generation===intent.generation&&(result.retirementOnly||fresh.state==='ended'))){await sessions.retire(user.id,intent.broadcastId);setContext(null);setDialog(null);return;}
   if(!fresh)throw Error('broadcast_context_changed');
   if(dialog==='switch'){
    const p=pending.current;if(!p)throw Error('broadcast_context_changed');
    const r=await broadcast(p.current.phase==='switching'?'context_finish':'context_switch',{broadcastId:p.destination,generation:p.current.generation,operationId:p.operationId});
    await livePreviewLease.stop();await sessions.retire(user.id,p.current.broadcastId);setContext(r.context);
    if(r.switchState!=='complete'){p.current=r.context;if(r.switchState!=='retiring'){pending.current=null;p.resolve(null);}throw Error(r.switchState==='retiring'?'broadcast_switch_pending':'broadcast_unavailable');}
    pending.current=null;setDialog(null);p.resolve(r.context);
   }else{
    if(fresh.broadcastId!==intent?.broadcastId||fresh.generation!==intent.generation||fresh.role!==intent.role)throw Error('broadcast_context_changed');
    const id=fresh.broadcastId;
    if(fresh.role==='host'){const ended=await endBroadcast(broadcast,id);if(ended.broadcast?.state!=='ended')throw Error('broadcast_context_changed');}
    else{const before=await broadcast('read',{broadcastId:id});if(fresh.role==='guest'&&!before.retirementOnly)await broadcast('guest_leave',{broadcastId:id});const state=before.retirementOnly?before:await broadcast('read',{broadcastId:id});await broadcast('leave',{broadcastId:id,identity:state.retirementIdentity||state.self?.identity});}
    await sessions.retire(user.id,id);setContext(null);setDialog(null);
   }
  }catch(e){if(mounted.current)setError(broadcastMessage(e));}finally{lock.current=false;if(mounted.current)setBusy(false);}
 };
 const entry=user&&sessions.retained(user.id),id=context?.broadcastId;
 const inFeed=location.pathname.startsWith('/live/')&&(location.state?.viewerFeed||context?.role==='viewer');
 const onCurrent=inFeed||location.pathname==='/live/'+id||entry?.users>0&&entry?.key===user?.id+':'+id;
 const track=entry?.key===user?.id+':'+id&&!entry.state.sleeping&&!entry.state.suspended?entry.state.tracks?.find(t=>t.identity===entry.credential?.hostIdentity&&t.camera&&t.track)?.track:null;
 const switching=context?.phase==='switching',returnId=switching?context.destinationId:id;
 return <>{id&&!onCurrent&&<aside className="live-mini-player" aria-label={t('s3.activeReturn.currentLiveAria')}><Link to={'/live/'+returnId} className="live-mini-body">{track?<BroadcastVideo track={track}/>:<img src={context.host?.avatar_url||'/default-avatar.svg'} alt=""/>}<span><strong>{context.host?.name||t('s3.activeReturn.yourLive')}</strong><small>{switching?t('s3.activeReturn.switching'):context.state==='ended'?t('s3.activeReturn.closing'):entry?.state.sleeping||context.sleeping?t('s3.activeReturn.sleeping'):context.hostAway?t('s3.activeReturn.away'):t('s3.activeReturn.live')}</small>{context.role!=='viewer'&&<small>{entry?.state.mic?t('s3.activeReturn.micOn'):t('s3.activeReturn.micOff')}</small>}</span></Link><button disabled={switching} aria-label={t('s3.activeReturn.closeCurrentLiveAria')} onClick={()=>{setIntent({...context});setError('');setDialog('leave');}}>×</button></aside>}
 <AlertDialog.Root open={!!dialog} onOpenChange={open=>{if(!open)cancel();}}><AlertDialog.Portal><AlertDialog.Overlay className="live-context-backdrop"/><AlertDialog.Content className="live-context-dialog" onEscapeKeyDown={e=>{if(busy)e.preventDefault();}}><AlertDialog.Title>{switching?t('s3.activeReturn.finishSwitchingTitle'):dialog==='switch'?(intent?.role==='host'?t('s3.activeReturn.leaveCurrentLiveTitle'):t('s3.activeReturn.switchLiveTitle')):(intent?.role==='host'?t('s3.activeReturn.endYourLiveTitle'):t('s3.activeReturn.leaveThisLiveTitle'))}</AlertDialog.Title><AlertDialog.Description>{switching?t('s3.activeReturn.switchingDesc'):dialog==='switch'?(intent?.role==='host'?t('s3.activeReturn.hostMustEndDesc'):t('s3.activeReturn.leaveBeforeJoinDesc')):(intent?.role==='host'?t('s3.activeReturn.endForEveryoneDesc'):t('s3.activeReturn.leaveAndSeatDesc'))}</AlertDialog.Description>{error&&<p role="alert">{error}</p>}<div><AlertDialog.Cancel disabled={busy} onClick={()=>{cancel();if(dialog==='switch')navigate(switching||!id?'/live':'/live/'+id,{replace:true});}}>{switching?t('s3.activeReturn.close'):dialog==='leave'&&intent?.role==='host'?t('s3.activeReturn.cancel'):t('s3.activeReturn.stay')}</AlertDialog.Cancel><button disabled={busy||dialog==='switch'&&!pending.current} onClick={confirm}>{busy?t('s3.activeReturn.updating'):switching?t('s3.activeReturn.retrySwitch'):dialog==='switch'?(intent?.role==='host'?t('s3.activeReturn.endAndSwitch'):t('s3.activeReturn.leaveAndSwitch')):(intent?.role==='host'?t('s3.activeReturn.endLive'):t('s3.activeReturn.leaveLive'))}</button></div></AlertDialog.Content></AlertDialog.Portal></AlertDialog.Root></>;
}
