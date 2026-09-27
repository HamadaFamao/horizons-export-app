import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {useAuth} from '@/contexts/AuthContext';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {supabase} from '@/lib/supabaseClient';
import {watchCollaborationSignals} from '@/lib/collaborationRealtime';
import BroadcastPage from './BroadcastPage';
import ChannelModerators from '@/components/broadcast/ChannelModerators';
export default function LiveChannelPage(){
 const {channelId}=useParams(),{user}=useAuth();
 return <Channel key={user.id+':'+channelId} channelId={channelId} user={user}/>;
}
function Channel({channelId,user}){
 const [showModerators,setShowModerators]=useState(false);
 const [lastSession,setLastSession]=useState(null);
 const [channel,setChannel]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const flight=useRef(false),again=useRef(false),generation=useRef(0);
 const refresh=useCallback(async()=>{if(flight.current){again.current=true;return;}flight.current=true;const ticket=generation.current;
  try{const r=await broadcast('channel_read',{channelId});if(ticket===generation.current){setChannel(r.channel);if(r.channel?.session)setLastSession(r.channel.session);setError('');}}
  catch(e){if(ticket===generation.current){setError(broadcastMessage(e));if(e.message==='broadcast_unavailable'||e.message==='broadcast_auth_required')setChannel(null);}}
  finally{flight.current=false;if(again.current&&ticket===generation.current){again.current=false;queueMicrotask(refresh);}}
 },[channelId]);
 useEffect(()=>{const ticket=++generation.current;setChannel(null);void refresh();const wake=()=>{if(!document.hidden)void refresh();};
  const stop=watchCollaborationSignals(supabase,channelId,wake,()=>{},{table:'broadcast_channel_signals',key:'channel_id',channelSuffix:'channel-page'});
  window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);
  return()=>{generation.current=ticket+1;again.current=false;stop();window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake);};
 },[channelId,user.id,refresh]);
 const save=async(follow=false)=>{if(busy)return;setBusy(true);try{const r=await broadcast(follow?'channel_follow':'channel_favorite',{channelId,enabled:follow?!channel.following:!channel.favorite});setChannel(r.channel);}catch(e){setError(broadcastMessage(e));}finally{setBusy(false);}};
 // Keep the viewed session mounted until its own authoritative read renders end.
 // Channel discovery dropping an ended session must not replace that terminal owner.
 const session=channel?.session||lastSession;
 return <><div className="broadcast-page live-channel-bar"><Link to="/live">Live Channels</Link>{channel&&<><strong>{channel.title}</strong><button disabled={busy} aria-pressed={channel.following} onClick={()=>save(true)}>{channel.following?'Following · Unfollow':'Follow Channel'}</button><button disabled={busy} aria-pressed={channel.favorite} onClick={()=>save()}>{channel.favorite?'Saved · Remove saved':'Save Channel'}</button></>}</div>
 {error&&channel&&<p className="broadcast-page" role="status">Channel updates are delayed. {error} <button onClick={refresh}>Retry updates</button></p>}
 {error&&!channel?<section className="broadcast-page" role="alert"><p>{error}</p><p>Private viewing permission is checked for each new Live. Saving a Channel does not grant access.</p><button onClick={refresh}>Retry</button></section>:!channel?<p className="broadcast-page" role="status">Loading Channel…</p>:session?<BroadcastPage key={session.id} sessionId={session.id} onEnded={refresh} channel={channel} relationshipBusy={busy} onRelationship={save}/>:<section className="broadcast-page"><img className="broadcast-avatar" src={channel.cover_url||channel.host.avatar_url||'/default-avatar.svg'} alt=""/><h1>{channel.title}</h1><p>Hosted by {channel.host.name}</p><strong>OFFLINE</strong><p>The Channel stays here. Its next available Live will appear automatically.</p>{channel.owner_id===user.id&&<><Link className="live-start-primary" to="/live?create=1">Start Live</Link><button onClick={()=>setShowModerators(v=>!v)}>Manage Channel Moderators</button>{showModerators&&<ChannelModerators channelId={channelId} onChanged={refresh}/>}</>}<button onClick={refresh}>Check availability</button></section>}</>;
}
