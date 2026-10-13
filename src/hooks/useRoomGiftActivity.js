import {useEffect,useRef} from 'react';
import {approvedGlobalGiftActivity} from '@/lib/approvedGlobalGiftActivity';

// Read-only boundary. Clients cannot publish or approve a global Gift event.
export default function useRoomGiftActivity(enabled,onReceive){
 const current=useRef(onReceive);current.current=onReceive;
 useEffect(()=>{
  if(!enabled||approvedGlobalGiftActivity.status!=='ready')return;
  let active=true;
  const unsubscribe=approvedGlobalGiftActivity.subscribe(payload=>{
   if(active&&!document.hidden)current.current?.(payload);
  });
  return()=>{active=false;unsubscribe();};
 },[enabled]);
}
