export const FILTER_UNAVAILABLE_MESSAGE="Video filters aren't available on this device yet. Original video quality will be preserved.";

// Versioned evidence registry, not a browser-feature allowlist. New major runtimes
// stay unverified until their real publication/presentation lifecycle is validated.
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
  return {...performance,eligible:performance.status==='eligible'&&capable,capable};
 })();cached.set(runtime,pending);return pending;
}
