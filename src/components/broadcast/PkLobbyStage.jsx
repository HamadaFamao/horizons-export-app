import React from 'react';
import BroadcastVideo from './BroadcastVideo';
import {isPkReadyConfirmed} from '@/lib/pkReadyIntent';
import './pk-live-lobby.css';
export default function PkLobbyStage({pk,broadcastId,hidden}){
 const lobby=pk.state?.lobby;if(!lobby||hidden)return null;
 const seats=(lobby.slots||lobby.hosts).map(q=>({...q,...lobby.hosts.find(h=>h.broadcast_id===q.broadcast_id)}));
 const assembly=pk.state?.teamSnapshot?.assemblies?.find(s=>s.id===lobby.session.id);
 return <section className="pk-live-lobby" aria-label="Live PK lobby" data-count={lobby.hosts.length}>
  <header><strong>⚔ PK Lobby</strong><span>{lobby.session.state==='media_pending'?'Preparing the round':'Talk together · round not started'}</span></header>
  <div className="pk-lobby-live-grid">{seats.map(h=>{if(!h.broadcast_id)return <article key={h.slot}><div className="pk-lobby-video-placeholder"><small>Open seat · invite a Host</small></div></article>;const primary=h.broadcast_id===broadcastId,media=pk.received[lobby.session.id+':'+h.broadcast_id],camera=media?.tracks?.find(t=>t.kind==='video'&&!t.muted);return <article key={h.slot||h.broadcast_id} data-primary={primary||undefined}>
   {!primary&&(camera?<BroadcastVideo track={camera.track}/>:<div className="pk-lobby-video-placeholder"><img src={h.avatar_url||'/default-avatar.svg'} alt=""/><small>{media?.status==='connected'?'Camera off':'Connecting…'}</small>{media?.error&&<button onClick={()=>pk.retryMedia(h.broadcast_id)}>Retry</button>}</div>)}
   <span>{h.name}{(assembly?isPkReadyConfirmed(assembly,h.host_id):h.ready)?' · ✓ Ready':''}</span>
  </article>;})}</div>
  {Object.values(pk.received).some(m=>m.audioBlocked)&&<button className="pk-lobby-audio" onClick={pk.startAudio}>Enable sound</button>}
 </section>;
}
