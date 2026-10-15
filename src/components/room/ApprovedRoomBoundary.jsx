import React,{useEffect,useState,useRef,useContext,createContext} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {useParams} from 'react-router-dom';
import {supabase} from '@/lib/supabaseClient';
import {hasApprovedRoomEvents} from '@/lib/approvedRoomEvents';
const Retirement=createContext(null);
export const useRoomRetirement=()=>useContext(Retirement);
export default function ApprovedRoomBoundary({children}){
 const {session}=useAuth(),{roomId}=useParams();
 let identity=session?.user?.id||'signed-out';
 try{identity+=':'+JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).session_id;}catch{}
 return <SessionRoom key={identity+':'+roomId} roomId={roomId} session={session}>{children}</SessionRoom>;
}
function SessionRoom({children,roomId,session}){
 const [denied,setDenied]=useState(false),cleanups=useRef(new Set()),accepted=useRef(false);
 const register=fn=>{cleanups.current.add(fn);return()=>cleanups.current.delete(fn);};
 const retire=()=>{for(const fn of cleanups.current)fn();setDenied(true);};
 useEffect(()=>{
  if(!hasApprovedRoomEvents(supabase))return;
  let closed=false,busy=false,generation=0;
  const check=async()=>{
   if(closed||busy)return;busy=true;const g=generation;
   try{
    const {data,error}=await supabase.rpc('approved_room_access',{p_room_id:roomId});
    if(closed||g!==generation)return;
    if(data===true&&!error)accepted.current=true;
    else if(accepted.current||error){retire();closed=true;}
   }catch{if(accepted.current&&!closed){retire();closed=true;}}finally{busy=false;}
  };
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,s)=>{
   generation++;if(!s){retire();closed=true;}else queueMicrotask(check);
  });
  const timer=setInterval(check,1000);window.addEventListener('famo-cosmetics-changed',check);void check();
  return()=>{closed=true;generation++;clearInterval(timer);window.removeEventListener('famo-cosmetics-changed',check);subscription.unsubscribe();for(const fn of cleanups.current)fn();};
 },[roomId]);
 if(hasApprovedRoomEvents(supabase)&&(!session||denied))return <main role="alert" data-room-access="denied" className="p-8 text-center">Room access ended. Your admission or session is no longer valid. <a href="/rooms">Back to rooms</a></main>;
 return <Retirement.Provider value={{register,onAdmission:()=>{accepted.current=true;}}}>{children}</Retirement.Provider>;
}
