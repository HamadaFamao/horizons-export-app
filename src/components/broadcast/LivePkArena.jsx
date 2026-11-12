import RetainedDuelControls from './RetainedDuelControls';
import PkGatheringControls from './PkGatheringControls';
import {retainsDuel,retainedDuelRivalLeft} from '@/lib/pkGatheringView';
import React,{useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Crown} from 'lucide-react';
import {pkRoundCues} from '@/lib/livePkCues';
import {livePk,pkMessage} from '@/lib/livePk';
import BroadcastVideo from './BroadcastVideo';
import {GiftAsset} from '@/components/room/GiftPanel';
import FriendsPicker from '@/components/FriendsPicker';
import PkStartEffect from './PkStartEffect';
import TeamPkAssembly from './TeamPkAssembly';
import './live-pk.css';
const EMPTY_SIDES=[];
export default function LivePkArena({pk,broadcastId,user,isHost,sourceProgress,entryTarget,onEntryOpen,teamActive=false}){
 const [openPlayers,setOpenPlayers]=useState(false);
 const [detail,setDetail]=useState(null),[dismissed,setDismissed]=useState(null),[now,setNow]=useState(Date.now()),[localError,setLocalError]=useState('');
 const navigate=useNavigate(),sounds=useRef(new Map()),previousLeader=useRef({round:null,leader:null,announcedAt:0}),[activity,setActivity]=useState('');
 const seenGifts=useRef(new Set()),[gift,setGift]=useState(null);
 const serverNow=pk.serverNow;
 const state=pk.state,s=state?.session,sides=state?.sides||EMPTY_SIDES,own=sides.find(p=>p.broadcast_id===broadcastId),rival=sides.find(p=>p.broadcast_id!==broadcastId);
 const rivalLeft=retainedDuelRivalLeft(state,broadcastId);
 const visibleSides=[own,rival].filter(Boolean);
 const active=['setup','countdown','battle'].includes(s?.state)||retainsDuel(state,broadcastId),remaining=s?.ends_at?Math.max(0,Math.ceil((Date.parse(s.ends_at)-now)/1000)):0;
 useEffect(()=>{const t=setInterval(()=>setNow(serverNow()),250);return()=>clearInterval(t);},[serverNow]);
 useEffect(()=>{for(const name of ['last-seconds'])sounds.current.set(name,new Audio('/sounds/pk-audio/'+name+'.mp3'));const map=sounds.current;return()=>{for(const audio of map.values()){audio.pause();audio.removeAttribute('src');audio.load();}};},[]);
 useEffect(()=>{
  for(const cue of pkRoundCues(s,now)){if(cue==='haptic')navigator.vibrate?.(70);else void sounds.current.get('last-seconds')?.play().catch(()=>{});}
 },[s,now,remaining]);
 useEffect(()=>{
  if(s?.state!=='battle'||sides.length!==2){previousLeader.current={round:s?.id,leader:null,announcedAt:0};setActivity('');return;}
  const lead=sides[0].score===sides[1].score?null:sides[0].score>sides[1].score?sides[0]:sides[1],leader=lead?.side||'tie',prior=previousLeader.current,time=Date.now();
  if(prior.round===s.id&&prior.leader!==null&&prior.leader!==leader&&time-prior.announcedAt>=5000){setActivity({key:time,name:lead?.name,avatar:lead?.avatar_url,tie:!lead});prior.announcedAt=time;}
  previousLeader.current={round:s.id,leader,announcedAt:prior.round===s.id?prior.announcedAt:0};
 },[s?.id,s?.state,sides]);
 useEffect(()=>{if(!activity)return;const t=setTimeout(()=>setActivity(''),2600);return()=>clearTimeout(t);},[activity]);
 useEffect(()=>{const fresh=(state?.recent_gifts||[]).filter(g=>!seenGifts.current.has(g.sent_gift_id));for(const g of fresh)seenGifts.current.add(g.sent_gift_id);while(seenGifts.current.size>200)seenGifts.current.delete(seenGifts.current.values().next().value);if(fresh.length)setGift(fresh.at(-1));},[state?.recent_gifts]);
 useEffect(()=>{if(!gift)return;const t=setTimeout(()=>setGift(null),2400);return()=>clearTimeout(t);},[gift]);
 if(!state?.enabled)return null;
 const send=(action,payload={})=>pk.command(action,{...(s?{pkId:s.id}:{}),...payload});
 const watch=async()=>{try{await livePk('read',{broadcastId:rival.broadcast_id});navigate('/live/'+rival.broadcast_id);setDetail(null);}catch(e){setLocalError(pkMessage(e));}};
 const camera=pk.rival.tracks.find(t=>t.kind==='video'&&!t.muted);
 return <>
  <PkStartEffect id={s?.id} state={s?.state} startsAt={s?.starts_at} now={now}/>
  <TeamPkAssembly openPlayers={openPlayers} onPlayersOpened={()=>setOpenPlayers(false)} entryTarget={entryTarget} onEntryOpen={onEntryOpen} broadcastId={broadcastId} user={user} isHost={isHost} enabled={state?.enabled} sourceProgress={sourceProgress} pk={pk} active={active||teamActive}/>
  {s?.state==='invited'&&<section className="pk-invite" aria-label="PK invitation"><strong>{s.invited_by===user.id?'Challenge sent':'PK challenge received'}</strong><span>{rival?.name} · {s.duration_seconds/60} min · {Math.max(0,Math.ceil((Date.parse(s.invite_until)-now)/1000))}s</span>{isHost&&(s.invited_by===user.id?<button disabled={pk.busy} onClick={()=>send('cancel')}>Cancel</button>:<><button className="pk-accept-action" disabled={pk.busy} onClick={()=>send('accept')}>Accept</button><button className="pk-decline-action" disabled={pk.busy} onClick={()=>send('decline')}>Decline</button></>)}</section>}
  {active&&<section className="pk-arena" aria-label="PK Arena">
   <div className="pk-hud" data-final={s.state==='battle'&&remaining<=10&&remaining>0||undefined}><strong>⚔ {s.state==='battle'&&remaining<=10&&remaining>0?'FINAL 10':'PK'}</strong><span>{s.state==='setup'?'Setup':s.state==='countdown'&&now<Date.parse(s.starts_at)?Math.max(1,Math.ceil((Date.parse(s.starts_at)-now)/1000)):Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')}</span><small>{s.duration_seconds/60} min</small></div>
   <div className="pk-score" data-final={s.state==='battle'&&remaining<=10||undefined}>{visibleSides.map(side=><button key={side.side} onClick={()=>setDetail(side.side)}><img className="pk-score-avatar" src={side.avatar_url||'/default-avatar.svg'} alt=""/><span>{side.name}</span><strong>{Number(side.score).toLocaleString()}</strong></button>)}</div>
   <div className="pk-rival-video">{rivalLeft?<div className="pk-camera-off" role="status">Open seat · add a Host</div>:<>{camera?<BroadcastVideo track={camera.track}/>:<div className="pk-camera-off"><img className="pk-avatar-backdrop" src={rival?.avatar_url||'/default-avatar.svg'} alt=""/><img className="pk-avatar-portrait" src={rival?.avatar_url||'/default-avatar.svg'} alt={rival?.name||'Competitor'}/><span>{rival?.unavailable_since?'Away':pk.rival.status==='connected'&&pk.rival.cameraOff?'Camera off':'Reconnecting…'}</span></div>}<button className="pk-rival-open" aria-label={'View rival '+rival?.name} onClick={()=>setDetail('rival')}/><button className="pk-rival-identity" onClick={()=>setDetail('rival')}><img src={rival?.avatar_url||'/default-avatar.svg'} alt=""/>{rival?.name}</button>{pk.rival.status!=='connected'&&<div className="pk-reconnecting" role="status">{rival?.unavailable_since?'Competitor away · timer continues':'Reconnecting rival…'} <button onClick={()=>pk.retryMedia()}>Retry</button></div>}{pk.rival.audioBlocked&&<button className="pk-enable-audio" onClick={pk.startAudio}>Enable rival sound</button>}</>}</div>
   {s.state==='battle'&&<div className="pk-supporters">{visibleSides.map(side=><button key={side.side} data-stack={side.supporters.length>2||undefined} onClick={()=>setDetail(side.side)} aria-label={'Supporters of '+side.name}>{side.supporters.slice(0,3).map((p,i)=><span className="pk-supporter-avatar" key={p.sender_id}><img src={p.avatar_url||'/default-avatar.svg'} alt={p.name}/><small aria-label={'Rank '+(i+1)}>{['🥇','🥈','🥉'][i]}</small></span>)}{side.supporters.length===1&&<span className="pk-supporter-name">{side.supporters[0].name}</span>}{!side.supporters.length&&<small>Supporters</small>}{side.supporters.length>3&&<small className="pk-supporter-more">+{side.supporters.length-3}</small>}</button>)}</div>}
   {activity&&<small key={activity.key} className="pk-lead" role="status">{activity.tie?<span aria-hidden="true">＝</span>:<img src={activity.avatar||'/default-avatar.svg'} alt=""/>}<span className="pk-lead-copy"><strong>{activity.tie?'Scores level':activity.name}</strong><span>{activity.tie?'The battle is on':'Takes the lead'}</span></span></small>}
   {gift&&<div key={gift.sent_gift_id} className="pk-gift-flight" data-target={gift.side===own?.side?'primary':'rival'} aria-label={'Gift to '+sides.find(p=>p.side===gift.side)?.name}><GiftAsset url={gift.animation_asset_url||gift.icon_url} alt={gift.name_en} className="pk-gift-art"/></div>}
   {s.state==='setup'&&<div className="pk-setup pk-ready-bar" aria-label="Battle preparation"><div className="pk-ready-pair" aria-live="polite">{visibleSides.map(side=><div key={side.side} data-ready={side.ready||undefined}><img src={side.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{side.name}</strong><small>{side.ready?'✓ Ready':'Waiting'}</small></span></div>)}</div>{isHost&&<><button className="pk-primary-action pk-ready-action" disabled={pk.busy||own?.ready||pk.rival.status!=='connected'} onClick={()=>send('ready',{revision:s.revision})}>{own?.ready?'Ready ✓':'✓ Ready'}</button>{s.unified_lobby&&(!state?.gathering||state.gathering.mode==='team2v2')&&<button className="pk-primary-action" disabled={pk.busy} onClick={async()=>{if(await send('lobby_add_players',{revision:s.revision}))setOpenPlayers(true);}}>＋ Add players</button>}<PkGatheringControls pk={pk} broadcastId={broadcastId}/>{!state?.gathering&&<button className="pk-cancel-action" disabled={pk.busy} onClick={()=>send('cancel')} aria-label="Cancel PK">×</button>}</>}<small className="pk-setup-expiry">{Math.max(0,Math.ceil((Date.parse(s.setup_until)-now)/1000))}s to ready · {s.duration_seconds/60} min</small></div>}


  </section>}
  {s?.result&&dismissed!==s.id&&<section className="pk-result" role="dialog" aria-label="PK result"><button className="pk-close" onClick={()=>setDismissed(s.id)} aria-label="Close result">×</button><h2>{s.state==='cancelled'?(['cancel','broadcast_closed'].includes(s.result.reason)?'Left Battle':'Battle stopped'):s.result.winner==='tie'?'A shared finish':'Battle complete'}</h2>{s.state==='cancelled'&&<p className="pk-result-reason">{s.result.reason==='cancel'?'A creator ended the battle.':s.result.reason==='broadcast_closed'?'A competitor’s Live ended.':'The battle could not continue.'} No timed winner was declared.</p>}<div>{sides.map(side=><article key={side.side} data-medal={s.result.winner==='tie'?'tie':s.result.winner===side.side?'gold':s.state==='cancelled'?'none':'silver'}><img src={side.avatar_url||'/default-avatar.svg'} alt=""/><span className="pk-crown" aria-label={s.state==='cancelled'?'Interrupted':s.result.winner==='tie'?'Tie':s.result.winner===side.side?'Winner':'Runner up'}>{s.state==='cancelled'?'—':s.result.winner==='tie'?'⚖':<Crown aria-hidden="true"/>}</span><strong>{side.name}</strong><small className="pk-result-status">{s.state==='cancelled'?'Interrupted':s.result.winner==='tie'?'Tie':s.result.winner===side.side?'Winner':'Runner up'}</small><span>{Number(side.score).toLocaleString()}</span>{side.supporters[0]&&<small>Top supporter · {side.supporters[0].name}</small>}</article>)}</div>{isHost&&pk.state?.gathering?<PkGatheringControls pk={pk} broadcastId={broadcastId}/>:isHost&&rival&&<button disabled={pk.busy} onClick={()=>pk.command('invite',{rivalId:rival.broadcast_id,duration:s.duration_seconds})}>Request rematch</button>}</section>}
  {isHost&&retainsDuel(state,broadcastId)&&dismissed===s.id&&<RetainedDuelControls pk={pk} broadcastId={broadcastId}/>}
  {!isHost&&s?.result&&dismissed===s.id&&<button className="pk-last-result" onClick={()=>setDismissed(null)}>Last battle</button>}
  {detail&&<section className="pk-panel" role="dialog" aria-label="PK participant"><button className="pk-close" onClick={()=>setDetail(null)} aria-label="Close participant">×</button>{detail==='rival'?<><h2>{rival?.name}</h2><button onClick={()=>navigate('/user/'+(rival.profile_id||rival.host_id))}>View profile</button><button onClick={watch}>Watch Their Live</button></>:<><h2>{sides.find(p=>p.side===detail)?.name} · Supporters</h2>{sides.find(p=>p.side===detail)?.supporters.map((p,i)=><p className="pk-supporter-row" key={p.sender_id}><span>{i+1}.</span><img src={p.avatar_url||'/default-avatar.svg'} alt=""/><span>{p.name}</span> <strong>{Number(p.contribution).toLocaleString()} <small>Coins</small></strong></p>)}</>}</section>}
 </>;
}
