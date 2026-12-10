import {retainsDuel,gatheringTargets} from '@/lib/pkGatheringView';
import {duelSuccessor} from '@/lib/pkDuelHandoff';
import {createPkSnapshotReader} from '@/lib/pkSnapshotReader';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Room,RoomEvent} from 'livekit-client';
import {livePk,pkMessage} from '@/lib/livePk';
import {createPkObserver} from '@/lib/livePkObserver';
import {createPkReceiverPool} from '@/lib/pkReceiverPool';
import {teamPreviewSelection} from '@/lib/pkLobbyContinuity';
const EMPTY={status:'idle',tracks:[]};
export default function useLivePk({broadcastId,enabled,host,sourceProgress,suppressPreview=false,beforeAudio}){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[received,setReceived]=useState({});
 const beforeAudioRef=useRef(beforeAudio);beforeAudioRef.current=beforeAudio;
 const controllers=useRef(null),active=useRef(false),pending=useRef(new Map()),offset=useRef(0),mutation=useRef(false),lastSnapshotTime=useRef(0),lastDiagnostics=useRef([]),latestStateRef=useRef(null);
 if(!controllers.current)controllers.current=createPkReceiverPool({create:options=>createPkObserver({Room,RoomEvent,request:livePk,document,retryDelays:[1500,3000,5000],...options,beforeAudio:()=>{options.beforeAudio?.();beforeAudioRef.current?.();}}),onChange:(key,p)=>setReceived(old=>({...old,[key]:{...(old[key]||EMPTY),...p}})),onRemove:key=>setReceived(old=>{const next={...old};delete next[key];return next;})});
 const reader=useRef(null);
 const serverNow=useCallback(()=>Date.now()+offset.current,[]);
 const diagnostics=useCallback(()=>[...lastDiagnostics.current,...controllers.current.diagnostics()],[]);
 const update=useCallback(s=>{if(active.current){const at=Date.parse(s.server_time);if(at<lastSnapshotTime.current)return;lastSnapshotTime.current=at;offset.current=at-Date.now();latestStateRef.current=s;setState(s);}},[]);
 const refresh=useCallback(options=>reader.current?.refresh(options),[]);
 useEffect(()=>{active.current=true;lastSnapshotTime.current=0;latestStateRef.current=null;setState(null);setError('');
  if(!enabled)return()=>{active.current=false;};
  const current=createPkSnapshotReader({read:()=>livePk('poll',{broadcastId}),apply:update,onError:e=>setError(e?pkMessage(e):''),denied:()=>setState(null)});
  reader.current=current;let timer,stopped=false;
  const read=async()=>{try{if(!document.hidden)await current.refresh();}finally{if(!stopped){const s=latestStateRef.current;const sessState=s?.lobby?.session?.state||s?.session?.state;const fastStart=['team_countdown','media_pending','countdown'].includes(sessState);const hasActivity=Boolean(s?.session||s?.lobby||s?.arena||s?.gathering||(Array.isArray(s?.invitations)&&s.invitations.length>0));timer=setTimeout(read,fastStart?500:hasActivity?2500:6000);}}};void read();
  return()=>{active.current=false;stopped=true;current.close();if(reader.current===current)reader.current=null;clearTimeout(timer);};
 },[enabled,broadcastId,update]);
 const command=useCallback(async(action,payload={})=>{
  if(mutation.current)return null;mutation.current=true;setBusy(true);setError('');
  const key=JSON.stringify([action,payload]);let requestId=pending.current.get(key);if(!requestId){requestId=crypto.randomUUID();pending.current.set(key,requestId);}
  try{const result=await livePk(action,{broadcastId,requestId,...payload});pending.current.delete(key);void refresh({fresh:true});return result;}catch(e){setError(pkMessage(e));return null;}finally{mutation.current=false;setBusy(false);}
 },[broadcastId,refresh]);
 const session=state?.lobby?.session||state?.session,pkId=session?.id;
 const mediaActive=enabled&&(!suppressPreview||!!duelSuccessor(state))&&(['assembling','assembled','team_countdown','media_pending','setup','countdown','battle'].includes(session?.state)||retainsDuel(state,broadcastId));
 const roster=state?.lobby?.hosts||state?.sides||[];
 const targetKey=JSON.stringify(mediaActive?gatheringTargets(state,broadcastId,roster).map(h=>h.broadcast_id).sort():[]);
 // Existing connections survive both roster additions and the lobby-to-1v1 transition.
 const teamSelection=teamPreviewSelection(state);
 useEffect(()=>{void controllers.current.sync({targets:JSON.parse(targetKey),pkId,primaryId:broadcastId,team:teamSelection,gatheringId:state?.gathering?.id});},[targetKey,pkId,broadcastId,teamSelection,state?.gathering?.id]);
 useEffect(()=>()=>{void controllers.current.dispose();},[]);
 useEffect(()=>{
  if(!mediaActive||!host||!sourceProgress)return;let running=false,cancelled=false;
  const sample=async()=>{if(running||cancelled||document.hidden)return;running=true;try{const progress=await sourceProgress();if(!cancelled&&progress?.tracks.length)await livePk('source',{pkId,...progress});}catch{/* Missing evidence never proves source liveness. */}finally{running=false;}};
  const timer=setInterval(sample,2000);return()=>{cancelled=true;clearInterval(timer);};
 },[mediaActive,host,sourceProgress,pkId]);
 const rivalId=state?.sides?.find(h=>h.broadcast_id!==broadcastId)?.broadcast_id;
 const duelId=duelSuccessor(state);
 const rival=received[pkId+':'+rivalId]||EMPTY;
 const stopPreview=useCallback(()=>controllers.current.stop(),[]);
 const retryMedia=useCallback(id=>controllers.current.retry({pkId,primaryId:broadcastId},id),[pkId,broadcastId]);
 const startAudio=useCallback(()=>controllers.current.startAudio(),[]);
 const discover=useCallback(()=>livePk('discover',{broadcastId}),[broadcastId]);
 return useMemo(()=>({duelId,stopPreview,state,error,busy,rival,received,command,refresh,serverNow,diagnostics,retryMedia,startAudio,discover}),[duelId,stopPreview,state,error,busy,rival,received,command,refresh,serverNow,diagnostics,retryMedia,startAudio,discover]);
}
