import {createClient} from 'npm:@supabase/supabase-js@2.30.0';
import {AccessToken} from 'npm:livekit-server-sdk@2.19.0';
import {collaborationRequest} from './core.mjs';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return response({error:'collaboration_invalid_action'},405);
 try{
  const bearer=req.headers.get('Authorization')||'';
  if(!bearer.startsWith('Bearer '))return response({error:'collaboration_auth_required'},401);
  const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await admin.auth.getUser(bearer.slice(7));
  if(error||!data.user)return response({error:'collaboration_auth_required'},401);
  const raw=await req.text();if(raw.length>4096)return response({error:'collaboration_invalid_action'},400);
  const body=JSON.parse(raw);
  const key=Deno.env.get('LIVEKIT_API_KEY'),secret=Deno.env.get('LIVEKIT_API_SECRET');
  const url=Deno.env.get('LIVEKIT_URL')||'wss://famoapp-5d96xq43.livekit.cloud';
  const live=async(method:string,body:Record<string,unknown>,missingOK=false)=>{
   if(!key||!secret||!/^wss:\/\/[^/]+\.livekit\.cloud\/?$/.test(url))throw Error('collaboration_media_unavailable');
   const access=new AccessToken(key,secret,{ttl:60});access.addGrant({roomAdmin:true,room:body.room as string,roomCreate:true,roomList:true});
   const r=await fetch(`${url.replace('wss:','https:').replace(/\/$/,'')}/twirp/livekit.RoomService/${method}`,{method:'POST',headers:{Authorization:`Bearer ${await access.toJwt()}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
   const result=await r.json();if(!r.ok){if(missingOK&&result.code==='not_found')return null;console.error('collaboration_media_failure',method,r.status,result.code,result.msg);throw Error('collaboration_media_unavailable');}return result;
  };
  const result=await collaborationRequest({actor:data.user.id,body,live,db:async(actor,action,body)=>{
   const {data,error}=await admin.rpc('creator_collaboration_gateway',{p_actor:actor,p_action:action,p_body:body});
   if(error)throw Error(error.message);return data;
  },sign:async({room,identity,name,sources})=>{
   if(!key||!secret)throw Error('collaboration_media_unavailable');
   const token=new AccessToken(key,secret,{identity,name,ttl:120});
   token.addGrant({room,roomJoin:true,canPublish:true,canSubscribe:true,canPublishData:false,canPublishSources:sources,canUpdateOwnMetadata:false});
   return token.toJwt();
  }});
  return response({...result,...(result.token?{url}:{})});
 }catch(error){
  const message=error instanceof Error?error.message:'';
  const known=/^(collaboration_(auth_required|rate_limit|invalid_action|unavailable|creator_required|already_active|not_started|host_required|ended|target_invalid|invitation_expired|invitation_answered|invitation_required|full|host_must_end|not_ended|changed|media_unavailable)|profile_quality_required)$/;
  return response({error:known.test(message)?message:'collaboration_request_failed'},message==='collaboration_media_unavailable'?503:400);
 }
});
