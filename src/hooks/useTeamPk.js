import {createPkReceiverPool} from '@/lib/pkReceiverPool';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Room,RoomEvent,DisconnectReason} from 'livekit-client';
import {livePk,pkMessage} from '@/lib/livePk';
import {createTeamPkObserver} from '@/lib/teamPkObserver';
export default function useTeamPk({broadcastId,enabled,beforeAudio,arenaId=null,gatheringId=null}){
 const [snapshot,setSnapshot]=useState(null),[media,setMedia]=useState({status:'idle',tracks:[]}),[error,setError]=useState('');
 const controller=useRef(null),selection=useRef(null),clockOffset=useRef(0),audioHandoff=useRef(beforeAudio),cleanupTail=useRef(Promise.resolve()),tabId=useRef(null);audioHandoff.current=beforeAudio;
 if(!tabId.current)tabId.current=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():String(Math.random());
 const serverNow=useCallback(()=>Date.now()+clockOffset.current,[]);
 useEffect(()=>{
  setError('');if(!enabled||!arenaId){setSnapshot(null);return;}
  // Keep the existing stage during a verified successor lookup. This is only
  // presentation: the observer still retires/reauthorizes its own RTC lease.
  let alive=true,timer,lastSnap=null;const update=async()=>{
   if(!alive)return;
   try{if(!document.hidden){
    const found={pkId:arenaId};
    if(!alive)return;
    if(!found.pkId){lastSnap=null;setSnapshot(null);setError('');}
    else {const current=await livePk('team_media_read',{pkId:found.pkId,primaryId:broadcastId});if(alive){lastSnap=current;clockOffset.current=Date.parse(current.serverTime)-Date.now();setSnapshot(current);setError('');}}
   }}catch(e){if(alive){if(['pk_unavailable','pk_auth_required','pk_closed'].includes(e.message)){lastSnap=null;setSnapshot(null);}if(e.message!=='pk_media_pending')setError(pkMessage(e));}}
   finally{if(alive){const fastStart=!lastSnap||!lastSnap.mediaReady||lastSnap.state==='media_pending';timer=setTimeout(update,fastStart?450:2000);}}
  };void update();return()=>{alive=false;clearTimeout(timer);};
 },[broadcastId,enabled,arenaId]);

 // Receiver ownership is stable across same-gathering round IDs. The pool
 // retires old audio before new audio attaches and bounds overlap to 8 seconds;
 // each observer still enforces its independent server lease and authorization.
 const pkId=snapshot?.pkId,pool=useRef(null);
 if(!pool.current)pool.current=createPkReceiverPool({
  create:options=>createTeamPkObserver({Room,RoomEvent,DisconnectReason,request:livePk,document,...options,beforeAudio:()=>{options.beforeAudio?.();audioHandoff.current?.();}}),
  onChange:(key,patch)=>{if(key===selection.current?.pkId+':team')setMedia(value=>({...value,...patch}));}
 });
 useEffect(()=>{return()=>{selection.current=null;void pool.current.dispose();};},[broadcastId]);
 useEffect(()=>{
  if(typeof BroadcastChannel==='undefined'||!enabled||!pkId||!broadcastId)return;
  let channel;
  try{
   channel=new BroadcastChannel('famo-team-pk-tab-owner');
   const claimKey=`${pkId}:${broadcastId}`;
   const onMessage=event=>{
    const msg=event?.data;
    if(msg?.type==='claim'&&msg.key===claimKey&&msg.tabId!==tabId.current){
     selection.current=null;
     pool.current.stop({detach:false,status:'duplicate'});
    }
   };
   channel.addEventListener('message',onMessage);
   if(snapshot?.mediaReady&&!document.hidden){channel.postMessage({type:'claim',key:claimKey,tabId:tabId.current});}
   return()=>{channel.removeEventListener('message',onMessage);channel.close();};
  }catch{return undefined;}
 },[enabled,pkId,broadcastId,snapshot?.mediaReady]);
 useEffect(()=>{
  if(!enabled||!pkId){selection.current=null;void pool.current.sync({pkId:null,primaryId:broadcastId,targets:[],gatheringId});setMedia({status:'idle',tracks:[]});return;}
  if(!snapshot?.mediaReady)return;
  const next={pkId,primaryId:broadcastId,targets:['team'],team:true,gatheringId};selection.current=next;void pool.current.sync(next);
 },[enabled,pkId,broadcastId,snapshot?.mediaReady,gatheringId]);
 useEffect(()=>{
  if(!enabled||!pkId||!snapshot?.mediaReady)return;
  let retry;
  const reconnect=()=>{if(!document.hidden&&selection.current?.pkId===pkId)pool.current.retry(selection.current);};
  if(['unavailable','disconnected'].includes(media.status))retry=setTimeout(reconnect,snapshot?.state==='media_pending'?1500:5000);
  document.addEventListener('visibilitychange',reconnect);
  return()=>{clearTimeout(retry);document.removeEventListener('visibilitychange',reconnect);};
 },[enabled,pkId,snapshot?.mediaReady,snapshot?.state,media.status]);

 const stop=useCallback(()=>pool.current.dispose(),[]);
 const retry=useCallback(()=>selection.current&&pool.current.retry(selection.current),[]);
 const startAudio=useCallback(()=>pool.current.startAudio(),[]);

 return useMemo(()=>({snapshot,media,error,serverNow,stop,retry,startAudio}),[snapshot,media,error,serverNow,stop,retry,startAudio]);
}
