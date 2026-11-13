import React,{useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {broadcast} from '@/lib/broadcast';
import {useAuth} from '@/contexts/AuthContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import LivePreviewCard from './LivePreviewCard';

export default function HomeLivePreviews(){
 const {t}=useTranslation();
 const {user}=useAuth(),[items,setItems]=useState([]);
 const {classicEligible:qa}=useClassicLiveEligibility();
 useEffect(()=>{if(!qa)return;let active=true,pending=false;const load=async()=>{if(document.hidden||pending)return;pending=true;try{const r=await broadcast('discover');if(active)setItems((r.broadcasts||[]).filter(b=>b.host_id!==user.id).slice(0,6));}catch{if(active)setItems([]);}finally{pending=false;}};void load();const timer=setInterval(load,30000);return()=>{active=false;clearInterval(timer);};},[qa,user?.id]);
 return items.length?<section className="home-live-section" aria-label={t('s3.homePreviews.live_now')}><h2>{t('s3.homePreviews.live_now')}</h2><div className="home-live-previews">{items.map(item=><LivePreviewCard key={item.id} item={item} allowRetained/>)}</div></section>:null;
}
