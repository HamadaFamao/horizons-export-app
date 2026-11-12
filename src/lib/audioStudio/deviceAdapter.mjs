export function createDeviceAudioAdapter(){
 const urls=new Set();const unavailable=async()=>{throw Error('Export service is disabled. Your draft is preserved.');};
 return {kind:'device-only',sampleUrl:'',uploadVideo:unavailable,startExport:unavailable,getJob:unavailable,cancel:unavailable,
 async uploadSound(file){if(file.size>25*1024*1024)throw Error('Sound exceeds 25 MiB.');const url=URL.createObjectURL(file);try{const a=new Audio(url);await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Sound check timed out')),10000);a.onloadedmetadata=()=>{clearTimeout(t);resolve();};a.onerror=()=>{clearTimeout(t);reject(Error('Unsupported sound'));};});if(!Number.isFinite(a.duration)||a.duration<=0||a.duration>600)throw Error('Choose a sound up to 10 minutes.');urls.add(url);return {url,duration:a.duration};}catch(e){URL.revokeObjectURL(url);throw e;}},
 async fetchOutput(url){if(!urls.has(url))throw Error('Unknown local sound');try{return new Response(await (await fetch(url)).blob());}finally{URL.revokeObjectURL(url);urls.delete(url);}},dispose(){for(const u of urls)URL.revokeObjectURL(u);urls.clear();}};
}
