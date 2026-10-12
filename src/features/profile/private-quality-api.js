// Explicit local adapter. Never selected by the Production composition.
export function createLocalQualityAPI({endpoint,token,userId,onDenied=()=>{}}){
 const url=new URL(endpoint,location.origin);
 if(!import.meta.env.DEV||location.hostname!=='127.0.0.1'||url.origin!==location.origin||url.pathname!=='/__competition_local/api')throw Error('Local Quality endpoint required');
 async function request(path,{method='GET',body,key,revision,signal,binary=false}={}){
  const r=await fetch(url.href+path,{method,body,signal,credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+token,
   ...(body?{'Content-Type':body instanceof Blob?body.type:'application/json'}:{}),
   ...(key?{'Idempotency-Key':key,'If-Match':'"'+(revision||'none')+'"'}:{})}});
  if(!r.ok){if([401,403].includes(r.status))onDenied();throw Object.assign(Error('quality_request_failed'),{status:r.status});}
  if(binary){
   if(r.headers.get('content-type')!=='image/png')throw Error('Invalid image');
   const bytes=new Uint8Array(await r.arrayBuffer());
   if(bytes.length>65536||bytes.length<8||[137,80,78,71,13,10,26,10].some((b,i)=>bytes[i]!==b))throw Error('Invalid image');
   return new Blob([bytes],{type:'image/png'});
  }
  const value=await r.json();if(value.viewer_id!==userId)throw Error('Wrong image owner');return value;
 }
 return Object.freeze({
  readStatus:({signal}={})=>request('/identity/profile',{signal}),
  saveName:(name,{signal}={})=>request('/identity/profile',{method:'POST',body:JSON.stringify({name}),signal}),
  mutate:(cmd,{signal}={})=>request('/identity/avatar',{method:cmd.kind==='upload'?'POST':'DELETE',body:cmd.kind==='upload'?cmd.file:undefined,key:cmd.key,revision:cmd.revision,signal}),
  image:(asset,{signal}={})=>request('/identity/avatar/image/'+encodeURIComponent(asset)+'.png',{binary:true,signal}),
 });
}
