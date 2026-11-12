import React,{useEffect,useRef,useState} from 'react';
import PhotoTimeline from './PhotoTimeline';
import LiveMixPreview from './LiveMixPreview';
import {composeOnDevice,deviceCompositionSupported,validatePhotos} from '../../lib/audioStudio/deviceComposition.mjs';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import {materializeLicensedTrackFile,licenseLabel} from '@/lib/studioService';

function ObjectPreview({file,kind='image',nodeRef,...props}){
 const [url,setUrl]=useState('');useEffect(()=>{if(!file)return;const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u);},[file]);
 return kind==='download'?<a href={url||undefined} download={file.name}>Download prepared video</a>:kind==='image'?<img src={url||undefined} {...props}/>:kind==='audio'?<audio ref={nodeRef} src={url||undefined} {...props}/>:<video src={url||undefined} {...props}/>;
}
export default function DeviceCompositionEditor({sourceFile,initialEditorState,commitEditorState,onCommit,draftSaved,onBusyChange=()=>{}}){
 const initial=initialEditorState?.composition;
 const [photos,setPhotos]=useState(initial?.photos||[]),[seconds,setSeconds]=useState(initial?.seconds||3),[sound,setSound]=useState(initial?.sound||initialEditorState?.sound?.originalBlob||null),[mix,setMix]=useState(initial?.mix||{original:sourceFile?.8:0,added:.5,offset:initialEditorState?.mix?.offset||0}),[duration,setDuration]=useState(0),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[error,setError]=useState(''),[result,setResult]=useState(null),[saved,setSaved]=useState(false);
 const [licensedOpen,setLicensedOpen]=useState(false),[selectedLicensed,setSelectedLicensed]=useState(null),[loadingLicensed,setLoadingLicensed]=useState(false);
 const [segments,setSegments]=useState(initial?.segments||[]),[previewPhoto,setPreviewPhoto]=useState(null);
 const [separate,setSeparate]=useState(initial?.separate??!!initial?.segments?.some(item=>item.audioStart!==undefined));
 const segmentEnd=useRef(null);
 const liveStop=useRef();
 const timeline=()=>{let cursor=0;return photos.map((_,i)=>{const item={duration:segments[i]?.duration??seconds,audioStart:segments[i]?.audioStart??(mix.offset+cursor)};cursor+=item.duration;return item;});};
 const updateSegment=(index,field,value)=>change(()=>setSegments(timeline().map((item,i)=>({duration:item.duration,audioStart:item.audioStart,...(i===index?{[field]:value}:{})}))));
 const controller=useRef(),alive=useRef(true),lock=useRef(false),audio=useRef(),photosInput=useRef(),soundInput=useRef();
 const snapshot=()=>({...initialEditorState,composition:{photos,seconds,sound,mix,segments,separate},pendingJob:null});
 const persist=useRef(commitEditorState);persist.current=commitEditorState;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort();};},[]);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{setSaved(false);let active=true;Promise.resolve(persist.current(snapshot())).then(()=>{if(active)setSaved(true);}).catch(()=>{if(active)setError('Settings could not be saved. Keep this page open and retry.');});return()=>{active=false;};},[photos,seconds,sound,mix,segments,separate]);
 useEffect(()=>{if(!busy)return;const warn=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[busy]);
 const change=callback=>{setResult(null);setError('');audio.current?.pause();segmentEnd.current=null;setPreviewPhoto(null);liveStop.current?.();callback();};
 async function handleLicensedSelect(track){
  if(!track){setSelectedLicensed(null);return;}
  setSelectedLicensed(track);setLoadingLicensed(true);setError('');
  try{
   const rawFile=await materializeLicensedTrackFile(track);
   if(!alive.current)return;
   const file=new File([rawFile],`${track.title||'Famo Sound'} — ${track.artist_name||'Famo'} (${licenseLabel(track.license_type)})`,{type:rawFile.type});
   change(()=>{setSound(file);setDuration(0);setMix(m=>({...m,offset:0}));});
  }catch{if(alive.current)setError('Could not prepare this licensed sound. Choose another track.');}
  finally{if(alive.current)setLoadingLicensed(false);}
 }
 async function prepare(){if(lock.current)return;lock.current=true;setBusy(true);onBusyChange(true);setError('');setResult(null);setProgress(0);audio.current?.pause();liveStop.current?.();controller.current=new AbortController();try{
  await persist.current(snapshot());if(!alive.current)return;const output=await composeOnDevice({videoFile:sourceFile,photos,photoSegments:separate?segments:segments.map(item=>({duration:item.duration})),secondsPerPhoto:seconds,soundFile:sound,mix,signal:controller.current.signal,onProgress:p=>{if(alive.current)setProgress(p);}});if(alive.current)setResult(output);
 }catch(e){if(alive.current)setError(e.message);}finally{lock.current=false;if(alive.current){setBusy(false);onBusyChange(false);}}}
 async function save(){if(!result||lock.current)return;lock.current=true;setBusy(true);onBusyChange(true);try{await onCommit(result,{...snapshot(),embeddedAudio:true,composition:undefined,mix:{original:1,added:0,offset:0,sound:false},pendingJob:null});}catch{if(alive.current)setError('Prepared video is still here. Retry Save; your previous draft is preserved.');}finally{lock.current=false;if(alive.current){setBusy(false);onBusyChange(false);}}}
 function selectPhotos(files){try{const next=[...files];validatePhotos(next,seconds);change(()=>{setPhotos(next);setSegments([]);setSeparate(false);});}catch(e){setError(e.message);}}
 const supported=deviceCompositionSupported();
 return <section className="audio-draft panel device-composition" aria-label={sourceFile?'Add music to uploaded video':'Photos with music'}><h2>{sourceFile?'🎵 Add music to video':'🖼️ Photos with music'}</h2>
 <p>Prepare on this device. Keep this page open. Up to 60 seconds; no publishing until you choose Publish Post.</p>
 {!supported&&<p role="alert">This browser cannot prepare video on this device. Your draft is preserved.</p>}
 <fieldset disabled={busy||loadingLicensed}>
 {sourceFile&&<button type="button" disabled={!draftSaved} onClick={()=>onCommit(sourceFile,{embeddedAudio:true,mix:{original:1,added:0,offset:0,sound:false}}).catch(()=>setError('Could not save original. Retry.'))}>Use original video without added music</button>}
 {!sourceFile&&<><button type="button" onClick={()=>photosInput.current.click()}>🖼️ Choose photos</button><input ref={photosInput} hidden type="file" accept="image/jpeg,image/png,image/webp" multiple aria-label="Choose photos for video" onChange={e=>{selectPhotos(e.target.files);e.target.value='';}}/>
 {separate&&<button type="button" onClick={()=>change(()=>{setSeparate(false);setSegments(photos.map((_,i)=>({duration:segments[i]?.duration??seconds})));})}>🎞 Use continuous photo track</button>}
 {!separate&&<PhotoTimeline photos={photos} segments={segments} seconds={seconds} sound={sound} mix={mix} stopRef={liveStop} disabled={busy}
 onDurations={values=>change(()=>setSegments(values.map(d=>({duration:d}))))}
 onMove={index=>change(()=>{const next=[...photos],times=photos.map((_,i)=>({duration:segments[i]?.duration??seconds}));[next[index-1],next[index]]=[next[index],next[index-1]];[times[index-1],times[index]]=[times[index],times[index-1]];setPhotos(next);setSegments(times);})}
 onRemove={index=>change(()=>{setSegments(photos.map((_,i)=>({duration:segments[i]?.duration??seconds})).filter((_,i)=>i!==index));setPhotos(photos.filter((_,i)=>i!==index));})}/>}
 <details><summary>Advanced: separate music clips</summary><label><input type="checkbox" checked={separate} onChange={e=>{const checked=e.target.checked;change(()=>{setSeparate(checked);if(!checked)setSegments(photos.map((_,i)=>({duration:segments[i]?.duration??seconds})));});}}/>Use separate music starts for each photo</label>
 {separate&&<>
 <div className="moment-photo-list">{photos.map((file,index)=><div key={index}><ObjectPreview file={file} alt={`Photo ${index+1}`} style={{width:80,height:80,objectFit:'contain'}}/><span>{index+1}. {file.name}</span><button type="button" aria-label={`Move photo ${index+1} earlier`} disabled={!index} onClick={()=>change(()=>setPhotos(list=>{const times=timeline();[times[index-1],times[index]]=[times[index],times[index-1]];setSegments(times);const next=[...list];[next[index-1],next[index]]=[next[index],next[index-1]];return next;}))}>←</button><button type="button" aria-label={`Remove photo ${index+1}`} onClick={()=>change(()=>setPhotos(list=>{setSegments(timeline().filter((_,i)=>i!==index));return list.filter((_,i)=>i!==index);}))}>✕</button><div style={{gridColumn:'1 / -1'}}>
 <label>Photo duration (seconds)<input aria-label={`Photo ${index+1} duration`} type="number" min="1" max="10" step=".1" value={segments[index]?.duration??seconds} onChange={e=>updateSegment(index,'duration',+e.target.value)}/></label>
 <label>Music starts at (seconds)<input aria-label={`Photo ${index+1} music start`} type="number" min="0" step=".1" value={segments[index]?.audioStart??(mix.offset+photos.slice(0,index).reduce((sum,_,i)=>sum+(segments[i]?.duration??seconds),0))} onChange={e=>updateSegment(index,'audioStart',+e.target.value)}/></label>
 <button type="button" disabled={!duration} onClick={()=>{try{const item=timeline()[index];if(item.audioStart+item.duration>duration+.01)throw Error('This segment extends beyond the music.');audio.current.pause();audio.current.currentTime=item.audioStart;audio.current.volume=mix.added;segmentEnd.current=item.audioStart+item.duration;setPreviewPhoto(index);void audio.current.play().catch(()=>setError('Tap preview again.'));}catch(e){setError(e.message);}}}>▶ Preview photo {index+1} with music</button>
 {previewPhoto===index&&<ObjectPreview file={file} alt="Selected photo preview" style={{width:'100%',height:200,objectFit:'contain'}}/>}
 </div></div>)}</div>
 <label>Seconds per photo<input aria-label="Seconds per photo" type="number" min="1" max="10" value={seconds} onChange={e=>change(()=>{setSeconds(Number(e.target.value));setSegments(items=>items.map(item=>({...item,duration:Number(e.target.value)})));})}/></label><p>Total: {photos.reduce((sum,_,i)=>sum+(segments[i]?.duration??seconds),0).toFixed(1)} / 60 seconds. Photos fit fully in a portrait video.</p></>}</details></>}
 <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
  <button type="button" onClick={()=>soundInput.current.click()}>🎵 Upload Sound</button>
  <button type="button" onClick={()=>setLicensedOpen(true)}>🎶 Choose Famo Licensed Sound</button>
 </div>
 <input hidden ref={soundInput} type="file" accept="audio/*" aria-label="Composition sound" onChange={e=>{const f=e.target.files?.[0];if(f&&f.size<=25*1024*1024)change(()=>{setSelectedLicensed(null);setSound(f);setDuration(0);setMix(m=>({...m,offset:0}));});else if(f)setError('Sound must be 25 MiB or smaller.');e.target.value='';}}/>
 {loadingLicensed&&<p role="status">Preparing licensed sound…</p>}
 {sound&&<><p>{sound.name}</p><ObjectPreview file={sound} kind="audio" controls nodeRef={audio} onPlay={()=>liveStop.current?.()} onTimeUpdate={e=>{if(segmentEnd.current!==null&&e.target.currentTime>=segmentEnd.current){e.target.pause();segmentEnd.current=null;setPreviewPhoto(null);}}} onLoadedMetadata={e=>setDuration(Number.isFinite(e.target.duration)?e.target.duration:0)} onError={()=>setError('This sound cannot be played. Choose another file.')} style={{width:'100%'}}/>
 <label>{sourceFile||!separate?'Music start':'Default music start (individual photo settings take priority)'}: {mix.offset.toFixed(1)} / {duration.toFixed(1)} seconds<input aria-label="Composition music start" type="range" min="0" max={Math.max(0,duration-.1)} step=".1" value={mix.offset} onChange={e=>change(()=>setMix(m=>({...m,offset:+e.target.value})))}/></label><button type="button" onClick={()=>{liveStop.current?.();audio.current.currentTime=mix.offset;void audio.current.play().catch(()=>setError('Tap Play again to preview music.'));}}>▶ Preview selected start</button><button type="button" onClick={()=>change(()=>setMix(m=>({...m,offset:Math.max(0,Math.min(audio.current.currentTime,duration-.1))})))}>📍 Use current time</button></>}
 {sourceFile&&sound&&<LiveMixPreview key={sourceFile.name+sourceFile.lastModified} file={sourceFile} sound={sound} mix={mix} disabled={busy} stopRef={liveStop} onError={setError}/>}
 {['original','added'].filter(k=>sourceFile||k==='added').map(k=><label key={k}>{k==='original'?'Original audio':'Added music'}: {Math.round(mix[k]*100)}%<input type="range" min="0" max="1" step=".05" aria-label={k==='original'?'Original audio level':'Added music level'} value={mix[k]} onChange={e=>{setResult(null);setError('');setMix(m=>({...m,[k]:+e.target.value}));}}/></label>)}
 <small>Levels above 100% combined are reduced proportionally. Music plays once from your selected start.</small>
 <button type="button" className="moment-prepare" disabled={!supported||!sound||!saved||!draftSaved||(!sourceFile&&!photos.length)} onClick={prepare}>🎬 {error?'Retry preparation':'Prepare video with music'}</button>
 {(busy&&!result||result)&&<div className="moment-preparation-status">
 <div className="moment-progress-ring" role="progressbar" aria-label="Video preparation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={result?100:Math.min(99,Math.floor(progress*100))}>
 <svg viewBox="0 0 100 100" aria-hidden="true"><circle className="moment-progress-track" cx="50" cy="50" r="42"/><circle className="moment-progress-value" cx="50" cy="50" r="42" pathLength="100" strokeDasharray="100" strokeDashoffset={100-(result?100:Math.min(99,Math.floor(progress*100)))}/></svg>
 <strong>{result?100:Math.min(99,Math.floor(progress*100))}%</strong></div>
 <p role="status">{result?(busy?'Saving video…':'✓ Ready to publish'):'Preparing your video…'}</p>
 <p>{result?'Save and continue, then choose Publish Post to share.':'Keep this page open until preparation finishes.'}</p>
 </div>}
 {result&&<><ObjectPreview file={result} kind="video" controls playsInline aria-label="Prepared video with music" style={{width:'100%',maxHeight:'48svh',objectFit:'contain'}}/><ObjectPreview file={result} kind="download"/><button type="button" onClick={save}>✓ Save and continue to publish</button></>}
 </fieldset>
 <AudioPickerSheet open={licensedOpen} onOpenChange={setLicensedOpen} selectedTrack={selectedLicensed} hideMixControls autoCloseOnSelect onSelect={handleLicensedSelect}/>
 {busy&&!result&&<><button type="button" onClick={()=>controller.current?.abort()}>✕ Cancel preparation</button></>}
 {error&&<p role="alert">{error}</p>}
 </section>;
}
