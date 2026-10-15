// Fixed Data API endpoint. Worker JWTs come from native Auth, never a signing key.
import assert from 'node:assert/strict';
import {isPublicAPIKey} from '../hosted-candidate/project.mjs';
import {nativeMediaClaims,mediaIssuer} from '../hosted-candidate/native-media-credential.mjs';
const endpoint=mediaIssuer.replace('/auth/v1','/rest/v1');
const unavailable=()=>Object.assign(Error('identity_service_unavailable'),{status:503});
async function boundedJSON(response){
 const reader=response.body?.getReader();if(!reader)throw unavailable();
 let size=0;const chunks=[];
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144)throw unavailable();chunks.push(Buffer.from(value));}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }catch{await reader.cancel().catch(()=>{});throw unavailable();}
}
export function createIdentityREST({workerId,getToken,publishableKey},fetcher=fetch){
 assert.equal(typeof getToken,'function');assert.ok(isPublicAPIKey(publishableKey));
 return async(operation,body)=>{
  if(!['request','cleanup'].includes(operation))throw unavailable();
  const serialized=JSON.stringify(body);if(!serialized||Buffer.byteLength(serialized)>16384)throw unavailable();
  let response;
  try{
   const token=await getToken();nativeMediaClaims(token,workerId);
   const headers={apikey:publishableKey,Authorization:'Bearer '+token};
   // No queue data requested. Fail closed if managed configuration ever exposes net.
   const probe=await fetcher(endpoint+'/http_request_queue?select=id&limit=0',{
    method:'GET',headers:{...headers,'Accept-Profile':'net'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
   const result=await boundedJSON(probe);
   if(probe.status!==406||probe.redirected||result.code!=='PGRST106')throw unavailable();
   response=await fetcher(endpoint+'/rpc/'+operation,{
    method:'POST',headers:{...headers,'Content-Type':'application/json','Accept-Profile':'famo_identity_api','Content-Profile':'famo_identity_api'},
    body:serialized,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  }catch{throw unavailable();}
  const result=await boundedJSON(response);
  if(response.redirected)throw unavailable();
  if(!response.ok){
   if(response.status===409&&result?.code==='PT409')throw Object.assign(Error('identity_conflict_reload'),{code:'40001'});
   if(['28000','42501','22023','P0002','23505','40001'].includes(result?.code))throw Object.assign(Error('identity_request_denied'),{code:result.code});
   throw unavailable();
  }
  return result;
 };
}
const reads=new Set(['identities','avatar_object','owner_avatar_object','visibility','avatar']);
export function createRESTMemberCaller({rpc,verify,seriesId}){
 assert.equal(typeof rpc,'function');assert.equal(typeof verify,'function');assert.match(seriesId,/^[0-9a-f-]{36}$/i);
 return async(authorization,op,input={},options={})=>{
  const principal=await verify(authorization);
  const args={p_actor:principal.userId,p_session:principal.sessionId,p_exp:new Date(principal.expiresAt*1000).toISOString(),p_series:seriesId,p_op:op,p_input:input};
  // Independent read-only checks join before the next stage or disclosure.
  // Every provider and database check is retained; no cached authorization.
  if(reads.has(op)){
   const stage=async()=>{
    const results=await Promise.allSettled([verify(authorization),rpc('request',args)]);
    for(const r of results)if(r.status==='rejected')throw r.reason;
    assert.deepEqual(results[0].value,principal);
    return results[1].value;
   };
   const first=await stage();
   // Optional preparation sees only an already authorized read. Its result is
   // never disclosed until the second, unchanged fence succeeds.
   if(op==='identities')options.onAuthorizedRead?.(first);
   return stage();
  }
  // Mutation pre-commit checks remain sequential.
  assert.deepEqual(await verify(authorization),principal);
  const value=await rpc('request',args);
  return value;
 };
}
export function createRESTCleanup({rpc,store}){
 assert.equal(typeof rpc,'function');assert.equal(typeof store?.remove,'function');
 return async({signal}={})=>{
  if(signal?.aborted)return {claimed:0,removed:0,failed:0};
  const rows=await rpc('cleanup',{p_op:'claim',p_asset:null});let removed=0,failed=0;
  for(const row of rows){if(signal?.aborted)break;try{await store.remove(row.object_key);await rpc('cleanup',{p_op:'ack',p_asset:row.asset_id});removed++;}catch{failed++;}}
  return {claimed:rows.length,removed,failed};
 };
}

// A single protected image read has one verified principal and two fresh fences:
// before Storage and after normalization. No result/authorization cache and no
// bytes leave the server until both provider and database checks have passed.
export function createRESTMediaReader({rpc,verify,seriesId}){
 assert.equal(typeof rpc,'function');assert.equal(typeof verify,'function');assert.match(seriesId,/^[0-9a-f-]{36}$/i);
 return async(authorization,op,input,read)=>{
  assert.ok(['avatar_object','owner_avatar_object'].includes(op));assert.equal(typeof read,'function');
  const principal=await verify(authorization);
  const args={p_actor:principal.userId,p_session:principal.sessionId,p_exp:new Date(principal.expiresAt*1000).toISOString(),p_series:seriesId,p_op:op,p_input:input};
  const fence=async()=>{
   const checks=await Promise.allSettled([verify(authorization),rpc('request',args)]);
   for(const check of checks)if(check.status==='rejected')throw check.reason;
   assert.deepEqual(checks[0].value,principal);
   return checks[1].value;
  };
  const missing=()=>Object.assign(Error('identity_unavailable'),{status:404});
  const before=await fence();if(!before)throw missing();
  const value=await read(before);
  const after=await fence();
  if(!after||['kind','asset_id','reference','object_key','sha256'].some(key=>after[key]!==before[key]))throw missing();
  return value;
 };
}
