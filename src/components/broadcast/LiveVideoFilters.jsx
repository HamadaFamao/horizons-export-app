import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {X} from 'lucide-react';
import {
  VIDEO_FILTERS,
  hasExtraLiveAr,
  normalizeLiveProAr,
  normalizeVideoFilter,
} from '@/lib/liveVideoFilter';
import {createVideoFilterPreviews} from '@/lib/liveVideoFilterPreviews';
import {getVideoFilterEligibility,FILTER_UNAVAILABLE_MESSAGE} from '@/lib/liveVideoFilterEligibility';
import {
  getLiveProArRuntimeState,
  requestLiveProArRetry,
  subscribeLiveProArRuntime,
} from '@/lib/liveVideoFilterProcessor';
import {
  PRO_ACCESSORY_CATALOG,
  createDefaultProArState,
  getDeepArLicenseKey,
  isProArStudioEnabled,
  isSnapCameraKitConfigured,
  mergeArEffectCatalog,
} from '@/lib/proArEngine';
import {listActiveStudioArEffects} from '@/lib/arEffectsClient';
import ProArStudioPanel from '@/components/studio/ProArStudioPanel';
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

export default function LiveVideoFilters({value,onChange,onClose,error,initialTab='ar'}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const proArEnabled=isProArStudioEnabled();
 const deeparAvailable=Boolean(getDeepArLicenseKey());
 const snapAvailable=isSnapCameraKitConfigured();
 const selected=normalizeVideoFilter(value);
 const proArValue=useMemo(()=>normalizeLiveProAr(selected.proAr),[selected.proAr]);

 const [previews,setPreviews]=useState(()=>cachedFilterPreviews||{});
 const [eligible,setEligible]=useState(null);
 const [groupTab,setGroupTab]=useState(()=>{
   if(!initialTab||initialTab==='beauty')return proArEnabled?'ar':'beauty';
   return initialTab;
 });
 const [accessoryCatalog,setAccessoryCatalog]=useState(PRO_ACCESSORY_CATALOG);
 const [runtimeState,setRuntimeState]=useState(()=>getLiveProArRuntimeState());
 const arHistoryRef=useRef([]);
 const lastArHistoryAtRef=useRef(0);
 const lastArHistoryKindRef=useRef('');
 const [arUndoDepth,setArUndoDepth]=useState(0);

 useEffect(()=>{
   if(!initialTab)return;
   if(proArEnabled&&initialTab==='beauty')setGroupTab('ar');
   else setGroupTab(initialTab);
 },[initialTab,proArEnabled]);

 useEffect(()=>{let current=true;void getVideoFilterEligibility().then(result=>{if(current)setEligible(result.eligible);});return()=>{current=false;};},[]);

 // Subscribe to live DeepAR / Snap Camera Kit processor runtime state
 useEffect(()=>{
   if(!proArEnabled)return undefined;
   return subscribeLiveProArRuntime(setRuntimeState);
 },[proArEnabled]);

 // Load admin-managed active DeepAR 3D effects (from /admin/ar-effects)
 useEffect(()=>{
   if(!proArEnabled)return undefined;
   let cancelled=false;
   listActiveStudioArEffects('deepar')
     .then(items=>{
       if(!cancelled&&Array.isArray(items)&&items.length>0){
         setAccessoryCatalog(mergeArEffectCatalog(items,PRO_ACCESSORY_CATALOG));
       }
     })
     .catch(()=>{/* fallback cleanly to PRO_ACCESSORY_CATALOG */});
   return()=>{cancelled=true;};
 },[proArEnabled]);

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

 const pushArHistory=useCallback((kind,prevProAr)=>{
   const now=Date.now();
   if(kind===lastArHistoryKindRef.current&&now-lastArHistoryAtRef.current<600&&arHistoryRef.current.length>0){
     lastArHistoryAtRef.current=now;
     return;
   }
   const nextStack=[...arHistoryRef.current.slice(-19),JSON.parse(JSON.stringify(prevProAr))];
   arHistoryRef.current=nextStack;
   lastArHistoryKindRef.current=kind;
   lastArHistoryAtRef.current=now;
   setArUndoDepth(nextStack.length);
 },[]);

 const emitProArUpdate=useCallback((nextProArPatch,kind='beauty')=>{
   const merged=normalizeLiveProAr({...proArValue,...nextProArPatch});
   pushArHistory(kind,proArValue);
   onChange({
     ...selected,
     proAr:merged,
     accessory:'none',
     makeupPreset:'none',
     styleEffect:'none',
   });
 },[onChange,proArValue,pushArHistory,selected]);

 const handleUndoProAr=useCallback(()=>{
   const stack=arHistoryRef.current;
   if(!stack.length)return;
   const prevEntry=stack[stack.length-1];
   const remaining=stack.slice(0,-1);
   arHistoryRef.current=remaining;
   lastArHistoryKindRef.current='';
   setArUndoDepth(remaining.length);
   onChange({
     ...selected,
     proAr:normalizeLiveProAr(prevEntry),
   });
 },[onChange,selected]);

 const handleResetAll=()=>{
   arHistoryRef.current=[];
   lastArHistoryKindRef.current='';
   setArUndoDepth(0);
   onChange({
     id:'original',
     intensity:0,
     ...(selected.mirror?{mirror:true}:{}),
     ...(proArEnabled?{proAr:{...createDefaultProArState(),engine:'deepar',snapLensId:'none'}}:{}),
     accessory:'none',
     makeupPreset:'none',
     styleEffect:'none',
     bgPreset:'none',
     customBgUrl:'',
     interactiveExpressions:false,
   });
 };

 const handleCustomBgUpload=file=>{
   if(!file||typeof URL==='undefined'||!URL.createObjectURL)return;
   const objectUrl=URL.createObjectURL(file);
   onChange({...selected,bgPreset:'custom',customBgUrl:objectUrl});
 };

 const anyActive=selected.id!=='original'||hasExtraLiveAr(selected);
 const errorText=error===FILTER_UNAVAILABLE_MESSAGE?t('s3.videoFilters.unavailable_message'):error;

 return <BroadcastToolsSheet panel="filters" onClose={onClose} classic><section className="live-video-filters" aria-label={t('s3.videoFilters.aria_label')}>
  {eligible===null?<p role="status">{t('s3.videoFilters.checking')}</p>:!eligible?<><p role="status">{t('s3.videoFilters.unavailable_message')}</p><button type="button" className="live-filter-tab-btn" aria-pressed="true" onClick={()=>onChange({id:'original',intensity:0})}>{t('s3.videoFilters.filter_original')}</button></>:<>
  <div className="live-video-filter-tabs">
   <button type="button" data-filter-tab="ar" aria-pressed={groupTab==='ar'} onClick={()=>setGroupTab('ar')}>✨ {proArEnabled?(isAr?'AR':'Pro AR'):(isAr?'مكياج':'AR')}</button>
   <button type="button" data-filter-tab="beauty" aria-pressed={groupTab==='beauty'} onClick={()=>setGroupTab('beauty')}>💡 {isAr?'إضاءة':'Light'}</button>
   <button type="button" data-filter-tab="classic" aria-pressed={groupTab==='classic'} onClick={()=>setGroupTab('classic')}>🎨 {isAr?'ألوان':'Colors'}</button>
   <button type="button" data-filter-tab="bg" aria-pressed={groupTab==='bg'} onClick={()=>setGroupTab('bg')}>🖼️ {proArEnabled?(isAr?'خلفيات':'BG'):(isAr?'تمويه':'Blur')}</button>
   {anyActive&&<button type="button" className="live-filter-reset-pill" onClick={handleResetAll}>{isAr?'ضبط':'Reset'}</button>}
   <button type="button" className="live-filter-close-btn" onClick={onClose} aria-label={t('s3.toolsSheet.closePanel')}>
    <X size={14} aria-hidden="true"/>
   </button>
  </div>
  {groupTab==='bg'?(
   <div className="live-pro-ar-content" data-testid="live-bg-picker-panel">
    <VirtualBackgroundPicker
     compact
     dark
     useDeepArBackground={proArEnabled}
     value={selected.bgPreset||'none'}
     customBgUrl={selected.customBgUrl||''}
     onChange={nextBg=>onChange({
       ...selected,
       bgPreset:proArEnabled?nextBg:(nextBg==='blur'?'blur':'none'),
       customBgUrl:nextBg==='custom'?(selected.customBgUrl||''):'',
     })}
     onCustomBgUpload={proArEnabled?handleCustomBgUpload:undefined}
    />
   </div>
  ):groupTab==='ar'?(
   <div className="live-pro-ar-content" data-testid="live-pro-ar-panel">
    {proArEnabled?(
     <ProArStudioPanel
      dark
      value={{
        beauty:proArValue.beauty,
        accessoryId:proArValue.accessoryId,
        styleId:proArValue.styleId,
        activeLookId:proArValue.activeLookId,
        compareOriginal:proArValue.compareOriginal,
      }}
      onChange={nextState=>{
        const kind=
          proArValue.accessoryId!==nextState.accessoryId
            ?'acc'
            :proArValue.styleId!==nextState.styleId
              ?'style'
              :proArValue.activeLookId!==nextState.activeLookId
                ?'look'
                :'beauty';
        emitProArUpdate(nextState,kind);
      }}
      activeEngine={proArValue.engine}
      onEngineChange={nextEngine=>{
        emitProArUpdate({
          engine:nextEngine,
          ...(nextEngine==='deepar'?{snapLensId:'none'}:{}),
        },'engine');
      }}
      deeparAvailable={deeparAvailable}
      snapAvailable={snapAvailable}
      snapLenses={runtimeState.snapLenses||[]}
      selectedSnapLensId={proArValue.snapLensId||'none'}
      onSelectSnapLens={nextLensId=>emitProArUpdate({snapLensId:String(nextLensId||'none')},'snap')}
      applyingSnapLensId={runtimeState.applyingSnapLensId||null}
      applyingAccessoryId={runtimeState.applyingAccessoryId||null}
      accessoryCatalog={accessoryCatalog}
      canUndo={arUndoDepth>0}
      onUndo={handleUndoProAr}
      engineStatus={runtimeState.status||'idle'}
      engineError={runtimeState.error||''}
      onRetryEngine={requestLiveProArRetry}
     />
    ):(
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
    )}
   </div>
  ):(
  <>
  <div className="live-video-filter-choices">{visibleFilters.map(f=>{const defaultInt=f.group==='beauty'?68:48;const active=selected.id===f.id;return <button key={f.id} type="button" aria-pressed={active} onClick={()=>onChange({...selected,id:f.id,intensity:f.id==='original'?0:(selected.intensity||defaultInt)})}>{previews[f.id]?<img className="live-filter-swatch" src={previews[f.id]} alt=""/>:<span className={'live-filter-swatch live-filter-'+f.id} aria-hidden="true"/>}<span>{filterLabel(f)}</span></button>;})}</div>
  {selected.id!=='original'&&<div className="live-filter-intensity"><label>{t('s3.videoFilters.intensity')} <output>{Math.round(selected.intensity)}%</output><input aria-label={t('s3.videoFilters.filter_intensity_aria')} type="range" min="0" max="100" value={selected.intensity} onChange={e=>onChange({...selected,intensity:Number(e.target.value)})}/></label><button type="button" className="live-filter-reset-inline" onClick={()=>onChange({...selected,id:'original',intensity:0})}>{t('s3.videoFilters.reset')}</button></div>}
  </>
  )}
  {errorText&&<p role="status">{errorText}</p>}
  </>}
 </section></BroadcastToolsSheet>;
}
