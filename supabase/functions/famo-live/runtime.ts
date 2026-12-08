import {createClient} from 'npm:@supabase/supabase-js@2.30.0';
import {AccessToken} from 'npm:livekit-server-sdk@2.19.0';

let sharedAdmin: ReturnType<typeof createClient> | null = null;
const authCache = new Map<string, {userId: string; expiresAt: number}>();
const MAX_AUTH_CACHE_ENTRIES = 500;
const AUTH_CACHE_TTL_MS = 25_000;
const encoder = new TextEncoder();

function getSharedAdmin(supabaseUrl: string, serviceKey: string) {
 if (!sharedAdmin) {
  sharedAdmin = createClient(supabaseUrl, serviceKey, {auth: {persistSession: false, autoRefreshToken: false}});
 }
 return sharedAdmin;
}

async function jwtKey(jwt: string): Promise<string> {
 const digest = await crypto.subtle.digest('SHA-256', encoder.encode(jwt));
 return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function jwtExpMs(jwt: string): number {
 try {
  const parts = jwt.split('.');
  if (parts.length < 2) return 0;
  const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
  const payload = JSON.parse(atob(b64));
  return typeof payload?.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : 0;
 } catch {
  return 0;
 }
}

export function runtime(){
 const timings:Record<string,number>={};
 const measure=async<T>(stage:string,fn:()=>Promise<T>):Promise<T>=>{const start=performance.now();try{return await fn();}finally{timings[stage]=(timings[stage]||0)+performance.now()-start;}};
 const admin=getSharedAdmin(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
 const key=Deno.env.get('LIVEKIT_API_KEY'),secret=Deno.env.get('LIVEKIT_API_SECRET'),url=Deno.env.get('LIVEKIT_URL')||'wss://famoapp-5d96xq43.livekit.cloud';
 if(!key||!secret||!/^wss:\/\/[^/]+\.livekit\.cloud\/?$/.test(url))throw Error('broadcast_media_unavailable');
 const authenticate=async(jwt:string):Promise<string|null>=>{
  if(!jwt)return null;
  const cacheKey=await jwtKey(jwt);
  const now=Date.now();
  const cached=authCache.get(cacheKey);
  if(cached&&cached.expiresAt>now)return cached.userId;
  if(cached)authCache.delete(cacheKey);
  const {data,error}=await admin.auth.getUser(jwt);
  if(error||!data?.user||data.user.is_anonymous===true){
   authCache.delete(cacheKey);
   return null;
  }
  const expMs=jwtExpMs(jwt);
  const ttlUntil=Math.min(now+AUTH_CACHE_TTL_MS,expMs>0?expMs-5_000:now+AUTH_CACHE_TTL_MS);
  if(ttlUntil>now){
   if(authCache.size>=MAX_AUTH_CACHE_ENTRIES){
    const oldest=authCache.keys().next().value;
    if(oldest!==undefined)authCache.delete(oldest);
   }
   authCache.set(cacheKey,{userId:data.user.id,expiresAt:ttlUntil});
  }
  return data.user.id;
 };
 const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Object.assign(Error(error.message),{code:error.code});return data;};
 const worker=(action:string,body:Record<string,unknown>={})=>measure('worker',()=>rpc('broadcast_worker_gateway',{p_action:action,p_body:body}));
 const db=(actor:string,action:string,body:Record<string,unknown>)=>measure('database',()=>rpc('broadcast_gateway',{p_actor:actor,p_action:action,p_body:body}));
 const live=async(method:string,body:Record<string,unknown>,missingOK=false)=>measure('livekit',async()=>{
  const token=new AccessToken(key,secret,{ttl:60});token.addGrant({roomAdmin:true,room:body.room as string,roomCreate:true,roomList:true});
  const r=await fetch(url.replace('wss:','https:').replace(/\/$/,'')+'/twirp/livekit.RoomService/'+method,{method:'POST',headers:{Authorization:'Bearer '+await token.toJwt(),'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  const result=await r.json();if(!r.ok){if(missingOK&&result.code==='not_found')return null;throw Error('broadcast_media_unavailable');}return result;
 });
 const sign=async({identity,name,grant}:{identity:string;name:string;grant:Parameters<AccessToken['addGrant']>[0]})=>{const token=new AccessToken(key,secret,{identity,name,ttl:30});token.addGrant(grant);return token.toJwt();};
 return {admin,authenticate,key,secret,url,worker,db,live,sign,timings};
}
