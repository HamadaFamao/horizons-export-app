import {broadcastRequest} from './core.mjs';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const response=(body,status=200,timings={})=>new Response(JSON.stringify(body),{status,headers:{...headers,'Server-Timing':Object.entries(timings).filter(([key])=>['database','worker','livekit'].includes(key)).map(([key,ms])=>`${key};dur=${Math.round(ms)}`).join(', ')}});
export function broadcastHandler(getRuntime){return async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});if(req.method!=='POST')return response({error:'broadcast_invalid'},405);
 try{
  const jwt=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return response({error:'broadcast_auth_required'},401);
  const deps=getRuntime();
  const actor=typeof deps.authenticate==='function'
   ? await deps.authenticate(jwt)
   : await (async()=>{const {data,error}=await deps.admin.auth.getUser(jwt);return !error&&data?.user&&data.user.is_anonymous!==true?data.user.id:null;})();
  if(!actor)return response({error:'broadcast_auth_required'},401);
  const raw=await req.text();if(raw.length>4096)return response({error:'broadcast_invalid'},400);
  const result=await broadcastRequest({...deps,actor,body:JSON.parse(raw),waitUntil:typeof EdgeRuntime!=='undefined'&&typeof EdgeRuntime.waitUntil==='function'?p=>EdgeRuntime.waitUntil(p):null});
  return response({...result,...(result.token?{url:deps.url}:{})},200,deps.timings);
 }catch(error){const message=error instanceof Error?error.message:'';const safe=/^(broadcast_(beta_unavailable|preview_unavailable|viewer_required|context_conflict|context_changed|switch_pending|switch_conflict|pk_guests_unavailable|pk_active|auth_required|rate_limit|invalid|unavailable|disabled|creator_required|host_required|guest_unavailable|join_required|chat_muted|host_disconnected|invitation_changed|invitation_batch_limit|full|ended|not_started|changed|media_unavailable)|profile_quality_required)$/.test(message)?message:'broadcast_request_failed';return response({error:safe},safe==='broadcast_media_unavailable'?503:400);}
};}
