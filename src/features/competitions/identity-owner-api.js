const uuid=/^[0-9a-f-]{36}$/i;
export function createIdentityOwnerAPI({accessToken,viewerId,origin=location.origin,onDenied=()=>{}}){
 const base=new URL('/api/competitions/identity',origin);
 if(!uuid.test(viewerId||'')||!accessToken||!(base.origin==='https://getfamo.com'||base.hostname==='127.0.0.1'&&base.protocol==='http:'))throw Error('Identity owner configuration unavailable');
 async function request(path,{signal,method='GET',body,key,revision,image=false}={}){
  const controller=new AbortController(),abort=()=>controller.abort();signal?.throwIfAborted();signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,20000);
  try{
   const r=await fetch(base.href+path,{method,body,signal:controller.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    headers:{Authorization:'Bearer '+accessToken,...(body?{'Content-Type':body instanceof Blob?body.type:'application/json'}:{}),...(key?{'Idempotency-Key':key,'If-Match':JSON.stringify(revision||'none')}:{})}});
   if(!r.ok){await r.body?.cancel();if([401,403].includes(r.status))onDenied();throw Object.assign(Error('identity_owner_unavailable'),{status:r.status});}
   const reader=r.body.getReader(),chunks=[];let length=0;
   for(;;){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>(image?65536:16384)){await reader.cancel();throw Error('Response too large');}chunks.push(part.value);}
   const bytes=new Uint8Array(length);let offset=0;for(const b of chunks){bytes.set(b,offset);offset+=b.length;}
   signal?.throwIfAborted();
   if(image){if(r.headers.get('content-type')!=='image/png'||length<8||[137,80,78,71,13,10,26,10].some((v,i)=>bytes[i]!==v))throw Error('Invalid image');return new Blob([bytes],{type:'image/png'});}
   const value=JSON.parse(new TextDecoder().decode(bytes));if(value.viewer_id!==viewerId)throw Error('Identity owner changed');return value;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }
 return Object.freeze({
  async read({signal}={}){
   const [privacy,avatar]=await Promise.all([request('/privacy',{signal}),request('/avatar',{signal})]);
   if(!uuid.test(privacy.session_id||'')||privacy.session_id!==avatar.session_id)throw Error('Verified session changed');
   return {session_id:privacy.session_id,settings:privacy.settings,avatar};
  },
  privacy:(settings,{signal}={})=>request('/privacy',{method:'POST',body:JSON.stringify(settings),signal}),
  mutate:(cmd,{signal}={})=>request('/avatar',{method:cmd.kind==='upload'?'POST':'DELETE',body:cmd.kind==='upload'?cmd.file:undefined,key:cmd.key,revision:cmd.revision,signal}),
  image:(asset,{signal}={})=>{if(!uuid.test(asset))throw Error('Invalid image');return request('/avatar/image/'+asset+'.png',{signal,image:true});},
 });
}
