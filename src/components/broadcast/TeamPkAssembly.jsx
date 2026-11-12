import PkGatheringControls from './PkGatheringControls';
import * as Dialog from '@radix-ui/react-dialog';
import {createPortal} from 'react-dom';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {livePk,pkMessage} from '@/lib/livePk';
import {confirmPkReady,isPkReadyConfirmed} from '@/lib/pkReadyIntent';
import {canConfirmLobbyReady} from '@/lib/pkLobbyContinuity';
import {primeTeamPkStartSound} from '@/lib/teamPkStartCue';
import './team-pk-assembly.css';
import TeamArenaPreparation from './TeamArenaPreparation';
// Stage media is owned by useLivePk; this component owns explicit invitations and Ready intent.
export default function TeamPkAssembly({broadcastId,user,isHost,enabled,sourceProgress,pk,active,entryTarget,onEntryOpen,openPlayers=false,onPlayersOpened}){
 const [snapshot,setSnapshot]=useState(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[readError,setReadError]=useState(''),[slot,setSlot]=useState(null),[candidates,setCandidates]=useState([]),[pool,setPool]=useState('rivals'),[query,setQuery]=useState(''),[now,setNow]=useState(Date.now()),[teamA,setTeamA]=useState([]),[duration,setDuration]=useState(60);
 const [arenaOpen,setArenaOpen]=useState(false),[leaving,setLeaving]=useState(null);
 const [replacement,setReplacement]=useState(null);
 useEffect(()=>{const open=e=>{if(e.detail?.broadcastId===broadcastId){setReplacement(e.detail.openPlayers===false?null:{pkId:e.detail.pkId});void pk.refresh({fresh:true});}};window.addEventListener('famo:team-pk-replacement',open);return()=>window.removeEventListener('famo:team-pk-replacement',open);},[broadcastId,pk.refresh]);
 useEffect(()=>setLeaving(null),[broadcastId,snapshot?.server_time&&snapshot?.assemblies?.map(s=>s.id).join(',')]);
 const mounted=useRef(false),pending=useRef(new Map()),mutation=useRef(false),generation=useRef(0),lastTime=useRef(0),offset=useRef(0);
 const apply=useCallback(value=>{const time=Date.parse(value.server_time);if(mounted.current&&value.assemblies&&time>=lastTime.current){lastTime.current=time;offset.current=time-Date.now();setSnapshot(value);}},[]);
 const refresh=useCallback(()=>pk.refresh({fresh:true}),[pk.refresh]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()+offset.current),200);return()=>clearInterval(timer);},[]);
 useEffect(()=>{mounted.current=true;lastTime.current=0;++generation.current;setSnapshot(null);return()=>{mounted.current=false;};},[broadcastId,enabled]);
 useEffect(()=>{if(pk.state?.teamSnapshot){apply(pk.state.teamSnapshot);setReadError('');}},[pk.state,apply]);
 const own=snapshot?.assemblies?.find(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='accepted'));
 useEffect(()=>{if(own?.state!=='media_pending')setArenaOpen(false);},[own?.id,own?.state,own?.revision]);
 // Only the current lobby coordinator refreshes provider proof during Ready.
 // Everyone else reads the same database snapshot without taking write locks.
 useEffect(()=>{
  if(!enabled||!isHost||own?.invited_by!==user.id||!['assembled','team_countdown'].includes(own?.state))return;
  let stopped=false,timer;
  const observe=async()=>{try{if(!document.hidden){const value=await livePk('team_read',{broadcastId});if(!stopped){apply(value);setReadError('');}}}catch(e){if(!stopped)setReadError(pkMessage(e));}finally{if(!stopped)timer=setTimeout(observe,2000);}};
  void observe();return()=>{stopped=true;clearTimeout(timer);};
 },[enabled,isHost,own?.id,own?.invited_by,own?.state,user.id,broadcastId,apply]);
 const assignmentKey=JSON.stringify(own?.slots.filter(q=>q.status==='accepted'&&q.team_side==='A').map(q=>q.host_id)||[]);
 useEffect(()=>{setTeamA(JSON.parse(assignmentKey));},[assignmentKey,own?.id]);
 // A provider/Ready revision does not revoke a selected empty invitation seat.
 // Session replacement or occupancy does; never send an invitation to another seat silently.
 useEffect(()=>{setSlot(null);setCandidates([]);},[own?.id]);
 const availableSlots=JSON.stringify(own?.slots.filter(q=>['empty','declined','expired'].includes(q.status)).map(q=>q.slot)||[]);
 useEffect(()=>{setSlot(selected=>selected&&JSON.parse(availableSlots).includes(selected)?selected:null);},[availableSlots]);
 useEffect(()=>{if(active)setOpen(false);},[active]);
 useEffect(()=>{if(own?.id)setOpen(false);},[own?.id]);
 useEffect(()=>{if(own?.id!==replacement?.pkId||!['assembling','setup'].includes(own?.state))return;setReplacement(null);void addPlayers();},[replacement,own?.id,own?.state]);
 useEffect(()=>{
  if(!openPlayers||own?.state!=='assembling')return;
  const next=own.slots.find(q=>['empty','declined','expired'].includes(q.status));
  if(!next)return;
  setSlot(next.slot);setOpen(true);
  let alive=true;void livePk('team_discover',{broadcastId,pkId:own.id}).then(value=>{if(alive){setCandidates(value.candidates||[]);onPlayersOpened?.();}}).catch(e=>{if(alive){setError(pkMessage(e));onPlayersOpened?.();}});
  return()=>{alive=false;};
 },[openPlayers,own?.id,own?.state,broadcastId]);
 const send=async(action,payload={})=>{if(mutation.current)return;mutation.current=true;setBusy(true);setError('');const epoch=generation.current,key=JSON.stringify([action,payload]);let requestId=pending.current.get(key);if(!requestId){requestId=crypto.randomUUID();pending.current.set(key,requestId);}
  try{const value=action==='lobby_ready'?await confirmPkReady({
   session:own,actorId:user.id,requestId,
   active:()=>mounted.current&&epoch===generation.current,
   request:body=>livePk(action,{broadcastId,...body}),
   read:()=>livePk('poll',{broadcastId}),
  }):await livePk(action,{broadcastId,requestId,...payload});pending.current.delete(key);if(epoch===generation.current){apply(value);setSlot(null);setCandidates([]);void refresh();return value;}}
  catch(e){if(e.message!=='pk_service_unverified')pending.current.delete(key);if(epoch===generation.current){setError(pkMessage(e));await refresh();}}finally{mutation.current=false;if(epoch===generation.current)setBusy(false);}
 };
 const discover=async session=>{setCandidates([]);setError('');try{const value=await livePk(session?'team_discover':'lobby_discover',{broadcastId,...(session?{pkId:session.id}:{})});if(mounted.current)setCandidates(value.candidates||[]);}catch(e){if(mounted.current)setError(pkMessage(e));}};
 const payload=s=>({pkId:s.id,revision:s.revision});
 if(!enabled||!isHost||!snapshot?.enabled)return null;
 const firstPending=pk.state?.session?.state==='invited';
 const incoming=(snapshot.assemblies||[]).filter(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='pending'));
 const accepted=own?.slots.filter(q=>q.status==='accepted')||[],controller=own&&own.controller_ids?.includes(user.id);
 const forming=own?.state==='assembling',arranging=forming&&accepted.length===4,awaiting=own?.state==='assembled';
 const choose=async name=>{setSlot(name);await discover(own);};
 const invite=async target=>{const value=await send(own?'team_invite':'lobby_invite',own?{...payload(own),slot,rivalId:target.broadcast_id}:{rivalId:target.broadcast_id,duration});if(value)setOpen(false);};
 const random=async()=>{const value=await send(own?'team_random':'lobby_random',own?{...payload(own),slot}:{duration});if(value)setOpen(false);};
 const allConnected=accepted.filter(q=>q.broadcast_id!==broadcastId).every(q=>pk.received?.[own?.id+':'+q.broadcast_id]?.status==='connected');
 const addPlayers=async()=>{let current=own;if((!own.lobby_expanded||own.state==='setup')&&accepted.length>=2){const value=await send('lobby_add_players',payload(own));current=value?.assemblies?.find(s=>s.id===own.id);if(!current)return;}setSlot(current.slots.find(q=>['empty','declined','expired'].includes(q.status))?.slot);setOpen(true);await discover(current);};
 const replacing=own&&pk.state?.arena?.pkId&&own.id!==pk.state.arena.pkId;
 const onstage=(!active||replacing)&&own&&['assembling','assembled','team_countdown','media_pending'].includes(own.state);
 const mineReady=isPkReadyConfirmed(own,user.id);
 const invitationCards=incoming.map(s=>{const q=s.slots.find(x=>x.host_id===user.id&&x.status==='pending');return <section className={'team-pk-invitation'+(open?' team-pk-invitation-inline':'')} key={s.id} aria-label="PK lobby invitation"><strong>Join the PK lobby</strong><span>{s.slots.find(x=>x.slot==='A1')?.name} · {s.slots.filter(x=>x.status==='accepted').length} Hosts accepted</span><button className="pk-accept-action" disabled={busy} onClick={()=>send('team_accept',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Accept</button><button className="pk-decline-action" disabled={busy} onClick={()=>send('team_decline',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>Decline</button></section>;});
 const row=q=><article key={q.slot}><img src={q.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{q.name||'Invite a Host'}</strong><small>{q.host_id?`Level ${q.level} · ${q.viewer_count} watching`:'Add another player'}</small></span><small>{q.status==='accepted'&&awaiting?(q.ready_contract?'Ready':'Waiting'):q.status}</small>{controller&&forming&&['empty','declined','expired'].includes(q.status)&&<button disabled={busy} onClick={()=>choose(q.slot)}>{q.status==='empty'?'Invite':'Reinvite'}</button>}</article>;
 const entry=<button className="pk-entry" onClick={()=>{setArenaOpen(false);setOpen(true);if(!own)void discover();onEntryOpen?.();}}>⚔ PK{own?' · Lobby':''}</button>;
 return <>
  {onstage&&<section className="pk-onstage-controls" data-four-row={own.lobby_expanded||accepted.length>2||undefined} aria-label="PK stage controls">
   <button className="pk-ready-action" aria-pressed={mineReady} disabled={!!pk.state?.gathering&&accepted.length!==(pk.state.gathering.mode==='team2v2'?4:2)||!canConfirmLobbyReady({session:own,busy,confirmed:mineReady,allConnected})} onClick={()=>{if(accepted.length===4)(primeTeamPkStartSound(),window.dispatchEvent(new CustomEvent('famo:team-pk-ready-sound',{detail:{broadcastId}})));void send('lobby_ready',payload(own));}}>{mineReady?'✓ Ready':busy?'Confirming…':'Ready'}</button>
   {!allConnected&&<button disabled={busy} onClick={()=>{pk.retryMedia();void refresh();}}>Retry connection</button>}
   {controller&&(forming||own.state==='setup')&&accepted.length<4&&(!pk.state?.gathering||(pk.state.gathering.mode==='team2v2'||accepted.length<2))&&<button disabled={busy} onClick={addPlayers}>＋ Add players</button>}
   {controller&&arranging&&(!pk.state?.gathering||pk.state.gathering.canConfigure)&&<button disabled={busy} onClick={()=>setOpen(true)}>Teams</button>}
   {!pk.state?.gathering&&['assembling','assembled','team_countdown','media_pending'].includes(own.state)&&<button disabled={busy} aria-label="Leave PK lobby" onClick={()=>setLeaving(own.id)}>×</button>}
   <small>{own.state==='team_countdown'?'All ready · preparing the round':own.state==='media_pending'?'Connecting the team arena':accepted.length===3?'One more player needed · talk while you wait':mineReady?`${accepted.filter(q=>q.ready_contract).length}/${accepted.length} ready · waiting for the others`:!allConnected?'Connecting accepted hosts…':'Tap Ready to confirm · round starts when everyone is ready'}</small>
   <PkGatheringControls pk={pk} broadcastId={broadcastId}/>
   {(error||readError)&&<p role="alert">{error||readError}</p>}
  </section>}
  {arenaOpen&&own?.state==='media_pending'&&<TeamArenaPreparation key={[broadcastId,own.id,own.revision,own.team_config_revision].join(':')} broadcastId={broadcastId} session={own} onClose={()=>{setArenaOpen(false);setOpen(true);}}/>}
  {!active&&(entryTarget===undefined?entry:entryTarget?createPortal(entry,entryTarget):null)}
  {!open&&invitationCards}
  {open&&<section className="team-pk-panel pk-lobby-panel" role="dialog" aria-modal="true" aria-label="PK lobby"><header className="pk-lobby-header"><h2>PK Lobby</h2><button aria-label="Close PK lobby" onClick={()=>setOpen(false)}>×</button></header>
   {invitationCards}
   {!own&&!incoming.length&&!firstPending&&<><label className="pk-lobby-preference"><input type="checkbox" checked={!!pk.state?.accept_challenges} disabled={pk.busy} onChange={e=>pk.command('preference',{enabled:e.target.checked})}/>Accept PK challenges</label><label>Round duration<select aria-label="Round duration" value={duration} onChange={e=>setDuration(Number(e.target.value))}>{[60,180,300].map(d=><option key={d} value={d}>{d/60} min</option>)}</select></label></>}
   {own&&<><strong role="status">{own.state==='team_countdown'?`Starting in ${Math.max(1,Math.ceil((Date.parse(own.team_countdown_until)-now)/1000))}`:own.state==='media_pending'?'Connecting four Hosts':awaiting?'Awaiting Ready':arranging?'Arrange your teams':'Your PK lobby'}</strong>
    {awaiting||own.state==='team_countdown'||own.state==='media_pending'||own.lobby_phase==='arranging'?<div className="pk-lobby-teams">{['A','B'].map(side=><section key={side} aria-label={'Team '+side}><h3>Team {side}</h3><div className="team-pk-slots">{accepted.filter(q=>q.team_side===side).map(row)}</div></section>)}</div>:<div className="team-pk-slots">{own.slots.filter(q=>q.status!=='empty'||own.lobby_expanded).map(row)}</div>}
    {forming&&own.lobby_expanded&&controller&&accepted.length<4&&!slot&&<button disabled={busy||!own.slots.some(q=>['empty','declined','expired'].includes(q.status))} onClick={()=>choose(own.slots.find(q=>['empty','declined','expired'].includes(q.status))?.slot)}>Invite another player</button>}
    {arranging&&controller&&(!pk.state?.gathering||pk.state.gathering.canConfigure)&&<fieldset className="pk-lobby-assignment"><legend>Arrange Teams · choose two for Team A</legend>{accepted.map(q=><label key={q.host_id}><input type="checkbox" checked={teamA.includes(q.host_id)} disabled={busy||!teamA.includes(q.host_id)&&teamA.length===2} onChange={e=>setTeamA(a=>e.target.checked?[...a,q.host_id]:a.filter(id=>id!==q.host_id))}/><img src={q.avatar_url||'/default-avatar.svg'} alt=""/>{q.name}</label>)}<small>Other two Hosts form Team B.</small><button disabled={busy||teamA.length!==2} onClick={()=>send('lobby_assign',{...payload(own),teamA})}>Save teams</button></fieldset>}
    {awaiting&&!pk.state?.gathering&&<><div className="team-pk-config" aria-label="Battle duration">{[60,180,300].map(d=><button key={d} aria-pressed={own.duration_seconds===d} disabled={busy||own.invited_by!==user.id} onClick={()=>send('team_duration',{...payload(own),configRevision:own.team_config_revision,duration:d})}>{d/60} min</button>)}</div></>}
    {own.state==='media_pending'&&<p role="status">Connecting all four Live broadcasts. The round begins when all four Hosts are connected.</p>}
    <button disabled={busy} onClick={()=>setLeaving(own.id)}>Leave lobby</button>
    
   </>}
   {(!own&&!incoming.length&&!firstPending||slot&&forming)&&<div className="team-pk-discovery"><nav className="pk-lobby-tabs" aria-label="Find Hosts"><button aria-pressed={pool==='friends'} onClick={()=>setPool('friends')}>Friends</button><button aria-pressed={pool==='rivals'} onClick={()=>setPool('rivals')}>Find Rivals</button><button disabled={busy||!pk.state?.accept_challenges} onClick={random}>Random Match</button></nav><input aria-label="Search eligible Hosts" placeholder="Search Hosts" value={query} onChange={e=>setQuery(e.target.value)}/>{candidates.filter(c=>(pool!=='friends'||c.friend)&&(!query||c.name?.toLowerCase().includes(query.toLowerCase()))).map(c=><button className="team-pk-candidate" key={c.broadcast_id} disabled={busy||!pk.state?.accept_challenges} onClick={()=>invite(c)}><img src={c.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{c.name}</strong><small>Level {c.level} · {c.viewer_count} watching</small></span>Invite</button>)}</div>}
   {(error||readError||pk.error)&&<p role="alert">{error||readError||pk.error}</p>}
  </section>}
  {leaving&&own?.id===leaving&&<Dialog.Root open onOpenChange={value=>{if(!value&&!busy&&!pk.busy)setLeaving(null);}}><Dialog.Portal><Dialog.Overlay style={{position:'fixed',inset:0,zIndex:10000,background:'#0009'}}/><Dialog.Content className="pk-panel" aria-describedby={undefined} style={{inset:"auto",boxSizing:"border-box",position:'fixed',left:'50%',top:'50%',transform:'translate(-50%,-50%)',zIndex:10001,width:'min(420px,calc(100vw - 32px))',maxHeight:'80dvh',overflow:'auto',padding:22,borderRadius:22,border:'1px solid #4b5563',background:'#111827',color:'white'}}><Dialog.Title>Return to your Live?</Dialog.Title><p>The other Hosts stay in this gathering.</p><button disabled={busy||pk.busy} onClick={async()=>{const g=pk.state?.gathering;const result=g?await pk.command('gather_leave',{gatheringId:g.id,gatheringRevision:g.revision}):await send('lobby_leave',payload(own));if(result){setLeaving(null);setOpen(false);}}}>Confirm</button>{(error||pk.error)&&<p role="alert">{error||pk.error}</p>}<button disabled={busy||pk.busy} onClick={()=>setLeaving(null)}>Stay</button></Dialog.Content></Dialog.Portal></Dialog.Root>}
 </>;
}
