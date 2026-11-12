import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
export default function ChannelCollections(){
 const [items,setItems]=useState([]),[kind,setKind]=useState('following'),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;broadcast('channel_collections').then(r=>{if(active){setItems(r.channels||[]);setError('');}}).catch(e=>{if(active)setError(broadcastMessage(e));});return()=>{active=false;};},[attempt]);
 const filtered=items.filter(c=>kind==='following'?c.following:c.favorite);
 return <section aria-label="Your Channels"><h2>Your Channels</h2><div className="broadcast-controls"><button aria-pressed={kind==='following'} onClick={()=>setKind('following')}>Following</button><button aria-pressed={kind==='saved'} onClick={()=>setKind('saved')}>Saved</button><button onClick={()=>setAttempt(n=>n+1)}>Refresh</button></div>
 {filtered.map(c=><Link className="broadcast-list-item" key={c.id} to={'/live/channel/'+c.id}><img className="broadcast-avatar" src={c.host.avatar_url||'/default-avatar.svg'} alt=""/><strong>{c.title}</strong><small>{c.session?'LIVE':'OFFLINE'}</small></Link>)}
 {!error&&!filtered.length&&<p>Your available {kind} Channels will appear here. Private access is checked separately for each Live.</p>}{error&&<p role="alert">{error}</p>}</section>;
}
