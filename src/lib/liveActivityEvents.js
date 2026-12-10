import {getGiftTier} from './roomGiftTier.js';

export const LIVE_GIFT_BANNER_MIN_COINS = 5000;

// Read-only presentation of confirmed state. No wallet or Gift mutation belongs here.
export function collectLiveActivities(state,previous,seen,now=Date.now()){
 if(state.broadcast.state==='ended')return [];
 const events=[];
 const add=(key,event)=>{if(seen.has(key))return;seen.add(key);events.push({key,...event});};
 for(const person of state.audience||[]){
  if(!person.joined_at)continue;
  const key='join:'+person.user_id+':'+person.joined_at;
  // Admission can precede the first confirmed SFU presence. The roster only
  // exposes connected people, so use that confirmation when it is later.
  const confirmedAt=Math.max(Date.parse(person.joined_at),Date.parse(person.first_seen_at)||0);
  const alreadyJoinedAtPreviousObservation=previous?.broadcast?.observed_at&&confirmedAt<=Date.parse(previous.broadcast.observed_at);
  if(previous&&!alreadyJoinedAtPreviousObservation)add(key,{text:person.name+' joined',avatar:person.avatar_url,joined:person});else seen.add(key);
 }
 for(const gift of state.giftEvents||[]){
  const key='gift:'+(gift.sent_gift_id??gift.id);
  if(now-Date.parse(gift.created_at)<15000)add(key,{gift});else seen.add(key);
 }
 if(previous){
  for(const guest of state.guests||[])if(!previous.guests?.some(p=>p.user_id===guest.user_id))events.push({key:'seat:'+guest.user_id+':'+now,text:guest.name+' joined the Stage'});
  for(const guest of previous.guests||[])if(!state.guests?.some(p=>p.user_id===guest.user_id))events.push({key:'left:'+guest.user_id+':'+now,text:guest.name+' left the Stage'});
 }
 while(seen.size>500)seen.delete(seen.values().next().value);
 return events;
}

export function globalGiftPayload(state,gift,actorId,identityFor){
 const coinsSpent=Number(gift?.coins_spent||0);
 const tier=getGiftTier(coinsSpent);
 if(state.broadcast.visibility!=='public'||state.broadcast.state==='ended'||gift.sender_id!==actorId||coinsSpent<LIVE_GIFT_BANNER_MIN_COINS||!['large','global'].includes(tier))return null;
 return {event_id:gift.sent_gift_id?'gift:'+String(gift.sent_gift_id):'broadcast:'+state.broadcast.id+':'+gift.id,sent_gift_id:gift.sent_gift_id??null,broadcast_id:state.broadcast.id,
  coins_spent:coinsSpent,
  sender_id:gift.sender_id,recipient_id:gift.recipient_id,
  sender_name:gift.sender_name,sender_avatar:identityFor({id:gift.sender_id})?.avatar_url,
  receiver_name:gift.recipient_name,receiver_avatar:identityFor({id:gift.recipient_id})?.avatar_url,
  gift_id:gift.gift_id,animation_duration_ms:gift.animation_duration_ms,gift_name:gift.gift_name,gift_icon:gift.icon_url,animation_url:gift.animation_url||gift.icon_url,
  is_to_all:false,is_global:tier==='global',ts:Date.now()};
}
