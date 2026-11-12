import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
// Read the existing paid Community Global Message stream. This hook never
// manufactures an announcement or substitutes for its protected charging RPC.
export default function useCommunityAnnouncement(enabled){
 const [message,setMessage]=useState(null);
 useEffect(()=>{
  if(!enabled){setMessage(null);return;}
  let active=true,timer;const seen=new Set();
  const receive=m=>{if(!active||!m||seen.has(m.id)||Date.now()-Date.parse(m.created_at)>60000)return;seen.add(m.id);while(seen.size>200)seen.delete(seen.values().next().value);setMessage(m);clearTimeout(timer);timer=setTimeout(()=>setMessage(null),8000);};
  void supabase.from('global_messages').select('id,message,created_at,user_id').gte('created_at',new Date(Date.now()-60000).toISOString()).order('created_at',{ascending:false}).limit(1).then(({data})=>receive(data?.[0]));
  const channel=supabase.channel('live-community-announcements:'+crypto.randomUUID()).on('postgres_changes',{event:'INSERT',schema:'public',table:'global_messages'},event=>receive(event.new)).subscribe();
  return()=>{active=false;clearTimeout(timer);void supabase.removeChannel(channel);};
 },[enabled]);
 return message;
}
