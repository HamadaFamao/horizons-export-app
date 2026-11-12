import {useEffect,useMemo,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {loadStaffBenefits} from '@/lib/staffBenefits';

// Release gate stays OFF until the backend contract and all consumers are reviewed.
const enabled=import.meta.env.VITE_STAFF_POLICY_V1 === 'true';
export default function useStaffBenefits(userId) {
  const [snapshot,setSnapshot]=useState(null);
  // A -> signed out -> A must obtain a fresh grant, not reuse A's old snapshot.
  const scope=useMemo(()=>({userId}),[userId]);
  useEffect(()=>{
    if(!enabled||!userId)return;
    let active=true,revision=0;
    async function refresh(){const own=++revision;let tools={};try{tools=await loadStaffBenefits(supabase,userId);}catch{/* Deny Staff-only extension on failure. */}
      if(active&&own===revision)setSnapshot({scope,tools});}
    void refresh();
    const timer=setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[userId,scope]);
  return enabled&&snapshot?.scope===scope?snapshot.tools:{};
}
