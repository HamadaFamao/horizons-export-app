import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import TeamPkStartEffect from './TeamPkStartEffect';
import {livePk,pkMessage} from '@/lib/livePk';
import {primeTeamPkStartSound} from '@/lib/teamPkStartCue';
import BroadcastVideo from './BroadcastVideo';
import TeamPkSupporters from './TeamPkSupporters';
import {createTeamPkEndCue} from '@/lib/teamPkEndCue';
import './team-pk-arena.css';
export default function TeamPkArena({team,broadcastId,hidden,gatheringControls}){
 const {t,i18n}=useTranslation(),locale=i18n.resolvedLanguage||i18n.language||undefined;
 const [now,setNow]=useState(Date.now());useEffect(()=>{const timer=setInterval(()=>setNow(team.serverNow()),500);return()=>clearInterval(timer);},[team]);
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
  <strong>{s.state==='cancelled'?t('s3.pk.teamArena.roundEnded'):result.winner==='tie'?t('s3.pk.teamArena.drawResult'):t('s3.pk.teamArena.teamWins',{team:result.winner})}</strong>
  {s.state==='result'&&<span>{t('s3.pk.teamArena.finalScores',{scoreA:Number(result.team_a||0).toLocaleString(locale),scoreB:Number(result.team_b||0).toLocaleString(locale)})}</span>}
  <button onClick={()=>setDismissed(s.pkId)}>{t('s3.pk.teamArena.continueLive')}</button>
 </section>;}
 const score=s.scores||{},remaining=s.endsAt?Math.max(0,Math.ceil((Date.parse(s.endsAt)-now)/1000)):null;
 return <section className="team-live-arena" aria-label={t('s3.pk.teamArena.arenaAria')}>
  <TeamPkStartEffect snapshot={s} now={now} broadcastId={broadcastId}/>
  <header><span>{t('s3.pk.teamArena.teamA')} <strong>{Number(score.team_a||0).toLocaleString(locale)}</strong></span><b>{s.state!=='battle'&&s.gathering?(s.replay?.state==='countdown'?t('s3.pk.teamArena.startingRound'):s.replay?.state==='requested'?t('s3.pk.teamArena.readyCountOfFour',{count:s.replay.readyActors?.length||0}):score.winner==='tie'?t('s3.pk.teamArena.drawRoundComplete'):t('s3.pk.teamArena.roundComplete')):remaining===null?t('s3.pk.teamArena.connecting2v2'):`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`}</b><span><strong>{Number(score.team_b||0).toLocaleString(locale)}</strong> {t('s3.pk.teamArena.teamB')}</span></header>
  <div className="team-live-grid">{['A1','B1','A2','B2'].map(slot=>{const h=s.hosts.find(x=>x.slot===slot);if(!h)return <article key={slot} data-slot={slot}><span>{t('s3.pk.teamArena.hostLeft')}</span></article>;
   const track=team.media.tracks.find(item=>item.broadcastId===h.broadcastId&&item.kind==='video'&&!item.muted);
   return <article key={slot} data-primary={h.broadcastId===broadcastId||undefined} data-slot={slot}>{h.broadcastId!==broadcastId&&<><BroadcastVideo track={track?.track}/><span>{h.name}</span></>}</article>;
  })}</div>
  <TeamPkSupporters score={score}/>
  {gatheringControls||<div className="team-pk-toolbar" role="toolbar" aria-label={t('s3.pk.teamArena.controlsAria')}>
   {s.canSwitchDuel&&s.state!=='battle'&&<button className="team-rematch-ready" disabled={busy} onClick={()=>gatheringAction('team_media_switch_duel')}>{t('s3.pk.teamArena.mode1v1')}</button>}
   {s.canReplacePlayer&&s.state!=='battle'&&<button className="team-rematch-ready" disabled={busy} onClick={()=>gatheringAction('team_media_replace_player')}>{t('s3.pk.teamArena.addPlayers')}</button>}
   {confirm==='end'?<><span>{t('s3.pk.teamArena.confirmEndPrompt')}</span><button disabled={busy} onClick={end}>{t('s3.pk.teamArena.end')}</button><button onClick={()=>setConfirm(false)}>{t('s3.pk.teamArena.stay')}</button></>:confirm==='leave'?<><span>{t('s3.pk.teamArena.confirmLeavePrompt')}</span><button disabled={busy} aria-label={t('s3.pk.teamArena.confirmLeaveAria')} onClick={()=>gatheringAction('team_media_leave_gathering')}>{t('s3.pk.teamArena.leavePk')}</button><button onClick={()=>setConfirm(false)}>{t('s3.pk.teamArena.stay')}</button></>:<>
    {s.canRequestRound&&s.state!=='battle'&&(['requested','countdown'].includes(s.replay?.state)?<button className="team-rematch-ready" aria-pressed={!!s.replay.readyActors?.includes(s.hosts.find(h=>h.broadcastId===broadcastId)?.actorId)} disabled={busy||s.replay.readyActors?.includes(s.hosts.find(h=>h.broadcastId===broadcastId)?.actorId)} onClick={()=>gatheringAction('team_media_round_ready')}>{t('s3.pk.teamArena.readyConfirmed')}</button>:<button className="team-rematch-ready" disabled={busy} onClick={()=>gatheringAction('team_media_round_request')}>{t('s3.pk.teamArena.newRound')}</button>)}
    {s.canCancel&&<button disabled={busy} onClick={()=>setConfirm('end')}>{t('s3.pk.teamArena.endRound')}</button>}
    {s.canLeaveGathering&&<button disabled={busy} title={t('s3.pk.teamArena.leaveTitle')} onClick={()=>setConfirm('leave')}>{t('s3.pk.teamArena.leave')}</button>}
    {(team.media.audioBlocked||cueBlocked)&&<button onClick={()=>{void cue.current?.enableSound();void team.startAudio();}}>{t('s3.pk.teamArena.enableSound')}</button>}
    {team.media.status==='unavailable'&&<button onClick={team.retry}>{t('s3.pk.teamArena.reconnect')}</button>}
   </>}
  </div>}
  {error&&<p className="team-round-error" role="alert">{error}</p>}
 </section>;
}
