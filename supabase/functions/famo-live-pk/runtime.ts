import {runtime as broadcastRuntime} from '../famo-live/runtime.ts';
import {AccessToken} from 'npm:livekit-server-sdk@2.19.0';
import {pkMedia,providerGrant} from './media.mjs';
import {rpcDiagnostic,rpcErrorDiagnostic} from './diagnostics.mjs';
import {publicPkError,rpcFailureClass} from './errors.mjs';
import {teamCommand} from './team.mjs';
import {teamArenaCommand} from './arena.mjs';
import {teamMediaPreparationCommand} from './preparation.mjs';
import {teamMedia,teamProviderGrant} from './team-media.mjs';
import {prepareTeamCandidate} from './team-preflight.mjs';
import {readyWake,mediaWake} from './start-wake.mjs';

export function runtime(){
 const base=broadcastRuntime(),supabase=Deno.env.get('SUPABASE_URL')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const requestId=crypto.randomUUID();
 const event=(data:Record<string,unknown>)=>console.log(JSON.stringify({requestId,...data}));
 // Never emit response bodies, JWTs, credentials or chat/media content.
 async function json(endpoint:string,body:unknown,authorization:string,kind:string,missing=false,diagnostic:Record<string,unknown>={}){
  const operationId=crypto.randomUUID();
  const start=performance.now();let status:number|null=null,contentType='';
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+authorization,'Content-Type':'application/json',...(kind==='famo_rpc'?{apikey:service}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
   status=response.status;contentType=(response.headers.get('content-type')||'').split(';')[0].slice(0,80);
   const text=await response.text();let data;
   try{data=JSON.parse(text);}catch{throw Object.assign(Error('pk_service_unverified'),{classification:kind+'_non_json',status});}
   if(!response.ok){
    if(missing&&data?.code==='not_found')return null;
    const safe=publicPkError(data?.message);
    throw Object.assign(Error(safe),{classification:rpcFailureClass(kind,status,data,safe),status,...rpcErrorDiagnostic(data)});
   }
   return data;
  }catch(error){
   const e=error as Error&{classification?:string;status?:number;postgresCode?:string;errorClass?:string};
   event({event:'live_pk_operation_failed',service:kind,operation:endpoint.split('/').at(-1),...diagnostic,operationId,status,contentType,postgresCode:e.postgresCode||null,errorClass:e.errorClass||null,classification:e.classification||kind+'_transport_failure',attempt:1,elapsedMs:Math.round(performance.now()-start),at:Date.now()});
   if(!e.classification)throw Object.assign(Error('pk_service_unverified'),{classification:kind+'_transport_failure',status});throw e;
  }
 }
 const rpc=(fn:string,args:unknown,context:Record<string,unknown>={})=>json(supabase+'/rest/v1/rpc/'+fn,args,service,'famo_rpc',false,rpcDiagnostic(fn,args,context));
 const db=(actor:string|null,action:string,body:unknown,context:Record<string,unknown>={})=>rpc('live_pk_media_gateway',{p_actor:actor,p_action:action,p_body:body},context);
 const provider=async(method:string,body:Record<string,unknown>,missing=false)=>{
  const token=new AccessToken(base.key,base.secret,{ttl:30});
  token.addGrant(providerGrant(method,body));
  return json(base.url.replace('wss:','https:').replace(/\/$/,'')+'/twirp/livekit.RoomService/'+method,body,await token.toJwt(),'livekit_provider',missing);
 };
 const sign=async({identity,room}:{identity:string;room:string})=>{
  const token=new AccessToken(base.key,base.secret,{identity,ttl:30});token.addGrant({roomJoin:true,room,canSubscribe:true,canPublish:false,canPublishData:false,canUpdateOwnMetadata:false,hidden:true});return token.toJwt();
 };
 const authenticate=async(jwt:string)=>{const {data,error}=await base.admin.auth.getUser(jwt);return !error&&data.user&&!data.user.is_anonymous?data.user.id:null;};
 const workerAuthorized=async(value:string)=>{
  const expected=Deno.env.get('LIVE_BROADCAST_WORKER_SECRET');if(!expected||!value)return false;
  const hash=async(v:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));const [a,b]=await Promise.all([hash(value),hash(expected)]);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
 };
 const command=(actor:string,action:string,body:unknown)=>action==='poll'?rpc('live_pk_poll',{p_actor:actor,p_body:body}):rpc('live_pk_gateway',{p_actor:actor,p_action:action,p_body:body});
 const teamEnabled=()=>Deno.env.get('TEAM_PK_RUNTIME')==='enabled';
 const observed=teamCommand({command,participant:(room:string,identity:string)=>provider('GetParticipant',{room,identity},true),event});
 const prepared=teamMediaPreparationCommand({command:teamArenaCommand({command:observed,enabled:()=>teamEnabled()||Deno.env.get('TEAM_PK_ARENA_PREPARATION')==='qa-presentation'}),db:(actor:string,action:string,body:unknown)=>rpc('live_pk_media_preparation',{p_actor:actor,p_action:action,p_body:body}),participant:(room:string,identity:string)=>provider('GetParticipant',{room,identity},true),enabled:()=>teamEnabled()||Deno.env.get('TEAM_PK_MEDIA_PREPARATION')==='qa-preparation'&&Deno.env.get('TEAM_PK_ARENA_PREPARATION')==='qa-presentation'});
 const teamProvider=async(method:string,body:Record<string,unknown>,missing=false)=>{
  const credential=new AccessToken(base.key,base.secret,{ttl:30});credential.addGrant(teamProviderGrant(method,body));
  return json(base.url.replace('wss:','https:').replace(/\/$/,'')+'/twirp/livekit.RoomService/'+method,body,await credential.toJwt(),'livekit_provider',missing);
 };
 const team=teamMedia({db:(actor:string|null,action:string,body:unknown)=>rpc('live_pk_team_media_gateway',{p_actor:actor,p_action:action,p_body:body}),provider:teamProvider,sign,url:base.url,event,
  prepare:async(item:{actorId:string;broadcastId:string;pkId:string})=>{
   return prepareTeamCandidate({observe:observed,observeWithEvidence:observed.withEvidence,prepare:prepared},item);
  }});
 const single=pkMedia({db,provider,sign,url:base.url,event});
 const readyCommand=readyWake({command:prepared,wake:(pkId:string)=>teamEnabled()?team.sweep(pkId):Promise.resolve(),waitUntil:(task:Promise<unknown>)=>EdgeRuntime.waitUntil(task),event});
 const teamRequest=mediaWake({request:team.request,wake:(pkId:string)=>team.sweep(pkId),waitUntil:(task:Promise<unknown>)=>EdgeRuntime.waitUntil(task),event});
 return {event,authenticate,workerAuthorized,command:readyCommand,media:{
  request:(actor:string,action:string,body:unknown)=>action==='lobby_media_view'?rpc('live_pk_lobby_view',{p_actor:actor,p_body:body}):action.startsWith('team_media_')?(teamEnabled()?teamRequest(actor,action,body):Promise.reject(Error('pk_media_pending'))):single.request(actor,action,body),
  sweep:async()=>{
   const results=await Promise.allSettled([single.sweep(),teamEnabled()?team.sweep():Promise.resolve({team:[]})]);
   return {single:results[0].status==='fulfilled'?results[0].value:{error:'pk_worker_unavailable'},
    ...(results[1].status==='fulfilled'?results[1].value:{teamError:'pk_worker_unavailable'})};
  }
 }};
}


