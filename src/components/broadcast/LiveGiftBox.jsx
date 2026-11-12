import React,{useCallback,useEffect,useState,useRef} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {giftRequestBatch} from '@/lib/giftRequest';
import GiftPanel from '@/components/room/GiftPanel';
import useStaffBenefits from '@/hooks/useStaffBenefits';
export default function LiveGiftBox({state,user,onDelivered,onClose,pk}){
 const staffBenefits=useStaffBenefits(user?.id);
 const [coins,setCoins]=useState(null),[error,setError]=useState('');
 const boundBattle=useRef(null);
 if(!boundBattle.current&&['countdown','battle'].includes(pk?.state?.session?.state))boundBattle.current={...pk.state.session,sides:pk.state.sides};
 const battle=boundBattle.current;
 const recipients=(battle?battle.sides.map(s=>({user_id:s.host_id,name:s.name,avatar_url:s.avatar_url,side:s.side})):[{user_id:state.broadcast.host_id,name:state.host.name,avatar_url:state.host.avatar_url},...(state.guests||[]).filter(p=>p.connected)]).filter(p=>p.user_id!==user.id);
 const balance=useCallback(async()=>{const {data,error}=await supabase.from('wallets').select('coins').eq('user_id',user.id).single();if(error)throw error;setCoins(Number(data.coins));},[user.id]);
 useEffect(()=>{let active=true;balance().catch(()=>{if(active)setError('Could not load your Coin balance. Close and retry.');});return()=>{active=false;};},[balance]);
 const eligible=id=>recipients.some(p=>p.user_id===id)&&(!battle||pk?.state?.session?.id===battle.id&&['countdown','battle'].includes(pk.state.session.state));
 const deliveryAdapter={pk:!!battle,eligible,send:async({gift,recipientId,quantity})=>{
  if(!eligible(recipientId))throw Error('This person is no longer available on Stage.');
  if(gift.is_bag_gift)throw Error('Bag sending is available in Voice Rooms.');
  await giftRequestBatch(supabase,user.id,battle?'send_live_pk_gift':'send_broadcast_gift',[{...(battle?{p_pk_id:battle.id}:{}),p_broadcast_id:state.broadcast.id,p_receiver_id:recipientId,p_gift_id:gift.id,p_quantity:quantity}],{balance:coins,totalCost:gift.cost*quantity});
  await balance().catch(()=>setError('Gift delivered. Reopen Gifts to refresh your Coin balance.'));onDelivered?.();
 }};
 if(error)return <p role="alert">{error}</p>;
 if(coins===null)return <p role="status">Loading your wallet…</p>;
 return <GiftPanel user={user} userCoins={coins} isVIP={staffBenefits.vip_gift_catalog===true||(!!user.is_vip&&(!user.vip_until||Date.parse(user.vip_until)>Date.now()))} roomOwnerId={state.broadcast.host_id} allParticipants={recipients} seatedUsers={recipients} initialRecipientMode="specific" initialRecipientId={recipients.find(p=>p.user_id===state.broadcast.host_id)?.user_id||recipients[0]?.user_id} onClose={onClose} deliveryAdapter={deliveryAdapter}/>;
}
