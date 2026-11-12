import {createVideoFilterRenderer} from './liveVideoFilterRenderer.js';
export const FILTER_UNAVAILABLE_MESSAGE="This browser cannot process video filters. Your camera can continue with Original. Try an updated Chrome browser for filters.";

// Keep measured failures blocked. Other devices must pass a local rendering and
// capture probe; a browser version alone is not proof that filters will work.
export function classifyVideoFilterRuntime({browser,major,platform,osMajor,model}) {
 if(browser==='Chrome'&&platform==='Android'&&osMajor===8&&major===101)
  return {status:'unsupported',rule:'android8-chrome101-readback'};
 if(browser==='Chrome'&&major===153&&platform==='Android'&&osMajor===12&&model==='SM-N975F')
  return {status:'eligible',rule:'note10-android12-chrome153'};
 if(browser==='Chrome'&&major===153&&platform==='Windows')
  return {status:'eligible',rule:'windows-chrome153'};
 return {status:'unverified',rule:null};
}

export function hasNativeVideoFilterCapabilities(runtime=globalThis) {
 return !!(runtime.isSecureContext&&runtime.MediaStreamTrackProcessor&&runtime.WebGLRenderingContext
  &&runtime.HTMLCanvasElement?.prototype?.captureStream
  &&runtime.CanvasCaptureMediaStreamTrack?.prototype?.requestFrame);
}

const cached=new WeakMap();
export function probeVideoFilterPipeline(runtime=globalThis) {
 let canvas,sample,renderer,stream;
 try {
  canvas=runtime.document.createElement('canvas');sample=runtime.document.createElement('canvas');
  canvas.width=canvas.height=sample.width=sample.height=32;
  const ctx=sample.getContext('2d');if(!ctx)return false;
  ctx.fillStyle='#c69062';ctx.fillRect(0,0,32,32);
  renderer=createVideoFilterRenderer(canvas);
  renderer.draw(sample,{id:'warm',intensity:40},32,32);
  stream=canvas.captureStream(0);const track=stream.getVideoTracks()[0];
  if(!track||track.readyState!=='live'||typeof track.requestFrame!=='function')return false;
  track.requestFrame();return true;
 } catch {return false;}
 finally {stream?.getTracks().forEach(t=>t.stop());renderer?.destroy();canvas?.remove();sample?.remove();}
}
export function getVideoFilterEligibility(runtime=globalThis) {
 if(cached.has(runtime))return cached.get(runtime);
 const pending=(async()=>{
  const nav=runtime.navigator,ua=nav?.userAgent||'';
  let hints={};
  if(nav?.userAgentData?.getHighEntropyValues){
   let timer;
   try{hints=await Promise.race([nav.userAgentData.getHighEntropyValues(['platformVersion','model','fullVersionList']),new Promise(resolve=>{timer=setTimeout(()=>resolve({}),1000);})]);}catch{/* Unknown stays Original. */}finally{clearTimeout(timer);}
  }
  const brands=hints.fullVersionList||nav?.userAgentData?.brands||[];
  const chrome=brands.find(x=>x.brand==='Google Chrome');
  const browser=chrome||(!brands.length&&/(?:Chrome|HeadlessChrome)\//.test(ua)&&!/Edg\/|OPR\/|SamsungBrowser\/|; wv\)/.test(ua))?'Chrome':'other';
  const platform=nav?.userAgentData?.platform||(/Android/.test(ua)?'Android':/Windows NT/.test(ua)?'Windows':'other');
  const evidence={browser,platform,major:parseInt(chrome?.version||ua.match(/(?:Chrome|HeadlessChrome)\/(\d+)/)?.[1],10),osMajor:parseInt(hints.platformVersion||ua.match(/Android (\d+)/)?.[1],10),model:hints.model||ua.match(/;\s*(SM-[^;) ]+)/)?.[1]||''};
  const performance=classifyVideoFilterRuntime(evidence),capable=hasNativeVideoFilterCapabilities(runtime);
  const pipeline=capable&&performance.status!=='unsupported'&&probeVideoFilterPipeline(runtime);
  return {...performance,eligible:!!pipeline,capable,pipeline:!!pipeline};
 })();cached.set(runtime,pending);return pending;
}
