// Server-only native GoTrue credential: no signing key, service-role key or global Auth hook.
import {projectRef} from '../../competitions/hosted-candidate/admin-service.mjs';
export const mediaIssuer='https://'+projectRef+'.supabase.co/auth/v1';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable=()=>Object.assign(Error('identity_worker_credential_unavailable'),{status:503});
export function nativeMediaClaims(token,workerId){
 try{
  if(!uuid.test(workerId)||typeof token!=='string'||token.length>16000||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw unavailable();
  const [h,p]=token.split('.').slice(0,2).map(x=>JSON.parse(Buffer.from(x,'base64url'))),now=Math.floor(Date.now()/1000);
  if(!['HS256','ES256','RS256'].includes(h.alg)||h.jku||h.x5u||p.iss!==mediaIssuer||p.role!=='famo_media_worker'||p.sub!==workerId||!uuid.test(p.session_id)
   ||p.aud!=='authenticated'||p.is_anonymous!==false||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat>now+5||p.exp<=now+5||p.exp<=p.iat||p.exp-p.iat>3600)throw unavailable();
  return p; // Admission filter only. Storage verifies signature and current SQL authority.
 }catch{throw unavailable();}
}
export function createNativeMediaCredential({workerId,email,password,publishableKey},fetcher=fetch){
 if(!uuid.test(workerId)||typeof email!=='string'||!email.includes('@')||typeof password!=='string'||password.length<32||typeof publishableKey!=='string'||!/^sb_publishable_[\w-]+$/.test(publishableKey))throw Error('identity_worker_configuration_invalid');
 let cached=null,pending=null,started=false,closed=false,failed=false;
 async function exchange(){
  if(closed||failed)throw unavailable();
  const initial=!started;started=true;
  try{
   const r=await fetcher(mediaIssuer+'/token?grant_type='+(initial?'password':'refresh_token'),{
    method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify(initial?{email,password}:{refresh_token:cached?.refresh}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),
   });
   if(!r.ok||r.redirected){await r.body?.cancel();throw unavailable();}
   const reader=r.body?.getReader();if(!reader)throw unavailable();let size=0,complete=false;const parts=[];
   try{for(;;){const x=await reader.read();if(x.done){complete=true;break;}size+=x.value.length;if(size>65536)throw unavailable();parts.push(x.value);}}
   finally{if(!complete)await reader.cancel().catch(()=>{});reader.releaseLock();}
   const data=JSON.parse(Buffer.concat(parts,size)),claims=nativeMediaClaims(data.access_token,workerId);
   if(typeof data.refresh_token!=='string'||data.refresh_token.length<8||data.refresh_token.length>4096||data.user?.id!==workerId||data.user?.role!=='famo_media_worker'||closed)throw unavailable();
   if(!initial&&claims.session_id!==cached.sessionId)throw unavailable();
   cached={access:data.access_token,refresh:data.refresh_token,exp:claims.exp,sessionId:claims.session_id};return cached.access;
  }catch{failed=true;cached=null;throw unavailable();}
 }
 function getToken({refresh=false}={}){
  if(closed||failed)return Promise.reject(unavailable());
  if(pending)return pending;
  if(!refresh&&cached&&cached.exp>Math.floor(Date.now()/1000)+45)return Promise.resolve(cached.access);
  pending=exchange().finally(()=>{pending=null;});return pending;
 }
 return Object.freeze({getToken,close(){closed=true;cached=null;password='';}});
}
