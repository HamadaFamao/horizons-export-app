import {readIdentityStream} from '../../../src/features/competitions/protected-identity-stream.js';
// Transport only. Privacy decisions and media authorization remain server-owned.
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const uuid=new RegExp('^'+UUID+'$','i');
const avatarPath=new RegExp('^/competition-identity-media/('+UUID+')/(sender|receiver)/('+UUID+')/('+UUID+')\\.png$','i');
const unavailable=()=>Object.assign(Error('Identity unavailable.'),{status:503});
async function limitedBytes(response,limit,signal){
 const declared=response.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit)){
  await response.body?.cancel();throw unavailable();
 }
 const reader=response.body?.getReader();if(!reader)throw unavailable();
 const chunks=[];let length=0,complete=false;
 try{
  for(;;){
   signal?.throwIfAborted();const part=await reader.read();signal?.throwIfAborted();
   if(part.done){complete=true;break;}
   length+=part.value.length;if(length>limit)throw unavailable();chunks.push(part.value);
  }
  if(declared!==null&&Number(declared)!==length)throw unavailable();
  const result=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}return result;
 }finally{if(!complete)await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createProtectedIdentitySource({accessToken,viewerId,endpoint='/api/competitions/identity',origin=location.origin}){
 const base=new URL(endpoint,origin),page=new URL(origin);
 const local=page.hostname==='127.0.0.1'&&page.protocol==='http:';
 if(base.origin!==page.origin||base.username||base.password||base.search||base.hash||
  !(base.pathname==='/api/competitions/identity'||local&&base.pathname==='/__competition_local/api')||
  (!local&&page.protocol!=='https:')||!uuid.test(viewerId||'')||typeof accessToken!=='string'||!accessToken||/[\r\n]/.test(accessToken))
  throw Error('Protected identity configuration invalid.');
 // Podium requests own the first wave. Lower rows cannot consume bandwidth
 // between the completion of the first and last podium image.
 let mediaActive=0,podiumActive=0;const mediaQueue=[],streams=new Set();
 const pump=()=>{
  while(mediaActive<3&&mediaQueue.length){
   let at=mediaQueue.findIndex(w=>w.podium);
   if(at<0){if(podiumActive)return;at=0;}
   mediaQueue.splice(at,1)[0].start();
  }
 };
 async function mediaRequest(work,signal,priority){
  signal?.throwIfAborted();const podium=priority==='podium';
  if(!podium&&streams.size){await Promise.allSettled([...streams]);signal?.throwIfAborted();}
  if(mediaActive>=3||!podium&&podiumActive)await new Promise((resolve,reject)=>{
   if(mediaQueue.length>=51){reject(unavailable());return;}
   const cancel=()=>{const at=mediaQueue.indexOf(waiter);if(at>=0)mediaQueue.splice(at,1);reject(signal.reason||new DOMException('Cancelled','AbortError'));};
   const waiter={podium,start:()=>{signal?.removeEventListener('abort',cancel);mediaActive++;if(podium)podiumActive++;resolve();}};
   mediaQueue.push(waiter);signal?.addEventListener('abort',cancel,{once:true});
  });else{mediaActive++;if(podium)podiumActive++;}
  try{signal?.throwIfAborted();return await work();}
  finally{mediaActive--;if(podium)podiumActive--;pump();}
 }
 async function request(path,{signal,media=false,priority}={}){
  signal?.throwIfAborted();
  const controller=new AbortController(),abort=()=>controller.abort(signal.reason);
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>controller.abort(),media?15000:10000);let streaming=false;
  try{
   const wait=()=>new Promise((resolve,reject)=>{
    const cancelled=()=>{clearTimeout(backoff);reject(controller.signal.reason||new DOMException('Cancelled','AbortError'));};
    const backoff=setTimeout(()=>{controller.signal.removeEventListener('abort',cancelled);resolve();},250);
    controller.signal.addEventListener('abort',cancelled,{once:true});if(controller.signal.aborted)cancelled();
   });
   let response;
   for(let attempt=0;attempt<2;attempt++){
    try{response=await fetch(path,{method:'GET',headers:{Authorization:'Bearer '+accessToken,...(media?{Accept:'image/webp, image/png'}:path.endsWith('/identities')?{Accept:'application/vnd.famo.identity-preview+json'}:{})},priority:priority==='podium'?'high':'auto',
     credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});}
    catch(error){if(attempt===0&&!controller.signal.aborted){await wait();continue;}throw error;}
    if(attempt===0&&[502,503,504].includes(response.status)){await response.body?.cancel();await wait();continue;}
    break;
   }
   if(response.redirected||!response.ok){await response.body?.cancel();throw Object.assign(Error('Identity unavailable.'),{status:response.status});}
   const type=response.headers.get('content-type')?.split(';')[0].trim();
   if(!media&&type==='application/x-ndjson'){
    const stream=readIdentityStream(response,{viewerId,signal:controller.signal});
    streams.add(stream.done);
    stream.done.finally(()=>{clearTimeout(timer);streams.delete(stream.done);}).catch(()=>{});
    const value=await stream.metadata;
    // Ownership moves to the bounded stream, not another account or a cache.
    // UI consumers still discard on account/token/tab changes and original expiry.
    streaming=true;signal?.removeEventListener('abort',abort);
    return value;
   }
   if(media?!['image/png','image/webp'].includes(type):type!=='application/json'){await response.body?.cancel();throw unavailable();}
   const bytes=await limitedBytes(response,media?65536:262144,controller.signal);
   signal?.throwIfAborted();controller.signal.throwIfAborted();
   if(media){
    const valid=type==='image/png'?bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):bytes.length>=12&&new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP';
    if(!valid)throw unavailable();return new Blob([bytes],{type});
   }
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }finally{if(!streaming)clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }
 // Share only a currently running protected read, within this exact token-bound source.
 // No Blob is cached after completion, and all owners must cancel before aborting it.
 const inFlight=new Map();
 async function protectedMedia(src,signal,priority){
  signal?.throwIfAborted();let job=inFlight.get(src);
  if(!job){
   const controller=new AbortController();job={controller,owners:0};
   inFlight.set(src,job);
   job.promise=mediaRequest(()=>request(page.origin+src,{signal:controller.signal,media:true,priority}),controller.signal,priority);
   const clear=()=>{if(inFlight.get(src)===job)inFlight.delete(src);};
   job.promise.then(clear,clear);
  }
  job.owners++;
  return new Promise((resolve,reject)=>{
   let finished=false;
   const finish=()=>{if(finished)return false;finished=true;signal?.removeEventListener('abort',cancel);job.owners--;return true;};
   const cancel=()=>{if(finish()){reject(signal.reason||new DOMException('Cancelled','AbortError'));if(job.owners===0){if(inFlight.get(src)===job)inFlight.delete(src);job.controller.abort();}}};
   signal?.addEventListener('abort',cancel,{once:true});
   job.promise.then(value=>{if(finish())resolve(value);},error=>{if(finish())reject(error);});
   if(signal?.aborted)cancel();
  });
 }
 return Object.freeze({viewerId,boardContext:true,
  read(ids,{signal,competitionId,mode}={}){
   if(!Array.isArray(ids)||ids.length>51||ids.some(id=>!uuid.test(id))||!uuid.test(competitionId||'')||!['sender','receiver'].includes(mode))
    throw Error('Invalid identity context.');
   // IDs are only response validation input; the server derives targets from the board.
   return request(base.href+'/competitions/'+competitionId+'/leaderboards/'+mode+'/identities',{signal});
  },
  getAvatar(src,{signal,priority}={}){
   if(typeof src!=='string'||!avatarPath.test(src))throw Error('Invalid protected avatar.');
   return protectedMedia(src,signal,priority);
  },
 });
}
