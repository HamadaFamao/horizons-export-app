import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {broadcast} from '@/lib/broadcast';
import {classicLiveCapabilities} from '@/lib/classicLiveCapabilities';
// UI selection only. Every action is independently authorized by the server.
export default function useClassicLiveEligibility(){
 const {user}=useAuth(),[snapshot,setSnapshot]=useState(null);
 useEffect(()=>{
  let active=true,pending=false,lastCheckedAt=0;setSnapshot(null);
  if(!user?.id)return;
  const read=async()=>{if(pending)return;pending=true;try{const result=await broadcast('capabilities');lastCheckedAt=Date.now();if(active)setSnapshot({actorId:user.id,...result});}catch{if(active)setSnapshot(prev=>(prev&&!prev.error&&prev.actorId===user.id?prev:{actorId:user.id,classicEligible:false,error:true}));}finally{pending=false;}};
  void read();const wake=()=>{if(!document.hidden&&Date.now()-lastCheckedAt>=60000)void read();};
  const forceWake=()=>{if(!document.hidden)void read();};
  const timer=setInterval(wake,180000);window.addEventListener('online',forceWake);window.addEventListener('famo-live-capability-refresh',forceWake);document.addEventListener('visibilitychange',wake);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('online',forceWake);window.removeEventListener('famo-live-capability-refresh',forceWake);document.removeEventListener('visibilitychange',wake);};
 },[user?.id]);
 return {...classicLiveCapabilities(user?.id,snapshot),retry:()=>window.dispatchEvent(new Event('famo-live-capability-refresh'))};
}

