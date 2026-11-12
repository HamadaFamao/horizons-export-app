import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {ArrowLeft,ArrowUpRight,Radio,Video,Users} from 'lucide-react';
import {useAuth} from '@/contexts/AuthContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import CollaborationUserSearch from '@/components/collaboration/CollaborationUserSearch';
import {liveArtwork} from '@/lib/broadcastEntry';
import './broadcast.css';
import ChannelCollections from '@/components/broadcast/ChannelCollections';
import LivePreparation from '@/components/broadcast/LivePreparation';
import LiveAppearance from '@/components/broadcast/LiveAppearance';
import LivePreviewCard from '@/components/broadcast/LivePreviewCard';

export default function BroadcastDirectory(){
 const {loading,classicEligible,retirementBroadcastId,error,retry}=useClassicLiveEligibility();
 if(loading)return <main className="broadcast-page" role="status">Checking Live access…</main>;
 if(error)return <main className="broadcast-page"><p>Live access could not be checked. Check your connection and retry.</p><button onClick={retry}>Retry</button><Link to="/">Back to Home</Link></main>;
 if(!classicEligible)return <main className="broadcast-page"><p>Live isn’t available for this account.</p>{retirementBroadcastId&&<Link to={'/live/'+retirementBroadcastId}>Finish your current Live</Link>}<Link to="/">Back to Home</Link></main>;
 return <ClassicBroadcastDirectory/>;
}
function ClassicBroadcastDirectory(){
 const {user}=useAuth(),navigate=useNavigate(),[params,setParams]=useSearchParams();
 const creating=params.get('create')==='1';
 const [mine,setMine]=useState([]),[publicLive,setPublic]=useState([]),[title,setTitle]=useState(''),[visibility,setVisibility]=useState('public');
 const [channelId,setChannelId]=useState(null),[cover,setCover]=useState(null),[background,setBackground]=useState('none');
 const [category,setCategory]=useState(''),[facing,setFacing]=useState('user'),[moderators,setModerators]=useState([]),[setupReady,setSetupReady]=useState(false),[setupAttempt,setSetupAttempt]=useState(0);
 const [error,setError]=useState(''),[createError,setCreateError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const lock=useRef(false),requestId=useRef(crypto.randomUUID()),generation=useRef(0),fetching=useRef(false),loadPending=useRef(false),loadMounted=useRef(false);
 const invalidate=useCallback(()=>{generation.current++;},[]);
 const load=useCallback(async()=>{
  if(fetching.current){loadPending.current=true;return;}fetching.current=true;const ticket=generation.current;
  try{const [a,b]=await Promise.all([broadcast('mine'),broadcast('discover')]);if(ticket===generation.current){setMine(a.broadcasts||[]);setPublic(b.broadcasts||[]);setError('');}}
  catch(e){if(ticket===generation.current){setPublic([]);setError(broadcastMessage(e));}}
  finally{fetching.current=false;if(ticket===generation.current)setLoading(false);if(loadPending.current&&loadMounted.current){loadPending.current=false;void load();}}
 },[]);
 useEffect(()=>{
  loadMounted.current=true;invalidate();setLoading(true);setMine([]);setPublic([]);void load();
  const wake=()=>{if(!creating&&!document.hidden)void load();},timer=creating?null:setInterval(wake,10000);
  window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);
  return()=>{loadMounted.current=false;loadPending.current=false;invalidate();clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake);};
 },[load,user.id,invalidate,creating]);
 useEffect(()=>{let active=true;setSetupReady(false);broadcast('setup_read').then(r=>{if(!active)return;if(r.setup){setChannelId(r.setup.id);setCover(r.setup.cover_url);setBackground(r.setup.background||'none');setTitle(r.setup.title);setVisibility(r.setup.visibility);setCategory(r.setup.category);setFacing(r.setup.camera_facing);setModerators(r.setup.moderators||[]);}setSetupReady(true);}).catch(e=>{if(active)setCreateError(broadcastMessage(e));});return()=>{active=false;};},[creating,user.id,setupAttempt]);
 const current=mine.find(b=>b.state!=='ended');
 const create=async devices=>{
  if(lock.current)return;lock.current=true;setBusy(true);setCreateError('');
  try{
   // Same idempotent Creator Profile enrollment as Creator Studio.
   try{await collaboration('creator');}catch(e){setCreateError(collaborationMessage(e));return;}
   const saved=await broadcast('setup_save',{title:title.trim(),category,visibility,cameraFacing:devices.facing||facing,moderatorIds:moderators.map(p=>p.id)});
   await broadcast('presentation_save',{channelId:saved.setup.id,coverUrl:cover,background});
   const s=await broadcast('create',{title:title.trim(),visibility,requestId:requestId.current});
   navigate(s.broadcast.channel_id?'/live/channel/'+s.broadcast.channel_id:'/live/'+s.broadcast.id,{state:{studioStart:{broadcastId:s.broadcast.id,...devices}}});
  }catch(e){setCreateError(broadcastMessage(e));}finally{lock.current=false;setBusy(false);}
 };
 return <main className="broadcast-page live-directory">
  <header className="live-directory-top"><Link to="/" aria-label="Back to Home"><ArrowLeft size={20}/></Link><span>FAMO / LIVE</span><Link className="live-create-link" to={current?'/live/'+current.id:'/live?create=1'}><Video size={18}/>{current?'Your Live':'Go Live'}</Link></header>
  {creating?<>
   <div className="live-directory-intro"><span className="live-eyebrow">YOUR MOMENT</span><h1>Make it a Live.</h1><p>A conversation, an idea, a moment together. What’s yours?</p></div>
   {current?<section className="live-resume"><h2>Your Live is waiting</h2><p>{current.title}</p><Link to={'/live/'+current.id}>Return to your Live <ArrowUpRight size={18}/></Link></section>:<LivePreparation userId={user.id} title={title} visibility={visibility} facing={facing} ready={setupReady&&!loading} busy={busy} error={createError} avatar={user.avatar_url} onStart={create} onClose={()=>setParams({})}><div className="live-prepare-form" aria-busy={busy}>
    {!setupReady&&<p role="status">Loading your saved Live setup… {createError&&<button type="button" onClick={()=>setSetupAttempt(n=>n+1)}>Retry setup</button>}</p>}<label>Give your Live a title<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)} placeholder="What would you like to share?" disabled={busy||!setupReady}/></label>
    <label>Category<input maxLength={60} value={category} onChange={e=>setCategory(e.target.value)} disabled={busy} placeholder="Conversation, music, learning…"/></label>
    <p>Use Flip in the preview to choose your camera. That choice is saved when you start.</p>
    <label>Who can watch?<select value={visibility} onChange={e=>setVisibility(e.target.value)} disabled={busy}><option value="public">Public · visible in Live</option><option value="unlisted">Unlisted · people with the link</option><option value="private">Private · people you allow</option></select></label>
    <details><summary>Saved Moderators ({moderators.length})</summary><p>They receive moderation access after joining each new Live. Private access is still required. You can remove them during any session.</p>{moderators.map(p=><div key={p.id}>{p.name} <button type="button" disabled={busy} onClick={()=>setModerators(list=>list.filter(x=>x.id!==p.id))}>Remove default</button></div>)}<CollaborationUserSearch selectOnly disabled={busy||moderators.length>=20} onSelect={p=>{if(p.id!==user.id)setModerators(list=>list.some(x=>x.id===p.id)?list:[...list,p]);}}/></details>
    <details><summary>Cover & camera background</summary><LiveAppearance userId={user.id} cover={cover||user.avatar_url} background={background} busy={busy} onChange={value=>{if(Object.hasOwn(value,'coverUrl'))setCover(value.coverUrl);if(value.background)setBackground(value.background);}}/></details>
    <p className="live-hint">Changes apply when you choose Start Live. No recording or replay.</p>
    {createError&&<p role="alert">{createError}</p>}
   </div></LivePreparation>}
  </>:<>
   <div className="live-directory-intro"><span className="live-eyebrow"><Radio size={16}/> RIGHT HERE, RIGHT NOW</span><h1>Be part of the moment.</h1><p>Meet the people going Live. Watch first, join the conversation when you’re ready.</p></div>
   {channelId&&!current&&<Link className="live-resume" to={'/live/channel/'+channelId}>Your Channel · OFFLINE</Link>}
   {current&&<Link className="live-resume" to={'/live/'+current.id}><Video size={22}/><span><strong>Return to your Live</strong><small>{current.title}</small></span><ArrowUpRight size={20}/></Link>}
   <ChannelCollections/><div className="live-discovery-heading"><h2>Live now</h2><button onClick={load} disabled={loading}>Refresh</button></div>
   {loading?<p role="status">Finding live moments…</p>:publicLive.length?<div className="live-discovery-grid">{publicLive.map(b=><LivePreviewCard key={b.id} item={b}/>)}</div>:!error&&<section className="live-directory-empty"><Radio size={38}/><h2>No one is live right now.</h2><p>The next good conversation could be yours. Come back soon, or share a moment.</p><Link to="/live?create=1">Go Live <ArrowUpRight size={18}/></Link></section>}
   {mine.some(b=>b.state==='ended')&&<details className="live-history"><summary>Your recent Lives</summary>{mine.filter(b=>b.state==='ended').slice(0,5).map(b=><Link className="broadcast-list-item" key={b.id} to={'/live/'+b.id}>{b.title}<small>View summary</small></Link>)}</details>}
  </>}
  {error&&<p role="alert">Live updates are unavailable. {error} <button onClick={load}>Try again</button></p>}
  <footer className="live-directory-footer"><Link to="/creator?studio=live">Creator Studio <ArrowUpRight size={16}/></Link></footer>
 </main>;
}
