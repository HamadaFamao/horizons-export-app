import React,{useEffect,useState} from 'react';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
export default function ChannelModerators({channelId,onChanged}){
 const [items,setItems]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;broadcast('channel_moderators',{channelId}).then(r=>{if(active){setItems(r.moderators);setError('');}}).catch(e=>{if(active)setError(broadcastMessage(e));});return()=>{active=false;};},[channelId,revision]);
 const remove=async id=>{if(busy)return;setBusy(true);try{await broadcast('channel_moderator',{channelId,userId:id,enabled:false});setRevision(n=>n+1);onChanged?.();}catch(e){setError(broadcastMessage(e));}finally{setBusy(false);}};
 return <section aria-label="Channel Moderators"><h2>Channel Moderators</h2><p>These assignments continue across Lives. Private access is checked separately.</p>{items.map(p=><article className="live-request" key={p.id}><img className="broadcast-avatar" src={p.avatar_url||'/default-avatar.svg'} alt=""/><strong>{p.name}</strong><small>{p.present?'In this Live':'Not currently present'}</small><button disabled={busy} onClick={()=>remove(p.id)}>Remove Moderator</button></article>)}{!items.length&&!error&&<p>No Channel Moderators.</p>}{error&&<p role="alert">{error}<button onClick={()=>setRevision(n=>n+1)}>Retry</button></p>}</section>;
}
