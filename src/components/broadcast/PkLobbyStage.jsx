import React from 'react';
import {useTranslation} from 'react-i18next';
import BroadcastVideo from './BroadcastVideo';
import {isPkReadyConfirmed} from '@/lib/pkReadyIntent';
import './pk-live-lobby.css';
export default function PkLobbyStage({pk,broadcastId,hidden}){
 const {t}=useTranslation();
 const lobby=pk.state?.lobby;if(!lobby||hidden)return null;
 const seats=(lobby.slots||lobby.hosts).map(q=>({...q,...lobby.hosts.find(h=>h.broadcast_id===q.broadcast_id)}));
 const assembly=pk.state?.teamSnapshot?.assemblies?.find(s=>s.id===lobby.session.id);
 return <section className="pk-live-lobby" aria-label={t('s3.pk.lobbyStage.lobbyAria')} data-count={lobby.hosts.length}>
  <header><strong>⚔ {t('s3.pk.lobbyStage.title')}</strong><span>{lobby.session.state==='media_pending'?t('s3.pk.lobbyStage.preparingRound'):t('s3.pk.lobbyStage.talkTogether')}</span></header>
  <div className="pk-lobby-live-grid">{seats.map(h=>{if(!h.broadcast_id)return <article key={h.slot} data-slot={h.slot} data-team={h.team_side||h.slot?.[0]}><div className="pk-lobby-video-placeholder"><small>{t('s3.pk.lobbyStage.openSeatInviteHost')}</small></div></article>;const primary=h.broadcast_id===broadcastId,media=pk.received[lobby.session.id+':'+h.broadcast_id],camera=media?.tracks?.find(track=>track.kind==='video'&&!track.muted);const ready=assembly?isPkReadyConfirmed(assembly,h.host_id):h.ready;const teamSide=h.team_side||h.slot?.[0];return <article key={h.slot||h.broadcast_id} data-slot={h.slot} data-team={teamSide} data-primary={primary||undefined}>
   {!primary&&(camera?<BroadcastVideo track={camera.track}/>:<div className="pk-camera-off pk-lobby-video-placeholder"><img className="pk-avatar-backdrop" src={h.avatar_url||'/default-avatar.svg'} alt=""/><img className="pk-avatar-portrait" data-team={teamSide} src={h.avatar_url||'/default-avatar.svg'} alt={h.name||''}/><span>{media?.status==='connected'?t('s3.pk.lobbyStage.cameraOff'):t('s3.pk.lobbyStage.connecting')}</span>{media?.error&&<button onClick={()=>pk.retryMedia(h.broadcast_id)}>{t('s3.pk.lobbyStage.retry')}</button>}</div>)}
   <span>{ready?t('s3.pk.lobbyStage.hostWithReady',{name:h.name||''}):h.name}</span>
  </article>;})}</div>
  {Object.values(pk.received).some(m=>m.audioBlocked)&&<button className="pk-lobby-audio" onClick={pk.startAudio}>{t('s3.pk.lobbyStage.enableSound')}</button>}
 </section>;
}
