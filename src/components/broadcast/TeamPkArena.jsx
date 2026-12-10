import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Crown,Flame} from 'lucide-react';
import TeamPkStartEffect from './TeamPkStartEffect';
import {livePk,pkMessage} from '@/lib/livePk';
import {primeTeamPkStartSound} from '@/lib/teamPkStartCue';
import BroadcastVideo from './BroadcastVideo';
import TeamPkSupporters,{topTeamSupporters} from './TeamPkSupporters';
import {createTeamPkEndCue} from '@/lib/teamPkEndCue';
import {GiftAsset} from '@/components/room/GiftPanel';
import useParticipantIdentities from '@/hooks/useParticipantIdentities';
import {dedupeTeamPkGifts,useResolvedGiftCatalog} from '@/lib/pkGiftCatalog';
import {PK_PENALTY_PRESETS,evaluateLeadChange,isPenaltyVisible,nextPenaltyAfterReject} from '@/lib/pkPenalty';
import {computeGiftCombo,getSideBoostState,playPkBoostSound} from '@/lib/pkBoost';
import PkBattleBar from './PkBattleBar';
import PkPenaltyTopBar from './PkPenaltyTopBar';
import './team-pk-arena.css';

export default function TeamPkArena({team,broadcastId,user,hidden,gatheringControls,isHost=false,pkPenalty=null,onPkPenalty}){
 const {t,i18n}=useTranslation(),locale=i18n.resolvedLanguage||i18n.language||undefined;
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const s=team.snapshot;
 const serverNow=team.serverNow;
 const [now,setNow]=useState(()=>serverNow());
 const replayState=s?.replay?.state;
 useEffect(()=>{
  setNow(serverNow());
  const ms=replayState==='countdown'?500:1000;
  const timer=setInterval(()=>setNow(serverNow()),ms);
  return()=>clearInterval(timer);
 },[serverNow,replayState,s?.state,s?.startsAt,s?.endsAt]);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[dismissed,setDismissed]=useState(null);
 const [penaltyTitle,setPenaltyTitle]=useState(''),[penaltyDuration,setPenaltyDuration]=useState(120),[penaltyBusy,setPenaltyBusy]=useState(false);
 const [activity,setActivity]=useState(null),[giftFlight,setGiftFlight]=useState(null),[giftHit,setGiftHit]=useState(null);
 const pending=useRef(null),seenGifts=useRef(new Set()),previousLeader=useRef({round:null,leader:null,announcedAt:0}),autoDismissedPenalty=useRef('');
 const [cueBlocked,setCueBlocked]=useState(false),cue=useRef(null);
 useEffect(()=>{const controller=createTeamPkEndCue({onBlocked:setCueBlocked});cue.current=controller;return()=>{controller.dispose();if(cue.current===controller)cue.current=null;};},[]);
 useEffect(()=>{const prime=event=>{if(event.detail?.broadcastId===broadcastId)void cue.current?.enableSound();};window.addEventListener('famo:team-pk-ready-sound',prime);return()=>window.removeEventListener('famo:team-pk-ready-sound',prime);},[broadcastId]);
 useEffect(()=>{if(!hidden)cue.current?.update(team.snapshot,now);},[team.snapshot,now,hidden]);
 useEffect(()=>{
  pending.current=null;
  setConfirm(false);
  setError('');
  setDismissed(null);
  setPenaltyTitle('');
  setPenaltyBusy(false);
  autoDismissedPenalty.current='';
 },[team.snapshot?.pkId,team.snapshot?.scores?.battle_id,team.snapshot?.result?.battle_id]);

 const score=useMemo(()=>s?.scores||{},[s?.scores]);
 const roundId=score?.battle_id||s?.result?.battle_id||s?.pkId;
 const teamA=Number(score.team_a||0),teamB=Number(score.team_b||0),totalScore=teamA+teamB;
 const teamAShare=totalScore<=0?50:Math.max(8,Math.min(92,(teamA/totalScore)*100));
 const leader=teamA===teamB?'tie':teamA>teamB?'A':'B';
 const boostA=getSideBoostState({score:teamA,boostUntil:score?.boost?.A?.until,boostStep:score?.boost?.A?.step,nextTarget:score?.boost?.A?.next_target,now});
 const boostB=getSideBoostState({score:teamB,boostUntil:score?.boost?.B?.until,boostStep:score?.boost?.B?.step,nextTarget:score?.boost?.B?.next_target,now});
 const remaining=s?.endsAt?Math.max(0,Math.ceil((Date.parse(s.endsAt)-now)/1000)):null;
 const isFinalClutch=s?.state==='battle'&&remaining!==null&&remaining<=10&&remaining>0;

 const recentGifts=useMemo(()=>Array.isArray(score?.recent_gifts)?score.recent_gifts:[],[score?.recent_gifts]);
 const combo=computeGiftCombo({recentGifts,now});
 const prevBoostRef=useRef({roundId:null,a:false,b:false});
 useEffect(()=>{
  const aOn=Boolean(s?.state==='battle'&&boostA.active);
  const bOn=Boolean(s?.state==='battle'&&boostB.active);
  const prev=prevBoostRef.current;
  if(prev.roundId===roundId&&((!prev.a&&aOn)||(!prev.b&&bOn)))playPkBoostSound();
  prevBoostRef.current={roundId,a:aOn,b:bOn};
 },[roundId,s?.state,boostA.active,boostB.active]);
 const giftCatalog=useResolvedGiftCatalog(recentGifts.map(g=>g.gift_id));
 const topA=useMemo(()=>topTeamSupporters(score,'A'),[score]);
 const topB=useMemo(()=>topTeamSupporters(score,'B'),[score]);
 const identityFor=useParticipantIdentities([
  ...(s?.hosts||[]).map(h=>({id:h.actorId,name:h.name,avatar_url:h.avatarUrl})),
  ...topA.map(p=>({id:p.sender_id})),
  ...topB.map(p=>({id:p.sender_id})),
 ]);

 // Detect lead change banner during battle
 useEffect(()=>{
  if(s?.state!=='battle'){previousLeader.current={round:roundId,leader:null,announcedAt:0};setActivity(null);return;}
  const leader=teamA===teamB?'tie':teamA>teamB?'A':'B';
  const {nextState,changed}=evaluateLeadChange({previous:previousLeader.current,roundId,active:true,leaderKey:leader});
  previousLeader.current=nextState;
  if(changed){
   const leadHost=(s?.hosts||[]).find(h=>h.side===leader);
   setActivity({key:nextState.announcedAt,side:leader,tie:leader==='tie',avatar:leadHost?.avatarUrl});
  }
 },[s?.state,roundId,teamA,teamB,s?.hosts]);
 useEffect(()=>{if(!activity)return;const timer=setTimeout(()=>setActivity(null),2600);return()=>clearTimeout(timer);},[activity]);

 // Trigger flying gift icon + recipient tile glow on fresh Team PK gifts
 useEffect(()=>{
  if(!recentGifts.length)return;
  const fresh=dedupeTeamPkGifts({recentGifts,seenSet:seenGifts.current});
  if(!fresh.length)return;
  const latest=fresh.at(-1);
  const targetHost=(s?.hosts||[]).find(h=>h.actorId===latest.recipient_id);
  const slot=latest.slot||targetHost?.slot||'A1';
  setGiftFlight({key:latest.sent_gift_id,giftId:latest.gift_id,slot,side:latest.side||slot[0],name:targetHost?.name||'',multiplier:latest.multiplier||1});
  setGiftHit({key:latest.sent_gift_id,slot,side:latest.side||slot[0]});
 },[recentGifts,s?.hosts]);
 useEffect(()=>{if(!giftFlight)return;const timer=setTimeout(()=>setGiftFlight(null),2400);return()=>clearTimeout(timer);},[giftFlight]);
 useEffect(()=>{if(!giftHit)return;const timer=setTimeout(()=>setGiftHit(null),1200);return()=>clearTimeout(timer);},[giftHit]);

 const penaltyVisible=isPenaltyVisible(pkPenalty,now);
 useEffect(()=>{
  if(isHost&&s?.state==='battle'&&penaltyVisible&&onPkPenalty){void onPkPenalty({clear:true,pkId:s.pkId});}
 },[isHost,s?.state,s?.pkId,penaltyVisible,onPkPenalty]);

 const currentBattleId=score?.battle_id||s?.result?.battle_id||'';
 const resultKey=s?.result?`${s.pkId}:${currentBattleId||s.revision}`:null;
 useEffect(()=>{
  if(resultKey&&['requested','countdown'].includes(s?.replay?.state)){setDismissed(resultKey);}
 },[resultKey,s?.replay?.state]);
 useEffect(()=>{
  const battleMatch=!pkPenalty?.battle_id||!currentBattleId||pkPenalty.battle_id===currentBattleId;
  if(resultKey&&penaltyVisible&&pkPenalty?.pk_id===s?.pkId&&battleMatch){
   const key=`${pkPenalty.pk_id}:${pkPenalty.battle_id||''}:${pkPenalty.rejected_count||0}:${pkPenalty.status||''}`;
   if(autoDismissedPenalty.current!==key){autoDismissedPenalty.current=key;setDismissed(resultKey);}
  }
 },[resultKey,penaltyVisible,pkPenalty?.pk_id,pkPenalty?.battle_id,pkPenalty?.rejected_count,pkPenalty?.status,s?.pkId,currentBattleId]);

 if(!s||hidden)return null;

 const contribMap=new Map((score?.hosts||[]).map(h=>[h.actor_id,Number(h.contribution||0)]));
 const mvpBySide={A:null,B:null};
 for(const h of s.hosts||[]){
  const c=contribMap.get(h.actorId)||0;
  if(c>0&&(mvpBySide[h.side]?.c||0)<c)mvpBySide[h.side]={actorId:h.actorId,c};
 }

 const end=async()=>{if(busy)return;setBusy(true);setError('');pending.current??=crypto.randomUUID();try{
  await livePk('team_cancel',{broadcastId,pkId:s.pkId,revision:s.revision,requestId:pending.current});setConfirm(false);pending.current=null;
 }catch(e){setError(pkMessage(e));}finally{setBusy(false);}};
 const gatheringAction=async(action)=>{if(busy)return;if(['team_media_round_ready','team_media_round_request'].includes(action))(primeTeamPkStartSound(),window.dispatchEvent(new CustomEvent('famo:team-pk-ready-sound',{detail:{broadcastId}})));setBusy(true);setError('');try{const result=await livePk(action,{pkId:s.pkId,primaryId:broadcastId,...(action==='team_media_round_ready'?{roundRevision:s.replay.revision}:{})});if(result?.replacementId)window.dispatchEvent(new CustomEvent('famo:team-pk-replacement',{detail:{broadcastId,pkId:result.replacementId,openPlayers:action!=='team_media_switch_duel'}}));setConfirm(false);}catch(e){setError(pkMessage(e));}finally{setBusy(false);}};

 const resultData=s.result?(s.scores||s.result):null;
 const isCancelled=s.state==='cancelled'||resultData?.outcome==='cancelled';
 const winnerSide=resultData&&!isCancelled&&resultData.winner&&resultData.winner!=='tie'?resultData.winner:null;
 const showResultOverlay=Boolean(resultData&&dismissed!==resultKey&&!['requested','countdown'].includes(s.replay?.state));
 const flightCat=giftFlight?giftCatalog[Number(giftFlight.giftId)]:null;

 const penaltyProposed=penaltyVisible&&pkPenalty?.status==='proposed';
 const penaltyRunning=penaltyVisible&&!penaltyProposed;
 const penaltyRemaining=penaltyRunning?Math.max(0,Math.ceil((Date.parse(pkPenalty.ends_at)-now)/1000)):0;
 const winnerHosts=winnerSide?(s.hosts||[]).filter(h=>h.side===winnerSide):[];
 const loserSide=winnerSide?(winnerSide==='A'?'B':'A'):null;
 const loserHosts=loserSide?(s.hosts||[]).filter(h=>h.side===loserSide):[];
 const isWinnerHost=Boolean(isHost&&user?.id&&winnerHosts.some(h=>h.actorId===user.id));
 const isLoserHost=Boolean(isHost&&user?.id&&Array.isArray(pkPenalty?.loser_host_ids)&&pkPenalty.loser_host_ids.includes(user.id));
 const launchPenalty=async()=>{
  if(!isWinnerHost||!onPkPenalty||penaltyBusy)return;
  const presets=PK_PENALTY_PRESETS.map(p=>isAr?p.ar:p.en);
  const chosen=penaltyTitle.trim()||presets[0];
  const presetIndex=presets.indexOf(chosen);
  setPenaltyBusy(true);
  try{
   const winLabel=isAr?`فريق ${winnerSide}`:`Team ${winnerSide}`;
   const loseLabel=isAr?`فريق ${loserSide}`:`Team ${loserSide}`;
   const res=await onPkPenalty({pkId:s.pkId,battleId:currentBattleId,penaltyAction:'propose',title:chosen,durationSeconds:penaltyDuration,winnerName:winLabel,loserName:loseLabel,loserHostIds:loserHosts.map(h=>h.actorId).filter(Boolean),presetIndex});
   if(res)setDismissed(resultKey);
  }finally{setPenaltyBusy(false);}
 };
 const acceptPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy||!pkPenalty)return;
  setPenaltyBusy(true);
  try{await onPkPenalty({penaltyAction:'accept',pkId:pkPenalty.pk_id||s.pkId});}finally{setPenaltyBusy(false);}
 };
 const rejectPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy||!pkPenalty)return;
  const next=nextPenaltyAfterReject(pkPenalty,isAr);
  setPenaltyBusy(true);
  try{await onPkPenalty({penaltyAction:'reject',pkId:pkPenalty.pk_id||s.pkId,...next});}finally{setPenaltyBusy(false);}
 };
 const clearPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy)return;
  setPenaltyBusy(true);
  try{await onPkPenalty({clear:true,pkId:pkPenalty?.pk_id||s.pkId});}finally{setPenaltyBusy(false);}
 };

 const renderPenaltySetup=buttonLabel=>(
  isWinnerHost&&typeof onPkPenalty==='function'&&<div className="pk-penalty-setup">
   <div className="pk-penalty-setup-head">
    <strong><Flame size={15}/><span>{isAr?'مرحلة العقاب للفائز':'Winner’s Penalty Phase'}</span></strong>
    <div className="pk-duration-pills">{[60,120,180].map(sec=><button key={sec} type="button" className="pk-duration-pill" aria-pressed={penaltyDuration===sec} disabled={penaltyBusy} onClick={()=>setPenaltyDuration(sec)}>{isAr?`${sec/60} د`:`${sec/60}m`}</button>)}</div>
   </div>
   <div className="pk-penalty-chips">{PK_PENALTY_PRESETS.map(p=>{const label=isAr?p.ar:p.en;const chosen=penaltyTitle===label;return <button key={p.id} type="button" className="pk-penalty-chip" aria-pressed={chosen} disabled={penaltyBusy} onClick={()=>setPenaltyTitle(chosen?'':label)}>{label}</button>;})}</div>
   <input className="pk-penalty-input" type="text" maxLength={100} value={penaltyTitle} onChange={e=>setPenaltyTitle(e.target.value)} placeholder={isAr?'أو اكتب تحدي العقاب الخاص بك...':'Or type a custom penalty challenge...'}/>
   <button type="button" className="pk-penalty-start-btn" disabled={penaltyBusy} onClick={()=>{void launchPenalty();}}>{penaltyBusy?(isAr?'جاري الإرسال...':'Sending...'):buttonLabel}</button>
  </div>
 );
 const reopenResultBtn=s.result&&dismissed===resultKey&&!penaltyVisible?<button type="button" className="team-result-reopen-btn" onClick={()=>setDismissed(null)}>{isWinnerHost?(isAr?'🔥 العقاب والنتيجة':'🔥 Result & Penalty'):(isAr?'نتيجة الجولة':'Round Result')}</button>:null;

 if(s.result&&!s.gathering){
  if(dismissed===resultKey){
   return <section className="team-live-arena" aria-label={t('s3.pk.teamArena.arenaAria')}>{penaltyVisible?<PkPenaltyTopBar pkPenalty={pkPenalty} penaltyProposed={penaltyProposed} penaltyRunning={penaltyRunning} penaltyRemaining={penaltyRemaining} isHost={isHost} isLoserHost={isLoserHost} penaltyBusy={penaltyBusy} onAccept={()=>{void acceptPenalty();}} onReject={()=>{void rejectPenalty();}} onCancel={()=>{void clearPenalty();}} onClear={()=>{void clearPenalty();}} leftName={t('s3.pk.teamArena.teamA')} leftScore={teamA} rightName={t('s3.pk.teamArena.teamB')} rightScore={teamB} isAr={isAr} locale={locale}/>:<div className="team-pk-toolbar">{reopenResultBtn}</div>}</section>;
  }
  return <section className="team-live-result pk-result team-pk-result" dir={isAr?'rtl':'ltr'} role="dialog" aria-label={t('s3.pk.arena.resultAria')}>
   <button className="pk-close" onClick={()=>setDismissed(resultKey)} aria-label={t('s3.pk.arena.closeResultAria')}>×</button>
   <h2>{isCancelled?t('s3.pk.teamArena.roundEnded'):resultData.winner==='tie'?t('s3.pk.teamArena.drawResult'):t('s3.pk.teamArena.teamWins',{team:resultData.winner})}</h2>
   <div className="pk-result-sides">
    {['A','B'].map(side=>{
     const sideHosts=(s.hosts||[]).filter(h=>h.side===side);
     const sideScore=Number(side==='A'?resultData.team_a:resultData.team_b)||0;
     const topFan=(side==='A'?topA:topB)[0];
     const topFanName=topFan?(identityFor({id:topFan.sender_id})?.name||t('s3.pk.teamSupporters.supporterFallback')):null;
     const medal=isCancelled?'none':resultData.winner==='tie'?'tie':resultData.winner===side?'gold':'silver';
     return <article key={side} data-medal={medal} data-team={side}>
      <div className="team-result-avatars">{sideHosts.map(h=><img key={h.actorId} src={h.avatarUrl||'/default-avatar.svg'} alt={h.name}/>)}</div>
      <span className="pk-crown">{isCancelled?'—':resultData.winner==='tie'?'⚖':<Crown aria-hidden="true"/>}</span>
      <strong>{side==='A'?t('s3.pk.teamArena.teamA'):t('s3.pk.teamArena.teamB')}</strong>
      <small className="pk-result-status">{isCancelled?t('s3.pk.arena.interrupted'):resultData.winner==='tie'?t('s3.pk.arena.tie'):resultData.winner===side?t('s3.pk.arena.winner'):t('s3.pk.arena.runnerUp')}</small>
      <span>{sideScore.toLocaleString(locale)}</span>
      <div className="team-result-roster">{sideHosts.map(h=><small key={h.actorId}>{h.name}: <b>{Number(contribMap.get(h.actorId)||0).toLocaleString(locale)}</b></small>)}</div>
      {topFanName&&<small>{t('s3.pk.arena.topSupporter',{name:topFanName})}</small>}
     </article>;
    })}
   </div>
   {renderPenaltySetup(isAr?'🔥 إرسال العقاب للفريق الخاسر':'🔥 Send Penalty to Losing Team')}
   <button onClick={()=>setDismissed(resultKey)}>{t('s3.pk.teamArena.continueLive')}</button>
  </section>;
 }

 const cameraOffLabel=team.media.status==='connected'?t('s3.pk.arena.cameraOff'):t('s3.pk.lobbyStage.connecting');
 const isComeback=Boolean(activity&&!activity.tie&&((boostA.active||boostB.active)||(remaining!==null&&remaining<=15)));

 return <>
  <section className="team-live-arena" aria-label={t('s3.pk.teamArena.arenaAria')}>
   <TeamPkStartEffect snapshot={s} now={now} broadcastId={broadcastId}/>
   {penaltyVisible?<PkPenaltyTopBar pkPenalty={pkPenalty} penaltyProposed={penaltyProposed} penaltyRunning={penaltyRunning} penaltyRemaining={penaltyRemaining} isHost={isHost} isLoserHost={isLoserHost} penaltyBusy={penaltyBusy} onAccept={()=>{void acceptPenalty();}} onReject={()=>{void rejectPenalty();}} onCancel={()=>{void clearPenalty();}} onClear={()=>{void clearPenalty();}} leftName={t('s3.pk.teamArena.teamA')} leftScore={teamA} rightName={t('s3.pk.teamArena.teamB')} rightScore={teamB} isAr={isAr} locale={locale}/>:<>
    <header data-final={isFinalClutch||undefined}>
     <span className="team-score-a" data-leading={leader==='A'||undefined} data-boosted={boostA.active||undefined} data-gift-hit={giftHit?.side==='A'||undefined}><small className="team-badge" data-team="A">A</small><b>{t('s3.pk.teamArena.teamA')}</b><strong>{teamA.toLocaleString(locale)}</strong></span>
     <b className="team-hud-clock">{isFinalClutch?`🔥 ${remaining}s`:s.state!=='battle'&&s.gathering?(s.replay?.state==='countdown'?t('s3.pk.teamArena.startingRound'):s.replay?.state==='requested'?t('s3.pk.teamArena.readyCountOfFour',{count:s.replay.readyActors?.length||0}):score.winner==='tie'?t('s3.pk.teamArena.drawRoundComplete'):t('s3.pk.teamArena.roundComplete')):remaining===null?t('s3.pk.teamArena.connecting2v2'):`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`}</b>
     <span className="team-score-b" data-leading={leader==='B'||undefined} data-boosted={boostB.active||undefined} data-gift-hit={giftHit?.side==='B'||undefined}><strong>{teamB.toLocaleString(locale)}</strong><b>{t('s3.pk.teamArena.teamB')}</b><small className="team-badge" data-team="B">B</small></span>
    </header>
    <PkBattleBar leftShare={teamAShare} leader={leader} isFinalClutch={isFinalClutch} leftBoost={boostA} rightBoost={boostB} combo={combo} activeBattle={s?.state==='battle'} isAr={isAr} locale={locale} className="team-pk-battle-bar"/>
   </>}
   {activity&&<small key={activity.key} className="pk-lead team-pk-lead" data-comeback={isComeback||undefined} role="status">{activity.tie?<span aria-hidden="true">＝</span>:<img src={activity.avatar||'/default-avatar.svg'} alt=""/>}<span className="pk-lead-copy"><strong>{activity.tie?t('s3.pk.arena.scoresLevel'):(activity.side==='A'?t('s3.pk.teamArena.teamA'):t('s3.pk.teamArena.teamB'))}</strong><span>{activity.tie?t('s3.pk.arena.battleIsOn'):isComeback?(isAr?'⚡ انقلاب الصدارة!':'🔥 Comeback Lead!'):t('s3.pk.arena.takesTheLead')}</span></span></small>}
   {giftFlight&&flightCat&&(flightCat.icon_url||flightCat.animation_asset_url)&&<div key={giftFlight.key} className="pk-gift-flight team-gift-flight" data-slot={giftFlight.slot} aria-label={t('s3.pk.arena.giftToAria',{name:giftFlight.name})}><GiftAsset url={flightCat.icon_url||flightCat.animation_asset_url} fallbackUrl={flightCat.icon_url} alt={flightCat.name_en||flightCat.name_ar||t('s3.pk.arena.giftAlt')} className="pk-gift-art"/>{giftFlight.multiplier===2&&<span className="pk-gift-mult-badge">2×</span>}</div>}
   <div className="team-live-grid">{['A1','B1','A2','B2'].map(slot=>{
    const h=s.hosts.find(x=>x.slot===slot);
    if(!h)return <article key={slot} data-slot={slot} data-team={slot[0]} data-empty="true">
     <div className="team-tile-top"><span className="team-badge" data-team={slot[0]}>{slot}</span></div>
     <div className="pk-camera-off team-camera-off"><span className="text-center opacity-90">{isAr?'مقعد شاغر — يمكنك دعوة لاعب':'Open seat — invite a player'}</span></div>
    </article>;
    const track=team.media.tracks.find(item=>item.broadcastId===h.broadcastId&&item.kind==='video'&&!item.muted);
    const contrib=contribMap.get(h.actorId)||0;
    const isMvp=mvpBySide[h.side]?.actorId===h.actorId;
    const isPrimary=h.broadcastId===broadcastId;
    return <article key={slot} data-primary={isPrimary||undefined} data-slot={slot} data-team={slot[0]} data-gift-hit={giftHit?.slot===slot||undefined}>
     <div className="team-tile-top">
      <span className="team-badge" data-team={slot[0]}>{slot}</span>
      {contrib>0&&<span className="team-tile-contrib">{isMvp&&<Crown size={11} className="inline mr-0.5 text-amber-300"/>}{contrib.toLocaleString(locale)}</span>}
     </div>
     {!isPrimary&&<>
      {track?.track?<BroadcastVideo track={track.track}/>:<div className="pk-camera-off team-camera-off"><img className="pk-avatar-backdrop" src={h.avatarUrl||'/default-avatar.svg'} alt=""/><img className="pk-avatar-portrait" data-team={slot[0]} src={h.avatarUrl||'/default-avatar.svg'} alt={h.name}/><span>{cameraOffLabel}</span></div>}
      <span className="team-tile-name">{h.name}</span>
     </>}
    </article>;
   })}</div>
   <TeamPkSupporters score={score}/>
   {s.state==='result'&&gatheringControls?React.cloneElement(gatheringControls,{extraButton:reopenResultBtn}):<div className="team-pk-toolbar" role="toolbar" aria-label={t('s3.pk.teamArena.controlsAria')}>
    {reopenResultBtn}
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
  </section>

  {showResultOverlay&&<section className="pk-result team-pk-result" dir={isAr?'rtl':'ltr'} role="dialog" aria-label={t('s3.pk.arena.resultAria')}>
   <button className="pk-close" onClick={()=>setDismissed(resultKey)} aria-label={t('s3.pk.arena.closeResultAria')}>×</button>
   <h2>{isCancelled?t('s3.pk.teamArena.roundEnded'):resultData.winner==='tie'?t('s3.pk.arena.sharedFinish'):t('s3.pk.teamArena.teamWins',{team:resultData.winner})}</h2>
   {isCancelled&&<p className="pk-result-reason">{t('s3.pk.arena.noTimedWinner')}</p>}
   <div className="pk-result-sides">
    {['A','B'].map(side=>{
     const sideHosts=(s.hosts||[]).filter(h=>h.side===side);
     const sideScore=Number(side==='A'?resultData.team_a:resultData.team_b)||0;
     const topFan=(side==='A'?topA:topB)[0];
     const topFanName=topFan?(identityFor({id:topFan.sender_id})?.name||t('s3.pk.teamSupporters.supporterFallback')):null;
     const medal=isCancelled?'none':resultData.winner==='tie'?'tie':resultData.winner===side?'gold':'silver';
     return <article key={side} data-medal={medal} data-team={side}>
      <div className="team-result-avatars">{sideHosts.map(h=><img key={h.actorId} src={h.avatarUrl||'/default-avatar.svg'} alt={h.name}/>)}</div>
      <span className="pk-crown">{isCancelled?'—':resultData.winner==='tie'?'⚖':<Crown aria-hidden="true"/>}</span>
      <strong>{side==='A'?t('s3.pk.teamArena.teamA'):t('s3.pk.teamArena.teamB')}</strong>
      <small className="pk-result-status">{isCancelled?t('s3.pk.arena.interrupted'):resultData.winner==='tie'?t('s3.pk.arena.tie'):resultData.winner===side?t('s3.pk.arena.winner'):t('s3.pk.arena.runnerUp')}</small>
      <span>{sideScore.toLocaleString(locale)}</span>
      <div className="team-result-roster">{sideHosts.map(h=><small key={h.actorId}>{h.name}: <b>{Number(contribMap.get(h.actorId)||0).toLocaleString(locale)}</b></small>)}</div>
      {topFanName&&<small>{t('s3.pk.arena.topSupporter',{name:topFanName})}</small>}
     </article>;
    })}
   </div>
   {renderPenaltySetup(isAr?'🔥 إرسال العقاب للفريق الخاسر':'🔥 Send Penalty to Losing Team')}
   <div className="team-pk-result-actions">
    {gatheringControls}
    <button type="button" onClick={()=>setDismissed(resultKey)}>{t('s3.pk.teamArena.continueLive')}</button>
   </div>
  </section>}
 </>;
}
