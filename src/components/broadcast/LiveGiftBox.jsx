import React,{useCallback,useEffect,useState,useRef} from 'react';
import {useTranslation} from 'react-i18next';
import {supabase} from '@/lib/supabaseClient';
import {giftRequestBatch} from '@/lib/giftRequest';
import GiftPanel from '@/components/room/GiftPanel';
import useStaffBenefits from '@/hooks/useStaffBenefits';
import { useCoinDropTierConfigs } from '@/hooks/useCoinDropTierConfigs';
import {
  COIN_DROP_GLOBAL_BANNER_MIN_COINS,
  publishCoinDropGlobalBanner,
} from '@/lib/coinDropService';

export default function LiveGiftBox({state,user,onDelivered,onClose,pk,teamPk=null,initialRecipientId=null}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.resolvedLanguage||i18n?.language||'').toLowerCase().startsWith('ar');
 const staffBenefits=useStaffBenefits(user?.id);
 const {tierConfigs:coinDropTierConfigs}=useCoinDropTierConfigs();
 const [coins,setCoins]=useState(null),[errorKey,setErrorKey]=useState('');
 const boundBattle=useRef(null);
 const activeTeam=teamPk?.snapshot?.state==='battle'&&Array.isArray(teamPk?.snapshot?.hosts)?teamPk.snapshot:null;
 const activeDuel=['countdown','battle'].includes(pk?.state?.session?.state)?pk.state.session:null;
 if(!boundBattle.current&&activeTeam){
  boundBattle.current={
   id:activeTeam.pkId,
   mode:'team2v2',
   sides:activeTeam.hosts.map(h=>({host_id:h.actorId,name:h.name,avatar_url:h.avatarUrl,side:h.side||String(h.slot||'').slice(0,1)}))
  };
 }else if(!boundBattle.current&&activeDuel){
  boundBattle.current={...activeDuel,mode:'1v1',sides:pk.state.sides};
 }
 const battle=boundBattle.current;
 const myPkSide=battle?battle.sides.find(s=>s.host_id===user.id)?.side||null:null;
 const recipients=(battle?battle.sides.map(s=>({user_id:s.host_id,name:s.name,avatar_url:s.avatar_url,side:s.side})):[{user_id:state.broadcast.host_id,name:state.host.name,avatar_url:state.host.avatar_url},...(state.guests||[]).filter(p=>p.connected)]).filter(p=>p.user_id!==user.id&&(!myPkSide||p.side!==myPkSide));
 const balance=useCallback(async()=>{const {data,error}=await supabase.from('wallets').select('coins').eq('user_id',user.id).single();if(error)throw error;setCoins(Number(data.coins));},[user.id]);
 useEffect(()=>{let active=true;balance().catch(()=>{if(active)setErrorKey('balance_load_failed');});return()=>{active=false;};},[balance]);
 const eligible=id=>recipients.some(p=>p.user_id===id)&&(!battle||(battle.mode==='team2v2'?(teamPk?.snapshot?.pkId===battle.id&&teamPk.snapshot.state==='battle'):(pk?.state?.session?.id===battle.id&&['countdown','battle'].includes(pk.state.session.state))));
 const deliveryAdapter={pk:!!battle,eligible,send:async({gift,recipientId,quantity})=>{
  if(myPkSide&&battle?.sides?.some(s=>s.host_id===recipientId&&s.side===myPkSide))throw Error('pk_teammate_gift_blocked');
  if(!eligible(recipientId))throw Error(t('s3.giftBox.person_unavailable'));
  const isBag=Boolean(gift.is_bag_gift);
  await giftRequestBatch(supabase,user.id,battle?'send_live_pk_gift':'send_broadcast_gift',[{...(battle?{p_pk_id:battle.id}:{}),p_broadcast_id:state.broadcast.id,p_receiver_id:recipientId,p_gift_id:gift.id,p_quantity:quantity,...(isBag?{p_use_bag:true}:{})}],{balance:isBag?0:coins,totalCost:isBag?0:gift.cost*quantity});
  await balance().catch(()=>setErrorKey('gift_delivered_refresh'));onDelivered?.();
 }};
 if(errorKey)return <p role="alert">{t('s3.giftBox.'+errorKey)}</p>;
 if(coins===null)return <p role="status">{t('s3.giftBox.loading_wallet')}</p>;
 return <GiftPanel user={user} userCoins={coins} isVIP={staffBenefits.vip_gift_catalog===true||(!!user.is_vip&&(!user.vip_until||Date.parse(user.vip_until)>Date.now()))} roomOwnerId={state.broadcast.host_id} allParticipants={recipients} seatedUsers={recipients} initialRecipientMode="specific" initialRecipientId={(initialRecipientId&&recipients.some(p=>p.user_id===initialRecipientId)?initialRecipientId:null)||recipients.find(p=>p.user_id===state.broadcast.host_id)?.user_id||recipients[0]?.user_id} onClose={onClose} deliveryAdapter={deliveryAdapter} coinDropContext={state?.broadcast?.id?{surface:'broadcast',contextId:state.broadcast.id}:null} onCoinDropCreated={async(res)=>{void balance().catch(()=>{});if(state?.broadcast?.visibility==='public'&&res?.drop&&Number(res.drop.total_coins||0)>=COIN_DROP_GLOBAL_BANNER_MIN_COINS){try{const payload=await publishCoinDropGlobalBanner(res.drop,{tierConfigs:coinDropTierConfigs,isAr});if(payload&&typeof window!=='undefined'){window.dispatchEvent(new CustomEvent('famo:coin-drop-global-banner',{detail:payload}));}}catch{/* visual only */}}onDelivered?.();}}/>;
}
