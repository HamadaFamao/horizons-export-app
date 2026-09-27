import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {GiftAsset} from '@/components/room/GiftPanel';
import {RoomEmojiAsset} from '@/components/room/RoomChat';
import useCommunityAnnouncement from '@/hooks/useCommunityAnnouncement';
import GlobalMessageBanner from '@/components/room/GlobalMessageBanner';
import GiftActivityBanner from '@/components/room/GiftActivityBanner';
import {showRoomGiftEffect} from '@/lib/roomGiftEffect';
import {getGiftTier} from '@/lib/roomGiftTier';
import useParticipantIdentities from '@/hooks/useParticipantIdentities';
import {useAuth} from '@/contexts/AuthContext';
import useRoomGiftActivity from '@/hooks/useRoomGiftActivity';
import {collectLiveActivities,globalGiftPayload} from '@/lib/liveActivityEvents';
export default function LiveActivityBar({state,following,pkActive=false}){
 const {user}=useAuth(),ended=state.broadcast.state==='ended';
 const announcement=useCommunityAnnouncement(state.broadcast.state!=='ended');
 const previous=useRef(null),seen=useRef(new Set()),[activity,setActivity]=useState(null);
 const previousFollowing=useRef(following);
 const identityFor=useParticipantIdentities([...(state.audience||[]).map(p=>({id:p.user_id,name:p.name,avatar_url:p.avatar_url})),...(state.giftEvents||[]).flatMap(g=>[{id:g.sender_id,name:g.sender_name},{id:g.recipient_id,name:g.recipient_name}]),...(announcement?[{id:announcement.user_id}]:[])]);
 const [queue,setQueue]=useState([]);
 const publishGlobal=useRoomGiftActivity(!ended,p=>{if(p.broadcast_id===state.broadcast.id)return;setQueue(v=>[...v,{key:p.event_id||'global:'+p.ts,global:p}].slice(-20));});
 useEffect(()=>{
  if(previousFollowing.current===false&&following===true)setActivity({key:'follow:'+Date.now(),text:'You are following this Channel'});
  previousFollowing.current=following;
 },[following]);
 useEffect(()=>{
  if(state.broadcast.state==='ended'){setActivity(null);setQueue([]);return;}
  const events=collectLiveActivities(state,previous.current,seen.current);
  previous.current=state;if(events.length)setQueue(v=>[...v,...events].slice(-20));
  for(const event of events)if(event.gift){const payload=globalGiftPayload(state,event.gift,user?.id,identityFor);if(payload)void publishGlobal(payload).catch(()=>{});}
 },[state]);
 useEffect(()=>{if(!ended&&!announcement&&!activity&&queue.length){setActivity(queue[0]);setQueue(v=>v.slice(1));}},[ended,announcement,activity,queue]);
 useEffect(()=>{if(!activity||announcement)return;const timer=setTimeout(()=>setActivity(null),activity.gift||activity.global?12000:3500);return()=>clearTimeout(timer);},[activity,announcement]);
 const gift=activity?.gift,target=gift&&document.querySelector(`[data-participant-id="${gift.recipient_id}"]`),url=gift?.animation_url||gift?.icon_url;
 const tier=getGiftTier(gift?.coins_spent),large=tier==='large'||tier==='global';
 const global=activity?.global;
 useEffect(()=>{if(ended||announcement)return;if(global)return showRoomGiftEffect({url:global.animation_url,isGlobal:global.is_global,container:document.querySelector('[data-classic] .broadcast-stage')});if(gift&&large)return showRoomGiftEffect({url:gift.animation_url||gift.icon_url,isGlobal:tier==='global',container:document.querySelector('[data-classic] .broadcast-stage')});},[gift,large,tier,global,ended,announcement]);
 const banner=global?{senderName:global.sender_name,senderAvatar:global.sender_avatar,receiverName:global.receiver_name,receiverAvatar:global.receiver_avatar,giftName:global.gift_name,giftIcon:global.gift_icon,isGlobal:global.is_global}:gift&&{senderName:gift.sender_name,senderAvatar:identityFor({id:gift.sender_id})?.avatar_url,receiverName:gift.recipient_name,receiverAvatar:identityFor({id:gift.recipient_id})?.avatar_url,giftName:gift.gift_name,giftIcon:gift.icon_url,isGlobal:tier==='global'};
 const bannerAsset=banner?.giftIcon||gift?.animation_url||global?.animation_url;
 const destination=target?.getBoundingClientRect(),origin=document.querySelector('[aria-label="Send a gift"]')?.getBoundingClientRect();
 const flight=origin&&destination?{'--gift-flight-x':`${origin.left+origin.width/2-destination.left-destination.width/2}px`,'--gift-flight-y':`${origin.top+origin.height/2-destination.top-destination.height/2}px`}:undefined;
 const joinedTarget=document.querySelector('.classic-chat-activity');
 const joined=activity?.joined;
 const joinedProfile=joined&&identityFor({id:joined.user_id});
 return <>{!ended&&!announcement&&joined&&joinedTarget&&createPortal(<div key={activity.key} className="live-joined-activity live-chat-joined"><img src={joinedProfile?.avatar_url||joined.avatar_url||'/default-avatar.svg'} alt=""/><strong>{joinedProfile?.name||joined.name}</strong><ProfileIdentityBadges profile={{...joined,...joinedProfile}}/><span>joined</span></div>,joinedTarget,activity.key)}{!ended&&((activity&&!joined)||announcement)&&<div className="live-parity-activity" role="status">{announcement?<GlobalMessageBanner activeGlobalMsg={{...announcement,senderName:identityFor({id:announcement.user_id})?.name||'User',senderAvatar:identityFor({id:announcement.user_id})?.avatar_url}}/>:banner?pkActive?<div className="pk-gift-activity"><span className="pk-gift-person"><img src={banner.senderAvatar||'/default-avatar.svg'} alt=""/><strong>{banner.senderName}</strong></span><span aria-hidden="true">→</span><span className="pk-gift-item">{/\.(json|lottie)(\?|$)/i.test(bannerAsset||'')?<RoomEmojiAsset src={bannerAsset} loop={false}/>:<GiftAsset url={bannerAsset} alt={banner.giftName}/>}<span>{banner.giftName}</span></span><span aria-hidden="true">→</span><span className="pk-gift-person"><img src={banner.receiverAvatar||'/default-avatar.svg'} alt=""/><strong>{banner.receiverName}</strong></span></div>:<GiftActivityBanner largeGiftBanner={banner}/>:<div className="live-joined-activity">{activity.avatar&&<img src={activity.avatar} alt=""/>}{activity.text}</div>}</div>}{!ended&&!announcement&&target&&!large&&createPortal(<div className="live-stage-gift" style={flight} aria-label={gift.gift_name}>{/\.(json|lottie)(\?|$)/i.test(url||'')?<RoomEmojiAsset src={url} loop={false}/>:<GiftAsset url={url} alt={gift.gift_name} className="live-gift-animation"/>}</div>,target,activity.key)}</>;
}

