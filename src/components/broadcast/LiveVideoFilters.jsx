import React,{useEffect,useState} from 'react';
import {VIDEO_FILTERS,normalizeVideoFilter} from '@/lib/liveVideoFilter';
import {createVideoFilterPreviews} from '@/lib/liveVideoFilterPreviews';
import {getVideoFilterEligibility,FILTER_UNAVAILABLE_MESSAGE} from '@/lib/liveVideoFilterEligibility';
import './live-video-filters.css';
import BroadcastToolsSheet from './BroadcastToolsSheet';

export default function LiveVideoFilters({value,onChange,onClose,error}){
 const selected=normalizeVideoFilter(value);
 const [previews,setPreviews]=useState({});
 const [eligible,setEligible]=useState(null);
 useEffect(()=>{let current=true;void getVideoFilterEligibility().then(result=>{if(current)setEligible(result.eligible);});return()=>{current=false;};},[]);
 // A consistent sample avoids double-filtering a preview already processed by LiveKit.
 useEffect(()=>{if(!eligible)return;const timer=setTimeout(()=>{try{setPreviews(createVideoFilterPreviews(null,selected.intensity||40));}catch{setPreviews({});}},120);return()=>clearTimeout(timer);},[selected.intensity,eligible]);
 return <BroadcastToolsSheet panel="filters" onClose={onClose} classic><section className="live-video-filters" aria-label="Camera filters">

  {eligible===null?<p role="status">Checking video filters…</p>:!eligible?<><p role="status">{FILTER_UNAVAILABLE_MESSAGE}</p><button aria-pressed="true" onClick={()=>onChange({id:'original',intensity:0})}>Original</button></>:<>
  <small>Sample previews · see the effect on your camera</small>
  <div className="live-video-filter-choices">{VIDEO_FILTERS.map(f=><button key={f.id} aria-pressed={selected.id===f.id} onClick={()=>onChange({id:f.id,intensity:selected.intensity||40})}>{previews[f.id]?<img className="live-filter-swatch" src={previews[f.id]} alt=""/>:<span className={'live-filter-swatch live-filter-'+f.id} aria-hidden="true"/>}<span>{f.name}</span></button>)}</div>
  {selected.id!=='original'&&<div className="live-filter-intensity"><label>Intensity <output>{Math.round(selected.intensity)}%</output><input aria-label="Filter intensity" type="range" min="0" max="100" value={selected.intensity} onChange={e=>onChange({...selected,intensity:Number(e.target.value)})}/></label><button onClick={()=>onChange({id:'original',intensity:0})}>Reset</button></div>}
  {error&&<p role="status">{error}</p>}
  </>}
 </section></BroadcastToolsSheet>;
}
