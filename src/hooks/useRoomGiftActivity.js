import {useEffect,useRef} from 'react';
import {approvedGlobalGiftActivity} from '@/lib/approvedGlobalGiftActivity';
export default function useRoomGiftActivity(enabled,onReceive,onReset){
 const current=useRef(onReceive),reset=useRef(onReset);current.current=onReceive;reset.current=onReset;
 useEffect(()=>{
  if(!enabled||approvedGlobalGiftActivity.status!=='ready')return;
  let active=true;
  const unsubscribe=approvedGlobalGiftActivity.subscribe(payload=>{
   if(active&&!document.hidden)current.current?.(payload);
  },{onReset:()=>{if(active)reset.current?.();}});
  return()=>{active=false;unsubscribe();};
 },[enabled]);
}
