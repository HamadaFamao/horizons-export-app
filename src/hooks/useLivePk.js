import {useCallback,useEffect,useRef,useState} from 'react';
import {Room,RoomEvent} from 'livekit-client';
import {livePk,pkMessage} from '@/lib/livePk';
import {createPkObserver} from '@/lib/livePkObserver';
export default function useLivePk({broadcastId,enabled,host,sourceProgress}){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[rival,setRival]=useState({status:'idle',tracks:[]});
 const controller=useRef(null),active=useRef(false),pending=useRef(new Map()),offset=useRef(0),mutation=useRef(false),lastSnapshotTime=useRef(0),phase=useRef(null),lastDiagnostics=useRef([]);
 const serverNow=useCallback(()=>Date.now()+offset.current,[]);
 const diagnostics=useCallback(()=>controller.current?.diagnostics()||lastDiagnostics.current,[]);
 const update=useCallback(s=>{if(active.current){const at=Date.parse(s.server_time);if(at<lastSnapshotTime.current)return;lastSnapshotTime.current=at;offset.current=at-Date.now();phase.current=s.session?.state;setState(s);}},[]);
 const refresh=useCallback(async()=>{if(!enabled)return;try{update(await livePk('read',{broadcastId}));}catch(e){if(active.current){setError(pkMessage(e));if(e.message==='pk_unavailable')setState(null);}}},[enabled,broadcastId,update]);
 useEffect(()=>{active.current=true;lastSnapshotTime.current=0;if(!enabled){setState(null);return()=>{active.current=false;};}let polling=false,timer,stopped=false;const read=async()=>{if(polling||stopped)return;polling=true;try{if(!document.hidden)await refresh();}finally{polling=false;if(!stopped)timer=setTimeout(read,['setup','countdown','invited'].includes(phase.current)?1000:3000);}};void read();return()=>{active.current=false;stopped=true;clearTimeout(timer);};},[enabled,refresh]);

 const command=useCallback(async(action,payload={})=>{
  if(mutation.current)return null;mutation.current=true;setBusy(true);setError('');
  const key=JSON.stringify([action,payload]);let requestId=pending.current.get(key);if(!requestId){requestId=crypto.randomUUID();pending.current.set(key,requestId);}
  try{const result=await livePk(action,{broadcastId,requestId,...payload});pending.current.delete(key);update(result);return result;}catch(e){setError(pkMessage(e));return null;}finally{mutation.current=false;setBusy(false);}
 },[broadcastId,update]);
 const session=state?.session,pkId=session?.id,mediaActive=enabled&&['setup','countdown','battle'].includes(session?.state);
 useEffect(()=>{
  if(!mediaActive)return;const c=createPkObserver({Room,RoomEvent,request:livePk,document,onChange:p=>setRival(s=>({...s,...p}))});controller.current=c;
  void c.connect({pkId,primaryId:broadcastId});return()=>{lastDiagnostics.current=c.diagnostics();controller.current=null;void c.dispose();setRival({status:'idle',tracks:[]});};
 },[mediaActive,pkId,broadcastId]);
 useEffect(()=>{
  if(!mediaActive||!host||!sourceProgress)return;let running=false,cancelled=false;
  const sample=async()=>{if(running||cancelled||document.hidden)return;running=true;try{const progress=await sourceProgress();if(!cancelled&&progress?.tracks.length)await livePk('source',{pkId,...progress});}catch{/* No evidence is safer than a guessed liveness signal. */}finally{running=false;}};
  const timer=setInterval(sample,2000);return()=>{cancelled=true;clearInterval(timer);};
 },[mediaActive,host,sourceProgress,pkId]);
 return {state,error,busy,rival,command,refresh,serverNow,diagnostics,retryMedia:()=>controller.current?.connect({pkId,primaryId:broadcastId}),startAudio:()=>controller.current?.startAudio(),discover:()=>livePk('discover',{broadcastId})};
}
