import React,{useCallback,useEffect,useRef,useState} from 'react';
import {livePk,pkMessage} from '@/lib/livePk';
import './team-pk-assembly.css';

// Pre-media boundary only. This component never owns Team media or scoring.
export default function TeamPkAssembly({broadcastId,user,isHost,enabled,sourceProgress}){
 const [snapshot,setSnapshot]=useState(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[slot,setSlot]=useState(null),[candidates,setCandidates]=useState([]);
 const mounted=useRef(false),pending=useRef(new Map()),mutation=useRef(false),generation=useRef(0),lastTime=useRef(0);
 const [pool,setPool]=useState('rivals'),[query,setQuery]=useState(''),[now,setNow]=useState(Date.now());
 const [readError,setReadError]=useState('');
 const offset=useRef(0);
 const apply=useCallback(value=>{const time=Date.parse(value.server_time);if(mounted.current&&time>=lastTime.current){lastTime.current=time;offset.current=time-Date.now();setSnapshot(value);}},[]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()+offset.current),200);return()=>clearInterval(timer);},[]);
 const refresh=useCallback(async()=>{try{apply(await livePk('team_read',{broadcastId}));if(mounted.current)setReadError('');}catch(e){if(mounted.current)setReadError(pkMessage(e));}},[apply,broadcastId]);
 useEffect(()=>{mounted.current=true;lastTime.current=0;const epoch=++generation.current;setSnapshot(null);let timer,reading=false;
  const read=async()=>{if(reading||epoch!==generation.current)return;reading=true;try{if(!document.hidden)await refresh();}finally{reading=false;if(epoch===generation.current)timer=setTimeout(read,3000);}};
  if(enabled&&isHost)void read();return()=>{mounted.current=false;generation.current++;clearTimeout(timer);};
 },[enabled,isHost,refresh]);
 const send=async(action,payload={})=>{if(mutation.current)return;mutation.current=true;setBusy(true);setError('');const epoch=generation.current,key=JSON.stringify([action,payload]);let requestId=pending.current.get(key);if(!requestId){requestId=crypto.randomUUID();pending.current.set(key,requestId);}
  try{const value=await livePk(action,{broadcastId,requestId,...payload});pending.current.delete(key);if(epoch===generation.current){apply(value);setSlot(null);setCandidates([]);}}
  catch(e){if(epoch===generation.current){setError(pkMessage(e));await refresh();}}finally{mutation.current=false;if(epoch===generation.current)setBusy(false);}
 };
 if(!enabled||!isHost||!snapshot?.enabled)return null;
 const assemblies=snapshot.assemblies||[],own=assemblies.find(s=>s.invited_by===user.id)||assemblies.find(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='accepted'));
 const incoming=assemblies.filter(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='pending'));
 const choose=async(session,name)=>{setSlot(name);setCandidates([]);setError('');try{const value=await livePk('team_discover',{broadcastId,pkId:session.id});if(mounted.current)setCandidates(value.candidates||[]);}catch(e){setError(pkMessage(e));}};
 const payload=s=>({pkId:s.id,revision:s.revision});
 const ready=async s=>{try{const current=await sourceProgress?.(),q=s.slots.find(x=>x.host_id===user.id);if(!current?.hostSid||document.hidden)throw Error('pk_host_unavailable');await send('team_ready',{...payload(s),slot:q.slot,configRevision:s.team_config_revision,contextGeneration:q.context_generation,hostSid:current.hostSid});}catch(e){setError(pkMessage(e));}};
 const invitationCards=incoming.map(s=>{const q=s.slots.find(x=>x.host_id===user.id&&x.status==='pending');return <section className={'team-pk-invitation'+(open?' team-pk-invitation-inline':'')} key={s.id} aria-label="Team PK invitation"><strong>Team PK invitation · {q.slot}</strong><span>{s.slots.find(x=>x.slot==='A1')?.name} · four independent Hosts</span><button disabled={busy} onClick={()=>send('team_accept',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Accept</button><button disabled={busy} onClick={()=>send('team_decline',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Decline</button></section>;});
 return <>
  <button className="team-pk-entry" onClick={()=>setOpen(true)}>Team PK 2v2{own?' · '+({assembled:'Ready',team_countdown:'Countdown',media_pending:'Media pending'}[own.state]||'Assembly'):incoming.length?' · Invitation':''}</button>
  {!open&&invitationCards}
  {open&&<section className="team-pk-panel" role="dialog" aria-modal="true" aria-label="Team PK assembly"><button className="team-pk-close" aria-label="Close Team assembly" onClick={()=>setOpen(false)}>×</button><h2>Team PK · 2 vs 2</h2><p>Team A · A1 / A2 · Team B · B1 / B2</p>
   {invitationCards}
   {!own&&!incoming.length&&<button disabled={busy} onClick={()=>send('team_create')}>Create Team assembly</button>}
   {own&&<><strong role="status">{{assembled:'Assembled · awaiting Ready',team_countdown:'Starting in '+Math.max(1,Math.ceil((Date.parse(own.team_countdown_until)-now)/1000)),media_pending:'Media pending · QA pre-media boundary'}[own.state]||'Invite your four-Host lineup'}</strong><div className="team-pk-slots">{own.slots.map(q=><article key={q.slot}><b>{q.slot}</b>{q.host_id&&<img src={q.avatar_url||'/default-avatar.svg'} alt=""/>}<span><strong>{q.name||'Open slot'}</strong><small>{q.status==='accepted'&&own.state!=='assembling'?(q.ready_contract?'Ready':q.waiting_reason?'Waiting · return to Live':'Waiting'):q.status}{q.host_id?' · Level '+q.level+' · '+q.viewer_count+' watching':''}</small></span>{own.invited_by===user.id&&own.state==='assembling'&&q.slot!=='A1'&&['empty','declined','expired'].includes(q.status)&&<button disabled={busy} onClick={()=>choose(own,q.slot)}>Invite</button>}</article>)}</div>
    {own.state==='assembled'&&<><div className="team-pk-config" aria-label="Battle duration">{[60,180,300].map(d=><button key={d} aria-pressed={own.duration_seconds===d} disabled={busy||own.invited_by!==user.id} onClick={()=>send('team_duration',{...payload(own),configRevision:own.team_config_revision,duration:d})}>{d/60} min</button>)}</div><button disabled={busy||!!own.slots.find(q=>q.host_id===user.id)?.ready_contract} onClick={()=>ready(own)}>{own.slots.find(q=>q.host_id===user.id)?.ready_contract?'You are Ready':'Ready'}</button></>}
    {own.state==='media_pending'&&<p>Countdown complete. Team media and scoring remain disabled pending the four-Host device gate.</p>}
    <button disabled={busy} onClick={()=>send('team_cancel',payload(own))}>Cancel assembly</button>
    {slot&&own.state==='assembling'&&<div aria-label={'Candidates for '+slot}><h3>Invite {slot}</h3><div className="team-pk-config"><button aria-pressed={pool==='friends'} onClick={()=>setPool('friends')}>Friends</button><button aria-pressed={pool==='rivals'} onClick={()=>setPool('rivals')}>Find Rivals</button><button disabled={busy} onClick={()=>send('team_random',{...payload(own),slot})}>Random Match</button></div><input aria-label="Search eligible Hosts" placeholder="Search eligible Hosts" value={query} onChange={e=>setQuery(e.target.value)}/>{!candidates.length&&<p>No eligible Hosts right now.</p>}{candidates.filter(c=>(pool!=='friends'||c.friend)&&(!query||c.name?.toLowerCase().includes(query.toLowerCase()))).map(c=><button className="team-pk-candidate" key={c.broadcast_id} disabled={busy} onClick={()=>send('team_invite',{...payload(own),slot,rivalId:c.broadcast_id})}><img src={c.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{c.name}</strong><small>Level {c.level} · {c.viewer_count} watching</small></span><span>Invite</span></button>)}</div>}
   </>}
   {(error||readError)&&<p role="alert">{error||readError}</p>}
  </section>}
 </>;
}
