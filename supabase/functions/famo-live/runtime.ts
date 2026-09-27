import {createClient} from 'npm:@supabase/supabase-js@2.30.0';
import {AccessToken} from 'npm:livekit-server-sdk@2.19.0';
export function runtime(){
 const timings:Record<string,number>={};
 const measure=async<T>(stage:string,fn:()=>Promise<T>):Promise<T>=>{const start=performance.now();try{return await fn();}finally{timings[stage]=(timings[stage]||0)+performance.now()-start;}};
 const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const key=Deno.env.get('LIVEKIT_API_KEY'),secret=Deno.env.get('LIVEKIT_API_SECRET'),url=Deno.env.get('LIVEKIT_URL')||'wss://famoapp-5d96xq43.livekit.cloud';
 if(!key||!secret||!/^wss:\/\/[^/]+\.livekit\.cloud\/?$/.test(url))throw Error('broadcast_media_unavailable');
 const rpc=async(name:string,args:Record<string,unknown>)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Object.assign(Error(error.message),{code:error.code});return data;};
 const worker=(action:string,body:Record<string,unknown>={})=>measure('worker',()=>rpc('broadcast_worker_gateway',{p_action:action,p_body:body}));
 const db=(actor:string,action:string,body:Record<string,unknown>)=>measure('database',()=>rpc('broadcast_gateway',{p_actor:actor,p_action:action,p_body:body}));
 const live=async(method:string,body:Record<string,unknown>,missingOK=false)=>measure('livekit',async()=>{
  const token=new AccessToken(key,secret,{ttl:60});token.addGrant({roomAdmin:true,room:body.room as string,roomCreate:true,roomList:true});
  const r=await fetch(url.replace('wss:','https:').replace(/\/$/,'')+'/twirp/livekit.RoomService/'+method,{method:'POST',headers:{Authorization:'Bearer '+await token.toJwt(),'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  const result=await r.json();if(!r.ok){if(missingOK&&result.code==='not_found')return null;throw Error('broadcast_media_unavailable');}return result;
 });
 const sign=async({identity,name,grant}:{identity:string;name:string;grant:Parameters<AccessToken['addGrant']>[0]})=>{const token=new AccessToken(key,secret,{identity,name,ttl:30});token.addGrant(grant);return token.toJwt();};
 return {admin,key,secret,url,worker,db,live,sign,timings};
}
