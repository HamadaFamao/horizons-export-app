import {useCallback,useEffect,useRef} from 'react';
import {supabase} from '@/lib/supabaseClient';

// The existing Voice Room activity channel; visual delivery never sends a Gift.
export default function useRoomGiftActivity(enabled,onReceive){
 const current=useRef(onReceive),channel=useRef(null),seen=useRef(new Set());current.current=onReceive;
 useEffect(()=>{
  if(!enabled)return;
  const ch=supabase.channel('global_large_gifts').on('broadcast',{event:'large_gift_banner'},({payload:p})=>{
   if(!p||document.hidden||Date.now()-Number(p.ts)>15000)return;
   const key=p.event_id||[p.ts,p.sender_name,p.gift_name,p.receiver_name].join(':');
   if(seen.current.has(key))return;seen.current.add(key);while(seen.current.size>200)seen.current.delete(seen.current.values().next().value);
   current.current?.(p);
  }).subscribe();channel.current=ch;
  return()=>{channel.current=null;void supabase.removeChannel(ch);};
 },[enabled]);
 return useCallback(async payload=>{
  const key='famo:gift-activity:recent';
  if(seen.current.has(payload.event_id))return;
  let stored=[];try{const value=JSON.parse(sessionStorage.getItem(key)||'[]');if(Array.isArray(value))stored=value.slice(-200);if(stored.includes(payload.event_id))return;}catch{/* memory still prevents rerenders */}
  seen.current.add(payload.event_id);
  while(seen.current.size>200)seen.current.delete(seen.current.values().next().value);
  const result=await channel.current?.send({type:'broadcast',event:'large_gift_banner',payload});
  if(result==='ok'){try{sessionStorage.setItem(key,JSON.stringify([...stored,payload.event_id].slice(-200)));}catch{/* visual only */}}else seen.current.delete(payload.event_id);
 },[]);
}
