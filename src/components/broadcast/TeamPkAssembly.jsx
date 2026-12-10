import PkGatheringControls from './PkGatheringControls';
import * as Dialog from '@radix-ui/react-dialog';
import {createPortal} from 'react-dom';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {livePk,pkMessage} from '@/lib/livePk';
import {confirmPkReady,isPkReadyConfirmed} from '@/lib/pkReadyIntent';
import {canConfirmLobbyReady} from '@/lib/pkLobbyContinuity';
import {primeTeamPkStartSound} from '@/lib/teamPkStartCue';
import './team-pk-assembly.css';
import TeamArenaPreparation from './TeamArenaPreparation';
const SLOT_STATUS_KEYS={accepted:'slotAccepted',pending:'slotPending',empty:'slotEmpty',declined:'slotDeclined',expired:'slotExpired'};
// Stage media is owned by useLivePk; this component owns explicit invitations and Ready intent.
export default function TeamPkAssembly({broadcastId,user,isHost,enabled,pk,active,teamActive=false,declinedInvite=null,entryTarget,onEntryOpen,addPlayersSignal=0,guestCount=0,onClearGuests,openLobbySignal=0}){
 const {t,i18n}=useTranslation(),locale=i18n.resolvedLanguage||i18n.language||undefined;
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const [snapshot,setSnapshot]=useState(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[clearingGuests,setClearingGuests]=useState(false),[discovering,setDiscovering]=useState(false),[error,setError]=useState(''),[readError,setReadError]=useState(''),[slot,setSlot]=useState(null),[candidates,setCandidates]=useState([]),[pool,setPool]=useState('rivals'),[query,setQuery]=useState(''),[now,setNow]=useState(Date.now()),[teamA,setTeamA]=useState([]),[duration,setDuration]=useState(180),[initialMode,setInitialMode]=useState('1v1');
 const [arenaOpen,setArenaOpen]=useState(false),[leaving,setLeaving]=useState(null),[dismissedDeclineId,setDismissedDeclineId]=useState(null);
 const [replacement,setReplacement]=useState(null);
 const pkRefresh=pk.refresh;
 useEffect(()=>{const handleOpen=e=>{if(e.detail?.broadcastId===broadcastId){setReplacement(e.detail.openPlayers===false?null:{pkId:e.detail.pkId});void pkRefresh({fresh:true});}};window.addEventListener('famo:team-pk-replacement',handleOpen);return()=>window.removeEventListener('famo:team-pk-replacement',handleOpen);},[broadcastId,pkRefresh]);
 const assemblyIds=snapshot?.server_time?snapshot?.assemblies?.map(s=>s.id).join(','):'';
 useEffect(()=>setLeaving(null),[broadcastId,assemblyIds]);
 const mounted=useRef(false),pending=useRef(new Map()),mutation=useRef(false),generation=useRef(0),lastTime=useRef(0),offset=useRef(0),lastOpenLobbySignal=useRef(0),lastAddPlayersSignal=useRef(0),prevOwnId=useRef(null),lastDeclineIdRef=useRef(null);
 const apply=useCallback(value=>{const time=Date.parse(value.server_time);if(mounted.current&&value.assemblies&&time>=lastTime.current){lastTime.current=time;offset.current=time-Date.now();setSnapshot(value);}},[]);
 const refresh=useCallback(()=>pkRefresh({fresh:true}),[pkRefresh]);
 useEffect(()=>{mounted.current=true;lastTime.current=0;++generation.current;setSnapshot(null);return()=>{mounted.current=false;};},[broadcastId,enabled]);
 useEffect(()=>{if(pk.state?.teamSnapshot){apply(pk.state.teamSnapshot);setReadError('');}},[pk.state,apply]);
 const own=snapshot?.assemblies?.find(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='accepted'));
 useEffect(()=>{
  if(own?.state!=='team_countdown')return undefined;
  setNow(Date.now()+offset.current);
  const timer=setInterval(()=>setNow(Date.now()+offset.current),250);
  return()=>clearInterval(timer);
 },[own?.state]);
 useEffect(()=>{if(own?.state!=='media_pending')setArenaOpen(false);},[own?.id,own?.state,own?.revision]);
 // Only the current lobby coordinator refreshes provider proof during Ready.
 // Everyone else reads the same database snapshot without taking write locks.
 useEffect(()=>{
  if(!enabled||!isHost||own?.invited_by!==user.id||!['assembled','team_countdown'].includes(own?.state))return;
  let stopped=false,timer;
  const observe=async()=>{try{if(!document.hidden){const value=await livePk('team_read',{broadcastId});if(!stopped){apply(value);setReadError('');}}}catch(e){if(!stopped)setReadError(pkMessage(e));}finally{if(!stopped)timer=setTimeout(observe,own?.state==='team_countdown'?650:2000);}};
  void observe();return()=>{stopped=true;clearTimeout(timer);};
 },[enabled,isHost,own?.id,own?.invited_by,own?.state,user.id,broadcastId,apply]);
 const assignmentKey=JSON.stringify(own?.slots.filter(q=>q.status==='accepted'&&q.team_side==='A').map(q=>q.host_id)||[]);
 useEffect(()=>{setTeamA(JSON.parse(assignmentKey));},[assignmentKey,own?.id]);
 // A provider/Ready revision does not revoke a selected empty invitation seat.
 // Session replacement or occupancy does; never send an invitation to another seat silently.
 useEffect(()=>{setSlot(null);setCandidates([]);},[own?.id]);
 const availableSlots=JSON.stringify(own?.slots.filter(q=>['empty','declined','expired'].includes(q.status)).map(q=>q.slot)||[]);
 useEffect(()=>{setSlot(selected=>selected&&JSON.parse(availableSlots).includes(selected)?selected:null);},[availableSlots]);
 const hardBattleActive=Boolean(teamActive||['countdown','battle'].includes(pk.state?.session?.state));
 useEffect(()=>{if(hardBattleActive)setOpen(false);},[hardBattleActive]);
 useEffect(()=>{
  const prev=prevOwnId.current;
  prevOwnId.current=own?.id||null;
  if(own?.id&&own.id!==prev&&!own.lobby_expanded&&!replacement){setOpen(false);}
 },[own?.id,own?.lobby_expanded,replacement]);
 const send=useCallback(async(action,payload={})=>{if(mutation.current)return;mutation.current=true;setBusy(true);setError('');const epoch=generation.current,key=JSON.stringify([action,payload]);let requestId=pending.current.get(key);if(!requestId){requestId=crypto.randomUUID();pending.current.set(key,requestId);}
  try{const value=action==='lobby_ready'?await confirmPkReady({
   session:own,actorId:user.id,requestId,
   active:()=>mounted.current&&epoch===generation.current,
   request:body=>livePk(action,{broadcastId,...body}),
   read:()=>livePk('poll',{broadcastId}),
  }):await livePk(action,{broadcastId,requestId,...payload});pending.current.delete(key);if(epoch===generation.current){apply(value);const keepBatchInvite=action==='team_invite'||(action==='lobby_invite'&&payload?.mode==='team2v2');if(!keepBatchInvite){setSlot(null);setCandidates([]);}void refresh();return value;}}
  catch(e){if(e.message!=='pk_service_unverified')pending.current.delete(key);if(epoch===generation.current){setError(pkMessage(e));await refresh();}}finally{mutation.current=false;if(epoch===generation.current)setBusy(false);}
 },[own,user.id,broadcastId,apply,refresh]);
 const discover=useCallback(async(session,{quiet=false}={})=>{if(!quiet){setCandidates([]);setError('');setDiscovering(true);}try{const value=await livePk(session?'team_discover':'lobby_discover',{broadcastId,...(session?{pkId:session.id}:{})});if(mounted.current)setCandidates(value.candidates||[]);}catch(e){if(mounted.current&&!quiet)setError(pkMessage(e));}finally{if(mounted.current&&!quiet)setDiscovering(false);}},[broadcastId]);
 const payload=s=>({pkId:s.id,revision:s.revision});
 const accepted=own?.slots.filter(q=>q.status==='accepted')||[];
 const addPlayers=useCallback(async()=>{if(!own)return;let current=own;if((!own.lobby_expanded||own.state==='setup')&&accepted.length>=2){const value=await send('lobby_add_players',payload(own));current=value?.assemblies?.find(s=>s.id===own.id)||value?.teamSnapshot?.assemblies?.find(s=>s.id===own.id);if(!current)return;}const openSlot=current.slots?.find(q=>['empty','declined','expired'].includes(q.status))?.slot||(current.lobby_expanded?'A2':null);if(openSlot)setSlot(openSlot);setOpen(true);await discover(current);},[own,accepted.length,send,discover]);
 useEffect(()=>{if(own?.id!==replacement?.pkId||!['assembling','setup'].includes(own?.state))return;setReplacement(null);void addPlayers();},[replacement,own?.id,own?.state,addPlayers]);
 useEffect(()=>{
  if(!addPlayersSignal||addPlayersSignal===lastAddPlayersSignal.current)return;
  lastAddPlayersSignal.current=addPlayersSignal;
  void addPlayers();
 },[addPlayersSignal,addPlayers]);
 useEffect(()=>{
  if(open&&own&&own.state==='assembling'&&own.lobby_expanded&&accepted.length<4&&!slot){
   const openSlot=own.slots?.find(q=>['empty','declined','expired'].includes(q.status))?.slot;
   if(openSlot){setSlot(openSlot);void discover(own);}
  }
 },[open,own,accepted.length,slot,discover]);
 useEffect(()=>{
  if(!openLobbySignal||openLobbySignal===lastOpenLobbySignal.current)return;
  lastOpenLobbySignal.current=openLobbySignal;
  if(!enabled||!isHost||!snapshot?.enabled)return;
  setArenaOpen(false);
  setOpen(true);
  if(!own)void discover();
  onEntryOpen?.();
 },[openLobbySignal,enabled,isHost,snapshot?.enabled,own,discover,onEntryOpen]);
 useEffect(()=>{
  if(!declinedInvite?.id||lastDeclineIdRef.current===declinedInvite.id)return;
  lastDeclineIdRef.current=declinedInvite.id;
  setDismissedDeclineId(null);
  setOpen(true);
  void discover(null,{quiet:true});
 },[declinedInvite?.id,discover]);
 useEffect(()=>{
  if(!open)return;
  if(own&&!(own.state==='assembling'&&own.lobby_expanded&&accepted.length<4))return;
  const id=setInterval(()=>{
   if(!document.hidden&&!mutation.current)void discover(own||null,{quiet:true});
  },4000);
  return()=>clearInterval(id);
 },[open,own,accepted.length,discover]);
 if(!enabled||!isHost||!snapshot?.enabled)return null;
 const firstPending=pk.state?.session?.state==='invited';
 const incoming=(snapshot.assemblies||[]).filter(s=>s.slots.some(q=>q.host_id===user.id&&q.status==='pending'));
 const controller=own&&own.controller_ids?.includes(user.id);
 const forming=own?.state==='assembling',arranging=forming&&accepted.length===4,awaiting=own?.state==='assembled';
 const choose=async name=>{setSlot(name);await discover(own);};
 const invite=async target=>{
  if(!pk.state?.accept_challenges){await pk.command('preference',{enabled:true});}
  const isBatchTeamStart=!own&&initialMode==='team2v2';
  const targetSlot=own?(slot||own.slots.find(q=>['empty','declined','expired'].includes(q.status))?.slot):null;
  if(own&&!targetSlot)return;
  const value=await send(own?'team_invite':'lobby_invite',own?{...payload(own),slot:targetSlot,rivalId:target.broadcast_id}:{rivalId:target.broadcast_id,duration,mode:initialMode});
  if(!value)return;
  if(isBatchTeamStart||own){
   setCandidates(prev=>prev.filter(c=>c.broadcast_id!==target.broadcast_id));
   const updatedAssemblies=value?.assemblies||value?.teamSnapshot?.assemblies||[];
   const nextOwn=updatedAssemblies.find(s=>s.slots?.some(q=>q.host_id===user.id&&q.status==='accepted'));
   const nextSlot=nextOwn?.slots?.find(q=>['empty','declined','expired'].includes(q.status))?.slot||null;
   setSlot(nextSlot);
   setOpen(true);
   if(nextSlot&&nextOwn)void discover(nextOwn,{quiet:true});
  }else{
   setOpen(false);
  }
 };
 const filteredCandidates=candidates.filter(c=>(pool!=='friends'||c.friend)&&(!query||c.name?.toLowerCase().includes(query.toLowerCase())));
 const random=async()=>{const value=await send(own?'team_random':'lobby_random',own?{...payload(own),slot}:{duration});if(value)setOpen(false);};
 const quickMatch=async()=>{if(busy||clearingGuests)return;if(guestCount>0&&!own&&onClearGuests){setClearingGuests(true);try{const cleared=await onClearGuests();if(!cleared)return;}finally{setClearingGuests(false);}}if(!pk.state?.accept_challenges){await pk.command('preference',{enabled:true});}await random();};
 const clearGuestsAndRetry=async()=>{if(!onClearGuests||clearingGuests)return;setClearingGuests(true);setError('');setReadError('');try{const ok=await onClearGuests();if(ok){await refresh();await discover(own);}}finally{setClearingGuests(false);}};
 const hasGuestBlock=guestCount>0&&!own||[error,readError,pk.error].some(msg=>/guest|ضيف|ضيوف|host_only/i.test(String(msg||'')));
 const allConnected=accepted.filter(q=>q.broadcast_id!==broadcastId).every(q=>pk.received?.[own?.id+':'+q.broadcast_id]?.status==='connected');
 const replacing=own&&pk.state?.arena?.pkId&&own.id!==pk.state.arena.pkId;
 const onstage=(!active||replacing)&&own&&['assembling','assembled','team_countdown','media_pending'].includes(own.state);
 const mineReady=isPkReadyConfirmed(own,user.id);
 const invitationCards=incoming.map(s=>{const q=s.slots.find(x=>x.host_id===user.id&&x.status==='pending');return <section className={'team-pk-invitation'+(open?' team-pk-invitation-inline':'')} key={s.id} aria-label={t('s3.pk.assembly.invitationAria')}><strong>{t('s3.pk.assembly.joinLobbyTitle')}</strong><span>{t('s3.pk.assembly.hostsAcceptedSummary',{name:s.slots.find(x=>x.slot==='A1')?.name||'',count:s.slots.filter(x=>x.status==='accepted').length})}</span><button className="pk-accept-action" disabled={busy} onClick={()=>send('team_accept',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>{t('s3.pk.assembly.accept')}</button><button className="pk-decline-action" disabled={busy} onClick={()=>send('team_decline',{...payload(s),slot:q.slot,invitationId:q.invitation_id})}>{t('s3.pk.assembly.decline')}</button></section>;});
 const slotStatusLabel=q=>q.status==='accepted'&&awaiting?(q.ready_contract?t('s3.pk.assembly.statusReady'):t('s3.pk.assembly.statusWaiting')):(q.status==='declined'?(isAr?'❌ مرفوض':'❌ Declined'):q.status==='pending'?(isAr?'⏳ بانتظار الرد':'⏳ Pending'):q.status==='accepted'?(isAr?'✓ موافق':'✓ Joined'):(SLOT_STATUS_KEYS[q.status]?t(`s3.pk.assembly.${SLOT_STATUS_KEYS[q.status]}`):q.status));
 const row=q=><article key={q.slot} data-selected={slot===q.slot||undefined} data-status={q.status}><img src={q.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{q.name||t('s3.pk.assembly.inviteAHost')}</strong><small className="pk-slot-status" data-status={q.status}>{slotStatusLabel(q)}</small></span>{controller&&forming&&['empty','declined','expired'].includes(q.status)&&<button disabled={busy} onClick={()=>choose(q.slot)}>{q.status==='empty'?t('s3.pk.assembly.invite'):t('s3.pk.assembly.reinvite')}</button>}</article>;
 const entry=<button className="pk-entry" onClick={()=>{setArenaOpen(false);setOpen(true);if(!own)void discover();onEntryOpen?.();}}>{own?t('s3.pk.assembly.entryLobby'):t('s3.pk.assembly.entryPk')}</button>;
 return <>
  {onstage&&<section className="pk-onstage-controls" data-four-row={own.lobby_expanded||accepted.length>2||undefined} aria-label={t('s3.pk.assembly.stageControlsAria')}>
   <button className="pk-ready-action" aria-pressed={mineReady} disabled={!!pk.state?.gathering&&accepted.length!==(pk.state.gathering.mode==='team2v2'?4:2)||!canConfirmLobbyReady({session:own,busy,confirmed:mineReady,allConnected})} onClick={()=>{if(accepted.length===4)(primeTeamPkStartSound(),window.dispatchEvent(new CustomEvent('famo:team-pk-ready-sound',{detail:{broadcastId}})));void send('lobby_ready',payload(own));}}>{mineReady?t('s3.pk.assembly.readyConfirmed'):busy?t('s3.pk.assembly.confirming'):t('s3.pk.assembly.ready')}</button>
   {!allConnected&&<button disabled={busy} onClick={()=>{pk.retryMedia();void refresh();}}>{t('s3.pk.assembly.retryConnection')}</button>}
   {controller&&(forming||own.state==='setup')&&accepted.length<4&&(!pk.state?.gathering||(pk.state.gathering.mode==='team2v2'||accepted.length<2))&&<button disabled={busy} onClick={addPlayers}>{t('s3.pk.assembly.addPlayers')}</button>}
   {controller&&arranging&&(!pk.state?.gathering||pk.state.gathering.canConfigure)&&<button disabled={busy} onClick={()=>setOpen(true)}>{t('s3.pk.assembly.teamsButton')}</button>}
   {!pk.state?.gathering&&['assembling','assembled','team_countdown','media_pending'].includes(own.state)&&<button disabled={busy} aria-label={t('s3.pk.assembly.leaveLobbyAria')} onClick={()=>setLeaving(own.id)}>×</button>}
   <small>{own.state==='team_countdown'?t('s3.pk.assembly.allReadyPreparing'):own.state==='media_pending'?t('s3.pk.assembly.connectingTeamArena'):accepted.length===3?t('s3.pk.assembly.oneMorePlayerNeeded'):mineReady?t('s3.pk.assembly.readyProgressWaiting',{ready:accepted.filter(q=>q.ready_contract).length,total:accepted.length}):!allConnected?t('s3.pk.assembly.connectingAcceptedHosts'):t('s3.pk.assembly.tapReadyHint')}</small>
   <PkGatheringControls pk={pk} broadcastId={broadcastId} hideAddPlayers={Boolean(controller&&(forming||own.state==='setup')&&accepted.length<4)}/>
   {(error||readError)&&<p role="alert">{error||readError}</p>}
  </section>}
  {arenaOpen&&own?.state==='media_pending'&&<TeamArenaPreparation key={[broadcastId,own.id,own.revision,own.team_config_revision].join(':')} broadcastId={broadcastId} session={own} onClose={()=>{setArenaOpen(false);setOpen(true);}}/>}
  {!active&&(entryTarget===undefined?entry:entryTarget?createPortal(entry,entryTarget):null)}
  {!open&&invitationCards}
  {open&&<section className="team-pk-panel pk-lobby-panel" dir={isAr?'rtl':'ltr'} role="dialog" aria-modal="true" aria-label={t('s3.pk.assembly.lobbyDialogAria')}><header className="pk-lobby-header"><h2>{t('s3.pk.assembly.lobbyTitle')}</h2><button aria-label={t('s3.pk.assembly.closeLobbyAria')} onClick={()=>setOpen(false)}>×</button></header>
   {hasGuestBlock&&onClearGuests&&<div className="pk-clear-guests-banner" role="alert">
    <p>{isAr?`يوجد حالياً ${guestCount||''} ضيف على المنصة — يتطلب تحدي PK أن تكون المنصة للمضيف فقط.`:`${guestCount||'Active'} guest(s) currently on stage — PK requires a host-only stage.`}</p>
    <button type="button" className="pk-clear-guests-btn" disabled={clearingGuests||busy} onClick={()=>{void clearGuestsAndRetry();}}>{clearingGuests?(isAr?'جاري إنزال الضيوف...':'Clearing guests...'):(isAr?'إنزال الضيوف وبدء PK':'Clear Guests & Start PK')}</button>
   </div>}
   {declinedInvite&&declinedInvite.id!==dismissedDeclineId&&!own&&<div className="pk-decline-inline-banner" role="status">
    <span>{declinedInvite.reason==='invitation_expired'?(isAr?`⏱ انتهت مهلة دعوة ${declinedInvite.name||'المنافس'} — اختر لاعباً آخر الآن`:`⏱ Invitation to ${declinedInvite.name||'host'} expired — invite another rival`):(isAr?`❌ رفض ${declinedInvite.name||'المنافس'} الدعوة — اختر لاعباً آخر مباشرة`:`❌ ${declinedInvite.name||'Host'} declined your invite — pick another rival`)}</span>
    <button type="button" aria-label={isAr?'إغلاق التنبيه':'Dismiss'} onClick={()=>setDismissedDeclineId(declinedInvite.id)}>×</button>
   </div>}
   {invitationCards}
   {!own&&!incoming.length&&!firstPending&&<>
    <label className="pk-lobby-preference"><input type="checkbox" checked={!!pk.state?.accept_challenges} disabled={pk.busy} onChange={e=>pk.command('preference',{enabled:e.target.checked})}/>{t('s3.pk.assembly.acceptChallenges')}</label>
    {!pk.state?.accept_challenges&&<small className="block text-[11px] text-amber-200/90 mt-1">{isAr?'قم بتفعيل «قبول التحديات» حتى يراك المذيعون الآخرون في قائمة البحث ويمكنهم دعوتك لـ 1v1 وTeam PK.':'Enable Accept Challenges so other hosts can find and invite you for 1v1 and Team PK.'}</small>}
    <div className="pk-lobby-mode-row">
     <span className="pk-lobby-duration-label">{isAr?'نوع المواجهة':'Match Mode'}</span>
     <div className="pk-mode-pills" role="group" aria-label={isAr?'نوع المواجهة':'Match Mode'}>
      <button type="button" className="pk-mode-pill" aria-pressed={initialMode==='1v1'} disabled={busy} onClick={()=>setInitialMode('1v1')}>⚔ {isAr?'فردي (1v1)':'1v1 Duel'}</button>
      <button type="button" className="pk-mode-pill" aria-pressed={initialMode==='team2v2'} disabled={busy} onClick={()=>setInitialMode('team2v2')}>👥 {isAr?'فريق (2v2)':'Team 2v2'}</button>
     </div>
    </div>
    {initialMode==='team2v2'&&<small className="block text-[11px] text-cyan-200/90 mt-1">{isAr?'سيتم فتح ردهة الفريق (2v2) تلقائياً فور قبول أول لاعب لدعوة باقي الفريق.':'Team 2v2 lobby opens automatically once the first host accepts so you can invite teammates.'}</small>}
    <div className="pk-lobby-duration-row">
     <span className="pk-lobby-duration-label">{t('s3.pk.assembly.roundDuration')}</span>
     <div className="pk-duration-pills" role="group" aria-label={t('s3.pk.assembly.roundDuration')}>
      {[60,180,300].map(d=><button key={d} type="button" className="pk-duration-pill" aria-pressed={duration===d} disabled={busy} onClick={()=>setDuration(d)}>{isAr?`${d/60} د`:`${d/60}m`}</button>)}
     </div>
    </div>
    <button type="button" className="pk-quick-match-cta" disabled={busy||clearingGuests||pk.busy} onClick={()=>{void quickMatch();}}>
     <span>⚡ {isAr?'مواجهة عشوائية سريعة (Quick Match)':'Quick Random Match'}</span>
    </button>
   </>}
   {own&&<><strong role="status">{own.state==='team_countdown'?t('s3.pk.assembly.startingInSeconds',{seconds:Math.max(1,Math.ceil((Date.parse(own.team_countdown_until)-now)/1000))}):own.state==='media_pending'?t('s3.pk.assembly.connectingFourHosts'):awaiting?t('s3.pk.assembly.awaitingReady'):arranging?t('s3.pk.assembly.arrangeYourTeams'):t('s3.pk.assembly.yourPkLobby')}</strong>
    {awaiting||own.state==='team_countdown'||own.state==='media_pending'||own.lobby_phase==='arranging'?<div className="pk-lobby-teams">{['A','B'].map(side=><section key={side} aria-label={t('s3.pk.assembly.teamHeading',{side})}><h3>{t('s3.pk.assembly.teamHeading',{side})}</h3><div className="team-pk-slots">{accepted.filter(q=>q.team_side===side).map(row)}</div></section>)}</div>:<div className={'team-pk-slots'+(own.lobby_expanded?' pk-slots-compact':'')}>{own.slots.filter(q=>q.status!=='empty'||own.lobby_expanded).map(row)}</div>}
    {forming&&own.lobby_expanded&&controller&&accepted.length<4&&!slot&&<button disabled={busy||!own.slots.some(q=>['empty','declined','expired'].includes(q.status))} onClick={()=>choose(own.slots.find(q=>['empty','declined','expired'].includes(q.status))?.slot)}>{t('s3.pk.assembly.inviteAnotherPlayer')}</button>}
    {arranging&&controller&&(!pk.state?.gathering||pk.state.gathering.canConfigure)&&<fieldset className="pk-lobby-assignment"><legend>{t('s3.pk.assembly.arrangeTeamsLegend')}</legend>{accepted.map(q=><label key={q.host_id}><input type="checkbox" checked={teamA.includes(q.host_id)} disabled={busy||!teamA.includes(q.host_id)&&teamA.length===2} onChange={e=>setTeamA(a=>e.target.checked?[...a,q.host_id]:a.filter(id=>id!==q.host_id))}/><img src={q.avatar_url||'/default-avatar.svg'} alt=""/>{q.name}</label>)}<small>{t('s3.pk.assembly.otherTwoTeamB')}</small><button disabled={busy||teamA.length!==2} onClick={()=>send('lobby_assign',{...payload(own),teamA})}>{t('s3.pk.assembly.saveTeams')}</button></fieldset>}
    {awaiting&&!pk.state?.gathering&&<><div className="team-pk-config" aria-label={t('s3.pk.assembly.battleDurationAria')}>{[60,180,300].map(d=><button key={d} aria-pressed={own.duration_seconds===d} disabled={busy||own.invited_by!==user.id} onClick={()=>send('team_duration',{...payload(own),configRevision:own.team_config_revision,duration:d})}>{t('s3.pk.assembly.durationMinutes',{minutes:d/60})}</button>)}</div></>}
    {own.state==='media_pending'&&<p role="status">{t('s3.pk.assembly.connectingFourBroadcasts')}</p>}
    <button disabled={busy} onClick={()=>setLeaving(own.id)}>{t('s3.pk.assembly.leaveLobby')}</button>
   </>}
   {(!own&&!incoming.length&&!firstPending||slot&&forming)&&<div className="team-pk-discovery"><nav className="pk-lobby-tabs" aria-label={t('s3.pk.assembly.findHostsAria')}><button aria-pressed={pool==='friends'} onClick={()=>setPool('friends')}>{t('s3.pk.assembly.friendsTab')}</button><button aria-pressed={pool==='rivals'} onClick={()=>setPool('rivals')}>{t('s3.pk.assembly.findRivalsTab')}</button><button disabled={busy||!pk.state?.accept_challenges} onClick={random}>{t('s3.pk.assembly.randomMatch')}</button></nav><div className="team-pk-discovery-head"><span>{isAr?`المتاحون الآن (${filteredCandidates.length})`:`Available Hosts (${filteredCandidates.length})`}</span><button type="button" className="pk-refresh-discovery" disabled={busy||discovering} onClick={()=>void discover(own||null)}>{discovering?'⏳':`↻ ${isAr?'تحديث':'Refresh'}`}</button></div><input aria-label={t('s3.pk.assembly.searchHostsAria')} placeholder={t('s3.pk.assembly.searchHostsPlaceholder')} value={query} onChange={e=>setQuery(e.target.value)}/><div className="team-pk-candidates-list">{discovering&&!filteredCandidates.length?<p className="team-pk-discovery-empty">{isAr?'جاري البحث عن مذيعين متاحين...':'Searching available hosts...'}</p>:filteredCandidates.length===0?<p className="team-pk-discovery-empty">{isAr?'لا يوجد مذيعون متاحون حالياً — تأكد من تفعيل «قبول التحديات» على الأجهزة الأخرى.':'No available hosts right now — make sure Accept Challenges is enabled on other devices.'}</p>:filteredCandidates.map(c=><button className="team-pk-candidate" data-declined={c.recently_declined||undefined} data-match-tier={c.match_tier||undefined} key={c.broadcast_id} disabled={busy} onClick={()=>invite(c)}><img src={c.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{c.name}</strong><small>{t('s3.pk.assembly.hostStats',{level:c.level,watching:Number(c.viewer_count||0).toLocaleString(locale)})}</small>{c.recently_declined?<em className="pk-candidate-tag pk-candidate-tag-declined">{isAr?'رفض مؤخراً':'Declined recently'}</em>:c.match_tier==='close'?<em className="pk-candidate-tag pk-candidate-tag-close">{isAr?'مستوى قريب':'Close match'}</em>:null}</span>{t('s3.pk.assembly.invite')}</button>)}</div></div>}
   {(error||readError||pk.error)&&<p role="alert">{error||readError||pk.error}</p>}
  </section>}
  {leaving&&own?.id===leaving&&<Dialog.Root open onOpenChange={value=>{if(!value&&!busy&&!pk.busy)setLeaving(null);}}><Dialog.Portal><Dialog.Overlay style={{position:'fixed',inset:0,zIndex:10000,background:'rgba(0,0,0,0.32)'}}/><Dialog.Content dir={i18n.dir()} className="pk-panel" aria-describedby={undefined} style={{inset:"auto",boxSizing:"border-box",position:'fixed',left:'50%',top:'50%',transform:'translate(-50%,-50%)',zIndex:10001,width:'min(420px,calc(100vw - 32px))',maxHeight:'80dvh',overflow:'auto',padding:22,borderRadius:22,border:'1px solid rgba(148,163,184,0.32)',background:'rgba(17,24,39,0.78)',backdropFilter:'blur(16px)',WebkitBackdropFilter:'blur(16px)',color:'white'}}><Dialog.Title>{t('s3.pk.assembly.confirmLeaveTitle')}</Dialog.Title><p>{t('s3.pk.assembly.otherHostsStay')}</p><button disabled={busy||pk.busy} onClick={async()=>{const g=pk.state?.gathering;const result=g?await pk.command('gather_leave',{gatheringId:g.id,gatheringRevision:g.revision}):await send('lobby_leave',payload(own));if(result){setLeaving(null);setOpen(false);}}}>{t('s3.pk.assembly.confirm')}</button>{(error||pk.error)&&<p role="alert">{error||pk.error}</p>}<button disabled={busy||pk.busy} onClick={()=>setLeaving(null)}>{t('s3.pk.assembly.stay')}</button></Dialog.Content></Dialog.Portal></Dialog.Root>}
 </>;
}
