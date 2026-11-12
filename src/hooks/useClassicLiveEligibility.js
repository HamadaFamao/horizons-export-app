import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {broadcast} from '@/lib/broadcast';
import {classicLiveCapabilities} from '@/lib/classicLiveCapabilities';
// UI selection only. Every action is independently authorized by the server.
export default function useClassicLiveEligibility(){
 const {user}=useAuth(),[snapshot,setSnapshot]=useState(null);
 useEffect(()=>{
  let active=true,pending=false;setSnapshot(null);
  if(!user?.id)return;
  const read=async()=>{if(pending)return;pending=true;try{const result=await broadcast('capabilities');if(active)setSnapshot({actorId:user.id,...result});}catch{if(active)setSnapshot({actorId:user.id,classicEligible:false,error:true});}finally{pending=false;}};
  void read();const wake=()=>{if(!document.hidden)void read();};
  const timer=setInterval(wake,30000);window.addEventListener('online',wake);window.addEventListener('famo-live-capability-refresh',wake);document.addEventListener('visibilitychange',wake);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('online',wake);window.removeEventListener('famo-live-capability-refresh',wake);document.removeEventListener('visibilitychange',wake);};
 },[user?.id]);
 return {...classicLiveCapabilities(user?.id,snapshot),retry:()=>window.dispatchEvent(new Event('famo-live-capability-refresh'))};
}

