import {unavailableCompetitionAdapter} from './adapter';
import {readCompetitorIdentities} from './identities';
export function createPublicCompetitionRPC({accessToken=null,userId=null,onDenied=()=>{},identitySource=null,url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY}={}){
 const target=new URL(url),local=import.meta.env.DEV&&target.hostname==='127.0.0.1'&&target.protocol==='http:';
 if(!local&&(target.origin!=='https://wymywyrdahtahkfxxkkt.supabase.co'||target.pathname!=='/'))throw Error('Competition service configuration unavailable.');
 async function request(op,input={},signal){
  const r=await fetch(target.origin+'/rest/v1/rpc/competition_public_read',{method:'POST',headers:{apikey:key,...(accessToken?{Authorization:'Bearer '+accessToken}:{}),'Content-Type':'application/json'},body:JSON.stringify({p_op:op,p_input:input}),cache:'no-store',credentials:'omit',signal});
  const value=await r.json();
  if(!r.ok){const status=value.code==='28000'?401:value.code==='42501'?403:r.status;if([401,403].includes(status))onDenied(status);throw Object.assign(Error('Competition read unavailable.'),{status});}
  if((value.user_id||null)!==userId){onDenied(401);throw Error('Competition session identity changed.');}
  return value;
 }
 const source=accessToken&&userId&&identitySource?.viewerId===userId?identitySource:null;
 return Object.freeze({...unavailableCompetitionAdapter,kind:'published-rpc',signedOut:!accessToken,liveIdentities:Boolean(source),
 listCompetitions:({signal}={})=>request('list',{},signal),
 getCompetition:(id,{signal}={})=>request('detail',{competitionId:id},signal),
 getLeaderboard:async(id,mode,{signal}={})=>readCompetitorIdentities(
  await request('leaderboard',{competitionId:id,mode},signal),
  {source,viewerId:userId,signal,onDenied,competitionId:id,mode}),
 getCompetitorAvatar:source?.getAvatar?async(src,options)=>{
  try{return await source.getAvatar(src,options);}catch(e){if([401,403].includes(e.status))onDenied(e.status);throw e;}
 }:null,
 });
}
