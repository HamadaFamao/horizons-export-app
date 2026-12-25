import {createVideoFilterRenderer} from './liveVideoFilterRenderer.js';
import {getVideoFilterEligibility} from './liveVideoFilterEligibility.js';
import {hasActiveArEffects,preloadFaceLandmarkerIdle,renderArEffectsOnCanvas,resetFaceArState} from './faceArEngine.js';
import {drawCanvasWithBackground,resolveDeepArBgImageUrl} from '@/components/studio/VirtualBackgroundPicker';
import {ensurePersonSegmenter} from './virtualBackgroundSegmenter.js';
import {
  PRO_ACCESSORY_CATALOG,
  createProArEngine,
  getProStyleCssFilter,
  hasActiveProBeauty,
  isProArStudioEnabled,
  isSnapCameraKitConfigured,
  mergeArEffectCatalog,
} from './proArEngine.js';
import {listActiveStudioArEffects} from './arEffectsClient.js';

const hasLiveBg = val => Boolean(val?.bgPreset && val.bgPreset !== 'none');
const resources={processors:0,readers:0,contexts:0,outputs:0,loops:0,listeners:0,timers:0};
export const videoFilterResources=()=>({...resources});
const samples=[];export const readVideoFilterSamples=()=>samples.map(s=>({...s}));

// Shared reactive runtime store so LiveVideoFilters UI reflects live DeepAR / Snap status cleanly
const liveProArListeners = new Set();
let liveProArRuntime = {
  engine: 'deepar',
  status: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
  error: '',
  applyingAccessoryId: null,
  snapLenses: [],
  applyingSnapLensId: null,
  retryTick: 0,
};
let activeProArRetryHandler = null;
let cachedDbAccessoryCatalog = null;
let dbCatalogPromise = null;

function updateLiveProArRuntime(patch) {
  liveProArRuntime = { ...liveProArRuntime, ...patch };
  for (const fn of liveProArListeners) {
    try { fn(liveProArRuntime); } catch { /* ignore listener errors */ }
  }
}

export function getLiveProArRuntimeState() {
  return liveProArRuntime;
}

export function subscribeLiveProArRuntime(listener) {
  if (typeof listener !== 'function') return () => {};
  liveProArListeners.add(listener);
  try { listener(liveProArRuntime); } catch { /* ignore */ }
  return () => {
    liveProArListeners.delete(listener);
  };
}

export function requestLiveProArRetry() {
  updateLiveProArRuntime({ retryTick: liveProArRuntime.retryTick + 1, error: '' });
  activeProArRetryHandler?.();
}

async function ensureLiveAccessoryCatalog() {
  if (cachedDbAccessoryCatalog) return cachedDbAccessoryCatalog;
  if (!dbCatalogPromise) {
    dbCatalogPromise = listActiveStudioArEffects('deepar')
      .then((items) => {
        cachedDbAccessoryCatalog = mergeArEffectCatalog(items, PRO_ACCESSORY_CATALOG);
        return cachedDbAccessoryCatalog;
      })
      .catch(() => {
        dbCatalogPromise = null;
        return PRO_ACCESSORY_CATALOG;
      });
  }
  return dbCatalogPromise;
}

function wantsProArEngine(selection) {
  if (!isProArStudioEnabled()) return false;
  const p = selection?.proAr;
  if (p && hasActiveProBeauty(p.beauty)) return true;
  if (p?.accessoryId && p.accessoryId !== 'none') return true;
  if (p?.engine === 'snap' && isSnapCameraKitConfigured()) return true;
  if (hasLiveBg(selection)) return true;
  return false;
}

function getPreferredProArEngine(selection) {
  if (selection?.proAr?.engine === 'snap' && isSnapCameraKitConfigured()) return 'snap';
  return 'deepar';
}

// Only the binding owns attachment; LiveKit/Practice owns the unmodified raw camera.
// Native capture avoids generated RGBX frames at the Android encoder input.
export function createFrameVideoFilter(initial,{document=globalThis.document,runtime=globalThis,onFailure=()=>{},onSample=()=>{},onProfile=()=>{},normalize=value=>value}={}){
 let selection=normalize(initial),cleanup=null,closing=Promise.resolve(),ownedResources=null;
 let syncProArHook=null;
 const processor={name:'famo-video-filter-native-v1',processedTrack:undefined,metrics:null,
  update(value){
    selection=normalize(value);
    if (isProArStudioEnabled()) {
      syncProArHook?.();
      return;
    }
    if(!hasActiveArEffects(selection))resetFaceArState();else preloadFaceLandmarkerIdle();
    if(hasLiveBg(selection))void ensurePersonSegmenter();
  },
  getResources(){return {...(ownedResources||Object.fromEntries(Object.keys(resources).map(k=>[k,0])))};},
  async init({track}){
   await processor.destroy();
   const proEnabled=isProArStudioEnabled();
   const wantsProAr=wantsProArEngine(selection);
   const wantsLegacyAr=!proEnabled&&hasActiveArEffects(selection);
   const wantsBg=hasLiveBg(selection);
   const wantsStyle=Boolean(proEnabled&&selection?.proAr?.styleId&&selection.proAr.styleId!=='none');
   const wants2d=wantsProAr||wantsLegacyAr||wantsBg||wantsStyle;
   if(selection.id==='original'&&!wants2d&&!selection.mirror)return;
   if(!(await getVideoFilterEligibility(runtime)).eligible)throw Error('filter_runtime_unsupported');
   if(!runtime.MediaStreamTrackProcessor)throw Error('filter_unsupported');
   const canvas=document.createElement('canvas');
   if(typeof canvas.captureStream!=='function')throw Error('filter_native_capture_unsupported');
   const settings=track.getSettings();
   const maxDim=wants2d?480:640;
   const initScale=Math.min(1,maxDim/Math.max(1,settings.width||640,settings.height||480));
   canvas.width=Math.max(2,Math.round(((settings.width||640)*initScale)/2)*2);
   canvas.height=Math.max(2,Math.round(((settings.height||480)*initScale)/2)*2);
   const outCanvas=wants2d?document.createElement('canvas'):null;
   if(outCanvas){outCanvas.width=canvas.width;outCanvas.height=canvas.height;}
   const outCtx=outCanvas?outCanvas.getContext('2d',{alpha:false,desynchronized:true}):null;
   if(wantsLegacyAr)preloadFaceLandmarkerIdle();
   if(wantsBg&&!proEnabled)void ensurePersonSegmenter();

   // Pro AR Engine lifecycle (strict mutual exclusion between DeepAR and Snap Camera Kit)
   let arCanvas=null,inputVideo=null,inputStream=null;
   let deeparDriver=null,deeparInitPromise=null,deeparReady=false;
   let snapDriver=null,snapInitPromise=null,snapReady=false;
   let accessoryCatalog=cachedDbAccessoryCatalog||PRO_ACCESSORY_CATALOG;
   let activeAccessorySeq=0,activeSnapLensSeq=0;
   let lastBgModeSig='';

   let renderer,reader,stream,output,task,watchdog,closed=false,failed=false,stopping;

   const destroyDeepAr=()=>{
     deeparReady=false;
     deeparInitPromise=null;
     const d=deeparDriver;
     deeparDriver=null;
     if(d)void d.destroy?.();
   };

   const destroySnap=()=>{
     snapReady=false;
     snapInitPromise=null;
     const d=snapDriver;
     snapDriver=null;
     if(d)void d.destroy?.();
   };

   const ensureInputStream=()=>{
     if(inputStream)return inputStream;
     if(typeof runtime.MediaStream==='function'){
       inputStream=new runtime.MediaStream([track]);
     }
     return inputStream;
   };

   const ensureInputVideo=()=>{
     if(inputVideo)return inputVideo;
     if(!document?.createElement)return null;
     const v=document.createElement('video');
     v.muted=true;
     v.playsInline=true;
     v.autoplay=true;
     v.setAttribute?.('playsinline','playsinline');
     const ms=ensureInputStream();
     if(ms)v.srcObject=ms;
     void v.play?.().catch(()=>{});
     inputVideo=v;
     return v;
   };

   const ensureArCanvas=(w,h)=>{
     if(!arCanvas){
       arCanvas=document.createElement('canvas');
       arCanvas.width=Math.max(2,w||canvas.width);
       arCanvas.height=Math.max(2,h||canvas.height);
     }
     return arCanvas;
   };

   const applyCurrentDeepArState=()=>{
     if(closed||!deeparDriver||!deeparReady)return;
     const p=selection?.proAr||{};
     const v=ensureInputVideo();
     if(v)deeparDriver.setVideoElement?.(v,Boolean(selection.mirror));
     void deeparDriver.applyBeauty?.(p.beauty,{compareOriginal:Boolean(p.compareOriginal)});
     const accId=String(p.accessoryId||'none');
     const seq=++activeAccessorySeq;
     if(accId!=='none'){
       updateLiveProArRuntime({applyingAccessoryId:accId});
     }else{
       updateLiveProArRuntime({applyingAccessoryId:null});
     }
     Promise.resolve(deeparDriver.applyAccessory?.(accId,accessoryCatalog)).finally(()=>{
       if(!closed&&seq===activeAccessorySeq){
         updateLiveProArRuntime({applyingAccessoryId:null});
       }
     });
     const bgSig=`${selection.bgPreset||'none'}|${selection.customBgUrl||''}`;
     if(bgSig!==lastBgModeSig){
       lastBgModeSig=bgSig;
       if(selection.bgPreset==='blur'){
         void deeparDriver.setBackground?.({mode:'blur',blurStrength:7});
       }else if(selection.bgPreset&&selection.bgPreset!=='none'){
         const imgUrl=resolveDeepArBgImageUrl(selection.bgPreset,selection.customBgUrl||'');
         if(imgUrl){
           void deeparDriver.setBackground?.({mode:'replace',imageUrl:imgUrl});
         }else{
           void deeparDriver.setBackground?.({mode:'none'});
         }
       }else{
         void deeparDriver.setBackground?.({mode:'none'});
       }
     }
   };

   const applyCurrentSnapState=()=>{
     if(closed||!snapDriver||!snapReady)return;
     const lensId=String(selection?.proAr?.snapLensId||'none');
     const seq=++activeSnapLensSeq;
     if(lensId!=='none'){
       updateLiveProArRuntime({applyingSnapLensId:lensId});
     }else{
       updateLiveProArRuntime({applyingSnapLensId:null});
     }
     Promise.resolve(snapDriver.applyLens?.(lensId)).finally(()=>{
       if(!closed&&seq===activeSnapLensSeq){
         updateLiveProArRuntime({applyingSnapLensId:null});
       }
     });
   };

   const syncProAr=()=>{
     if(closed||!proEnabled)return;
     const need=wantsProArEngine(selection);
     const engine=getPreferredProArEngine(selection);
     if(!need){
       if(deeparDriver)destroyDeepAr();
       if(snapDriver)destroySnap();
       updateLiveProArRuntime({engine,status:'idle',error:'',applyingAccessoryId:null,applyingSnapLensId:null});
       return;
     }

     if(engine==='snap'){
       if(deeparDriver)destroyDeepAr();
       if(snapDriver&&snapReady){
         applyCurrentSnapState();
         return;
       }
       if(snapInitPromise)return;
       const ms=ensureInputStream();
       if(!ms)return;
       updateLiveProArRuntime({engine:'snap',status:'loading',error:'',snapLenses:[]});
       const c=ensureArCanvas(canvas.width,canvas.height);
       snapInitPromise=createProArEngine({
         provider:'snap',
         canvas:c,
         mediaStream:ms,
         mirror:Boolean(selection.mirror),
         facingMode:'user',
         width:c.width,
         height:c.height,
       }).then((driver)=>{
         snapInitPromise=null;
         if(closed){void driver.destroy?.();return;}
         snapDriver=driver;
         arCanvas=driver.getCanvas?.()||c;
         snapReady=true;
         const lenses=typeof driver.getLenses==='function'?driver.getLenses():[];
         updateLiveProArRuntime({engine:'snap',status:'ready',error:'',snapLenses:lenses});
         applyCurrentSnapState();
       }).catch((err)=>{
         snapInitPromise=null;
         if(!closed){
           updateLiveProArRuntime({engine:'snap',status:'error',error:String(err?.message||err||'Snap Camera Kit failed')});
         }
       });
       return;
     }

     // DeepAR engine
     if(snapDriver)destroySnap();
     if(deeparDriver&&deeparReady){
       applyCurrentDeepArState();
       return;
     }
     if(deeparInitPromise)return;
     const v=ensureInputVideo();
     if(!v)return;
     updateLiveProArRuntime({engine:'deepar',status:'loading',error:''});
     const c=ensureArCanvas(canvas.width,canvas.height);
     void ensureLiveAccessoryCatalog().then((cat)=>{
       if(!closed){
         accessoryCatalog=cat;
         deeparDriver?.prewarmAccessories?.(cat);
       }
     });
     deeparInitPromise=createProArEngine({
       provider:'deepar',
       canvas:c,
       additionalOptions:{cameraConfig:{disableDefaultCamera:true}},
     }).then((driver)=>{
       deeparInitPromise=null;
       if(closed){void driver.destroy?.();return;}
       deeparDriver=driver;
       arCanvas=driver.getCanvas?.()||c;
       deeparReady=true;
       lastBgModeSig='';
       driver.setVideoElement?.(v,Boolean(selection.mirror));
       updateLiveProArRuntime({engine:'deepar',status:'ready',error:''});
       driver.prewarmAccessories?.(accessoryCatalog);
       applyCurrentDeepArState();
     }).catch((err)=>{
       deeparInitPromise=null;
       if(!closed){
         updateLiveProArRuntime({engine:'deepar',status:'error',error:String(err?.message||err||'DeepAR initialization failed')});
       }
     });
   };

   syncProArHook=syncProAr;
   activeProArRetryHandler=()=>{
     if(closed)return;
     destroyDeepAr();
     destroySnap();
     lastBgModeSig='';
     syncProAr();
   };

   const owned=ownedResources=Object.fromEntries(Object.keys(resources).map(k=>[k,0]));
   const count=(key,n=1)=>{resources[key]+=n;owned[key]+=n;};
   const release=()=>{
    if(stopping)return stopping;closed=true;syncProArHook=null;activeProArRetryHandler=null;runtime.clearInterval(watchdog);
    track.removeEventListener?.('ended',ended);output?.removeEventListener('ended',fail);canvas.removeEventListener('webglcontextlost',lost);
    stream?.getTracks().forEach(t=>t.stop());
    destroyDeepAr();
    destroySnap();
    if(inputVideo){try{inputVideo.pause?.();inputVideo.srcObject=null;}catch{/* ignore */}inputVideo=null;}
    inputStream=null;
    if(proEnabled){
      updateLiveProArRuntime({status:'idle',error:'',applyingAccessoryId:null,applyingSnapLensId:null,snapLenses:[]});
    }
    stopping=(async()=>{await Promise.allSettled([reader?.cancel()]);await task;
     try{reader?.releaseLock();}catch{/* Already released. */}
     try{renderer?.destroy();}finally{canvas.remove();outCanvas?.remove();arCanvas?.remove();arCanvas=null;for(const key of Object.keys(owned)){resources[key]-=owned[key];owned[key]=0;}}
    })();return stopping;
   };
   const fail=()=>{if(closed||failed)return;failed=true;void release().then(()=>onFailure(),()=>onFailure());};
   const ended=()=>{void release();};const lost=e=>{e.preventDefault();fail();};cleanup=release;
   try{
    count('processors');renderer=createVideoFilterRenderer(canvas);count('contexts');
    canvas.addEventListener('webglcontextlost',lost);track.addEventListener?.('ended',ended,{once:true});count('listeners',2);
    const captureTarget=outCtx?outCanvas:canvas;
    stream=captureTarget.captureStream(0);output=stream.getVideoTracks()[0];
    if(!output||output.readyState!=='live'||typeof output.requestFrame!=='function')throw Error('filter_native_capture_unsupported');
    output.addEventListener('ended',fail,{once:true});count('listeners');processor.processedTrack=output;count('outputs');
    if(wantsProAr)syncProAr();
    reader=new runtime.MediaStreamTrackProcessor({track,maxBufferSize:1}).readable.getReader();count('readers');count('loops');
    const metrics=processor.metrics={read:0,written:0,backpressure:0};const minFrameIntervalMs=wants2d?33:30;let frames=0,cost=0,maxCost=0,lastDrawAt=0,lastDrawMs=0,lastFrame=runtime.performance.now(),windowStart=lastFrame;
    task=(async()=>{try{while(!closed){let frame;try{
     const result=await reader.read();if(result.done){if(!closed)queueMicrotask(track.readyState==='ended'?ended:fail);break;}
     frame=result.value;if(closed)break;metrics.read++;const start=runtime.performance.now();lastFrame=start;
     if(output.readyState!=='live')throw Error('filter_capture_ended');
     const pacingGap=lastDrawMs>28?Math.max(minFrameIntervalMs,45):minFrameIntervalMs;
     if(lastDrawAt>0&&start-lastDrawAt<pacingGap){metrics.backpressure++;continue;}
     lastDrawAt=start;
     const fw=frame.displayWidth,fh=frame.displayHeight;
     const scale=Math.min(1,maxDim/Math.max(1,fw,fh));
     const pw=Math.max(2,Math.round((fw*scale)/2)*2);
     const ph=Math.max(2,Math.round((fh*scale)/2)*2);

     const useSnapFrame=Boolean(snapReady&&arCanvas&&getPreferredProArEngine(selection)==='snap');
     const useDeepArFrame=Boolean(!useSnapFrame&&deeparReady&&arCanvas&&wantsProArEngine(selection));

     if(outCtx&&(useSnapFrame||useDeepArFrame)){
       if(outCanvas.width!==pw||outCanvas.height!==ph){outCanvas.width=pw;outCanvas.height=ph;}
       if(arCanvas.width!==pw||arCanvas.height!==ph){
         arCanvas.width=pw;
         arCanvas.height=ph;
         if(useSnapFrame)void snapDriver?.setRenderSize?.(pw,ph);
       }
       const styleCss=getProStyleCssFilter(selection?.proAr?.styleId);
       outCtx.save();
       outCtx.filter=styleCss||'none';
       outCtx.drawImage(arCanvas,0,0,pw,ph);
       outCtx.restore();
     }else{
       renderer.draw(frame,selection,pw,ph);
       if(outCtx){
         if(outCanvas.width!==pw||outCanvas.height!==ph){outCanvas.width=pw;outCanvas.height=ph;}
         const styleCss=proEnabled?getProStyleCssFilter(selection?.proAr?.styleId):'';
         if(styleCss){
           outCtx.save();
           outCtx.filter=styleCss;
           outCtx.drawImage(canvas,0,0,pw,ph);
           outCtx.restore();
         }else if(!proEnabled&&hasLiveBg(selection)){
           drawCanvasWithBackground(outCtx,canvas,pw,ph,selection.bgPreset,selection.customBgUrl||'','none',{mirror:false,liveFrame:true,timeSec:start/1000});
         }else{
           outCtx.drawImage(canvas,0,0,pw,ph);
         }
         if(!proEnabled&&hasActiveArEffects(selection)){
           renderArEffectsOnCanvas(outCtx,pw,ph,selection,{timeSec:start/1000});
         }
       }
     }
     output.requestFrame();metrics.written++;
     const ms=runtime.performance.now()-start;lastDrawMs=ms;frames++;cost+=ms;maxCost=Math.max(maxCost,ms);lastFrame=runtime.performance.now();onProfile({totalMs:ms});
    }catch{if(!closed)queueMicrotask(fail);break;}finally{frame?.close();}}}finally{if(owned.loops)count('loops',-1);}})();
    watchdog=runtime.setInterval(()=>{
     if(closed)return;
     // MediaStreamTrack.stop() does not emit ended. Check capture separately.
     if(output.readyState!=='live'){fail();return;}
     if(document.hidden)return;const now=runtime.performance.now();
     if(!track.muted&&track.readyState==='live'&&now-lastFrame>3000){fail();return;}
     if(now-windowStart>=5000){const sample={at:Date.now(),fps:frames*1000/(now-windowStart),meanSubmitMs:frames?cost/frames:0,maxSubmitMs:maxCost,width:canvas.width,height:canvas.height};samples.push(sample);if(samples.length>64)samples.shift();onSample(sample);frames=cost=maxCost=0;windowStart=now;}
    },500);count('timers');
   }catch(error){await release();processor.processedTrack=undefined;throw error;}
  },async restart(options){await processor.init(options);},async destroy(){const release=cleanup;cleanup=null;processor.processedTrack=undefined;if(release)closing=release();await closing;},
 };return processor;
}
