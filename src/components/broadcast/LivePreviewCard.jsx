import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Room,RoomEvent,Track} from 'livekit-client';
import {Crown,Eye,Volume2,VolumeX} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {broadcast} from '@/lib/broadcast';
import {useAuth} from '@/contexts/AuthContext';
import {broadcastMediaSessions as sessions} from '@/lib/broadcastMediaSessions';
import {livePreviewLease} from '@/lib/livePreviewLease';
import {livePreviewIdentity} from '@/lib/livePreviewParticipant';
import {liveArtwork} from '@/lib/broadcastEntry';
import {honorTierMeta} from '@/features/competitions/model';
import HonorTierBadgeIcon from '@/features/competitions/HonorTierBadgeIcon';
import BroadcastVideo from './BroadcastVideo';
import { BusinessCategoryChip, PromotedDisclosureChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import FamoHeartMark from '@/components/FamoHeartMark';
import { formatCompactTapCount } from '@/lib/roomTapCount';
import './live-preview.css';

const visibleCards=new Map();let chosen=null,chosenEpoch=null;
function choose(){
 const next=document.hidden?null:[...visibleCards.entries()].filter(([,v])=>v.ratio>=0.6&&v.eligible()).sort((a,b)=>b[1].ratio-a[1].ratio)[0];
 const key=next?.[0]||null,epoch=next?.[1].epoch()||null;
 if(key===chosen&&epoch===chosenEpoch)return;
 chosen=key;chosenEpoch=epoch;
 void livePreviewLease.select(key?{key,epoch}:null,next?.[1].start).catch(()=>{});
}
export default function LivePreviewCard({item,allowRetained=false,variant='grid',isOwn=false}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const {user}=useAuth();
 const element=useRef(null),room=useRef(null),audio=useRef(new Map()),mutedRef=useRef(true),[track,setTrack]=useState(null),[muted,setMuted]=useState(true),[silent,setSilent]=useState(false);
 useEffect(()=>{
  let alive=true;const key=Symbol(item.id);
  const retained=()=>sessions.retained(user?.id);
  const eligible=()=>{const e=retained();return !e||(allowRetained&&e.users===0&&e.credential?.self?.role==='viewer'&&e.credential.broadcast?.id!==item.id&&e.state.status==='connected'&&!e.state.sleeping&&!e.state.error&&(!e.state.suspended||e.state.suspendReason==='navigation'));};
  const epoch=()=>{const e=retained();return e?`${e.key}:${e.identity}:${e.users}:${e.state.status}:${e.state.suspendReason||''}`:'idle';};
  const start=async()=>{
   let identity=null,previewGeneration=null,r=null,timer=null,stopped=false;
   const stop=async()=>{if(stopped)return;stopped=true;clearTimeout(timer);if(alive){setTrack(null);setMuted(true);setSilent(false);mutedRef.current=true;}for(const [trk,el] of audio.current){trk.detach(el);el.remove();}audio.current.clear();r?.removeAllListeners();await r?.disconnect();if(room.current===r)room.current=null;if(identity)try{await broadcast('preview_leave',{broadcastId:item.id,identity,previewGeneration});}catch{/* Exact server retirement ACK is still required before replacement/admission. */}};
   try{
    if(!eligible()||document.hidden)return stop;
    const e=retained(),source=e?{surface:'home',sourceBroadcastId:e.credential.broadcast.id,sourceIdentity:e.identity}:{};
    const c=await broadcast('preview_join',{broadcastId:item.id,requestId:crypto.randomUUID(),...source});identity=c.preview.identity;previewGeneration=c.preview.generation;
    if(!alive||!eligible()||document.hidden||retained()?.identity!==e?.identity){await stop();return ()=>{};}
    const videoOnly=c.preview.silent===true;
    setSilent(videoOnly);mutedRef.current=true;setMuted(true);
    r=new Room({adaptiveStream:true,dynacast:true});room.current=r;
    const update=()=>{if(!alive||stopped)return;const target=livePreviewIdentity(c);
     const p=r.remoteParticipants.get(target),pub=p?.getTrackPublication(Track.Source.Camera);
     pub?.setVideoQuality?.(0);
     if(videoOnly)for(const person of r.remoteParticipants.values())for(const publication of person.trackPublications.values()){
      const wanted=person.identity===target&&publication.source===Track.Source.Camera;
      if(publication.isSubscribed!==wanted)publication.setSubscribed(wanted);
      if(wanted)publication.setVideoQuality?.(0);
     }
     setTrack(!pub?.isMuted&&pub?.track?.mediaStreamTrack?.readyState!=='ended'?pub?.track||null:null);
    };
    r.on(RoomEvent.TrackSubscribed,trk=>{if(trk.kind===Track.Kind.Audio&&!videoOnly){const el=trk.attach();el.muted=mutedRef.current;el.autoplay=true;document.body.appendChild(el);audio.current.set(trk,el);}update();});
    r.on(RoomEvent.TrackUnsubscribed,trk=>{const el=audio.current.get(trk);if(el){trk.detach(el);el.remove();audio.current.delete(trk);}update();});
    for(const event of [RoomEvent.TrackPublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected])r.on(event,update);
    r.on(RoomEvent.Disconnected,()=>{void stop();});
    await r.connect(c.url,c.token,{autoSubscribe:!videoOnly});update();
    const renew=async()=>{if(stopped)return;try{if(document.hidden||!eligible()||retained()?.identity!==e?.identity)throw Error('preview_source_changed');await broadcast('preview_read',{broadcastId:item.id,identity,previewGeneration});if(!stopped)timer=setTimeout(renew,5000);}catch{await stop();}};
    if(!stopped)timer=setTimeout(renew,5000);
   }catch{await stop();}
   return stop;
  };
  visibleCards.set(key,{ratio:0,start,eligible,epoch});
  const unsubscribe=sessions.subscribe(choose);
  const observer=new IntersectionObserver(entries=>{const entry=visibleCards.get(key);if(entry){entry.ratio=entries[0].intersectionRatio;choose();}},{threshold:[0,0.6,0.8,1]});
  observer.observe(element.current);document.addEventListener('visibilitychange',choose);
  return()=>{alive=false;unsubscribe();observer.disconnect();visibleCards.delete(key);document.removeEventListener('visibilitychange',choose);choose();};
 },[item.id,allowRetained,user?.id]);
 const toggle=async()=>{if(silent)return;const next=!muted;try{if(!next)await room.current?.startAudio();mutedRef.current=next;for(const el of audio.current.values())el.muted=next;setMuted(next);}catch{mutedRef.current=true;for(const el of audio.current.values())el.muted=true;setMuted(true);}};
 const honor=item?.broadcaster_honor||null;
 const equippedTier=Number(honor?.equipped_tier??0);
 const currentTier=Number(honor?.current_tier??0);
 const badgeExpiresMs=honor?.active_badge_expires_at?Date.parse(honor.active_badge_expires_at):NaN;
 const hasActiveBadge=Boolean(honor?.active_badge_horizon)&&(!Number.isFinite(badgeExpiresMs)||badgeExpiresMs>Date.now());
 const showHonor=Boolean(honor&&(equippedTier>=1||hasActiveBadge));
 const tierForMeta=equippedTier>=1?equippedTier:(currentTier>=1?currentTier:(hasActiveBadge?1:0));
 const tierMeta=showHonor?honorTierMeta(tierForMeta):null;
 const honorTone=honorTierMeta(equippedTier)?.tone||tierMeta?.tone||'bronze';
 const maxStreak=Math.max(Number(honor?.current_daily_streak||0),Number(honor?.current_weekly_streak||0));
 const showStreak=maxStreak>=2;
 const pkMode=item?.pk_mode||null;
 const studioMode=item?.studio_mode||'classic';
 const guestCount=Number(item?.guest_count||0);
 const displayEngagement=Math.max(Number(item?.daily_engagement_points||0),Number(item?.session_engagement_points||0),Number(item?.like_count||0));
 const modeLabel=pkMode==='team2v2'?'⚔ PK 2v2':pkMode==='1v1'?'⚔ PK 1v1':studioMode==='podcast'?(isAr?'🎙 بودكاست':'🎙 Podcast'):studioMode==='gaming'?(isAr?'🎮 ألعاب':'🎮 Gaming'):null;
 const modeTone=pkMode?'pk':studioMode==='podcast'?'podcast':studioMode==='gaming'?'gaming':'';
 const honorRingClass=showHonor?` live-preview-card--honor-${honorTone}`:'';
 return <article ref={element} className={`live-discovery-card live-preview-card${honorRingClass}`} data-variant={variant} data-preview-silent={silent||undefined}>
  <div className="live-discovery-art-wrap">
   <Link to={item.channel_id?'/live/channel/'+item.channel_id:'/live/'+item.id} onClick={()=>void livePreviewLease.stop()} aria-label={t('s3.previewCard.join_title',{title:item.title})}>
    <div className="live-discovery-art">{track?<BroadcastVideo track={track}/>:<img src={liveArtwork(item)} alt="" loading="lazy"/>}<span className="live-discovery-badge"><i className="live-dot-pulse" aria-hidden="true"/>{t('s3.previewCard.live_badge')}</span>{modeLabel&&<span className="live-mode-badge" data-tone={modeTone}>{modeLabel}</span>}{isOwn&&<span className="live-own-chip">{isAr?'بثك':'Yours'}</span>}{guestCount>0&&<span className="live-guests-chip">+{guestCount}</span>}{displayEngagement>0&&<span className="live-engagement-chip" data-testid="live-preview-engagement-pill"><FamoHeartMark size={11}/><span>{formatCompactTapCount(displayEngagement)}</span></span>}<span className="live-discovery-count" aria-label={t('s3.broadcastPage.joinedCountAria',{count:Number(item.viewer_count||0)})}><Eye size={12} aria-hidden="true"/><span>{Number(item.viewer_count||0)}</span></span>{item.is_promoted&&<PromotedDisclosureChip className="absolute bottom-2 start-2"/>}</div>
   </Link>
   {track&&!silent&&<button type="button" className="live-preview-sound" aria-label={muted?t('s3.previewCard.unmute_preview'):t('s3.previewCard.mute_preview')} onClick={e=>{e.preventDefault();e.stopPropagation();void toggle();}}>{muted?<VolumeX size={16}/>:<Volume2 size={16}/>}</button>}
  </div>
  <Link to={item.channel_id?'/live/channel/'+item.channel_id:'/live/'+item.id} onClick={()=>void livePreviewLease.stop()} className="live-discovery-copy-link">
   <div className="live-discovery-copy"><img src={item.business_page?.logo_url||item.avatar_url||'/default-avatar.svg'} alt="" className="broadcast-avatar"/><div className="min-w-0 flex-1"><strong className="flex items-center gap-1">{item.title}{item.business_page?.is_verified&&<VerifiedCheckBadge verified size="sm"/>}</strong><span>{item.business_page?.name||item.name}</span>{item.category&&!item.business_page?.category&&<em className="live-category-tag">{item.category}</em>}{item.business_page?.category&&<div className="mt-1"><BusinessCategoryChip category={item.business_page.category} compact/></div>}{(tierMeta||showStreak)&&<div className="live-preview-honor-row">{tierMeta&&<span className={`live-preview-honor-pill live-preview-honor-pill--${honorTone}`}><HonorTierBadgeIcon track="broadcaster" tier={tierMeta.tier} size={16} fallback={<Crown size={11} aria-hidden="true"/>}/><span>{t(tierMeta.titleKey)}</span></span>}{showStreak&&<span className="live-preview-streak-pill" title={t('s3.competitions.broadcasters.winStreakBadge',{count:maxStreak,defaultValue:`×${maxStreak}`})} aria-label={t('s3.competitions.broadcasters.winStreakBadge',{count:maxStreak,defaultValue:`×${maxStreak}`})}><span aria-hidden="true">🔥</span><bdi dir="ltr">×{maxStreak}</bdi></span>}</div>}</div></div>
  </Link>
 </article>;
}
