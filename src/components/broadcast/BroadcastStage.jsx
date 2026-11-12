import React from 'react';
import {Camera,CameraOff,Mic,MicOff,ChevronDown,RefreshCw} from 'lucide-react';
import BroadcastVideo from './BroadcastVideo';
import {resolveStageLayout} from '@/lib/broadcastStageLayout';
import './stage-composer.css';
export default function BroadcastStage({state,media,preLive=false,onSelect,selfId,onDevice,deviceBusy,onLeaveSeat,onSwitchCamera}){
 const {mode,primary,overflow,all}=resolveStageLayout(state);
 const fallback=state.broadcast.cover_url||state.channelCover||state.host.avatar_url||'/branding/famo-mark-approved-transparent.png';
 const tile=(person,main=false)=>{
  const mediaTrack=media.tracks.find(t=>t.identity===person.identity);
  const sleeping=person.host&&!state.broadcast.host_away&&Date.parse(state.broadcast.host_navigation_until)>Date.now()&&!mediaTrack?.track;
  const paused=person.host&&(state.broadcast.host_away||state.broadcast.state==='reconnecting');
  const own=person.user_id===selfId;
  const camera=paused?false:own?media.camera:mediaTrack?.camera;
  const mic=paused||person.mic_blocked?false:own?media.mic:mediaTrack?.mic;
  const artwork=person.host?fallback:person.avatar_url||'/branding/famo-mark-approved-transparent.png';
  return <article key={person.user_id} data-participant-id={person.user_id} data-host={person.host||undefined} data-main={main||undefined} className={main?'broadcast-main':'broadcast-layout-tile'} onClick={e=>{if(!e.target.closest('button,a,input,select,textarea'))onSelect?.(person);}}>
   {(paused||sleeping)&&!preLive?<div className="broadcast-recovery"><img src={fallback} alt=""/><p role="status">{person.name} {sleeping?'is briefly outside Live':state.broadcast.host_away?'is away':'is reconnecting…'}</p><small>{sleeping?'Media is temporarily sleeping.':state.broadcast.host_away?'Camera and microphone are paused.':'Waiting for their connection to return.'}</small></div>:camera&&mediaTrack?.track?<BroadcastVideo track={mediaTrack.track} local={!!mediaTrack.local}/>:<div className="live-camera-placeholder"><img src={artwork} alt=""/><div><CameraOff size={28}/><strong>{camera===false?'Camera off':camera?'Connecting video…':'Connecting media…'}</strong><small>{mic?'Audio is on':mic===false?'Microphone is off':'Audio status is updating'}</small></div></div>}
   <button className="live-participant-label" disabled={!onSelect} onClick={()=>onSelect?.(person)}><img src={person.avatar_url||'/default-avatar.svg'} alt=""/><span>{person.name}{person.host?' · Host':' · Guest'}</span>{!own&&mic===false&&<MicOff className="live-device-off" size={16} aria-label="Microphone off"/>}{!own&&camera===false&&<CameraOff className="live-device-off" size={16} aria-label="Camera off"/>}</button>
   {own&&onDevice&&!paused&&(preLive||!person.host)&&<div className="live-tile-devices" aria-label="Your media controls"><button aria-label={camera?'Turn camera off':'Turn camera on'} aria-pressed={!!camera} disabled={!!deviceBusy||media.status!=='connected'} onClick={()=>onDevice('camera',!camera)}>{camera?<Camera size={20}/>:<CameraOff size={20}/>}</button><button aria-label={mic?'Mute microphone':'Turn microphone on'} aria-pressed={!!mic} disabled={!!deviceBusy||media.status!=='connected'||!!state.self?.mic_blocked&&!mic} onClick={()=>onDevice('mic',!mic)}>{mic?<Mic size={20}/>:<MicOff size={20}/>}</button>{onSwitchCamera&&<button aria-label="Switch camera" disabled={!!deviceBusy||!camera} onClick={onSwitchCamera}><RefreshCw size={18}/></button>}{onLeaveSeat&&<button className="live-seat-exit" aria-label="Leave Guest seat and keep watching" title="Leave seat · keep watching" disabled={!!deviceBusy} onClick={onLeaveSeat}><ChevronDown size={19}/></button>}</div>}
  </article>;
 };
 // One keyed sibling list across every composition keeps existing video
 // elements/tracks mounted when the Host changes layout or Main Stage.
 const visible=preLive?all.filter(p=>p.host):primary;
 return <div className="broadcast-stage"><div style={{'--guest-count':Math.max(1,visible.length-1)}} data-anchor={state.broadcast.stage_presentation?.anchor||'right'} data-count={visible.length} className={'broadcast-layout live-composed-stage live-composed-'+(preLive||visible.length===1?'solo':mode)}>{visible.map((p,i)=>tile(p,i===0))}</div>
 {!preLive&&overflow.length>0&&<div className="broadcast-guest-tiles">{overflow.map(p=>tile(p))}</div>}
 {!preLive&&!(state.guests||[]).length&&<p className="live-hint">Guest seats are available. Open Guests to invite someone.</p>}</div>;
}
