import {WebhookReceiver} from 'npm:livekit-server-sdk@2.19.0';
import {runtime} from '../famo-live/runtime.ts';
import {broadcastId,reconcileBroadcast,broadcastSweep,drainBroadcastJobs} from '../famo-live/core.mjs';
const headers={'Content-Type':'application/json','Cache-Control':'no-store'};
async function matches(a:string,b:string){const hash=async(s:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));const [x,y]=await Promise.all([hash(a),hash(b)]);let diff=0;for(let n=0;n<x.length;n++)diff|=x[n]^y[n];return diff===0;}
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response(null,{status:405,headers});
 const requestId=crypto.randomUUID();let stage='runtime';
 const failure=(error:unknown)=>{const code=(error as {code?:unknown})?.code;console.error(JSON.stringify({event:'broadcast_event_failure',requestId,stage,code:typeof code==='string'&&/^[A-Z0-9_]{1,32}$/.test(code)?code:'unclassified'}));};
 try{
  const deps=runtime(),worker=req.headers.get('x-broadcast-worker'),expected=Deno.env.get('LIVE_BROADCAST_WORKER_SECRET');
  const workerCall=deps.worker;
  deps.worker=async(action,body={})=>{stage='rpc.'+action;try{return await workerCall(action,body);}catch(error){failure(error);throw error;}};
  stage='worker.authentication';
  if(worker){if(!expected||!await matches(worker,expected))return new Response(null,{status:401,headers});
   const result=await broadcastSweep(deps);console.log(JSON.stringify({event:'broadcast_sweep',requestId,...result}));return new Response(JSON.stringify(result),{headers});}
  const raw=await req.text();if(raw.length>65536)return new Response(null,{status:413,headers});
  stage='webhook.authentication';
  const event=await new WebhookReceiver(deps.key!,deps.secret!).receive(raw,req.headers.get('Authorization')||'');
  await deps.worker('webhook');const id=broadcastId(event.room?.name);
  if(id)await reconcileBroadcast({...deps,id,force:true});await drainBroadcastJobs(deps);
  return new Response('{}',{headers});
 }catch(error){failure(error);return new Response(JSON.stringify({error:'broadcast_event_failed',requestId}),{status:503,headers});}
});
