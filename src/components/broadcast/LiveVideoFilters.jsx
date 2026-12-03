import React,{useEffect,useMemo,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {VIDEO_FILTERS,normalizeVideoFilter} from '@/lib/liveVideoFilter';
import {createVideoFilterPreviews} from '@/lib/liveVideoFilterPreviews';
import {getVideoFilterEligibility,FILTER_UNAVAILABLE_MESSAGE} from '@/lib/liveVideoFilterEligibility';
import FaceEffectsPicker from '@/components/studio/FaceEffectsPicker';
import './live-video-filters.css';
import BroadcastToolsSheet from './BroadcastToolsSheet';

export default function LiveVideoFilters({value,onChange,onClose,error}){
 const {t}=useTranslation();
 const selected=normalizeVideoFilter(value);
 const [previews,setPreviews]=useState({});
 const [eligible,setEligible]=useState(null);
 const [groupTab,setGroupTab]=useState('all');
 useEffect(()=>{let current=true;void getVideoFilterEligibility().then(result=>{if(current)setEligible(result.eligible);});return()=>{current=false;};},[]);
 // A consistent sample avoids double-filtering a preview already processed by LiveKit.
 useEffect(()=>{if(!eligible)return;const timer=setTimeout(()=>{try{setPreviews(createVideoFilterPreviews(null,selected.intensity||65));}catch{setPreviews({});}},120);return()=>clearTimeout(timer);},[selected.intensity,eligible]);
 const visibleFilters=useMemo(()=>{
  if(groupTab==='ai')return VIDEO_FILTERS.filter(f=>f.id==='original'||f.group==='ai');
  if(groupTab==='classic')return VIDEO_FILTERS.filter(f=>f.id==='original'||f.group==='classic');
  return [
   VIDEO_FILTERS[0],
   ...VIDEO_FILTERS.filter(f=>f.group==='ai'),
   ...VIDEO_FILTERS.filter(f=>f.group==='classic'),
  ];
 },[groupTab]);
 const errorText=error===FILTER_UNAVAILABLE_MESSAGE?t('s3.videoFilters.unavailable_message'):error;
 return <BroadcastToolsSheet panel="filters" onClose={onClose} classic><section className="live-video-filters" aria-label={t('s3.videoFilters.aria_label')}>
  {eligible===null?<p role="status">{t('s3.videoFilters.checking')}</p>:!eligible?<><p role="status">{t('s3.videoFilters.unavailable_message')}</p><button aria-pressed="true" onClick={()=>onChange({id:'original',intensity:0})}>{t('s3.videoFilters.filter_original')}</button></>:<>
  <div className="live-video-filter-tabs">
   <button type="button" aria-pressed={groupTab==='all'} onClick={()=>setGroupTab('all')}>{t('studio.filters.tab_all',{defaultValue:'All'})}</button>
   <button type="button" aria-pressed={groupTab==='ar'} onClick={()=>setGroupTab('ar')}>👑 {t('studio_ai.ar.tab_live_ar',{defaultValue:'AR & Makeup'})}</button>
   <button type="button" aria-pressed={groupTab==='ai'} onClick={()=>setGroupTab('ai')}>✨ {t('studio.filters.tab_ai_beauty',{defaultValue:'AI & Beauty'})}</button>
   <button type="button" aria-pressed={groupTab==='classic'} onClick={()=>setGroupTab('classic')}>{t('studio.filters.tab_classic',{defaultValue:'Classic'})}</button>
  </div>
  {groupTab==='ar'?(
   <div style={{padding:'6px 0'}}>
    <FaceEffectsPicker
     dark
     value={{
      accessory:selected.accessory||'none',
      makeupPreset:selected.makeupPreset||'none',
      makeupIntensity:selected.makeupIntensity??78,
      styleEffect:selected.styleEffect||'none',
      interactiveExpressions:Boolean(selected.interactiveExpressions),
     }}
     onChange={nextAr=>onChange({
      ...selected,
      accessory:nextAr.accessory,
      makeupPreset:nextAr.makeupPreset,
      makeupIntensity:nextAr.makeupIntensity,
      styleEffect:nextAr.styleEffect,
      interactiveExpressions:Boolean(nextAr.interactiveExpressions),
     })}
    />
   </div>
  ):(
  <>
  <small>{t('s3.videoFilters.sample_previews_hint')}</small>
  <div className="live-video-filter-choices">{visibleFilters.map(f=>{const defaultInt=f.group==='ai'?75:45;return <button key={f.id} type="button" aria-pressed={selected.id===f.id} onClick={()=>onChange({...selected,id:f.id,intensity:f.id==='original'?0:(selected.intensity||defaultInt)})}>{previews[f.id]?<img className="live-filter-swatch" src={previews[f.id]} alt=""/>:<span className={'live-filter-swatch live-filter-'+f.id} aria-hidden="true"/>}<span>{t('s3.videoFilters.filter_'+f.id,{defaultValue:f.name})}</span></button>;})}</div>
  {selected.id!=='original'&&<div className="live-filter-intensity"><label>{t('s3.videoFilters.intensity')} <output>{Math.round(selected.intensity)}%</output><input aria-label={t('s3.videoFilters.filter_intensity_aria')} type="range" min="0" max="100" value={selected.intensity} onChange={e=>onChange({...selected,intensity:Number(e.target.value)})}/></label><button type="button" onClick={()=>onChange({id:'original',intensity:0})}>{t('s3.videoFilters.reset')}</button></div>}
  </>
  )}
  {errorText&&<p role="status">{errorText}</p>}
  </>}
 </section></BroadcastToolsSheet>;
}
