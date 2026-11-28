import {unavailableCompetitionAdapter} from './adapter';
import {progressiveLeaderboard} from './progressive-leaderboard';
export function createPublicCompetitionRPC({accessToken=null,userId=null,onDenied=()=>{},onIdentityDenied=null,identitySource=null,url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY}={}){
 const target=new URL(url),local=import.meta.env.DEV&&target.hostname==='127.0.0.1'&&target.protocol==='http:';
 if(!local&&(target.origin!=='https://wymywyrdahtahkfxxkkt.supabase.co'||target.pathname!=='/'))throw Error('Competition service configuration unavailable.');
 async function request(op,input={},signal){
  const controller=new AbortController(),cancel=()=>controller.abort(signal.reason);
  signal?.throwIfAborted();signal?.addEventListener('abort',cancel,{once:true});
  const deadline=setTimeout(()=>controller.abort(),15000);
  const backoff=()=>new Promise((resolve,reject)=>{
   const abort=()=>{clearTimeout(timer);reject(controller.signal.reason||new DOMException('Cancelled','AbortError'));};
   const timer=setTimeout(()=>{controller.signal.removeEventListener('abort',abort);resolve();},250);
   controller.signal.addEventListener('abort',abort,{once:true});if(controller.signal.aborted)abort();
  });
  try{
   for(let attempt=0;attempt<2;attempt++){
    let r,value={};
    try{
     r=await fetch(target.origin+'/rest/v1/rpc/competition_public_read',{method:'POST',headers:{apikey:key,...(accessToken?{Authorization:'Bearer '+accessToken}:{}),'Content-Type':'application/json'},body:JSON.stringify({p_op:op,p_input:input}),cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
     try{value=await r.json();}catch{value={};if(r.ok)throw Object.assign(Error('Competition read unavailable.'),{status:503});}
    }catch(error){
     if(attempt===0&&!controller.signal.aborted&&(error instanceof TypeError||[502,503,504].includes(error?.status))){await backoff();continue;}
     throw error;
    }
    const status=value?.code==='28000'?401:value?.code==='42501'?403:r.status;
    if([401,403].includes(status)){onDenied(status);throw Object.assign(Error('Competition read unavailable.'),{status});}
    if(!r.ok){
     const transientPg=['57014','55P03','40001','40P01','53300','PT409'].includes(value?.code);
     if(attempt===0&&([409,429,502,503,504].includes(status)||(status===500&&transientPg))){await backoff();continue;}
     throw Object.assign(Error('Competition read unavailable.'),{status});
    }
    if((value.user_id||null)!==userId){onDenied(401);throw Error('Competition session identity changed.');}
    return value;
   }
  }catch(error){
   if(signal?.aborted)throw new DOMException('Competition read cancelled.','AbortError');
   if(controller.signal.aborted)throw Object.assign(Error('Competition read timed out.'),{status:503});
   throw error;
  }finally{clearTimeout(deadline);signal?.removeEventListener('abort',cancel);}
 }

 const source=accessToken&&userId&&identitySource?.viewerId===userId?identitySource:null;
 const denyIdentity=onIdentityDenied||onDenied;
 const readBoard=(id,mode,signal)=>request('leaderboard',{competitionId:id,mode},signal);
 return Object.freeze({...unavailableCompetitionAdapter,kind:'published-rpc',signedOut:!accessToken,liveIdentities:Boolean(source),
 listCompetitions:({signal}={})=>request('list',{},signal),
 getCompetition:(id,{signal}={})=>request('detail',{competitionId:id},signal),
 getHallOfFame:({signal}={})=>request('hall_of_fame',{},signal),
 getLeaderboardScores:(id,mode,{signal}={})=>readBoard(id,mode,signal),
 getLeaderboard:(id,mode,{signal,onProgress}={})=>(mode==='room'||mode==='broadcaster'||mode==='creator')?readBoard(id,mode,signal):progressiveLeaderboard({readBoard:readSignal=>readBoard(id,mode,readSignal),source,viewerId:userId,signal,onDenied:denyIdentity,competitionId:id,mode,onProgress}),
 getCompetitorAvatar:source?.getAvatar?async(src,options)=>{
  try{return await source.getAvatar(src,options);}catch(e){if([401,403].includes(e.status))denyIdentity(e.status);throw e;}
 }:null,
 });
}
