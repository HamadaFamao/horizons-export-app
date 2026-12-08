import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {broadcast} from '@/lib/broadcast';
import {classicLiveCapabilities} from '@/lib/classicLiveCapabilities';

const ELIGIBILITY_TTL_MS=120_000;
const eligibilityCache=new Map();

function readCachedEligibility(actorId,force=false){
 if(!actorId)return Promise.resolve(null);
 const existing=eligibilityCache.get(actorId);
 const now=Date.now();
 if(!force&&existing?.snapshot&&now-existing.at<ELIGIBILITY_TTL_MS)return Promise.resolve(existing.snapshot);
 if(existing?.inflight&&(!force||now-(existing.startedAt||0)<2000))return existing.inflight;
 const inflight=broadcast('capabilities').then(
  result=>{
   const snapshot={actorId,...result};
   eligibilityCache.set(actorId,{snapshot,at:Date.now(),inflight:null,startedAt:0});
   return snapshot;
  },
  err=>{
   const prev=eligibilityCache.get(actorId);
   if(prev?.inflight===inflight){
    eligibilityCache.set(actorId,{snapshot:prev?.snapshot||null,at:prev?.at||0,inflight:null,startedAt:0});
   }
   throw err;
  }
 );
 eligibilityCache.set(actorId,{snapshot:existing?.snapshot||null,at:force?0:(existing?.at||0),inflight,startedAt:now});
 return inflight;
}

// UI selection only. Every action is independently authorized by the server.
export default function useClassicLiveEligibility(){
 const {user}=useAuth();
 const [snapshot,setSnapshot]=useState(()=>user?.id?eligibilityCache.get(user.id)?.snapshot||null:null);
 useEffect(()=>{
  let active=true,pending=false,lastCheckedAt=user?.id?(eligibilityCache.get(user.id)?.at||0):0;
  setSnapshot(user?.id?eligibilityCache.get(user.id)?.snapshot||null:null);
  if(!user?.id)return;
  const read=async(force=false)=>{
   if(pending)return;
   pending=true;
   try{
    const result=await readCachedEligibility(user.id,force);
    lastCheckedAt=Date.now();
    if(active&&result)setSnapshot(result);
   }catch{
    if(active)setSnapshot(prev=>(prev&&!prev.error&&prev.actorId===user.id?prev:{actorId:user.id,classicEligible:false,error:true}));
   }finally{
    pending=false;
   }
  };
  void read(false);
  const wake=()=>{if(!document.hidden&&Date.now()-lastCheckedAt>=60000)void read(false);};
  const forceWake=()=>{if(!document.hidden)void read(true);};
  const timer=setInterval(wake,180000);
  window.addEventListener('online',forceWake);
  window.addEventListener('famo-live-capability-refresh',forceWake);
  document.addEventListener('visibilitychange',wake);
  return()=>{
   active=false;
   clearInterval(timer);
   window.removeEventListener('online',forceWake);
   window.removeEventListener('famo-live-capability-refresh',forceWake);
   document.removeEventListener('visibilitychange',wake);
  };
 },[user?.id]);
 return {...classicLiveCapabilities(user?.id,snapshot),retry:()=>{if(user?.id)eligibilityCache.delete(user.id);window.dispatchEvent(new Event('famo-live-capability-refresh'));}};
}

