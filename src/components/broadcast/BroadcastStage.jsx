import React from 'react';
import BroadcastVideo from './BroadcastVideo';
export default function BroadcastStage({state,media,isHost}){
 const b=state.broadcast,hostPresent=media.tracks.some(p=>p.identity===state.hostIdentity);
 const recovering=b.state==='reconnecting'||(b.state==='live'&&media.status==='connected'&&!hostPresent);
 const delegated=!recovering&&b.host_connected&&b.main_stage_user_id;
 const selected=delegated?state.guests?.find(p=>p.user_id===delegated):null;
 const identity=selected?.identity||state.hostIdentity,main=media.tracks.find(p=>p.identity===identity);
 const fallback=b.cover_url||state.host.avatar_url||'/branding/logo-primary.png';
 return <div className="broadcast-stage"><div className="broadcast-main">{recovering?<div className="broadcast-recovery"><img src={fallback} alt="" onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src='/branding/logo-primary.png';}}/><p role="status">{state.host.name} is reconnecting…</p><small>Chat and guest audio remain available.</small></div>:<BroadcastVideo track={main?.track} local={!!main?.local}/>}<strong>{selected?.name||state.host.name}{selected?' · Guest on Main Stage':' · Host'}</strong></div><div className="broadcast-guest-tiles">{selected&&<article><BroadcastVideo track={media.tracks.find(p=>p.identity===state.hostIdentity)?.track} local={isHost}/><span>{state.host.name} · Host</span></article>}{[1,2,3,4].map(seat=>{const g=state.guests?.find(p=>p.seat===seat);if(g?.user_id===selected?.user_id)return null;const t=media.tracks.find(p=>p.identity===g?.identity);return <article key={seat}>{g?<><BroadcastVideo track={t?.track} local={!!t?.local}/><span>{g.name} · {g.connected?'Guest':'Connecting'}</span></>:<p>Guest seat {seat}</p>}</article>;})}</div></div>;
}
