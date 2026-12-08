import RetainedDuelControls from './RetainedDuelControls';
import PkGatheringControls from './PkGatheringControls';
import {retainsDuel,retainedDuelRivalLeft} from '@/lib/pkGatheringView';
import React,{useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Crown,Flame} from 'lucide-react';
import {pkRoundCues} from '@/lib/livePkCues';
import {livePk,pkMessage} from '@/lib/livePk';
import {PK_PENALTY_PRESETS,evaluateLeadChange} from '@/lib/pkPenalty';
import BroadcastVideo from './BroadcastVideo';
import {GiftAsset} from '@/components/room/GiftPanel';
import PkStartEffect from './PkStartEffect';
import TeamPkAssembly from './TeamPkAssembly';
import './live-pk.css';
const EMPTY_SIDES=[];
export default function LivePkArena({pk,broadcastId,user,isHost,sourceProgress,entryTarget,onEntryOpen,teamActive=false,guestCount=0,onClearGuests,pkPenalty=null,onPkPenalty,openLobbySignal=0}){
 const {t,i18n}=useTranslation(),locale=i18n.resolvedLanguage||i18n.language||undefined;
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const [openPlayers,setOpenPlayers]=useState(false);
 const [detail,setDetail]=useState(null),[dismissed,setDismissed]=useState(null),[now,setNow]=useState(Date.now()),[localError,setLocalError]=useState('');
 const [penaltyTitle,setPenaltyTitle]=useState(''),[penaltyDuration,setPenaltyDuration]=useState(120),[penaltyBusy,setPenaltyBusy]=useState(false);
 const navigate=useNavigate(),sounds=useRef(new Map()),previousLeader=useRef({round:null,leader:null,announcedAt:0}),[activity,setActivity]=useState('');
 const seenGifts=useRef(new Set()),[gift,setGift]=useState(null),[scoreHit,setScoreHit]=useState(null);
 const serverNow=pk.serverNow;
 const state=pk.state,s=state?.session,sides=state?.sides||EMPTY_SIDES,own=sides.find(p=>p.broadcast_id===broadcastId),rival=sides.find(p=>p.broadcast_id!==broadcastId);
 const rivalLeft=retainedDuelRivalLeft(state,broadcastId);
 const visibleSides=[own,rival].filter(Boolean);
 const active=['setup','countdown','battle'].includes(s?.state)||retainsDuel(state,broadcastId),remaining=s?.ends_at?Math.max(0,Math.ceil((Date.parse(s.ends_at)-now)/1000)):0;
 useEffect(()=>{const timer=setInterval(()=>setNow(serverNow()),250);return()=>clearInterval(timer);},[serverNow]);
 useEffect(()=>{for(const name of ['last-seconds'])sounds.current.set(name,new Audio('/sounds/pk-audio/'+name+'.mp3'));const map=sounds.current;return()=>{for(const audio of map.values()){audio.pause();audio.removeAttribute('src');audio.load();}};},[]);
 useEffect(()=>{
  for(const cue of pkRoundCues(s,now)){if(cue==='haptic')navigator.vibrate?.(70);else void sounds.current.get('last-seconds')?.play().catch(()=>{});}
 },[s,now,remaining]);
 useEffect(()=>{
  if(s?.state!=='battle'||sides.length!==2){previousLeader.current={round:s?.id,leader:null,announcedAt:0};setActivity('');return;}
  const lead=sides[0].score===sides[1].score?null:sides[0].score>sides[1].score?sides[0]:sides[1],leader=lead?.side||'tie';
  const {nextState,changed}=evaluateLeadChange({previous:previousLeader.current,roundId:s.id,active:true,leaderKey:leader});
  previousLeader.current=nextState;
  if(changed)setActivity({key:nextState.announcedAt,name:lead?.name,avatar:lead?.avatar_url,tie:!lead});
 },[s?.id,s?.state,sides]);
 useEffect(()=>{if(!activity)return;const timer=setTimeout(()=>setActivity(''),2600);return()=>clearTimeout(timer);},[activity]);
 useEffect(()=>{const fresh=(state?.recent_gifts||[]).filter(g=>!seenGifts.current.has(g.sent_gift_id));for(const g of fresh)seenGifts.current.add(g.sent_gift_id);while(seenGifts.current.size>200)seenGifts.current.delete(seenGifts.current.values().next().value);if(fresh.length){const latest=fresh.at(-1);setGift(latest);setScoreHit({key:latest.sent_gift_id,side:latest.side});}},[state?.recent_gifts]);
 useEffect(()=>{if(!gift)return;const timer=setTimeout(()=>setGift(null),2400);return()=>clearTimeout(timer);},[gift]);
 useEffect(()=>{if(!scoreHit)return;const timer=setTimeout(()=>setScoreHit(null),1100);return()=>clearTimeout(timer);},[scoreHit]);
 useEffect(()=>{
  if(isHost&&s?.state==='battle'&&pkPenalty?.ends_at&&onPkPenalty){void onPkPenalty({clear:true});}
 },[isHost,s?.state,pkPenalty?.ends_at,onPkPenalty]);
 if(!state?.enabled)return null;
 const openDetail=value=>{setLocalError('');setDetail(value);};
 const send=(action,payload={})=>pk.command(action,{...(s?{pkId:s.id}:{}),...payload});
 const watch=async()=>{try{await livePk('read',{broadcastId:rival.broadcast_id});navigate('/live/'+rival.broadcast_id);openDetail(null);}catch(e){setLocalError(pkMessage(e));}};
 const camera=pk.rival.tracks.find(track=>track.kind==='video'&&!track.muted);
 const penaltyActive=Boolean(pkPenalty?.ends_at&&Date.parse(pkPenalty.ends_at)>now);
 const penaltyRemaining=penaltyActive?Math.max(0,Math.ceil((Date.parse(pkPenalty.ends_at)-now)/1000)):0;
 const winnerSide=s?.result&&s.state!=='cancelled'&&s.result.winner!=='tie'?sides.find(x=>x.side===s.result.winner):null;
 const loserSide=winnerSide?sides.find(x=>x.side!==winnerSide.side):null;
 const launchPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy||!winnerSide)return;
  const chosen=penaltyTitle.trim()||(isAr?PK_PENALTY_PRESETS[0].ar:PK_PENALTY_PRESETS[0].en);
  setPenaltyBusy(true);
  try{
   const res=await onPkPenalty({pkId:s.id,title:chosen,durationSeconds:penaltyDuration,winnerName:winnerSide.name||'',loserName:loserSide?.name||''});
   if(res)setDismissed(s.id);
  }finally{setPenaltyBusy(false);}
 };
 const clearPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy)return;
  setPenaltyBusy(true);
  try{await onPkPenalty({clear:true});}finally{setPenaltyBusy(false);}
 };
 const ownScore=Number(own?.score||0),rivalScore=Number(rival?.score||0),totalScore=ownScore+rivalScore;
 const ownShare=totalScore<=0?50:Math.max(8,Math.min(92,(ownScore/totalScore)*100));
 const isFinalClutch=s?.state==='battle'&&remaining<=10&&remaining>0;
 return <>
  <PkStartEffect id={s?.id} state={s?.state} startsAt={s?.starts_at} now={now}/>
  <TeamPkAssembly openPlayers={openPlayers} onPlayersOpened={()=>setOpenPlayers(false)} entryTarget={entryTarget} onEntryOpen={onEntryOpen} broadcastId={broadcastId} user={user} isHost={isHost} enabled={state?.enabled} sourceProgress={sourceProgress} pk={pk} active={active||teamActive} guestCount={guestCount} onClearGuests={onClearGuests} openLobbySignal={openLobbySignal}/>
  {s?.state==='invited'&&<section className="pk-invite" aria-label={t('s3.pk.arena.invitationAria')}><strong>{s.invited_by===user.id?t('s3.pk.arena.challengeSent'):t('s3.pk.arena.challengeReceived')}</strong><span>{t('s3.pk.arena.inviteSummary',{name:rival?.name||'',minutes:s.duration_seconds/60,seconds:Math.max(0,Math.ceil((Date.parse(s.invite_until)-now)/1000))})}</span>{isHost&&(s.invited_by===user.id?<button disabled={pk.busy} onClick={()=>send('cancel')}>{t('s3.pk.arena.cancel')}</button>:<><button className="pk-accept-action" disabled={pk.busy} onClick={()=>send('accept')}>{t('s3.pk.arena.accept')}</button><button className="pk-decline-action" disabled={pk.busy} onClick={()=>send('decline')}>{t('s3.pk.arena.decline')}</button></>)}</section>}
  {active&&<section className="pk-arena" aria-label={t('s3.pk.arena.arenaAria')}>
   <div className="pk-hud" data-final={isFinalClutch||undefined}><strong>⚔ {isFinalClutch?t('s3.pk.arena.finalTen'):t('s3.pk.arena.pkBadge')}</strong><span>{s.state==='setup'?t('s3.pk.arena.setupStatus'):s.state==='countdown'&&now<Date.parse(s.starts_at)?Math.max(1,Math.ceil((Date.parse(s.starts_at)-now)/1000)):Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')}</span><small>{t('s3.pk.arena.durationMinutes',{minutes:s.duration_seconds/60})}</small></div>
   <div className="pk-score" data-final={isFinalClutch||undefined}>{visibleSides.map(side=><button key={side.side} data-gift-hit={scoreHit?.side===side.side||undefined} onClick={()=>openDetail(side.side)}><img className="pk-score-avatar" src={side.avatar_url||'/default-avatar.svg'} alt=""/><span>{side.name}</span><strong>{Number(side.score).toLocaleString(locale)}</strong></button>)}</div>
   {s.state==='battle'&&visibleSides.length===2&&<div className="pk-battle-bar" data-final={isFinalClutch||undefined} style={{'--split':`${ownShare.toFixed(1)}%`}} aria-hidden="true"><span className="pk-battle-fill-a"/><span className="pk-battle-spark">⚡</span><span className="pk-battle-fill-b"/></div>}
   <div className="pk-rival-video" data-gift-hit={rival&&scoreHit?.side===rival.side||undefined}>{rivalLeft?<div className="pk-camera-off" role="status">{t('s3.pk.arena.openSeatAddHost')}</div>:<>{camera?<BroadcastVideo track={camera.track}/>:<div className="pk-camera-off"><img className="pk-avatar-backdrop" src={rival?.avatar_url||'/default-avatar.svg'} alt=""/><img className="pk-avatar-portrait" src={rival?.avatar_url||'/default-avatar.svg'} alt={rival?.name||t('s3.pk.arena.competitor')}/><span>{rival?.unavailable_since?t('s3.pk.arena.away'):pk.rival.status==='connected'&&pk.rival.cameraOff?t('s3.pk.arena.cameraOff'):t('s3.pk.arena.reconnecting')}</span></div>}<button className="pk-rival-open" aria-label={t('s3.pk.arena.viewRivalAria',{name:rival?.name||''})} onClick={()=>openDetail('rival')}/><button className="pk-rival-identity" onClick={()=>openDetail('rival')}><img src={rival?.avatar_url||'/default-avatar.svg'} alt=""/>{rival?.name}</button>{pk.rival.status!=='connected'&&<div className="pk-reconnecting" role="status">{rival?.unavailable_since?t('s3.pk.arena.competitorAwayTimer'):t('s3.pk.arena.reconnectingRival')} <button onClick={()=>pk.retryMedia()}>{t('s3.pk.arena.retry')}</button></div>}{pk.rival.audioBlocked&&<button className="pk-enable-audio" onClick={pk.startAudio}>{t('s3.pk.arena.enableRivalSound')}</button>}</>}</div>
   {s.state==='battle'&&<div className="pk-supporters">{visibleSides.map(side=><button key={side.side} data-stack={side.supporters.length>2||undefined} onClick={()=>openDetail(side.side)} aria-label={t('s3.pk.arena.supportersOfAria',{name:side.name||''})}>{side.supporters.slice(0,3).map((p,i)=><span className="pk-supporter-avatar" key={p.sender_id}><img src={p.avatar_url||'/default-avatar.svg'} alt={p.name}/><small aria-label={t('s3.pk.arena.rankAria',{rank:i+1})}>{['🥇','🥈','🥉'][i]}</small></span>)}{side.supporters.length===1&&<span className="pk-supporter-name">{side.supporters[0].name}</span>}{!side.supporters.length&&<small>{t('s3.pk.arena.supporters')}</small>}{side.supporters.length>3&&<small className="pk-supporter-more">+{side.supporters.length-3}</small>}</button>)}</div>}
   {activity&&<small key={activity.key} className="pk-lead" role="status">{activity.tie?<span aria-hidden="true">＝</span>:<img src={activity.avatar||'/default-avatar.svg'} alt=""/>}<span className="pk-lead-copy"><strong>{activity.tie?t('s3.pk.arena.scoresLevel'):activity.name}</strong><span>{activity.tie?t('s3.pk.arena.battleIsOn'):t('s3.pk.arena.takesTheLead')}</span></span></small>}
   {gift&&<div key={gift.sent_gift_id} className="pk-gift-flight" data-target={gift.side===own?.side?'primary':'rival'} aria-label={t('s3.pk.arena.giftToAria',{name:sides.find(p=>p.side===gift.side)?.name||''})}><GiftAsset url={gift.icon_url||gift.animation_asset_url} fallbackUrl={gift.icon_url} alt={gift.name_en||gift.name_ar||t('s3.pk.arena.giftAlt')} className="pk-gift-art"/></div>}
   {s.state==='setup'&&<div className="pk-setup pk-ready-bar" aria-label={t('s3.pk.arena.battlePrepAria')}><div className="pk-ready-pair" aria-live="polite">{visibleSides.map(side=><div key={side.side} data-ready={side.ready||undefined}><img src={side.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{side.name}</strong><small>{side.ready?t('s3.pk.arena.readyConfirmed'):t('s3.pk.arena.waiting')}</small></span></div>)}</div>{isHost&&<><button className="pk-primary-action pk-ready-action" disabled={pk.busy||own?.ready||pk.rival.status!=='connected'} onClick={()=>send('ready',{revision:s.revision})}>{own?.ready?t('s3.pk.arena.ownReadyDone'):t('s3.pk.arena.readyConfirmed')}</button>{s.unified_lobby&&(!state?.gathering||state.gathering.mode==='team2v2')&&<button className="pk-primary-action" disabled={pk.busy} onClick={async()=>{if(await send('lobby_add_players',{revision:s.revision}))setOpenPlayers(true);}}>{t('s3.pk.arena.addPlayers')}</button>}<PkGatheringControls pk={pk} broadcastId={broadcastId}/>{!state?.gathering&&<button className="pk-cancel-action" disabled={pk.busy} onClick={()=>send('cancel')} aria-label={t('s3.pk.arena.cancelPkAria')}>×</button>}</>}<small className="pk-setup-expiry">{t('s3.pk.arena.setupExpiry',{seconds:Math.max(0,Math.ceil((Date.parse(s.setup_until)-now)/1000)),minutes:s.duration_seconds/60})}</small></div>}
  </section>}
  {s?.result&&dismissed!==s.id&&<section className="pk-result" dir={isAr?'rtl':'ltr'} role="dialog" aria-label={t('s3.pk.arena.resultAria')}><button className="pk-close" onClick={()=>setDismissed(s.id)} aria-label={t('s3.pk.arena.closeResultAria')}>×</button><h2>{s.state==='cancelled'?(['cancel','broadcast_closed'].includes(s.result.reason)?t('s3.pk.arena.leftBattle'):t('s3.pk.arena.battleStopped')):s.result.winner==='tie'?t('s3.pk.arena.sharedFinish'):t('s3.pk.arena.battleComplete')}</h2>{s.state==='cancelled'&&<p className="pk-result-reason">{s.result.reason==='cancel'?t('s3.pk.arena.reasonCreatorEnded'):s.result.reason==='broadcast_closed'?t('s3.pk.arena.reasonLiveEnded'):t('s3.pk.arena.reasonCouldNotContinue')} {t('s3.pk.arena.noTimedWinner')}</p>}<div className="pk-result-sides">{sides.map(side=>{const outcomeLabel=s.state==='cancelled'?t('s3.pk.arena.interrupted'):s.result.winner==='tie'?t('s3.pk.arena.tie'):s.result.winner===side.side?t('s3.pk.arena.winner'):t('s3.pk.arena.runnerUp');return <article key={side.side} data-medal={s.result.winner==='tie'?'tie':s.result.winner===side.side?'gold':s.state==='cancelled'?'none':'silver'}><img src={side.avatar_url||'/default-avatar.svg'} alt=""/><span className="pk-crown" aria-label={outcomeLabel}>{s.state==='cancelled'?'—':s.result.winner==='tie'?'⚖':<Crown aria-hidden="true"/>}</span><strong>{side.name}</strong><small className="pk-result-status">{outcomeLabel}</small><span>{Number(side.score).toLocaleString(locale)}</span>{side.supporters[0]&&<small>{t('s3.pk.arena.topSupporter',{name:side.supporters[0].name})}</small>}</article>;})}</div>{isHost&&winnerSide&&typeof onPkPenalty==='function'&&<div className="pk-penalty-setup">
   <div className="pk-penalty-setup-head">
    <strong><Flame size={15}/><span>{isAr?'مرحلة العقاب للفائز':'Winner’s Penalty Phase'}</span></strong>
    <div className="pk-duration-pills">{[60,120,180].map(sec=><button key={sec} type="button" className="pk-duration-pill" aria-pressed={penaltyDuration===sec} disabled={penaltyBusy} onClick={()=>setPenaltyDuration(sec)}>{isAr?`${sec/60} د`:`${sec/60}m`}</button>)}</div>
   </div>
   <div className="pk-penalty-chips">{PK_PENALTY_PRESETS.map(p=>{const label=isAr?p.ar:p.en;const chosen=penaltyTitle===label;return <button key={p.id} type="button" className="pk-penalty-chip" aria-pressed={chosen} disabled={penaltyBusy} onClick={()=>setPenaltyTitle(chosen?'':label)}>{label}</button>;})}</div>
   <input className="pk-penalty-input" type="text" maxLength={100} value={penaltyTitle} onChange={e=>setPenaltyTitle(e.target.value)} placeholder={isAr?'أو اكتب تحدي العقاب الخاص بك...':'Or type a custom penalty challenge...'}/>
   <button type="button" className="pk-penalty-start-btn" disabled={penaltyBusy} onClick={()=>{void launchPenalty();}}>{penaltyBusy?(isAr?'جاري التفعيل...':'Starting...'):(isAr?'🔥 بدء مرحلة العقاب':'🔥 Start Penalty Phase')}</button>
  </div>}{isHost&&pk.state?.gathering?<PkGatheringControls pk={pk} broadcastId={broadcastId}/>:isHost&&rival&&<button disabled={pk.busy} onClick={()=>pk.command('invite',{rivalId:rival.broadcast_id,duration:s.duration_seconds})}>{t('s3.pk.arena.requestRematch')}</button>}</section>}
  {penaltyActive&&<aside className="pk-penalty-banner" dir={isAr?'rtl':'ltr'} role="status" aria-label={isAr?'مرحلة العقاب':'PK Penalty Phase'}>
   <div className="pk-penalty-banner-top">
    <span className="pk-penalty-badge"><Flame size={14}/>{isAr?'مرحلة العقاب النشطة':'PENALTY PHASE'}</span>
    <span className="pk-penalty-timer">{Math.floor(penaltyRemaining/60)}:{String(penaltyRemaining%60).padStart(2,'0')}</span>
   </div>
   <p className="pk-penalty-title">{pkPenalty.title}</p>
   {(pkPenalty.winner_name||pkPenalty.loser_name)&&<div className="pk-penalty-meta">👑 {pkPenalty.winner_name||'—'} • {isAr?'التحدي على':'Challenge on'} {pkPenalty.loser_name||'—'}</div>}
   {isHost&&<div className="pk-penalty-actions">
    <button type="button" disabled={penaltyBusy} onClick={()=>{void clearPenalty();}}>{isAr?'إنهاء العقاب':'End Penalty'}</button>
    {rival&&<button type="button" disabled={pk.busy||penaltyBusy} onClick={()=>{void clearPenalty();void pk.command('invite',{rivalId:rival.broadcast_id,duration:s?.duration_seconds||180});}}>{isAr?'جولة PK جديدة':'Rematch PK'}</button>}
   </div>}
  </aside>}
  {isHost&&retainsDuel(state,broadcastId)&&dismissed===s.id&&<RetainedDuelControls pk={pk} broadcastId={broadcastId}/>}
  {!isHost&&s?.result&&dismissed===s.id&&<button className="pk-last-result" onClick={()=>setDismissed(null)}>{t('s3.pk.arena.lastBattle')}</button>}
  {detail&&<section className="pk-panel" role="dialog" aria-label={t('s3.pk.arena.participantAria')}><button className="pk-close" onClick={()=>openDetail(null)} aria-label={t('s3.pk.arena.closeParticipantAria')}>×</button>{detail==='rival'?<><h2>{rival?.name}</h2><button onClick={()=>navigate('/user/'+(rival.profile_id||rival.host_id))}>{t('s3.pk.arena.viewProfile')}</button><button onClick={watch}>{t('s3.pk.arena.watchTheirLive')}</button>{localError&&<p role="alert">{localError}</p>}</>:<><h2>{t('s3.pk.arena.sideSupportersTitle',{name:sides.find(p=>p.side===detail)?.name||''})}</h2>{sides.find(p=>p.side===detail)?.supporters.map((p,i)=><p className="pk-supporter-row" key={p.sender_id}><span>{i+1}.</span><img src={p.avatar_url||'/default-avatar.svg'} alt=""/><span>{p.name}</span> <strong>{Number(p.contribution).toLocaleString(locale)} <small>{t('s3.pk.arena.coins')}</small></strong></p>)}</>}</section>}
 </>;
}
