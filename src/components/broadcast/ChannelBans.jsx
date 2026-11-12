import React,{useCallback,useEffect,useState} from 'react';
import {broadcast,broadcastMessage} from '@/lib/broadcast';

export default function ChannelBans({channelId,broadcastId,target,onDone}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[scope,setScope]=useState('session'),[reason,setReason]=useState('');
 const load=useCallback(async()=>{try{setData(await broadcast('channel_bans',{channelId,broadcastId}));setError('');}catch(e){setError(broadcastMessage(e));}},[channelId,broadcastId]);
 useEffect(()=>{void load();},[load]);
 const submit=async(action,body)=>{if(busy)return;setBusy(true);try{await broadcast(action,{channelId,broadcastId,...body});await load();onDone?.();}catch(e){setError(broadcastMessage(e));}finally{setBusy(false);}};
 return <section aria-label="Channel bans"><h2>{target?'Ban '+target.name:'Banned users'}</h2>
 {target?<form onSubmit={e=>{e.preventDefault();if(window.confirm('Apply this ban? Saved and followed relationships will be kept.'))void submit('channel_ban',{userId:target.user_id||target.id,scope:/^\d+$/.test(scope)?'timed':scope,durationSeconds:/^\d+$/.test(scope)?Number(scope):undefined,reason});}}>
 <label>Duration<select value={scope} onChange={e=>setScope(e.target.value)} disabled={busy}><option value="session">This Live only</option>{(data?.presets||[]).map(seconds=><option key={seconds} value={seconds}>{seconds<86400?seconds/3600+' hour':seconds/86400+' days'}</option>)}<option value="permanent">Until unbanned</option></select></label>
 <label>Reason (optional)<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/></label><button disabled={busy||!data}>Confirm ban</button></form>:
 data?.bans.map(ban=><article key={ban.id}><strong>{ban.name}</strong><p>{ban.status} · by {ban.banned_by} · {new Date(ban.created_at).toLocaleString()}</p><p>{ban.reason||'No reason given'} · {ban.expires_at?'Until '+new Date(ban.expires_at).toLocaleString():ban.session_id?'This Live only':'Until unbanned'}</p>{ban.status==='active'&&<button disabled={busy} onClick={()=>submit('channel_unban',{banId:ban.id})}>Unban</button>}</article>)}
 {!target&&data&&!data.bans.length&&<p>No banned users.</p>}{error&&<p role="alert">{error} <button disabled={busy} onClick={load}>Retry</button></p>}
 </section>;
}
