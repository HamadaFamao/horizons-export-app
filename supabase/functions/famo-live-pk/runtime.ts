import {runtime as broadcastRuntime} from '../famo-live/runtime.ts';
import {AccessToken} from 'npm:livekit-server-sdk@2.19.0';
import {pkMedia,providerGrant} from './media.mjs';
import {rpcDiagnostic,rpcErrorDiagnostic} from './diagnostics.mjs';
import {teamCommand} from './team.mjs';
import {teamArenaCommand} from './arena.mjs';
import {teamMediaPreparationCommand} from './preparation.mjs';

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
    const safe=typeof data?.message==='string'&&/^pk_[a-z_]{1,60}$/.test(data.message)?data.message:'pk_service_unverified';
    throw Object.assign(Error(safe),{classification:safe==='pk_unavailable'?'authorization_invalid':status>=500?kind+'_gateway_failure':kind+'_rejected',status,...rpcErrorDiagnostic(data)});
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
 const command=(actor:string,action:string,body:unknown)=>rpc('live_pk_gateway',{p_actor:actor,p_action:action,p_body:body});
 return {event,authenticate,workerAuthorized,command:teamMediaPreparationCommand({command:teamArenaCommand({command:teamCommand({command,participant:(room:string,identity:string)=>provider('GetParticipant',{room,identity},true)}),enabled:()=>Deno.env.get('TEAM_PK_ARENA_PREPARATION')==='qa-presentation'}),db:(actor:string,action:string,body:unknown)=>rpc('live_pk_media_preparation',{p_actor:actor,p_action:action,p_body:body}),participant:(room:string,identity:string)=>provider('GetParticipant',{room,identity},true),enabled:()=>Deno.env.get('TEAM_PK_MEDIA_PREPARATION')==='qa-preparation'&&Deno.env.get('TEAM_PK_ARENA_PREPARATION')==='qa-presentation'}),media:pkMedia({db,provider,sign,url:base.url,event})};
}
