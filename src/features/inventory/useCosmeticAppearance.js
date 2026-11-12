import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';import {supabase} from '@/lib/supabaseClient';
import {createAppearanceReader,createAppearanceRequest} from './appearance';
export default function useCosmeticAppearance({surface,contextId,targets=[],enabled=true}){
 const {user,session}=useAuth();const [snapshot,setSnapshot]=useState(null);
 const ids=[...new Set(targets.filter(x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x)))].sort().slice(0,50);
 const key=JSON.stringify([user?.id,session?.access_token,surface,contextId,ids,enabled]);
 useEffect(()=>{
  if(!enabled||!user?.id||!contextId||!ids.length)return;
  const reader=createAppearanceReader({read:createAppearanceRequest(supabase,{viewerId:user.id,surface,contextId,targets:ids}),onChange:map=>setSnapshot({key,map})});
  const refresh=()=>{if(document.visibilityState==='visible')reader.update();};
  reader.update();window.addEventListener('focus',refresh);window.addEventListener('famo-cosmetics-changed',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{reader.dispose();window.removeEventListener('focus',refresh);window.removeEventListener('famo-cosmetics-changed',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[key]);
 return enabled&&snapshot?.key===key?snapshot.map:{};
}
