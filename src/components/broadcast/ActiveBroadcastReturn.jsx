import {endBroadcast} from '@/lib/endBroadcast';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {GripHorizontal,Maximize2,Volume2,VolumeX,X} from 'lucide-react';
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
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const {user}=useAuth(),location=useLocation(),navigate=useNavigate();
 const {classicEligible}=useClassicLiveEligibility();
 const [context,setContext]=useState(null),[dialog,setDialog]=useState(null),[intent,setIntent]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[,render]=useState(0);
 const [pos,setPos]=useState(null),[dragging,setDragging]=useState(false);
 const pipRef=useRef(null),suppressClickRef=useRef(false);
 const pending=useRef(null),mounted=useRef(true),lock=useRef(false),updates=useRef(0);
 const restoreAttempt=useRef(null),latest=useRef(null),pathRef=useRef(location.pathname);
 pathRef.current=location.pathname;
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
  const refresh=async()=>{if(!user?.id||document.hidden||lock.current)return;const ticket=updates.current;try{const r=await broadcast('context_read');if(active&&ticket===updates.current&&!lock.current){const terminal=r.retirementOnly||r.context?.state==='ended';if(terminal&&r.context?.broadcastId)await sessions.retire(user.id,r.context.broadcastId);else if(!r.context&&latest.current.context?.broadcastId)await sessions.retire(user.id,latest.current.context.broadcastId);const nextCtx=terminal?null:r.context;hasActiveContext=Boolean(nextCtx);setContext(nextCtx);if(terminal||!nextCtx){setDialog(prev=>prev==='leave'?null:prev);setError('');}}}catch{/* Unknown is never an admission grant. */}finally{if(active&&!document.hidden){clearTimeout(timer);const isOnLivePath=pathRef.current.startsWith('/live/');timer=setTimeout(refresh,isOnLivePath?45000:hasActiveContext?15000:60000);}}};
  const onLiveEnded=e=>{
   const endedId=e?.detail?.broadcastId;
   if(endedId&&user?.id)void sessions.retire(user.id,endedId);
   setContext(cur=>(!endedId||cur?.broadcastId===endedId)?null:cur);
   setDialog(prev=>prev==='leave'?null:prev);
   setError('');
  };
  void refresh();document.addEventListener('visibilitychange',refresh);window.addEventListener('famo-live-ended',onLiveEnded);
  return()=>{active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('famo-live-ended',onLiveEnded);};
 },[user?.id]);

 useEffect(()=>registerLiveSwitchPrompt((current,destination)=>new Promise(resolve=>{
  if(pending.current){resolve(null);return;}
  pending.current={resolve,current,destination,operationId:current.phase==='switching'?current.operationId:crypto.randomUUID()};setContext(current);setIntent({...current});setError('');setDialog('switch');
 })),[]);

 useEffect(()=>{
  if(!pos)return;
  const onResize=()=>{
   const el=pipRef.current;
   const w=el?.offsetWidth||164,h=el?.offsetHeight||210;
   setPos(p=>p?{x:Math.max(8,Math.min(p.x,window.innerWidth-w-8)),y:Math.max(8,Math.min(p.y,window.innerHeight-h-8))}:null);
  };
  window.addEventListener('resize',onResize);
  return()=>window.removeEventListener('resize',onResize);
 },[Boolean(pos)]);

 const startDrag=useCallback(e=>{
  if(e.button!==undefined&&e.button!==0)return;
  if(e.target?.closest?.('.live-mini-actions button, .live-mini-close'))return;
  const el=pipRef.current;
  if(!el)return;
  const rect=el.getBoundingClientRect();
  const startX=e.clientX,startY=e.clientY,origX=rect.left,origY=rect.top;
  let moved=false,latestX=origX,latestY=origY;
  const onMove=ev=>{
   const dx=ev.clientX-startX,dy=ev.clientY-startY;
   if(!moved&&Math.hypot(dx,dy)>6){
    moved=true;
    suppressClickRef.current=true;
    setDragging(true);
   }
   if(!moved)return;
   const maxX=Math.max(8,window.innerWidth-rect.width-8);
   const maxY=Math.max(8,window.innerHeight-rect.height-8);
   latestX=Math.max(8,Math.min(origX+dx,maxX));
   latestY=Math.max(8,Math.min(origY+dy,maxY));
   setPos({x:latestX,y:latestY});
  };
  const onUp=()=>{
   window.removeEventListener('pointermove',onMove);
   window.removeEventListener('pointerup',onUp);
   window.removeEventListener('pointercancel',onUp);
   setDragging(false);
   if(moved){
    const maxX=Math.max(10,window.innerWidth-rect.width-10);
    const snapX=latestX+rect.width/2<window.innerWidth/2?10:maxX;
    const maxY=Math.max(10,window.innerHeight-rect.height-10);
    setPos({x:snapX,y:Math.max(10,Math.min(latestY,maxY))});
    setTimeout(()=>{suppressClickRef.current=false;},60);
   }
  };
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);
  window.addEventListener('pointercancel',onUp);
 },[]);

 const cancel=()=>{if(lock.current)return;pending.current?.resolve(null);pending.current=null;setDialog(null);setError('');};
 const confirm=async()=>{if(lock.current||!user)return;lock.current=true;updates.current++;setBusy(true);setError('');
  try{
   const result=await broadcast('context_read'),fresh=result.context;
   if(dialog==='leave'){
    if(!fresh||result.retirementOnly||fresh.state==='ended'||(intent?.broadcastId&&fresh.broadcastId!==intent.broadcastId)){
     if(intent?.broadcastId)await sessions.retire(user.id,intent.broadcastId);
     if(fresh?.broadcastId&&fresh.state==='ended')await sessions.retire(user.id,fresh.broadcastId);
     setContext(fresh&&fresh.state!=='ended'&&!result.retirementOnly?fresh:null);
     setDialog(null);setError('');return;
    }
    const id=fresh.broadcastId;
    if(fresh.role==='host'){
     const ended=await endBroadcast(broadcast,id);
     if(ended?.broadcast?.state!=='ended')throw Error('broadcast_context_changed');
     window.dispatchEvent(new CustomEvent('famo-live-ended',{detail:{broadcastId:id}}));
    }else{
     const before=await broadcast('read',{broadcastId:id});
     if(fresh.role==='guest'&&!before.retirementOnly)await broadcast('guest_leave',{broadcastId:id});
     const state=before.retirementOnly?before:await broadcast('read',{broadcastId:id});
     await broadcast('leave',{broadcastId:id,identity:state.retirementIdentity||state.self?.identity});
    }
    await sessions.retire(user.id,id);setContext(null);setDialog(null);
    return;
   }
   if(!fresh)throw Error('broadcast_context_changed');
   if(dialog==='switch'){
    const p=pending.current;if(!p)throw Error('broadcast_context_changed');
    const r=await broadcast(p.current.phase==='switching'?'context_finish':'context_switch',{broadcastId:p.destination,generation:p.current.generation,operationId:p.operationId});
    await livePreviewLease.stop();await sessions.retire(user.id,p.current.broadcastId);setContext(r.context);
    if(r.switchState!=='complete'){p.current=r.context;if(r.switchState!=='retiring'){pending.current=null;p.resolve(null);}throw Error(r.switchState==='retiring'?'broadcast_switch_pending':'broadcast_unavailable');}
    pending.current=null;setDialog(null);p.resolve(r.context);
   }
  }catch(e){if(mounted.current)setError(broadcastMessage(e));}finally{lock.current=false;if(mounted.current)setBusy(false);}
 };

 const entry=user&&sessions.retained(user.id),id=context?.state==='ended'?null:context?.broadcastId;
 const inFeed=location.pathname.startsWith('/live/')&&(location.state?.viewerFeed||context?.role==='viewer');
 const ctxChannelId=context?.channelId||context?.channel_id;
 const onLiveRoute=Boolean(id&&location.pathname==='/live/'+id)||Boolean(ctxChannelId&&location.pathname==='/live/channel/'+ctxChannelId)||Boolean(context?.role==='host'&&location.pathname.startsWith('/live/channel/'));
 const onCurrent=inFeed||onLiveRoute||(entry?.users>0&&entry?.key===user?.id+':'+id);
 const track=entry?.key===user?.id+':'+id&&!entry.state.sleeping&&!entry.state.suspended?entry.state.tracks?.find(t=>t.identity===entry.credential?.hostIdentity&&t.camera&&t.track)?.track:null;
 const switching=context?.phase==='switching',returnId=switching?context.destinationId:id;
 const remoteMuted=Boolean(entry?.state?.remoteMuted);
 const statusLabel=switching?t('s3.activeReturn.switching'):context?.state==='ended'?t('s3.activeReturn.closing'):entry?.state.sleeping||context?.sleeping?t('s3.activeReturn.sleeping'):context?.hostAway?t('s3.activeReturn.away'):t('s3.activeReturn.live');
 const pipStyle=pos?{left:`${pos.x}px`,top:`${pos.y}px`,right:'auto',bottom:'auto'}:undefined;

 return <>
  {id&&!onCurrent&&!dialog&&<aside
   ref={pipRef}
   className="live-mini-player"
   data-dragging={dragging?'true':undefined}
   style={pipStyle}
   onPointerDown={startDrag}
   aria-label={t('s3.activeReturn.currentLiveAria')}
  >
   <Link
    to={'/live/'+returnId}
    className="live-mini-canvas"
    draggable={false}
    onClick={e=>{if(suppressClickRef.current)e.preventDefault();}}
   >
    {track?<BroadcastVideo track={track}/>:<>
     <img className="live-mini-backdrop" src={context.host?.avatar_url||'/default-avatar.svg'} alt=""/>
     <img className="live-mini-avatar" src={context.host?.avatar_url||'/default-avatar.svg'} alt=""/>
    </>}
    <span className="live-mini-badge"><i/>{statusLabel}</span>
    <span className="live-mini-grip" aria-hidden="true"><GripHorizontal size={14}/></span>
   </Link>
   <div className="live-mini-footer" dir={isAr?'rtl':'ltr'}>
    <div className="live-mini-meta">
     <strong>{context.host?.name||t('s3.activeReturn.yourLive')}</strong>
     {context.role!=='viewer'&&<small>{entry?.state.mic?t('s3.activeReturn.micOn'):t('s3.activeReturn.micOff')}</small>}
    </div>
    <div className="live-mini-actions">
     {context.role==='viewer'&&entry?.controller?.setRemoteMuted&&<button
      type="button"
      aria-pressed={remoteMuted}
      aria-label={remoteMuted?(isAr?'تشغيل الصوت':'Unmute live audio'):(isAr?'كتم الصوت':'Mute live audio')}
      onClick={e=>{e.stopPropagation();entry.controller.setRemoteMuted(!remoteMuted);}}
     >{remoteMuted?<VolumeX size={14}/>:<Volume2 size={14}/>}</button>}
     <button
      type="button"
      aria-label={isAr?'العودة للبث الكامل':'Expand full live'}
      onClick={e=>{e.stopPropagation();navigate('/live/'+returnId);}}
     ><Maximize2 size={14}/></button>
     <button
      type="button"
      className="live-mini-close"
      disabled={switching}
      aria-label={t('s3.activeReturn.closeCurrentLiveAria')}
      onClick={e=>{e.stopPropagation();setIntent({...context});setError('');setDialog('leave');}}
     ><X size={14}/></button>
    </div>
   </div>
  </aside>}
  <AlertDialog.Root open={!!dialog} onOpenChange={open=>{if(!open)cancel();}}><AlertDialog.Portal><AlertDialog.Overlay className="live-context-backdrop"/><AlertDialog.Content className="live-context-dialog" onEscapeKeyDown={e=>{if(busy)e.preventDefault();}}><AlertDialog.Title>{switching?t('s3.activeReturn.finishSwitchingTitle'):dialog==='switch'?(intent?.role==='host'?t('s3.activeReturn.leaveCurrentLiveTitle'):t('s3.activeReturn.switchLiveTitle')):(intent?.role==='host'?t('s3.activeReturn.endYourLiveTitle'):t('s3.activeReturn.leaveThisLiveTitle'))}</AlertDialog.Title><AlertDialog.Description>{switching?t('s3.activeReturn.switchingDesc'):dialog==='switch'?(intent?.role==='host'?t('s3.activeReturn.hostMustEndDesc'):t('s3.activeReturn.leaveBeforeJoinDesc')):(intent?.role==='host'?t('s3.activeReturn.endForEveryoneDesc'):t('s3.activeReturn.leaveAndSeatDesc'))}</AlertDialog.Description>{error&&<p role="alert">{error}</p>}<div><AlertDialog.Cancel disabled={busy} onClick={()=>{cancel();if(dialog==='switch')navigate(switching||!id?'/live':'/live/'+id,{replace:true});}}>{switching?t('s3.activeReturn.close'):dialog==='leave'&&intent?.role==='host'?t('s3.activeReturn.cancel'):t('s3.activeReturn.stay')}</AlertDialog.Cancel><button disabled={busy||dialog==='switch'&&!pending.current} onClick={confirm}>{busy?t('s3.activeReturn.updating'):switching?t('s3.activeReturn.retrySwitch'):dialog==='switch'?(intent?.role==='host'?t('s3.activeReturn.endAndSwitch'):t('s3.activeReturn.leaveAndSwitch')):(intent?.role==='host'?t('s3.activeReturn.endLive'):t('s3.activeReturn.leaveLive'))}</button></div></AlertDialog.Content></AlertDialog.Portal></AlertDialog.Root>
 </>;
}
