import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Room,RoomEvent,Track} from 'livekit-client';
import {Volume2,VolumeX} from 'lucide-react';
import {broadcast} from '@/lib/broadcast';
import {livePreviewLease} from '@/lib/livePreviewLease';
import {livePreviewIdentity} from '@/lib/livePreviewParticipant';
import {liveArtwork} from '@/lib/broadcastEntry';
import BroadcastVideo from './BroadcastVideo';
import './live-preview.css';

const visibleCards=new Map();let chosen=null;
function choose(){const next=document.hidden?null:[...visibleCards.entries()].filter(([,v])=>v.ratio>=0.6).sort((a,b)=>b[1].ratio-a[1].ratio)[0];
 const key=next?.[0]||null;if(key===chosen)return;chosen=key;void livePreviewLease.select(key,next?.[1].start).catch(()=>{});
}
export default function LivePreviewCard({item}){
 const element=useRef(null),room=useRef(null),audio=useRef(new Map()),mutedRef=useRef(true),[track,setTrack]=useState(null),[muted,setMuted]=useState(true);
 useEffect(()=>{
  let alive=true;const key=Symbol(item.id);
  const start=async()=>{
   let identity=null,previewGeneration=null,r=null,timer=null,stopped=false;
   const stop=async()=>{if(stopped)return;stopped=true;clearTimeout(timer);if(alive){setTrack(null);setMuted(true);mutedRef.current=true;}for(const [t,el] of audio.current){t.detach(el);el.remove();}audio.current.clear();r?.removeAllListeners();await r?.disconnect();if(room.current===r)room.current=null;if(identity)try{await broadcast('preview_leave',{broadcastId:item.id,identity,previewGeneration});}catch{/* The server retirement barrier prevents Join until targeted cleanup is acknowledged. */}};
   try{
    const c=await broadcast('preview_join',{broadcastId:item.id,requestId:crypto.randomUUID()});identity=c.preview.identity;previewGeneration=c.preview.generation;
    if(!alive){await stop();return ()=>{};}
    r=new Room({adaptiveStream:true,dynacast:true});room.current=r;
    const update=()=>{if(!alive)return;const identity=livePreviewIdentity(c);
     const p=r.remoteParticipants.get(identity),pub=p?.getTrackPublication(Track.Source.Camera);
     setTrack(!pub?.isMuted&&pub?.track?.mediaStreamTrack?.readyState!=='ended'?pub?.track||null:null);
    };
    r.on(RoomEvent.TrackSubscribed,t=>{if(t.kind===Track.Kind.Audio){const el=t.attach();el.muted=mutedRef.current;el.autoplay=true;document.body.appendChild(el);audio.current.set(t,el);}update();});
    r.on(RoomEvent.TrackUnsubscribed,t=>{const el=audio.current.get(t);if(el){t.detach(el);el.remove();audio.current.delete(t);}update();});
    for(const event of [RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.ParticipantDisconnected])r.on(event,update);
    r.on(RoomEvent.Disconnected,()=>{void stop();});
    await r.connect(c.url,c.token);update();
    const renew=async()=>{if(stopped)return;try{await broadcast('preview_read',{broadcastId:item.id,identity,previewGeneration});if(!stopped)timer=setTimeout(renew,15000);}catch{await stop();}};
    if(!stopped)timer=setTimeout(renew,15000);
   }catch{await stop();}
   return stop;
  };
  visibleCards.set(key,{ratio:0,start});
  const observer=new IntersectionObserver(entries=>{const entry=visibleCards.get(key);if(entry){entry.ratio=entries[0].intersectionRatio;choose();}},{threshold:[0,0.6,0.8,1]});
  observer.observe(element.current);document.addEventListener('visibilitychange',choose);
  return()=>{alive=false;observer.disconnect();visibleCards.delete(key);document.removeEventListener('visibilitychange',choose);choose();};
 },[item.id]);
 const toggle=async()=>{const next=!muted;try{if(!next)await room.current?.startAudio();mutedRef.current=next;for(const el of audio.current.values())el.muted=next;setMuted(next);}catch{mutedRef.current=true;for(const el of audio.current.values())el.muted=true;setMuted(true);}};
 return <article ref={element} className="live-discovery-card live-preview-card"><Link to={item.channel_id?'/live/channel/'+item.channel_id:'/live/'+item.id} onClick={()=>void livePreviewLease.stop()} aria-label={'Join '+item.title}>
 <div className="live-discovery-art">{track?<BroadcastVideo track={track}/>:<img src={liveArtwork(item)} alt="" loading="lazy"/>}<span className="live-discovery-badge">LIVE</span></div>
 <div className="live-discovery-copy"><img src={item.avatar_url||'/default-avatar.svg'} alt="" className="broadcast-avatar"/><div><strong>{item.title}</strong><span>{item.name}</span></div></div></Link>
 {track&&<button className="live-preview-sound" aria-label={muted?'Unmute preview':'Mute preview'} onClick={toggle}>{muted?<VolumeX size={18}/>:<Volume2 size={18}/>}</button>}</article>;
}
