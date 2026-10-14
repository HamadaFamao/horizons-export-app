// Server-only. The approved issuer supplies short-lived, bucket-scoped credentials.
// This module cannot mint tokens and never receives a project JWT signing secret.
import {PRIVATE_AVATAR_BUCKET,sha256} from '../local-candidate/private-object-store.mjs';
import {projectRef} from '../../competitions/hosted-candidate/admin-service.mjs';
import {nativeMediaClaims} from './native-media-credential.mjs';
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const objectKey=new RegExp('^'+uuid+'/'+uuid+'\\.png$','i'),issuer='https://'+projectRef+'.supabase.co/auth/v1';
const unavailable=()=>Object.assign(Error('identity_storage_unavailable'),{status:503});
function scopedToken(token){
 try{
  if(typeof token!=='string'||token.length>16000||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw unavailable();
  const [h,p]=token.split('.').slice(0,2).map(s=>JSON.parse(Buffer.from(s,'base64url'))),now=Math.floor(Date.now()/1000);
  if(!['HS256','ES256','RS256'].includes(h.alg)||h.jku||h.x5u||p.role!=='famo_media_worker'||p.iss!==issuer||p.session_id||
   !Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat>now||p.exp<=now+5||p.exp-p.iat>3600||p.exp<=p.iat)throw unavailable();
  return token; // Shape check only. Storage verifies the signature and enforces bucket RLS.
 }catch{throw unavailable();}
}
async function limited(response,max){
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max)){await response.body?.cancel();throw unavailable();}
 const reader=response.body?.getReader();if(!reader)throw unavailable();let size=0,complete=false;const parts=[];
 try{for(;;){const {value,done}=await reader.read();if(done){complete=true;break;}size+=value.length;if(size>max)throw unavailable();parts.push(value);}
  if(length!==null&&Number(length)!==size)throw unavailable();return Buffer.concat(parts,size);
 }finally{if(!complete)await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createHostedPrivateObjectStore({getToken,publishableKey,nativeWorkerId},fetcher=fetch){
 if(typeof getToken!=='function'||typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))throw Error('identity_storage_configuration_invalid');
 const key=value=>{if(typeof value!=='string'||!objectKey.test(value))throw Error('identity_object_key_invalid');return value;};
 async function request(path,options={}){
  const supplied=await getToken();
  const token=nativeWorkerId?(nativeMediaClaims(supplied,nativeWorkerId),supplied):scopedToken(supplied);
  try{return await fetcher('https://'+projectRef+'.supabase.co/storage/v1'+path,{...options,headers:{...options.headers,apikey:publishableKey,Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw unavailable();}
 }
 async function read(k){
  const r=await request('/object/authenticated/'+PRIVATE_AVATAR_BUCKET+'/'+key(k));
  if(!r.ok||r.redirected){await r.body?.cancel();throw unavailable();}
  const png=await limited(r,65536);if(png.length<8||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw unavailable();return png;
 }
 return Object.freeze({read,
  async put(k,png,digest){
   key(k);if(!Buffer.isBuffer(png)||png.length>65536||png.length<8||sha256(png)!==digest)throw Error('identity_storage_input_invalid');
   const r=await request('/object/'+PRIVATE_AVATAR_BUCKET+'/'+k,{method:'POST',headers:{'Content-Type':'image/png','x-upsert':'false','cache-control':'no-store'},body:png});
   // Storage may report duplicate as HTTP 400 with body statusCode 409.
   if(!r.ok){const bytes=await limited(r,8192);let error;try{error=JSON.parse(bytes);}catch{throw unavailable();}if(r.status!==409&&String(error.statusCode)!=='409')throw unavailable();}
   else await r.body?.cancel();
   if(sha256(await read(k))!==digest)throw unavailable();
  },
  async remove(k){
   const r=await request('/object/'+PRIVATE_AVATAR_BUCKET,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[key(k)]})});
   await r.body?.cancel();if(!r.ok||r.redirected)throw unavailable();
  },
 });
}
