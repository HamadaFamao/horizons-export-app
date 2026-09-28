import React,{useCallback,useEffect,useRef,useState} from 'react';
import {livePk,pkMessage} from '@/lib/livePk';
import './team-pk-assembly.css';

// Assembly has no media owner, observer, Ready or battle entrypoint.
export default function TeamPkAssembly({broadcastId,user,isHost,enabled}){
 const [snapshot,setSnapshot]=useState(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[slot,setSlot]=useState(null),[candidates,setCandidates]=useState([]);
 const mounted=useRef(false),pending=useRef(new Map()),mutation=useRef(false),generation=useRef(0),lastTime=useRef(0);
 const apply=useCallback(value=>{const time=Date.parse(value.server_time);if(mounted.current&&time>=lastTime.current){lastTime.current=time;setSnapshot(value);}},[]);
 const refresh=useCallback(async()=>{try{apply(await livePk('team_read',{broadcastId}));}catch(e){if(mounted.current)setError(pkMessage(e));}},[apply,broadcastId]);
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
 const invitationCards=incoming.map(s=>{const q=s.slots.find(x=>x.host_id===user.id&&x.status==='pending');return <section className={'team-pk-invitation'+(open?' team-pk-invitation-inline':'')} key={s.id} aria-label="Team PK invitation"><strong>Team PK invitation · {q.slot}</strong><span>{s.slots.find(x=>x.slot==='A1')?.name} · four independent Hosts</span><button disabled={busy} onClick={()=>send('team_accept',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Accept</button><button disabled={busy} onClick={()=>send('team_decline',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Decline</button></section>;});
 return <>
  <button className="team-pk-entry" onClick={()=>setOpen(true)}>Team PK 2v2{own?' · '+(own.state==='assembled'?'Assembled':'Assembly'):incoming.length?' · Invitation':''}</button>
  {!open&&invitationCards}
  {open&&<section className="team-pk-panel" role="dialog" aria-modal="true" aria-label="Team PK assembly"><button className="team-pk-close" aria-label="Close Team assembly" onClick={()=>setOpen(false)}>×</button><h2>Team PK · 2 vs 2</h2><p>Four original Public Lives. Assembly only.</p>
   {invitationCards}
   {!own&&!incoming.length&&<button disabled={busy} onClick={()=>send('team_create')}>Create Team assembly</button>}
   {own&&<><strong role="status">{own.state==='assembled'?'Assembled · awaiting Ready':'Invite your four-Host lineup'}</strong><div className="team-pk-slots">{own.slots.map(q=><article key={q.slot}><b>{q.slot}</b>{q.host_id&&<img src={q.avatar_url||'/default-avatar.svg'} alt=""/>}<span><strong>{q.name||'Open slot'}</strong><small>{q.status}{q.host_id?' · Level '+q.level+' · '+q.viewer_count+' watching':''}</small></span>{own.invited_by===user.id&&own.state==='assembling'&&q.slot!=='A1'&&['empty','declined','expired'].includes(q.status)&&<button disabled={busy} onClick={()=>choose(own,q.slot)}>Invite</button>}</article>)}</div>
    {own.state==='assembled'&&<p>All four Hosts accepted. Team media and the next stage are not enabled yet.</p>}
    <button disabled={busy} onClick={()=>send('team_cancel',payload(own))}>Cancel assembly</button>
    {slot&&own.state==='assembling'&&<div aria-label={'Candidates for '+slot}><h3>Invite {slot}</h3>{!candidates.length&&<p>No eligible Hosts right now.</p>}{candidates.map(c=><button className="team-pk-candidate" key={c.broadcast_id} disabled={busy} onClick={()=>send('team_invite',{...payload(own),slot,rivalId:c.broadcast_id})}><img src={c.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{c.name}</strong><small>Level {c.level} · {c.viewer_count} watching</small></span><span>Invite</span></button>)}</div>}
   </>}
   {error&&<p role="alert">{error}</p>}
  </section>}
 </>;
}
