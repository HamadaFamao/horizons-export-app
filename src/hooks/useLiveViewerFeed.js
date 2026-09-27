import {useEffect,useRef,useState} from 'react';
import {useNavigate,useLocation} from 'react-router-dom';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {broadcastMediaSessions} from '@/lib/broadcastMediaSessions';
import {feedDirection,feedTarget,feedGestureSurface} from '@/lib/liveViewerFeed';

export default function useLiveViewerFeed({userId,broadcastId,state,syncError,disabled,onRetire}){
 const navigate=useNavigate(),location=useLocation(),[status,setStatus]=useState('idle'),[message,setMessage]=useState('');
 const locked=useRef(false),blocked=useRef(false),mounted=useRef(true),operation=useRef(null),items=useRef([]),cursor=useRef(broadcastId),pointer=useRef(null),suppressClick=useRef(false);
 const viewer=state?.self?.admitted&&state.self.role==='viewer'&&state.broadcast?.host_id!==userId;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(!viewer&&!location.state?.viewerFeed)return;let alive=true;broadcast('discover').then(r=>{if(alive)items.current=(r.broadcasts||[]).filter(b=>b.host_id!==userId);}).catch(()=>{});return()=>{alive=false;};},[viewer,location.state?.viewerFeed,userId,broadcastId]);
 const neutral=text=>{blocked.current=true;if(mounted.current){setStatus('neutral');setMessage(text);}};
 useEffect(()=>{if(location.state?.viewerFeed&&(!state&&syncError||state?.broadcast?.state==='ended'))neutral('This Live is no longer available. Swipe to choose another.');},[location.state?.viewerFeed,state,syncError]);
 const move=async(direction,retry=false)=>{
  if(locked.current||disabled||!viewer&&!blocked.current)return;
  const destination=retry?operation.current?.destination:feedTarget(items.current,cursor.current,direction);
  if(!destination){setMessage('No more available Lives in this direction.');return;}
  locked.current=true;blocked.current=true;setStatus('switching');setMessage('Switching Live…');
  let retired=false;
  try{
   let c=(await broadcast('context_read')).context;
   if(c?.phase==='reserved'&&status==='neutral'){
    c=(await broadcast('context_finish',{broadcastId:c.broadcastId,operationId:c.operationId,intent:'viewer_feed',abandonReservation:true})).context;
   }
   if(c?.broadcastId&&c.broadcastId!==broadcastId&&status!=='neutral')throw Error('broadcast_context_changed');
   let result;
   if(c?.phase==='switching'){
    if(!operation.current||operation.current.id!==c.operationId)throw Error('broadcast_context_changed');
    result=await broadcast('context_finish',{broadcastId:operation.current.destination.id,operationId:c.operationId,intent:'viewer_feed'});
   }else if(c?.broadcastId){
    if(c.role!=='viewer')throw Error('broadcast_viewer_required');
    operation.current={id:crypto.randomUUID(),destination};
    result=await broadcast('context_switch',{broadcastId:destination.id,generation:c.generation,operationId:operation.current.id,intent:'viewer_feed'});
   }else{
    // Only a NEW explicit user action after a failed, retired destination.
    if(status!=='neutral')throw Error('broadcast_context_changed');
    operation.current=null;result={switchState:'complete'};
   }
   retired=true;cursor.current=destination.id;onRetire();await broadcastMediaSessions.retire(userId,broadcastId);
   if(!mounted.current)return;
   if(result.switchState!=='complete'){
    neutral(result.switchState==='retiring'?'Finishing your previous Live. Tap Retry to continue.':'This Live is no longer available. Swipe to choose another.');return;
   }
   const next=operation.current?.destination||destination;
   navigate('/live/'+next.id,{replace:true,state:{viewerFeed:true}});
  }catch(e){
   // A lost response may have committed retirement. Never reconnect the source
   // based on a client-side exception alone.
   try{
    const c=(await broadcast('context_read')).context;
    if(!retired&&c?.broadcastId===broadcastId&&c.phase==='active'&&c.role==='viewer'){
     blocked.current=false;if(mounted.current){setStatus('idle');setMessage(broadcastMessage(e));}return;
    }
   }catch{/* Unknown: keep local media closed until a new authoritative action. */}
   onRetire();await broadcastMediaSessions.retire(userId,broadcastId);neutral(broadcastMessage(e));
  }finally{locked.current=false;}
 };
 const handlers={
  onPointerDownCapture:e=>{pointer.current=null;suppressClick.current=false;if(innerWidth>767||disabled||locked.current||!viewer&&!blocked.current||e.pointerType!=='touch'||!e.isPrimary||!feedGestureSurface(e.target,e.currentTarget))return;pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),cancelled:false};},
  onPointerMoveCapture:e=>{const p=pointer.current;if(!p||p.id!==e.pointerId)return;if(Math.abs(e.clientX-p.x)>24&&Math.abs(e.clientX-p.x)>Math.abs(e.clientY-p.y))p.cancelled=true;},
  onPointerCancelCapture:()=>{pointer.current=null;},
  onPointerUpCapture:e=>{const p=pointer.current;pointer.current=null;if(!p||p.cancelled||p.id!==e.pointerId)return;const direction=feedDirection(e.clientX-p.x,e.clientY-p.y,performance.now()-p.time);if(direction){suppressClick.current=true;e.preventDefault();void move(direction);}},
  onClickCapture:e=>{if(suppressClick.current){suppressClick.current=false;e.preventDefault();e.stopPropagation();}},
 };
 return {handlers,enabled:!!viewer&&!disabled,blocked,status,message,retry:()=>move(0,true),next:()=>move(1),previous:()=>move(-1),joinFailed:()=>{if(location.state?.viewerFeed)neutral('This Live could not be joined. Swipe to choose another.');}};
}
