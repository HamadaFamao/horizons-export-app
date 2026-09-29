import {createPortal} from 'react-dom';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {livePk,pkMessage} from '@/lib/livePk';
import './team-pk-assembly.css';
import TeamArenaPreparation from './TeamArenaPreparation';
// Lobby owns no media. Start 1v1 hands the same session to the existing PK engine.
export default function TeamPkAssembly({broadcastId,user,isHost,enabled,sourceProgress,pk,active,entryTarget,onEntryOpen}){
 const [snapshot,setSnapshot]=useState(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[readError,setReadError]=useState(''),[slot,setSlot]=useState(null),[candidates,setCandidates]=useState([]),[pool,setPool]=useState('rivals'),[query,setQuery]=useState(''),[now,setNow]=useState(Date.now()),[teamA,setTeamA]=useState([]),[duration,setDuration]=useState(60);
 const [arenaOpen,setArenaOpen]=useState(false);
 const mounted=useRef(false),pending=useRef(new Map()),mutation=useRef(false),generation=useRef(0),lastTime=useRef(0),offset=useRef(0);
 const apply=useCallback(value=>{const time=Date.parse(value.server_time);if(mounted.current&&value.assemblies&&time>=lastTime.current){lastTime.current=time;offset.current=time-Date.now();setSnapshot(value);}},[]);
 const refresh=useCallback(async()=>{try{apply(await livePk('team_read',{broadcastId}));if(mounted.current)setReadError('');}catch(e){if(mounted.current)setReadError(pkMessage(e));}},[apply,broadcastId]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()+offset.current),200);return()=>clearInterval(timer);},[]);
 useEffect(()=>{mounted.current=true;lastTime.current=0;const epoch=++generation.current;setSnapshot(null);let timer,reading=false;
  const read=async()=>{if(reading||epoch!==generation.current)return;reading=true;try{if(!document.hidden)await refresh();}finally{reading=false;if(epoch===generation.current)timer=setTimeout(read,3000);}};
  if(enabled&&isHost)void read();return()=>{mounted.current=false;clearTimeout(timer);};
 },[enabled,isHost,refresh]);
 const own=snapshot?.assemblies?.find(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='accepted'));
 useEffect(()=>{if(own?.state!=='media_pending')setArenaOpen(false);},[own?.id,own?.state,own?.revision]);
 const assignmentKey=JSON.stringify(own?.slots.filter(q=>q.status==='accepted'&&q.team_side==='A').map(q=>q.host_id)||[]);
 useEffect(()=>{setTeamA(JSON.parse(assignmentKey));setSlot(null);},[assignmentKey,own?.id,own?.revision]);
 useEffect(()=>{if(active)setOpen(false);},[active]);
 const send=async(action,payload={})=>{if(mutation.current)return;mutation.current=true;setBusy(true);setError('');const epoch=generation.current,key=JSON.stringify([action,payload]);let requestId=pending.current.get(key);if(!requestId){requestId=crypto.randomUUID();pending.current.set(key,requestId);}
  try{const value=await livePk(action,{broadcastId,requestId,...payload});pending.current.delete(key);if(epoch===generation.current){apply(value);setSlot(null);setCandidates([]);await refresh();await pk.refresh();}}
  catch(e){if(epoch===generation.current){setError(pkMessage(e));await refresh();}}finally{mutation.current=false;if(epoch===generation.current)setBusy(false);}
 };
 const discover=async session=>{setCandidates([]);setError('');try{const value=await livePk(session?'team_discover':'lobby_discover',{broadcastId,...(session?{pkId:session.id}:{})});if(mounted.current)setCandidates(value.candidates||[]);}catch(e){if(mounted.current)setError(pkMessage(e));}};
 const payload=s=>({pkId:s.id,revision:s.revision});
 const ready=async s=>{try{const current=await sourceProgress?.(),q=s.slots.find(x=>x.host_id===user.id);if(!current?.hostSid||document.hidden)throw Error('pk_host_unavailable');await send('team_ready',{...payload(s),slot:q.slot,configRevision:s.team_config_revision,contextGeneration:q.context_generation,hostSid:current.hostSid});}catch(e){setError(pkMessage(e));}};
 if(!enabled||!isHost||!snapshot?.enabled)return null;
 const firstPending=pk.state?.session?.state==='invited';
 const incoming=(snapshot.assemblies||[]).filter(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='pending'));
 const accepted=own?.slots.filter(q=>q.status==='accepted')||[],controller=own&&[own.invited_by,own.slots.find(q=>q.slot==='B1')?.host_id].includes(user.id);
 const forming=own?.state==='assembling',arranging=forming&&accepted.length===4,awaiting=own?.state==='assembled';
 const choose=async name=>{setSlot(name);await discover(own);};
 const invite=target=>send(own?'team_invite':'lobby_invite',own?{...payload(own),slot,rivalId:target.broadcast_id}:{rivalId:target.broadcast_id,duration});
 const random=()=>send(own?'team_random':'lobby_random',own?{...payload(own),slot}:{duration});
 const invitationCards=incoming.map(s=>{const q=s.slots.find(x=>x.host_id===user.id&&x.status==='pending');return <section className={'team-pk-invitation'+(open?' team-pk-invitation-inline':'')} key={s.id} aria-label="PK lobby invitation"><strong>Join the PK lobby</strong><span>{s.slots.find(x=>x.slot==='A1')?.name} · {s.slots.filter(x=>x.status==='accepted').length} Hosts accepted</span><button disabled={busy} onClick={()=>send('team_accept',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Accept</button><button disabled={busy} onClick={()=>send('team_decline',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Decline</button></section>;});
 const row=q=><article key={q.slot}><img src={q.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{q.name||'Invite a Host'}</strong><small>{q.host_id?`Level ${q.level} · ${q.viewer_count} watching`:'Add another player'}</small></span><small>{q.status==='accepted'&&awaiting?(q.ready_contract?'Ready':'Waiting'):q.status}</small>{controller&&forming&&['empty','declined','expired'].includes(q.status)&&<button disabled={busy} onClick={()=>choose(q.slot)}>{q.status==='empty'?'Invite':'Reinvite'}</button>}</article>;
 const entry=<button className="pk-entry" onClick={()=>{setArenaOpen(false);setOpen(true);if(!own)void discover();onEntryOpen?.();}}>⚔ PK{own?' · Lobby':''}</button>;
 return <>
  {arenaOpen&&own?.state==='media_pending'&&<TeamArenaPreparation key={[broadcastId,own.id,own.revision,own.team_config_revision].join(':')} broadcastId={broadcastId} session={own} onClose={()=>{setArenaOpen(false);setOpen(true);}}/>}
  {!active&&(entryTarget===undefined?entry:entryTarget?createPortal(entry,entryTarget):null)}
  {!open&&invitationCards}
  {open&&<section className="team-pk-panel pk-lobby-panel" role="dialog" aria-modal="true" aria-label="PK lobby"><header className="pk-lobby-header"><h2>PK Lobby</h2><button aria-label="Close PK lobby" onClick={()=>setOpen(false)}>×</button></header>
   {invitationCards}
   {!own&&!incoming.length&&!firstPending&&<><label className="pk-lobby-preference"><input type="checkbox" checked={!!pk.state?.accept_challenges} disabled={pk.busy} onChange={e=>pk.command('preference',{enabled:e.target.checked})}/>Accept PK challenges</label><label>Round duration<select aria-label="Round duration" value={duration} onChange={e=>setDuration(Number(e.target.value))}>{[60,180,300].map(d=><option key={d} value={d}>{d/60} min</option>)}</select></label></>}
   {own&&<><strong role="status">{own.state==='team_countdown'?`Starting in ${Math.max(1,Math.ceil((Date.parse(own.team_countdown_until)-now)/1000))}`:own.state==='media_pending'?'Media pending · QA boundary':awaiting?'Awaiting Ready':arranging?'Arrange your teams':'Your PK lobby'}</strong>
    {awaiting||own.state==='team_countdown'||own.state==='media_pending'||own.lobby_phase==='arranging'?<div className="pk-lobby-teams">{['A','B'].map(side=><section key={side} aria-label={'Team '+side}><h3>Team {side}</h3><div className="team-pk-slots">{accepted.filter(q=>q.team_side===side).map(row)}</div></section>)}</div>:<div className="team-pk-slots">{own.slots.filter(q=>q.status!=='empty'||own.lobby_expanded).map(row)}</div>}
    {forming&&!own.lobby_expanded&&controller&&<div className="pk-lobby-actions"><button disabled={busy||accepted.length!==2} onClick={()=>send('lobby_start_1v1',payload(own))}>Start 1v1</button><button disabled={busy} onClick={()=>send('lobby_expand',payload(own))}>Add players</button></div>}
    {forming&&own.lobby_expanded&&controller&&accepted.length<4&&!slot&&<button disabled={busy||!own.slots.some(q=>['empty','declined','expired'].includes(q.status))} onClick={()=>choose(own.slots.find(q=>['empty','declined','expired'].includes(q.status))?.slot)}>Invite another player</button>}
    {arranging&&controller&&<fieldset className="pk-lobby-assignment"><legend>Arrange Teams · choose two for Team A</legend>{accepted.map(q=><label key={q.host_id}><input type="checkbox" checked={teamA.includes(q.host_id)} disabled={busy||!teamA.includes(q.host_id)&&teamA.length===2} onChange={e=>setTeamA(a=>e.target.checked?[...a,q.host_id]:a.filter(id=>id!==q.host_id))}/><img src={q.avatar_url||'/default-avatar.svg'} alt=""/>{q.name}</label>)}<small>Other two Hosts form Team B.</small><button disabled={busy||teamA.length!==2} onClick={()=>send('lobby_assign',{...payload(own),teamA})}>Save teams</button>{own.lobby_phase==='arranging'&&<button disabled={busy} onClick={()=>send('lobby_start_team',payload(own))}>Continue to Ready</button>}</fieldset>}
    {awaiting&&<><div className="team-pk-config" aria-label="Battle duration">{[60,180,300].map(d=><button key={d} aria-pressed={own.duration_seconds===d} disabled={busy||own.invited_by!==user.id} onClick={()=>send('team_duration',{...payload(own),configRevision:own.team_config_revision,duration:d})}>{d/60} min</button>)}</div><button disabled={busy||!!accepted.find(q=>q.host_id===user.id)?.ready_contract} onClick={()=>ready(own)}>{accepted.find(q=>q.host_id===user.id)?.ready_contract?'You are Ready':'Ready'}</button></>}
    {own.state==='media_pending'&&<><p>Team media and scoring remain disabled. Four-Host Stage 2 remains unverified.</p><button disabled={busy} onClick={()=>{setOpen(false);setArenaOpen(true);}}>View Arena preparation</button></>}
    <button disabled={busy} onClick={()=>send('team_cancel',payload(own))}>Cancel lobby</button>
    {forming&&!controller&&<button disabled={busy} onClick={()=>send('lobby_leave',payload(own))}>Leave lobby</button>}
   </>}
   {(!own&&!incoming.length&&!firstPending||slot&&forming)&&<div className="team-pk-discovery"><nav className="pk-lobby-tabs" aria-label="Find Hosts"><button aria-pressed={pool==='friends'} onClick={()=>setPool('friends')}>Friends</button><button aria-pressed={pool==='rivals'} onClick={()=>setPool('rivals')}>Find Rivals</button><button disabled={busy||!pk.state?.accept_challenges} onClick={random}>Random Match</button></nav><input aria-label="Search eligible Hosts" placeholder="Search Hosts" value={query} onChange={e=>setQuery(e.target.value)}/>{candidates.filter(c=>(pool!=='friends'||c.friend)&&(!query||c.name?.toLowerCase().includes(query.toLowerCase()))).map(c=><button className="team-pk-candidate" key={c.broadcast_id} disabled={busy||!pk.state?.accept_challenges} onClick={()=>invite(c)}><img src={c.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{c.name}</strong><small>Level {c.level} · {c.viewer_count} watching</small></span>Invite</button>)}</div>}
   {(error||readError||pk.error)&&<p role="alert">{error||readError||pk.error}</p>}
  </section>}
 </>;
}
