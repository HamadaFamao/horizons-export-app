import React,{Suspense,lazy,useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft,ArrowRight} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {broadcast} from '@/lib/broadcast';
import {useAuth} from '@/contexts/AuthContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import {getBroadcastsBusinessMeta} from '@/lib/phase6Service';
import {fetchBroadcasterHonorsMap,honorPriorityScore} from '@/features/competitions/useBroadcasterHonors';
const LivePreviewCard = lazy(() => import('./LivePreviewCard'));

export default function HomeLivePreviews(){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const {user}=useAuth(),[items,setItems]=useState([]);
 const {classicEligible:qa}=useClassicLiveEligibility();
 useEffect(()=>{
  if(!qa)return undefined;
  let active=true,pending=false;
  const load=async()=>{
   if(document.hidden||pending)return;
   pending=true;
   try{
    const r=await broadcast('discover');
    const discovered=r.broadcasts||[];
    if(!discovered.length){if(active)setItems([]);return;}
    const [metaMap,honorsMap]=await Promise.all([
     getBroadcastsBusinessMeta(discovered.map(b=>b.id)).catch(()=>({})),
     fetchBroadcasterHonorsMap(discovered.map(b=>b.host_id)).catch(()=>({})),
    ]);
    const enriched=discovered
     .map(item=>({
      ...item,
      business_page:metaMap[item.id]?.business_page||null,
      is_promoted:Boolean(metaMap[item.id]?.is_promoted),
      broadcaster_honor:(item.host_id&&honorsMap[String(item.host_id)])||null,
     }))
     .sort((a,b)=>{
      const aOwn=a.host_id===user?.id?1:0,bOwn=b.host_id===user?.id?1:0;
      if(aOwn!==bOwn)return aOwn-bOwn;
      const promoDiff=Number(b.is_promoted)-Number(a.is_promoted);
      if(promoDiff!==0)return promoDiff;
      const pkDiff=Number(Boolean(b.pk_mode))-Number(Boolean(a.pk_mode));
      if(pkDiff!==0)return pkDiff;
      const honorDiff=honorPriorityScore(b.broadcaster_honor)-honorPriorityScore(a.broadcaster_honor);
      if(honorDiff!==0)return honorDiff;
      return Number(b.viewer_count||0)-Number(a.viewer_count||0);
     })
     .slice(0,10);
    if(active)setItems(enriched);
   }catch{
    if(active)setItems([]);
   }finally{
    pending=false;
   }
  };
  void load();
  const timer=setInterval(load,25000);
  const onVisible=()=>{if(!document.hidden)void load();};
  document.addEventListener('visibilitychange',onVisible);
  return()=>{
   active=false;
   clearInterval(timer);
   document.removeEventListener('visibilitychange',onVisible);
  };
 },[qa,user?.id]);
 if(!items.length)return null;
 return <Suspense fallback={null}>
  <section className="home-live-section" aria-label={t('s3.homePreviews.live_now')}>
   <div className="home-live-head">
    <h2 className="home-live-title">
     <span className="live-dot-pulse bg-rose-500" aria-hidden="true"/>
     <span>{t('s3.homePreviews.live_now')}</span>
     <span className="home-live-count-pill">{items.length}</span>
    </h2>
    <Link to="/live" className="home-live-all-link">
     <span>{isAr?'عرض الكل':'See All'}</span>
     {isAr?<ArrowLeft size={14} aria-hidden="true"/>:<ArrowRight size={14} aria-hidden="true"/>}
    </Link>
   </div>
   <div className="home-live-previews">
    {items.map(item=><LivePreviewCard key={item.id} item={item} allowRetained variant="strip" isOwn={item.host_id===user?.id}/>)}
   </div>
  </section>
 </Suspense>;
}
