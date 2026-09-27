import {supabase} from '@/lib/supabaseClient';
export async function connectionCommand(action, body = {}) {
  const {data,error}=await supabase.rpc('connections_v1',{p_action:action,p_body:body});
  if(error||data?.success===false)throw new Error(error?.message||data.error);
  if(!data?.success)throw new Error('connections_invalid_response');
  if(['follow','legacy'].includes(action))window.dispatchEvent(new Event('famo:connections'));
  return data;
}
export const setConnectionFollow=(target,following)=>connectionCommand('follow',{target,following});
export function connectionError(error){
  const message=error?.message||'';
  if(message.includes('profile_quality_required'))return 'Complete your profile photo and display name first.';
  if(message.includes('auth_required'))return 'Sign in to manage your connections.';
  if(message.includes('request_unavailable'))return 'This request is no longer available. Refresh your connections.';
  if(message.includes('unavailable'))return 'This connection is unavailable.';
  return 'Could not update your connections. Check your connection and try again.';
}
export function watchConnections(ids,onChange){
  let active=true,timer,channel,retry,failures=0;
  const refresh=()=>{if(active&&!document.hidden){clearTimeout(timer);timer=setTimeout(onChange,100);}};
  const connect=()=>{
    if(!active||!ids.length)return;
    const current=supabase.channel(`connections:${ids.join(':')}:${crypto.randomUUID()}`);channel=current;
    current.on('postgres_changes',{event:'*',schema:'public',table:'connection_signals',filter:`user_id=in.(${[...new Set(ids)].join(',')})`},refresh).subscribe(status=>{
      if(!active||channel!==current)return;
      if(status==='SUBSCRIBED'){failures=0;clearTimeout(retry);retry=null;refresh();}
      else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)&&!retry)retry=setTimeout(async()=>{channel=null;try{await supabase.removeChannel(current);}catch{/* reconnect after teardown failure */}finally{retry=null;connect();}},Math.min(1000*2**failures++,15000));
    });
  };
  connect();const fallback=setInterval(refresh,15000);
  document.addEventListener('visibilitychange',refresh);window.addEventListener('online',refresh);window.addEventListener('famo:connections',refresh);
  return()=>{active=false;clearTimeout(timer);clearTimeout(retry);clearInterval(fallback);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh);window.removeEventListener('famo:connections',refresh);if(channel)void supabase.removeChannel(channel);};
}
