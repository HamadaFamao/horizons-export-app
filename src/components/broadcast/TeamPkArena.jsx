import React,{useEffect,useRef,useState} from 'react';
import TeamPkStartEffect from './TeamPkStartEffect';
import {livePk,pkMessage} from '@/lib/livePk';
import {primeTeamPkStartSound} from '@/lib/teamPkStartCue';
import BroadcastVideo from './BroadcastVideo';
import TeamPkSupporters from './TeamPkSupporters';
import {createTeamPkEndCue} from '@/lib/teamPkEndCue';
import './team-pk-arena.css';
export default function TeamPkArena({team,broadcastId,hidden,gatheringControls}){
 const [now,setNow]=useState(Date.now());useEffect(()=>{const t=setInterval(()=>setNow(team.serverNow()),500);return()=>clearInterval(t);},[team.serverNow]);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[dismissed,setDismissed]=useState(null);
 const pending=useRef(null);
 const [cueBlocked,setCueBlocked]=useState(false),cue=useRef(null);
 useEffect(()=>{const controller=createTeamPkEndCue({onBlocked:setCueBlocked});cue.current=controller;return()=>{controller.dispose();if(cue.current===controller)cue.current=null;};},[]);
 useEffect(()=>{const prime=event=>{if(event.detail?.broadcastId===broadcastId)void cue.current?.enableSound();};window.addEventListener('famo:team-pk-ready-sound',prime);return()=>window.removeEventListener('famo:team-pk-ready-sound',prime);},[broadcastId]);
 useEffect(()=>{if(!hidden)cue.current?.update(team.snapshot,now);},[team.snapshot,now,hidden]);
 useEffect(()=>{pending.current=null;setConfirm(false);setError('');},[team.snapshot?.pkId]);
 const s=team.snapshot;if(!s||hidden)return null;
 const end=async()=>{if(busy)return;setBusy(true);setError('');pending.current??=crypto.randomUUID();try{
  await livePk('team_cancel',{broadcastId,pkId:s.pkId,revision:s.revision,requestId:pending.current});setConfirm(false);pending.current=null;
 }catch(e){setError(pkMessage(e));}finally{setBusy(false);}};
 const gatheringAction=async(action)=>{if(busy)return;if(['team_media_round_ready','team_media_round_request'].includes(action))(primeTeamPkStartSound(),window.dispatchEvent(new CustomEvent('famo:team-pk-ready-sound',{detail:{broadcastId}})));setBusy(true);setError('');try{const result=await livePk(action,{pkId:s.pkId,primaryId:broadcastId,...(action==='team_media_round_ready'?{roundRevision:s.replay.revision}:{})});if(result?.replacementId)window.dispatchEvent(new CustomEvent('famo:team-pk-replacement',{detail:{broadcastId,pkId:result.replacementId,openPlayers:action!=='team_media_switch_duel'}}));setConfirm(false);}catch(e){setError(pkMessage(e));}finally{setBusy(false);}};
 if(s.result&&!s.gathering){if(dismissed===s.pkId)return null;const result=s.scores||s.result;return <section className="team-live-result" role="status">
  <strong>{s.state==='cancelled'?'2vs2 round ended':result.winner==='tie'?'2vs2 · Draw':`Team ${result.winner} wins`}</strong>
  {s.state==='result'&&<span>Team A · {Number(result.team_a||0).toLocaleString()} — {Number(result.team_b||0).toLocaleString()} · Team B</span>}
  <button onClick={()=>setDismissed(s.pkId)}>Continue Live</button>
 </section>;}
 const score=s.scores||{},remaining=s.endsAt?Math.max(0,Math.ceil((Date.parse(s.endsAt)-now)/1000)):null;
 return <section className="team-live-arena" aria-label="2 versus 2 Live battle">
  <TeamPkStartEffect snapshot={s} now={now} broadcastId={broadcastId}/>
  <header><span>Team A <strong>{score.team_a||0}</strong></span><b>{s.state!=='battle'&&s.gathering?(s.replay?.state==='countdown'?'Starting round':s.replay?.state==='requested'?`${s.replay.readyActors?.length||0}/4 Ready`:score.winner==='tie'?'Draw · Round complete':'Round complete'):remaining===null?'Connecting 2vs2':`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`}</b><span><strong>{score.team_b||0}</strong> Team B</span></header>
  <div className="team-live-grid">{['A1','B1','A2','B2'].map(slot=>{const h=s.hosts.find(x=>x.slot===slot);if(!h)return <article key={slot} data-slot={slot}><span>Host left</span></article>;
   const track=team.media.tracks.find(t=>t.broadcastId===h.broadcastId&&t.kind==='video'&&!t.muted);
   return <article key={slot} data-primary={h.broadcastId===broadcastId||undefined} data-slot={slot}>{h.broadcastId!==broadcastId&&<><BroadcastVideo track={track?.track}/><span>{h.name}</span></>}</article>;
  })}</div>
  <TeamPkSupporters score={score}/>
  {gatheringControls||<div className="team-pk-toolbar" role="toolbar" aria-label="Team PK controls">
   {s.canSwitchDuel&&s.state!=='battle'&&<button className="team-rematch-ready" disabled={busy} onClick={()=>gatheringAction('team_media_switch_duel')}>1vs1</button>}
   {s.canReplacePlayer&&s.state!=='battle'&&<button className="team-rematch-ready" disabled={busy} onClick={()=>gatheringAction('team_media_replace_player')}>＋ Add players</button>}
   {confirm==='end'?<><span>End round?</span><button disabled={busy} onClick={end}>End</button><button onClick={()=>setConfirm(false)}>Stay</button></>:confirm==='leave'?<><span>Return to your Live?</span><button disabled={busy} aria-label="Confirm leave PK and return to your Live" onClick={()=>gatheringAction('team_media_leave_gathering')}>Leave PK</button><button onClick={()=>setConfirm(false)}>Stay</button></>:<>
    {s.canRequestRound&&s.state!=='battle'&&(['requested','countdown'].includes(s.replay?.state)?<button className="team-rematch-ready" aria-pressed={!!s.replay.readyActors?.includes(s.hosts.find(h=>h.broadcastId===broadcastId)?.actorId)} disabled={busy||s.replay.readyActors?.includes(s.hosts.find(h=>h.broadcastId===broadcastId)?.actorId)} onClick={()=>gatheringAction('team_media_round_ready')}>✓ Ready</button>:<button className="team-rematch-ready" disabled={busy} onClick={()=>gatheringAction('team_media_round_request')}>New round</button>)}
    {s.canCancel&&<button disabled={busy} onClick={()=>setConfirm('end')}>End round</button>}
    {s.canLeaveGathering&&<button disabled={busy} title="Leave PK and return to your Live; the other Hosts stay together" onClick={()=>setConfirm('leave')}>↗ Leave</button>}
    {(team.media.audioBlocked||cueBlocked)&&<button onClick={()=>{void cue.current?.enableSound();void team.startAudio();}}>Enable sound</button>}
    {team.media.status==='unavailable'&&<button onClick={team.retry}>Reconnect</button>}
   </>}
  </div>}
  {error&&<p className="team-round-error" role="alert">{error}</p>}
 </section>;
}
