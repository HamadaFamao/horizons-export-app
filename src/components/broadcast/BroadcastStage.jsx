import React from 'react';
import {Camera,CameraOff,Mic,MicOff,ChevronDown,RefreshCw} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import BroadcastVideo from './BroadcastVideo';
import {resolveStageLayout} from '@/lib/broadcastStageLayout';
import './stage-composer.css';

export default function BroadcastStage({state,media,preLive=false,onSelect,selfId,onDevice,deviceBusy,onLeaveSeat,onSwitchCamera}){
 const {t}=useTranslation();
 const {mode,primary,overflow,all}=resolveStageLayout(state);
 const fallback=state.broadcast.cover_url||state.channelCover||state.host.avatar_url||'/branding/famo-mark-approved-transparent.png';
 const tile=(person,main=false)=>{
  const mediaTrack=media.tracks.find(tTrack=>tTrack.identity===person.identity);
  const sleeping=person.host&&!state.broadcast.host_away&&Date.parse(state.broadcast.host_navigation_until)>Date.now()&&!mediaTrack?.track;
  const paused=person.host&&(state.broadcast.host_away||state.broadcast.state==='reconnecting');
  const own=person.user_id===selfId;
  const camera=paused?false:own?media.camera:mediaTrack?.camera;
  const mic=paused||person.mic_blocked?false:own?media.mic:mediaTrack?.mic;
  const artwork=person.host?fallback:person.avatar_url||'/branding/famo-mark-approved-transparent.png';
  return <article key={person.user_id} data-participant-id={person.user_id} data-host={person.host||undefined} data-main={main||undefined} className={main?'broadcast-main':'broadcast-layout-tile'} onClick={e=>{if(!e.target.closest('button,a,input,select,textarea')&&!(own&&visible.length===1))onSelect?.(person);}}>
   {(paused||sleeping)&&!preLive?<div className="broadcast-recovery"><img src={fallback} alt=""/><p role="status">{sleeping?t('s3.stage.person_briefly_outside',{name:person.name}):state.broadcast.host_away?t('s3.stage.person_away',{name:person.name}):t('s3.stage.person_reconnecting',{name:person.name})}</p><small>{sleeping?t('s3.stage.media_sleeping'):state.broadcast.host_away?t('s3.stage.camera_mic_paused'):t('s3.stage.waiting_connection')}</small></div>:camera&&mediaTrack?.track?<BroadcastVideo track={mediaTrack.track} local={!!mediaTrack.local}/>:<div className="live-camera-placeholder"><img src={artwork} alt=""/><div><CameraOff size={28}/><strong>{camera===false?t('s3.stage.camera_off'):camera?t('s3.stage.connecting_video'):t('s3.stage.connecting_media')}</strong><small>{mic?t('s3.stage.audio_on'):mic===false?t('s3.stage.mic_is_off'):t('s3.stage.audio_updating')}</small></div></div>}
   <button className="live-participant-label" disabled={!onSelect} onClick={()=>onSelect?.(person)}><img src={person.avatar_url||'/default-avatar.svg'} alt=""/><span>{person.name} · {person.host?t('s3.stage.role_host'):t('s3.stage.role_guest')}</span>{!own&&mic===false&&<MicOff className="live-device-off" size={16} aria-label={t('s3.stage.mic_off')}/>}{!own&&camera===false&&<CameraOff className="live-device-off" size={16} aria-label={t('s3.stage.camera_off')}/>}</button>
   {own&&onDevice&&!paused&&(preLive||!person.host)&&<div className="live-tile-devices" aria-label={t('s3.stage.your_media_controls')}><button aria-label={camera?t('s3.stage.turn_camera_off'):t('s3.stage.turn_camera_on')} aria-pressed={!!camera} disabled={!!deviceBusy||media.status!=='connected'} onClick={()=>onDevice('camera',!camera)}>{camera?<Camera size={20}/>:<CameraOff size={20}/>}</button><button aria-label={mic?t('s3.stage.mute_mic'):t('s3.stage.turn_mic_on')} aria-pressed={!!mic} disabled={!!deviceBusy||media.status!=='connected'||!!state.self?.mic_blocked&&!mic} onClick={()=>onDevice('mic',!mic)}>{mic?<Mic size={20}/>:<MicOff size={20}/>}</button>{onSwitchCamera&&<button aria-label={t('s3.stage.switch_camera')} disabled={!!deviceBusy||!camera} onClick={onSwitchCamera}><RefreshCw size={18}/></button>}{onLeaveSeat&&<button className="live-seat-exit" aria-label={t('s3.stage.leave_seat_aria')} title={t('s3.stage.leave_seat_title')} disabled={!!deviceBusy} onClick={onLeaveSeat}><ChevronDown size={19}/></button>}</div>}
  </article>;
 };
 // One keyed sibling list across every composition keeps existing video
 // elements/tracks mounted when the Host changes layout or Main Stage.
 const visible=preLive?all.filter(p=>p.host):primary;
 return <div className="broadcast-stage"><div style={{'--guest-count':Math.max(1,visible.length-1)}} data-anchor={state.broadcast.stage_presentation?.anchor||'right'} data-count={visible.length} className={'broadcast-layout live-composed-stage live-composed-'+(preLive||visible.length===1?'solo':mode)}>{visible.map((p,i)=>tile(p,i===0))}</div>
 {!preLive&&overflow.length>0&&<div className="broadcast-guest-tiles">{overflow.map(p=>tile(p))}</div>}
 {!preLive&&!(state.guests||[]).length&&<p className="live-hint">{t('s3.stage.guest_seats_hint')}</p>}</div>;
}
