import CatalogGiftPresentation from '@/components/gifts/CatalogGiftPresentation';
import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useTranslation} from 'react-i18next';
import {GiftAsset} from '@/components/room/GiftPanel';
import {RoomEmojiAsset} from '@/components/room/RoomChat';
import useCommunityAnnouncement from '@/hooks/useCommunityAnnouncement';
import GlobalMessageBanner from '@/components/room/GlobalMessageBanner';
import GiftActivityBanner from '@/components/room/GiftActivityBanner';
import {getGiftTier} from '@/lib/roomGiftTier';
import useParticipantIdentities from '@/hooks/useParticipantIdentities';
import {useAuth} from '@/contexts/AuthContext';
import useRoomGiftActivity from '@/hooks/useRoomGiftActivity';
import {collectLiveActivities,globalGiftPayload} from '@/lib/liveActivityEvents';

export default function LiveActivityBar({state,following,pkActive=false}){
 const {t}=useTranslation();
 const {user}=useAuth(),ended=state.broadcast.state==='ended';
 const announcement=useCommunityAnnouncement(state.broadcast.state!=='ended');
 const previous=useRef(null),seen=useRef(new Set()),[activity,setActivity]=useState(null);
 const previousFollowing=useRef(following);
 const identityFor=useParticipantIdentities([...(state.audience||[]).map(p=>({id:p.user_id,name:p.name,avatar_url:p.avatar_url})),...(state.giftEvents||[]).flatMap(g=>[{id:g.sender_id,name:g.sender_name},{id:g.recipient_id,name:g.recipient_name}]),...(announcement?[{id:announcement.user_id}]:[])]);
 const [queue,setQueue]=useState([]);
 const publishGlobal=useRoomGiftActivity(!ended,p=>{if(p.broadcast_id===state.broadcast.id)return;setQueue(v=>[...v,{key:p.event_id||'global:'+p.ts,global:p}].slice(-20));});
 useEffect(()=>{
  if(previousFollowing.current===false&&following===true)setActivity({key:'follow:'+Date.now(),kind:'follow'});
  previousFollowing.current=following;
 },[following]);
 useEffect(()=>{
  if(state.broadcast.state==='ended'){setActivity(null);setQueue([]);return;}
  const events=collectLiveActivities(state,previous.current,seen.current);
  previous.current=state;if(events.length)setQueue(v=>[...v,...events].slice(-20));
  for(const event of events)if(event.gift){const payload=globalGiftPayload(state,event.gift,user?.id,identityFor);if(payload)void publishGlobal(payload).catch(()=>{});}
 },[state]);
 useEffect(()=>{if(!ended&&!announcement&&!activity&&queue.length){setActivity(queue[0]);setQueue(v=>v.slice(1));}},[ended,announcement,activity,queue]);
 useEffect(()=>{if(!activity||announcement||activity.gift||activity.global?.animation_url)return;const timer=setTimeout(()=>setActivity(null),3500);return()=>clearTimeout(timer);},[activity,announcement]);
 const gift=activity?.gift,global=activity?.global;
 const tier=getGiftTier(gift?.coins_spent);
 const presentationGift=gift||(global?.animation_url?{...global,icon_url:global.gift_icon}:null);
 const banner=global?{senderName:global.sender_name,senderAvatar:global.sender_avatar,receiverName:global.receiver_name,receiverAvatar:global.receiver_avatar,giftName:global.gift_name,giftIcon:global.gift_icon,isGlobal:global.is_global}:gift&&{senderName:gift.sender_name,senderAvatar:identityFor({id:gift.sender_id})?.avatar_url,receiverName:gift.recipient_name,receiverAvatar:identityFor({id:gift.recipient_id})?.avatar_url,giftName:gift.gift_name,giftIcon:gift.icon_url,isGlobal:tier==='global'};
 const bannerAsset=banner?.giftIcon||gift?.animation_url||global?.animation_url;
 const joinedTarget=document.querySelector('.classic-chat-activity');
 const joined=activity?.joined;
 const joinedProfile=joined&&identityFor({id:joined.user_id});
 const activityText=act=>{
  if(!act)return '';
  if(act.kind==='follow')return t('s3.activityBar.following_channel');
  if(act.joined)return t('s3.activityBar.user_joined',{name:joinedProfile?.name||act.joined.name});
  if(typeof act.text==='string'&&act.text.endsWith(' joined the Stage'))return t('s3.activityBar.joined_stage',{name:act.text.slice(0,-17)});
  if(typeof act.text==='string'&&act.text.endsWith(' left the Stage'))return t('s3.activityBar.left_stage',{name:act.text.slice(0,-15)});
  return act.text||'';
 };
 return <>{!ended&&!announcement&&joined&&joinedTarget&&createPortal(<div key={activity.key} className="live-joined-activity live-chat-joined"><img src={joinedProfile?.avatar_url||joined.avatar_url||'/default-avatar.svg'} alt=""/><strong>{joinedProfile?.name||joined.name}</strong><ProfileIdentityBadges profile={{...joined,...joinedProfile}}/><span>{t('s3.activityBar.joined')}</span></div>,joinedTarget,activity.key)}{!ended&&((activity&&!joined)||announcement)&&<div className="live-parity-activity" role="status">{announcement?<GlobalMessageBanner activeGlobalMsg={{...announcement,senderName:identityFor({id:announcement.user_id})?.name||t('s3.activityBar.user_fallback'),senderAvatar:identityFor({id:announcement.user_id})?.avatar_url}}/>:banner?pkActive?<div className="pk-gift-activity"><span className="pk-gift-person"><img src={banner.senderAvatar||'/default-avatar.svg'} alt=""/><strong>{banner.senderName}</strong></span><span aria-hidden="true">→</span><span className="pk-gift-item">{/\.(json|lottie)(\?|$)/i.test(bannerAsset||'')?<RoomEmojiAsset src={bannerAsset} loop={false}/>:<GiftAsset url={bannerAsset} alt={banner.giftName}/>}<span>{banner.giftName}</span></span><span aria-hidden="true">→</span><span className="pk-gift-person"><img src={banner.receiverAvatar||'/default-avatar.svg'} alt=""/><strong>{banner.receiverName}</strong></span></div>:<GiftActivityBanner largeGiftBanner={banner}/>:<div className="live-joined-activity">{activity.avatar&&<img src={activity.avatar} alt=""/>}{activityText(activity)}</div>}</div>}{!ended&&!announcement&&presentationGift&&<CatalogGiftPresentation key={activity.key}
   gift={presentationGift} surface="broadcast" container={document.querySelector('.broadcast-stage')}
   onComplete={()=>setActivity(current=>current?.key===activity.key?null:current)}/> }</>;
}
