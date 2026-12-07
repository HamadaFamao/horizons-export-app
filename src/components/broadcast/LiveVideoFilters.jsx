import React,{useEffect,useMemo,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {VIDEO_FILTERS,hasExtraLiveAr,normalizeVideoFilter} from '@/lib/liveVideoFilter';
import {createVideoFilterPreviews} from '@/lib/liveVideoFilterPreviews';
import {getVideoFilterEligibility,FILTER_UNAVAILABLE_MESSAGE} from '@/lib/liveVideoFilterEligibility';
import FaceEffectsPicker from '@/components/studio/FaceEffectsPicker';
import VirtualBackgroundPicker from '@/components/studio/VirtualBackgroundPicker';
import './live-video-filters.css';
import BroadcastToolsSheet from './BroadcastToolsSheet';

const FILTER_LABELS_AR={
 original:'أصلي',
 beauty:'تصفية البشرة',
 glow:'إشراقة صافية',
 studio_light:'إضاءة استوديو',
 rosy_fresh:'توريد طبيعي',
 natural:'طبيعي',
 warm:'دافئ ذهبي',
 cool:'بارد نقي',
 cinema:'سينمائي',
 soft:'ناعم',
 bw:'أبيض وأسود',
};

let cachedFilterPreviews=null;

export default function LiveVideoFilters({value,onChange,onClose,error,initialTab='beauty'}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const selected=normalizeVideoFilter(value);
 const [previews,setPreviews]=useState(()=>cachedFilterPreviews||{});
 const [eligible,setEligible]=useState(null);
 const [groupTab,setGroupTab]=useState(initialTab||'beauty');

 useEffect(()=>{if(initialTab)setGroupTab(initialTab);},[initialTab]);

 useEffect(()=>{let current=true;void getVideoFilterEligibility().then(result=>{if(current)setEligible(result.eligible);});return()=>{current=false;};},[]);
 // Generate thumbnail previews once per session so slider drags never recreate WebGL contexts.
 useEffect(()=>{if(!eligible||cachedFilterPreviews)return;const timer=setTimeout(()=>{try{cachedFilterPreviews=createVideoFilterPreviews(null,65);setPreviews(cachedFilterPreviews);}catch{setPreviews({});}},120);return()=>clearTimeout(timer);},[eligible]);

 const visibleFilters=useMemo(()=>{
  if(groupTab==='beauty')return VIDEO_FILTERS.filter(f=>f.id==='original'||f.group==='beauty');
  if(groupTab==='classic')return VIDEO_FILTERS.filter(f=>f.id==='original'||f.group==='classic');
  return VIDEO_FILTERS;
 },[groupTab]);

 const filterLabel=f=>{
  if(isAr&&FILTER_LABELS_AR[f.id])return FILTER_LABELS_AR[f.id];
  return t('s3.videoFilters.filter_'+f.id,{defaultValue:f.name});
 };

 const anyActive=selected.id!=='original'||hasExtraLiveAr(selected);
 const errorText=error===FILTER_UNAVAILABLE_MESSAGE?t('s3.videoFilters.unavailable_message'):error;

 return <BroadcastToolsSheet panel="filters" onClose={onClose} classic><section className="live-video-filters" aria-label={t('s3.videoFilters.aria_label')}>
  {eligible===null?<p role="status">{t('s3.videoFilters.checking')}</p>:!eligible?<><p role="status">{t('s3.videoFilters.unavailable_message')}</p><button aria-pressed="true" onClick={()=>onChange({id:'original',intensity:0})}>{t('s3.videoFilters.filter_original')}</button></>:<>
  <div className="live-video-filter-tabs">
   <button type="button" aria-pressed={groupTab==='beauty'} onClick={()=>setGroupTab('beauty')}>✨ {isAr?'تجميل وإضاءة':'Beauty & Light'}</button>
   <button type="button" aria-pressed={groupTab==='classic'} onClick={()=>setGroupTab('classic')}>🎨 {isAr?'ألوان':'Color Grading'}</button>
   <button type="button" aria-pressed={groupTab==='ar'} onClick={()=>setGroupTab('ar')}>💄 {isAr?'مكياج وإكسسوار':'Makeup & AR'}</button>
   <button type="button" data-filter-tab="bg" aria-pressed={groupTab==='bg'} onClick={()=>setGroupTab('bg')}>🖼️ {isAr?'الخلفيات':'Backgrounds'}</button>
   {anyActive&&<button type="button" className="live-filter-reset-pill" onClick={()=>onChange({id:'original',intensity:0,accessory:'none',makeupPreset:'none',styleEffect:'none',bgPreset:'none',customBgUrl:'',interactiveExpressions:false})}>{isAr?'إعادة ضبط':'Reset'}</button>}
  </div>
  {groupTab==='bg'?(
   <div style={{padding:'6px 0'}} data-testid="live-bg-picker-panel">
    <VirtualBackgroundPicker
     compact
     value={selected.bgPreset||'none'}
     onChange={nextBg=>onChange({...selected,bgPreset:nextBg})}
     customBgUrl={selected.customBgUrl||''}
     onCustomBgChange={url=>onChange({...selected,bgPreset:'custom',customBgUrl:url})}
    />
   </div>
  ):groupTab==='ar'?(
   <div style={{padding:'6px 0'}}>
    <FaceEffectsPicker
     dark
     hideStyleTab
     liveOnlyCleanMakeup
     value={{
      accessory:selected.accessory||'none',
      makeupPreset:selected.makeupPreset||'none',
      makeupIntensity:selected.makeupIntensity??72,
      styleEffect:'none',
      interactiveExpressions:Boolean(selected.interactiveExpressions),
     }}
     onChange={nextAr=>onChange({
      ...selected,
      accessory:nextAr.accessory,
      makeupPreset:nextAr.makeupPreset,
      makeupIntensity:nextAr.makeupIntensity,
      styleEffect:'none',
      interactiveExpressions:Boolean(nextAr.interactiveExpressions),
     })}
    />
   </div>
  ):(
  <>
  <div className="live-video-filter-choices">{visibleFilters.map(f=>{const defaultInt=f.group==='beauty'?68:48;const active=selected.id===f.id;return <button key={f.id} type="button" aria-pressed={active} onClick={()=>onChange({...selected,id:f.id,intensity:f.id==='original'?0:(selected.intensity||defaultInt)})}>{previews[f.id]?<img className="live-filter-swatch" src={previews[f.id]} alt=""/>:<span className={'live-filter-swatch live-filter-'+f.id} aria-hidden="true"/>}<span>{filterLabel(f)}</span></button>;})}</div>
  {selected.id!=='original'&&<div className="live-filter-intensity"><label>{t('s3.videoFilters.intensity')} <output>{Math.round(selected.intensity)}%</output><input aria-label={t('s3.videoFilters.filter_intensity_aria')} type="range" min="0" max="100" value={selected.intensity} onChange={e=>onChange({...selected,intensity:Number(e.target.value)})}/></label><button type="button" onClick={()=>onChange({...selected,id:'original',intensity:0})}>{t('s3.videoFilters.reset')}</button></div>}
  </>
  )}
  {errorText&&<p role="status">{errorText}</p>}
  </>}
 </section></BroadcastToolsSheet>;
}
