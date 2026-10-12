import {createHash} from 'node:crypto';
export const PRIVATE_AVATAR_BUCKET='competition-private-avatars';
const keyPattern=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/i;
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
// Server-only, exact loopback service. No user-supplied URL/bucket/key or signed URL.
export function createPrivateObjectStore({url,token}){
 const endpoint=new URL(url);
 if(endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||endpoint.username||endpoint.password||endpoint.pathname!=='/'||endpoint.search||endpoint.hash)
  throw Error('identity_local_storage_required');
 const key=k=>{if(!keyPattern.test(k))throw Error('identity_object_key_invalid');return k;};
 async function request(path,options={}){
  return fetch(endpoint.origin+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers},signal:AbortSignal.timeout(15000),redirect:'error'});
 }
 async function read(k){
  const r=await request('/object/authenticated/'+PRIVATE_AVATAR_BUCKET+'/'+key(k));
  if(!r.ok)throw Object.assign(Error('identity_storage_unavailable'),{status:503});
  if(Number(r.headers.get('content-length'))>65536)throw Error('identity_storage_size');
  const chunks=[];let size=0;
  for await(const chunk of r.body){size+=chunk.length;if(size>65536)throw Error('identity_storage_size');chunks.push(chunk);}
  return Buffer.concat(chunks);
 }
 return Object.freeze({
  async put(k,png,digest){
   const r=await request('/object/'+PRIVATE_AVATAR_BUCKET+'/'+key(k),{method:'POST',headers:{'Content-Type':'image/png','x-upsert':'false','cache-control':'no-store'},body:png});
   // Retry after an unknown outcome may find exactly the same immutable object.
   if(!r.ok){const problem=await r.json().catch(()=>({}));if(![409,'409'].includes(problem.statusCode)&&r.status!==409)
    throw Object.assign(Error('identity_storage_unavailable'),{status:503});}
   const stored=await read(k);if(sha256(stored)!==digest)throw Error('identity_storage_digest_mismatch');
  },
  read,
  async remove(k){
   const r=await request('/object/'+PRIVATE_AVATAR_BUCKET,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[key(k)]})});
   if(!r.ok)throw Object.assign(Error('identity_storage_unavailable'),{status:503});
  },
 });
}
