import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/lib/supabaseClient';
import {fetchPremiumIdentities} from '@/lib/premiumIdIdentity';
import {premiumIdEnabled} from '@/lib/premiumIdFeature';
export default function usePremiumId(userId){
 const {user}=useAuth();const [snapshot,setSnapshot]=useState(null);
 useEffect(()=>{let cancelled=false,timer;setSnapshot(null);
  if(!premiumIdEnabled||!user?.id||!userId)return;
  const refresh=async()=>{try{const rows=await fetchPremiumIdentities(supabase,[userId]);if(cancelled)return;
   const row=rows[0];clearTimeout(timer);setSnapshot(row?{...row,viewer:user.id}:null);
   if(row&&row.premium_expires_at!=='infinity'){const delay=Date.parse(row.premium_expires_at)-Date.parse(row.server_now);timer=setTimeout(()=>{if(delay>2147483647)refresh();else setSnapshot(null);},Math.min(Math.max(delay,0),2147483647));}
  }catch{if(!cancelled)setSnapshot(null);}};
  refresh();const focus=()=>refresh();window.addEventListener('focus',focus);
  return()=>{cancelled=true;clearTimeout(timer);window.removeEventListener('focus',focus);};
 },[userId,user?.id]);
 return snapshot && userId && user?.id && snapshot.id===userId && snapshot.viewer===user.id ? snapshot : null;
}
