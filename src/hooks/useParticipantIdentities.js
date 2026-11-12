import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/lib/supabaseClient';
import {socialApiEnabled} from '@/lib/socialIdentity';
import useSharedIdentities from './useSharedIdentities';

// The existing Voice Room presentation source, with no wallet balances or
// private contact fields. When protected identity is enabled it is authoritative;
// a failed protected read must never fall back to the legacy view.
const fields='id,profile_id,name,avatar_url,plan,verified,occupation,vip_number,is_vip,vip_until,room_badge,public_badge,level,xp';
export default function useParticipantIdentities(profiles){
 const {user}=useAuth(),protectedIdentity=useSharedIdentities(profiles),[snapshot,setSnapshot]=useState(null);
 const key=JSON.stringify([...new Set(profiles.filter(p=>p?.id&&(!p.profile_id||p.xp==null)).map(p=>p.id))].sort());
 useEffect(()=>{
  if(socialApiEnabled||!user?.id)return;
  const ids=JSON.parse(key);if(!ids.length)return;
  let active=true;
  const load=async()=>{const rows=[];for(let offset=0;offset<ids.length;offset+=100){const {data,error}=await supabase.from('v_user_profile_public').select(fields).in('id',ids.slice(offset,offset+100));if(error)throw error;rows.push(...data);}if(active)setSnapshot({key,viewer:user.id,rows:new Map(rows.map(p=>[p.id,p]))});};
  void load().catch(()=>{if(active)setSnapshot(null);});return()=>{active=false;};
 },[key,user?.id]);
 return profile=>socialApiEnabled?protectedIdentity(profile):snapshot?.key===key&&snapshot.viewer===user?.id?{...profile,...snapshot.rows.get(profile?.id)}:profile;
}
