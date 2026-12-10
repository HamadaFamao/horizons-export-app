import RetainedDuelControls from './RetainedDuelControls';
import PkGatheringControls from './PkGatheringControls';
import {retainsDuel,retainedDuelRivalLeft} from '@/lib/pkGatheringView';
import React,{useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Crown,Flame} from 'lucide-react';
import {pkRoundCues} from '@/lib/livePkCues';
import {livePk,pkMessage} from '@/lib/livePk';
import {PK_PENALTY_PRESETS,evaluateLeadChange,isPenaltyVisible,nextPenaltyAfterReject,shouldShowPkResult} from '@/lib/pkPenalty';
import {computeGiftCombo,getSideBoostState,playPkBoostSound} from '@/lib/pkBoost';
import PkBattleBar from './PkBattleBar';
import PkPenaltyTopBar from './PkPenaltyTopBar';
import {primeTeamPkStartSound} from '@/lib/teamPkStartCue';
import BroadcastVideo from './BroadcastVideo';
import {GiftAsset} from '@/components/room/GiftPanel';
import PkStartEffect from './PkStartEffect';
import TeamPkAssembly from './TeamPkAssembly';
import './live-pk.css';
const EMPTY_SIDES=[];
export default function LivePkArena({pk,broadcastId,user,isHost,sourceProgress,entryTarget,onEntryOpen,teamActive=false,guestCount=0,onClearGuests,pkPenalty=null,onPkPenalty,openLobbySignal=0}){
 const {t,i18n}=useTranslation(),locale=i18n.resolvedLanguage||i18n.language||undefined;
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const [addPlayersSignal,setAddPlayersSignal]=useState(0);
 const serverNow=pk.serverNow;
 const [detail,setDetail]=useState(null),[dismissed,setDismissed]=useState(null),[now,setNow]=useState(()=>serverNow()),[localError,setLocalError]=useState('');
 const [penaltyTitle,setPenaltyTitle]=useState(''),[penaltyDuration,setPenaltyDuration]=useState(120),[penaltyBusy,setPenaltyBusy]=useState(false);
 const navigate=useNavigate(),sounds=useRef(new Map()),previousLeader=useRef({round:null,leader:null,announcedAt:0}),[activity,setActivity]=useState('');
 const seenGifts=useRef(new Set()),[gift,setGift]=useState(null),[scoreHit,setScoreHit]=useState(null),autoDismissedPenalty=useRef(''),rivalTileRef=useRef(null);
 const state=pk.state,s=state?.session,sides=state?.sides||EMPTY_SIDES,own=sides.find(p=>p.broadcast_id===broadcastId),rival=sides.find(p=>p.broadcast_id!==broadcastId);
 const rivalLeft=retainedDuelRivalLeft(state,broadcastId);
 const visibleSides=[own,rival].filter(Boolean);
 const active=['setup','countdown','battle'].includes(s?.state)||retainsDuel(state,broadcastId),remaining=s?.ends_at?Math.max(0,Math.ceil((Date.parse(s.ends_at)-now)/1000)):0;
 const ownScore=Number(own?.score||0),rivalScore=Number(rival?.score||0),totalScore=ownScore+rivalScore;
 const ownShare=totalScore<=0?50:Math.max(8,Math.min(92,(ownScore/totalScore)*100));
 const visualLeader=ownScore===rivalScore?'tie':ownScore>rivalScore?'A':'B';
 const ownBoost=getSideBoostState({score:ownScore,boostUntil:own?.boost_until,boostStep:own?.boost_step,nextTarget:own?.next_boost_target,now});
 const rivalBoost=getSideBoostState({score:rivalScore,boostUntil:rival?.boost_until,boostStep:rival?.boost_step,nextTarget:rival?.next_boost_target,now});
 const rawCombo=computeGiftCombo({recentGifts:state?.recent_gifts,now});
 const combo=rawCombo?{...rawCombo,visualSide:rawCombo.side===own?.side?'A':'B'}:null;
 const isFinalClutch=s?.state==='battle'&&remaining<=10&&remaining>0;
 const prevBoostRef=useRef({roundId:null,a:false,b:false});
 useEffect(()=>{
  const roundKey=s?.id||null;
  const aOn=Boolean(s?.state==='battle'&&ownBoost.active);
  const bOn=Boolean(s?.state==='battle'&&rivalBoost.active);
  const prev=prevBoostRef.current;
  if(prev.roundId===roundKey&&((!prev.a&&aOn)||(!prev.b&&bOn)))playPkBoostSound();
  prevBoostRef.current={roundId:roundKey,a:aOn,b:bOn};
 },[s?.id,s?.state,ownBoost.active,rivalBoost.active]);
 useEffect(()=>{setNow(serverNow());const ms=s?.state==='countdown'?250:1000;const timer=setInterval(()=>setNow(serverNow()),ms);return()=>clearInterval(timer);},[serverNow,s?.state,s?.starts_at,s?.ends_at]);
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
 const penaltyVisible=isPenaltyVisible(pkPenalty,now);
 useEffect(()=>{
  const tile=rivalTileRef.current;
  const page=tile?.closest?.('.broadcast-page');
  if(!tile||!page||!active)return undefined;
  let frame;
  const syncGeom=()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
    const pr=page.getBoundingClientRect(),tr=tile.getBoundingClientRect();
    if(tr.width>0&&tr.height>0){
     page.style.setProperty('--pk-video-top',Math.round(tr.top-pr.top)+'px');
     page.style.setProperty('--pk-video-h',Math.round(tr.height)+'px');
    }
   });
  };
  const ro=new ResizeObserver(syncGeom);
  ro.observe(tile);ro.observe(page);
  window.addEventListener('resize',syncGeom);
  syncGeom();
  return()=>{cancelAnimationFrame(frame);ro.disconnect();window.removeEventListener('resize',syncGeom);page.style.removeProperty('--pk-video-top');page.style.removeProperty('--pk-video-h');};
 },[active,s?.state,pkPenalty?.status]);
 useEffect(()=>{setDismissed(null);setPenaltyTitle('');setPenaltyBusy(false);autoDismissedPenalty.current='';},[s?.id]);
 useEffect(()=>{
  if(s?.id&&penaltyVisible&&pkPenalty?.pk_id===s.id){
   const key=`${pkPenalty.pk_id}:${pkPenalty.rejected_count||0}:${pkPenalty.status||''}`;
   if(autoDismissedPenalty.current!==key){autoDismissedPenalty.current=key;setDismissed(s.id);}
  }
 },[s?.id,penaltyVisible,pkPenalty?.pk_id,pkPenalty?.rejected_count,pkPenalty?.status]);
 useEffect(()=>{
  if(isHost&&s?.state==='battle'&&penaltyVisible&&onPkPenalty){void onPkPenalty({clear:true,pkId:s.id});}
 },[isHost,s?.state,s?.id,penaltyVisible,onPkPenalty]);
 if(!state?.enabled)return null;
 const openDetail=value=>{setLocalError('');setDetail(value);};
 const send=(action,payload={})=>pk.command(action,{...(s?{pkId:s.id}:{}),...payload});
 const watch=async()=>{try{await livePk('read',{broadcastId:rival.broadcast_id});navigate('/live/'+rival.broadcast_id);openDetail(null);}catch(e){setLocalError(pkMessage(e));}};
 const camera=pk.rival.tracks.find(track=>track.kind==='video'&&!track.muted);
 const penaltyProposed=penaltyVisible&&pkPenalty?.status==='proposed';
 const penaltyRunning=penaltyVisible&&!penaltyProposed;
 const penaltyRemaining=penaltyRunning?Math.max(0,Math.ceil((Date.parse(pkPenalty.ends_at)-now)/1000)):0;
 const winnerSide=s?.result&&s.state!=='cancelled'&&s.result.winner!=='tie'?sides.find(x=>x.side===s.result.winner):null;
 const loserSide=winnerSide?sides.find(x=>x.side!==winnerSide.side):null;
 const isWinnerHost=Boolean(isHost&&winnerSide&&winnerSide.host_id===user.id);
 const isLoserHost=Boolean(isHost&&Array.isArray(pkPenalty?.loser_host_ids)&&pkPenalty.loser_host_ids.includes(user.id));
 const launchPenalty=async()=>{
  if(!isWinnerHost||!onPkPenalty||penaltyBusy)return;
  const presets=PK_PENALTY_PRESETS.map(p=>isAr?p.ar:p.en);
  const chosen=penaltyTitle.trim()||presets[0];
  const presetIndex=presets.indexOf(chosen);
  setPenaltyBusy(true);
  try{
   const res=await onPkPenalty({pkId:s.id,penaltyAction:'propose',title:chosen,durationSeconds:penaltyDuration,winnerName:winnerSide.name||'',loserName:loserSide?.name||'',loserHostIds:loserSide?.host_id?[loserSide.host_id]:[],presetIndex});
   if(res)setDismissed(s.id);
  }finally{setPenaltyBusy(false);}
 };
 const acceptPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy||!pkPenalty)return;
  setPenaltyBusy(true);
  try{await onPkPenalty({penaltyAction:'accept',pkId:pkPenalty.pk_id||s?.id});}finally{setPenaltyBusy(false);}
 };
 const rejectPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy||!pkPenalty)return;
  const next=nextPenaltyAfterReject(pkPenalty,isAr);
  setPenaltyBusy(true);
  try{await onPkPenalty({penaltyAction:'reject',pkId:pkPenalty.pk_id||s?.id,...next});}finally{setPenaltyBusy(false);}
 };
 const clearPenalty=async()=>{
  if(!isHost||!onPkPenalty||penaltyBusy)return;
  setPenaltyBusy(true);
  try{await onPkPenalty({clear:true,pkId:pkPenalty?.pk_id||s?.id});}finally{setPenaltyBusy(false);}
 };
 const rematchFromPenalty=async()=>{
  if(pk.busy||penaltyBusy)return;
  void clearPenalty();
  const g=pk.state?.gathering;
  if(g){
   const res=await pk.command('gather_next',{gatheringId:g.id,gatheringRevision:g.revision});
   if(res?.replacementId)window.dispatchEvent(new CustomEvent('famo:team-pk-replacement',{detail:{broadcastId,pkId:res.replacementId,openPlayers:false}}));
  }else if(rival){
   await pk.command('lobby_invite',{rivalId:rival.broadcast_id,duration:s?.duration_seconds||180});
  }
 };
 const cancelReason=s?.result?.reason||s?.reason;
 const isComeback=Boolean(activity&&!activity.tie&&((ownBoost.active||rivalBoost.active)||remaining<=15));
 const declinedInvite=s?.state==='cancelled'&&!s?.starts_at&&['decline','invitation_expired'].includes(cancelReason)&&s?.invited_by===user.id?{id:s.id,reason:cancelReason,name:rival?.name||''}:null;
 return <>
  <PkStartEffect id={s?.id} state={s?.state} startsAt={s?.starts_at} now={now}/>
  <TeamPkAssembly declinedInvite={declinedInvite} addPlayersSignal={addPlayersSignal} teamActive={teamActive} entryTarget={entryTarget} onEntryOpen={onEntryOpen} broadcastId={broadcastId} user={user} isHost={isHost} enabled={state?.enabled} sourceProgress={sourceProgress} pk={pk} active={active||teamActive} guestCount={guestCount} onClearGuests={onClearGuests} openLobbySignal={openLobbySignal}/>
  {s?.state==='invited'&&<section className="pk-invite" aria-label={t('s3.pk.arena.invitationAria')}><strong>{s.invited_by===user.id?t('s3.pk.arena.challengeSent'):t('s3.pk.arena.challengeReceived')}</strong><span>{t('s3.pk.arena.inviteSummary',{name:rival?.name||'',minutes:s.duration_seconds/60,seconds:Math.max(0,Math.ceil((Date.parse(s.invite_until)-now)/1000))})}</span>{isHost&&(s.invited_by===user.id?<button disabled={pk.busy} onClick={()=>send('cancel')}>{t('s3.pk.arena.cancel')}</button>:<><button className="pk-accept-action" disabled={pk.busy} onClick={()=>send('accept')}>{t('s3.pk.arena.accept')}</button><button className="pk-decline-action" disabled={pk.busy} onClick={()=>send('decline')}>{t('s3.pk.arena.decline')}</button></>)}</section>}
  {(active||penaltyVisible)&&<section className={'pk-arena'+(penaltyVisible&&!active?' pk-arena-penalty-only':'')} aria-label={t('s3.pk.arena.arenaAria')}>
   {penaltyVisible?<PkPenaltyTopBar pkPenalty={pkPenalty} penaltyProposed={penaltyProposed} penaltyRunning={penaltyRunning} penaltyRemaining={penaltyRemaining} isHost={isHost} isLoserHost={isLoserHost} penaltyBusy={penaltyBusy} onAccept={()=>{void acceptPenalty();}} onReject={()=>{void rejectPenalty();}} onCancel={()=>{void clearPenalty();}} onClear={()=>{void clearPenalty();}} onRematch={rival?()=>{void rematchFromPenalty();}:undefined} leftName={own?.name||'A'} leftScore={ownScore} rightName={rival?.name||'B'} rightScore={rivalScore} isAr={isAr} locale={locale}/>:active&&<>
    <div className="pk-hud" data-final={isFinalClutch||undefined}><strong>⚔ {isFinalClutch?t('s3.pk.arena.finalTen'):t('s3.pk.arena.pkBadge')}</strong><span>{s.state==='setup'?t('s3.pk.arena.setupStatus'):s.state==='countdown'&&now<Date.parse(s.starts_at)?Math.max(1,Math.ceil((Date.parse(s.starts_at)-now)/1000)):Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')}</span><small>{t('s3.pk.arena.durationMinutes',{minutes:s.duration_seconds/60})}</small></div>
    <div className="pk-score" data-final={isFinalClutch||undefined}>{visibleSides.map((side,idx)=>{const isOwnSide=idx===0;const leading=(isOwnSide&&visualLeader==='A')||(!isOwnSide&&visualLeader==='B');const boosted=isOwnSide?ownBoost.active:rivalBoost.active;return <button key={side.side} data-leading={leading||undefined} data-boosted={boosted||undefined} data-gift-hit={scoreHit?.side===side.side||undefined} onClick={()=>openDetail(side.side)}><img className="pk-score-avatar" src={side.avatar_url||'/default-avatar.svg'} alt=""/><span>{side.name}</span><strong>{Number(side.score).toLocaleString(locale)}</strong></button>;})}</div>
    {visibleSides.length===2&&<PkBattleBar leftShare={ownShare} leader={visualLeader} isFinalClutch={isFinalClutch} leftBoost={ownBoost} rightBoost={rivalBoost} combo={combo} activeBattle={s?.state==='battle'} isAr={isAr} locale={locale}/>}
   </>}
   {active&&<>
    <div ref={rivalTileRef} className="pk-rival-video" data-gift-hit={rival&&scoreHit?.side===rival.side||undefined}>{rivalLeft?<div className="pk-camera-off" role="status">{t('s3.pk.arena.openSeatAddHost')}</div>:<>{camera?<BroadcastVideo track={camera.track}/>:<div className="pk-camera-off"><img className="pk-avatar-backdrop" src={rival?.avatar_url||'/default-avatar.svg'} alt=""/><img className="pk-avatar-portrait" src={rival?.avatar_url||'/default-avatar.svg'} alt={rival?.name||t('s3.pk.arena.competitor')}/><span>{rival?.unavailable_since?t('s3.pk.arena.away'):pk.rival.status==='connected'&&pk.rival.cameraOff?t('s3.pk.arena.cameraOff'):t('s3.pk.arena.reconnecting')}</span></div>}<button className="pk-rival-open" aria-label={t('s3.pk.arena.viewRivalAria',{name:rival?.name||''})} onClick={()=>openDetail('rival')}/><button className="pk-rival-identity" onClick={()=>openDetail('rival')}><img src={rival?.avatar_url||'/default-avatar.svg'} alt=""/>{rival?.name}</button>{pk.rival.status!=='connected'&&<div className="pk-reconnecting" role="status">{rival?.unavailable_since?t('s3.pk.arena.competitorAwayTimer'):t('s3.pk.arena.reconnectingRival')} <button onClick={()=>pk.retryMedia()}>{t('s3.pk.arena.retry')}</button></div>}{pk.rival.audioBlocked&&<button className="pk-enable-audio" onClick={pk.startAudio}>{t('s3.pk.arena.enableRivalSound')}</button>}</>}</div>
    {s.state==='battle'&&<div className="pk-supporters">{visibleSides.map(side=><button key={side.side} data-stack={side.supporters.length>2||undefined} onClick={()=>openDetail(side.side)} aria-label={t('s3.pk.arena.supportersOfAria',{name:side.name||''})}>{side.supporters.slice(0,3).map((p,i)=><span className="pk-supporter-avatar" key={p.sender_id}><img src={p.avatar_url||'/default-avatar.svg'} alt={p.name}/><small aria-label={t('s3.pk.arena.rankAria',{rank:i+1})}>{['🥇','🥈','🥉'][i]}</small></span>)}{side.supporters.length===1&&<span className="pk-supporter-name">{side.supporters[0].name}</span>}{!side.supporters.length&&<small>{t('s3.pk.arena.supporters')}</small>}{side.supporters.length>3&&<small className="pk-supporter-more">+{side.supporters.length-3}</small>}</button>)}</div>}
    {activity&&<small key={activity.key} className="pk-lead" data-comeback={isComeback||undefined} role="status">{activity.tie?<span aria-hidden="true">＝</span>:<img src={activity.avatar||'/default-avatar.svg'} alt=""/>}<span className="pk-lead-copy"><strong>{activity.tie?t('s3.pk.arena.scoresLevel'):activity.name}</strong><span>{activity.tie?t('s3.pk.arena.battleIsOn'):isComeback?(isAr?'⚡ انقلاب الصدارة!':'🔥 Comeback Lead!'):t('s3.pk.arena.takesTheLead')}</span></span></small>}
    {gift&&<div key={gift.sent_gift_id} className="pk-gift-flight" data-target={gift.side===own?.side?'primary':'rival'} aria-label={t('s3.pk.arena.giftToAria',{name:sides.find(p=>p.side===gift.side)?.name||''})}><GiftAsset url={gift.icon_url||gift.animation_asset_url} fallbackUrl={gift.icon_url} alt={gift.name_en||gift.name_ar||t('s3.pk.arena.giftAlt')} className="pk-gift-art"/>{gift.multiplier===2&&<span className="pk-gift-mult-badge">2×</span>}</div>}
    {s.state==='setup'&&<div className="pk-setup pk-ready-bar" aria-label={t('s3.pk.arena.battlePrepAria')}><div className="pk-ready-pair" aria-live="polite">{visibleSides.map(side=><div key={side.side} data-ready={side.ready||undefined}><img src={side.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{side.name}</strong><small>{side.ready?t('s3.pk.arena.readyConfirmed'):t('s3.pk.arena.waiting')}</small></span></div>)}</div>{isHost&&<><button className="pk-primary-action pk-ready-action" disabled={pk.busy||own?.ready||pk.rival.status!=='connected'} onClick={()=>{primeTeamPkStartSound();void send('ready',{revision:s.revision});}}>{own?.ready?t('s3.pk.arena.ownReadyDone'):t('s3.pk.arena.readyConfirmed')}</button>{s.unified_lobby&&(!state?.gathering||state.gathering.mode==='team2v2'||state.gathering.origin==='invited')&&<button className="pk-primary-action" disabled={pk.busy} onClick={()=>setAddPlayersSignal(v=>v+1)}>{t('s3.pk.arena.addPlayers')}</button>}<PkGatheringControls pk={pk} broadcastId={broadcastId} hideAddPlayers={Boolean(s.unified_lobby&&(!state?.gathering||state.gathering.mode==='team2v2'||state.gathering.origin==='invited'))}/>{!state?.gathering&&<button className="pk-cancel-action" disabled={pk.busy} onClick={()=>send('cancel')} aria-label={t('s3.pk.arena.cancelPkAria')}>×</button>}</>}<small className="pk-setup-expiry">{t('s3.pk.arena.setupExpiry',{seconds:Math.max(0,Math.ceil((Date.parse(s.setup_until)-now)/1000)),minutes:s.duration_seconds/60})}</small></div>}
   </>}
  </section>}
  {shouldShowPkResult(s)&&dismissed!==s.id&&<section className="pk-result" dir={isAr?'rtl':'ltr'} role="dialog" aria-label={t('s3.pk.arena.resultAria')}><button className="pk-close" onClick={()=>setDismissed(s.id)} aria-label={t('s3.pk.arena.closeResultAria')}>×</button><h2>{s.state==='cancelled'?(['cancel','broadcast_closed'].includes(s.result.reason)?t('s3.pk.arena.leftBattle'):t('s3.pk.arena.battleStopped')):s.result.winner==='tie'?t('s3.pk.arena.sharedFinish'):t('s3.pk.arena.battleComplete')}</h2>{s.state==='cancelled'&&<p className="pk-result-reason">{s.result.reason==='cancel'?t('s3.pk.arena.reasonCreatorEnded'):s.result.reason==='broadcast_closed'?t('s3.pk.arena.reasonLiveEnded'):t('s3.pk.arena.reasonCouldNotContinue')} {t('s3.pk.arena.noTimedWinner')}</p>}<div className="pk-result-sides">{sides.map(side=>{const outcomeLabel=s.state==='cancelled'?t('s3.pk.arena.interrupted'):s.result.winner==='tie'?t('s3.pk.arena.tie'):s.result.winner===side.side?t('s3.pk.arena.winner'):t('s3.pk.arena.runnerUp');return <article key={side.side} data-medal={s.result.winner==='tie'?'tie':s.result.winner===side.side?'gold':s.state==='cancelled'?'none':'silver'}><img src={side.avatar_url||'/default-avatar.svg'} alt=""/><span className="pk-crown" aria-label={outcomeLabel}>{s.state==='cancelled'?'—':s.result.winner==='tie'?'⚖':<Crown aria-hidden="true"/>}</span><strong>{side.name}</strong><small className="pk-result-status">{outcomeLabel}</small><span>{Number(side.score).toLocaleString(locale)}</span>{side.supporters[0]&&<small>{t('s3.pk.arena.topSupporter',{name:side.supporters[0].name})}</small>}</article>;})}</div>{isWinnerHost&&typeof onPkPenalty==='function'&&<div className="pk-penalty-setup">
   <div className="pk-penalty-setup-head">
    <strong><Flame size={15}/><span>{isAr?'مرحلة العقاب للفائز':'Winner’s Penalty Phase'}</span></strong>
    <div className="pk-duration-pills">{[60,120,180].map(sec=><button key={sec} type="button" className="pk-duration-pill" aria-pressed={penaltyDuration===sec} disabled={penaltyBusy} onClick={()=>setPenaltyDuration(sec)}>{isAr?`${sec/60} د`:`${sec/60}m`}</button>)}</div>
   </div>
   <div className="pk-penalty-chips">{PK_PENALTY_PRESETS.map(p=>{const label=isAr?p.ar:p.en;const chosen=penaltyTitle===label;return <button key={p.id} type="button" className="pk-penalty-chip" aria-pressed={chosen} disabled={penaltyBusy} onClick={()=>setPenaltyTitle(chosen?'':label)}>{label}</button>;})}</div>
   <input className="pk-penalty-input" type="text" maxLength={100} value={penaltyTitle} onChange={e=>setPenaltyTitle(e.target.value)} placeholder={isAr?'أو اكتب تحدي العقاب الخاص بك...':'Or type a custom penalty challenge...'}/>
   <button type="button" className="pk-penalty-start-btn" disabled={penaltyBusy} onClick={()=>{void launchPenalty();}}>{penaltyBusy?(isAr?'جاري الإرسال...':'Sending...'):(isAr?'🔥 إرسال العقاب للمنافس':'🔥 Send Penalty to Rival')}</button>
  </div>}{isHost&&pk.state?.gathering?<PkGatheringControls pk={pk} broadcastId={broadcastId}/>:isHost&&rival&&<button disabled={pk.busy} onClick={()=>pk.command('lobby_invite',{rivalId:rival.broadcast_id,duration:s.duration_seconds})}>{t('s3.pk.arena.requestRematch')}</button>}</section>}
  {isHost&&retainsDuel(state,broadcastId)&&dismissed===s.id&&<RetainedDuelControls pk={pk} broadcastId={broadcastId}/>}
  {shouldShowPkResult(s)&&dismissed===s.id&&!penaltyVisible&&<button className="pk-last-result" onClick={()=>setDismissed(null)}>{isWinnerHost?(isAr?'🔥 العقاب والنتيجة':'🔥 Result & Penalty'):t('s3.pk.arena.lastBattle')}</button>}
  {detail&&<section className="pk-panel" role="dialog" aria-label={t('s3.pk.arena.participantAria')}><button className="pk-close" onClick={()=>openDetail(null)} aria-label={t('s3.pk.arena.closeParticipantAria')}>×</button>{detail==='rival'?<><h2>{rival?.name}</h2><button onClick={()=>navigate('/user/'+(rival.profile_id||rival.host_id))}>{t('s3.pk.arena.viewProfile')}</button><button onClick={watch}>{t('s3.pk.arena.watchTheirLive')}</button>{localError&&<p role="alert">{localError}</p>}</>:<><h2>{t('s3.pk.arena.sideSupportersTitle',{name:sides.find(p=>p.side===detail)?.name||''})}</h2>{sides.find(p=>p.side===detail)?.supporters.map((p,i)=><p className="pk-supporter-row" key={p.sender_id}><span>{i+1}.</span><img src={p.avatar_url||'/default-avatar.svg'} alt=""/><span>{p.name}</span> <strong>{Number(p.contribution).toLocaleString(locale)} <small>{t('s3.pk.arena.coins')}</small></strong></p>)}</>}</section>}
 </>;
}
