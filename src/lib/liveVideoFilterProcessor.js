import {createVideoFilterRenderer} from './liveVideoFilterRenderer.js';
import {getVideoFilterEligibility} from './liveVideoFilterEligibility.js';
import {hasActiveArEffects,preloadFaceLandmarkerIdle,renderArEffectsOnCanvas,resetFaceArState} from './faceArEngine.js';
import {drawCanvasWithBackground} from '@/components/studio/VirtualBackgroundPicker';
import {ensurePersonSegmenter} from './virtualBackgroundSegmenter.js';
const hasLiveBg = val => Boolean(val?.bgPreset && val.bgPreset !== 'none');
const resources={processors:0,readers:0,contexts:0,outputs:0,loops:0,listeners:0,timers:0};
export const videoFilterResources=()=>({...resources});
const samples=[];export const readVideoFilterSamples=()=>samples.map(s=>({...s}));
// Only the binding owns attachment; LiveKit/Practice owns the unmodified raw camera.
// Native capture avoids generated RGBX frames at the Android encoder input.
export function createFrameVideoFilter(initial,{document=globalThis.document,runtime=globalThis,onFailure=()=>{},onSample=()=>{},onProfile=()=>{},normalize=value=>value}={}){
 let selection=normalize(initial),cleanup=null,closing=Promise.resolve(),ownedResources=null;
 const processor={name:'famo-video-filter-native-v1',processedTrack:undefined,metrics:null,
  update(value){selection=normalize(value);if(!hasActiveArEffects(selection))resetFaceArState();else preloadFaceLandmarkerIdle();if(hasLiveBg(selection))void ensurePersonSegmenter();},
  getResources(){return {...(ownedResources||Object.fromEntries(Object.keys(resources).map(k=>[k,0])))};},
  async init({track}){
   await processor.destroy();const wantsAr=hasActiveArEffects(selection),wantsBg=hasLiveBg(selection),wants2d=wantsAr||wantsBg;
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
   if(wantsAr)preloadFaceLandmarkerIdle();
   if(wantsBg)void ensurePersonSegmenter();
   let renderer,reader,stream,output,task,watchdog,closed=false,failed=false,stopping;
   const owned=ownedResources=Object.fromEntries(Object.keys(resources).map(k=>[k,0]));
   const count=(key,n=1)=>{resources[key]+=n;owned[key]+=n;};
   const release=()=>{
    if(stopping)return stopping;closed=true;runtime.clearInterval(watchdog);
    track.removeEventListener?.('ended',ended);output?.removeEventListener('ended',fail);canvas.removeEventListener('webglcontextlost',lost);
    stream?.getTracks().forEach(t=>t.stop());
    stopping=(async()=>{await Promise.allSettled([reader?.cancel()]);await task;
     try{reader?.releaseLock();}catch{/* Already released. */}
     try{renderer?.destroy();}finally{canvas.remove();outCanvas?.remove();for(const key of Object.keys(owned)){resources[key]-=owned[key];owned[key]=0;}}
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
    reader=new runtime.MediaStreamTrackProcessor({track,maxBufferSize:1}).readable.getReader();count('readers');count('loops');
    const metrics=processor.metrics={read:0,written:0,backpressure:0};const minFrameIntervalMs=wants2d?38:30;let frames=0,cost=0,maxCost=0,lastDrawAt=0,lastDrawMs=0,lastFrame=runtime.performance.now(),windowStart=lastFrame;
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
     renderer.draw(frame,selection,pw,ph);
     if(outCtx){
      if(outCanvas.width!==pw||outCanvas.height!==ph){outCanvas.width=pw;outCanvas.height=ph;}
      if(hasLiveBg(selection)){
       drawCanvasWithBackground(outCtx,canvas,pw,ph,selection.bgPreset,selection.customBgUrl||'','none',{mirror:false,liveFrame:true,timeSec:start/1000});
      }else{
       outCtx.drawImage(canvas,0,0,pw,ph);
      }
      if(hasActiveArEffects(selection)){
       renderArEffectsOnCanvas(outCtx,pw,ph,selection,{timeSec:start/1000});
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
