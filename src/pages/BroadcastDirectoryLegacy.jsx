import React,{useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {useAuth} from '@/contexts/AuthContext';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import './broadcast.css';
export default function BroadcastDirectory(){
 const {user}=useAuth(),navigate=useNavigate(),[mine,setMine]=useState([]),[publicLive,setPublic]=useState([]),[title,setTitle]=useState(''),[visibility,setVisibility]=useState('public'),[error,setError]=useState(''),[busy,setBusy]=useState(false),lock=useRef(false),requestId=useRef(crypto.randomUUID());
 useEffect(()=>{let active=true,timer;const load=async()=>{try{const [a,b]=await Promise.all([broadcast('mine'),broadcast('discover')]);if(active){setMine(a.broadcasts);setPublic(b.broadcasts);setError('');}}catch(e){if(active)setError(broadcastMessage(e));}finally{if(active)timer=setTimeout(load,10000);}};void load();return()=>{active=false;clearTimeout(timer);};},[user.id]);
 const create=async e=>{e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);try{const s=await broadcast('create',{title,visibility,requestId:requestId.current});navigate('/live/'+s.broadcast.id);}catch(e){setError(broadcastMessage(e));}finally{lock.current=false;setBusy(false);}};
 return <main className="broadcast-page"><Link to="/creator?studio=live">← Creator Studio</Link><h1>Famo Live</h1><p>Broadcast Core · Camera and microphone start off. No recording or replay.</p>{error&&<p role="alert">{error}</p>}
 <section><h2>Your broadcasts</h2>{mine.map(b=><Link className="broadcast-list-item" key={b.id} to={'/live/'+b.id}>{b.state==='ended'?'View summary':'Return to active Live'} — {b.title}<small>{b.state}</small></Link>)}{!mine.length&&<p>Your broadcasts will appear here.</p>}</section>
 <form onSubmit={create}><h2>Prepare a broadcast</h2><label>Title<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Visibility<select value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="public">Public — signed-in Famo viewers</option><option value="private">Private — people you authorize</option><option value="unlisted">Unlisted — signed-in people with the link</option></select></label><button disabled={busy||!title.trim()}>Prepare Live</button></form>
 <section><h2>Live now</h2><p>Authenticated test directory. Private and Unlisted broadcasts are excluded.</p>{publicLive.map(b=><Link className="broadcast-list-item" key={b.id} to={'/live/'+b.id}>{b.title}<small>{b.name} · {b.viewer_count} viewers</small></Link>)}{!publicLive.length&&<p>No public broadcasts are Live right now.</p>}</section></main>;
}
