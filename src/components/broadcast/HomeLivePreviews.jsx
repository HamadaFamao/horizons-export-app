import React,{Suspense,lazy,useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {broadcast} from '@/lib/broadcast';
import {useAuth} from '@/contexts/AuthContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import {fetchBroadcasterHonorsMap,honorPriorityScore} from '@/features/competitions/useBroadcasterHonors';
const LivePreviewCard = lazy(() => import('./LivePreviewCard'));

export default function HomeLivePreviews(){
 const {t}=useTranslation();
 const {user}=useAuth(),[items,setItems]=useState([]);
 const {classicEligible:qa}=useClassicLiveEligibility();
 useEffect(()=>{if(!qa)return;let active=true,pending=false;const load=async()=>{if(document.hidden||pending)return;pending=true;try{const r=await broadcast('discover');const discovered=(r.broadcasts||[]).filter(b=>b.host_id!==user?.id);const honorsMap=await fetchBroadcasterHonorsMap(discovered.map(b=>b.host_id)).catch(()=>({}));const enriched=discovered.map(item=>({...item,broadcaster_honor:(item.host_id&&honorsMap[String(item.host_id)])||null})).sort((a,b)=>honorPriorityScore(b.broadcaster_honor)-honorPriorityScore(a.broadcaster_honor)).slice(0,6);if(active)setItems(enriched);}catch{if(active)setItems([]);}finally{pending=false;}};void load();const timer=setInterval(load,30000);return()=>{active=false;clearInterval(timer);};},[qa,user?.id]);
 return items.length?<Suspense fallback={null}><section className="home-live-section" aria-label={t('s3.homePreviews.live_now')}><h2>{t('s3.homePreviews.live_now')}</h2><div className="home-live-previews">{items.map(item=><LivePreviewCard key={item.id} item={item} allowRetained/>)}</div></section></Suspense>:null;
}
