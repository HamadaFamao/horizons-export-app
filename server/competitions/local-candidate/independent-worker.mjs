import {randomUUID} from 'node:crypto';
import {SignJWT} from 'jose';
import {setTimeout as delay} from 'node:timers/promises';
import {machineOrigin,machinePath,machineIssuer,digest} from './machine-gateway.mjs';
// Private signing key stays in the independent worker; no Supabase user session is accepted.
export function createLocalMachineClient({origin,machineId,keyId,privateKey}){
 machineOrigin(origin);
 const proof=async(delegationId)=>{
  const body=JSON.stringify({delegation_id:delegationId}),now=Math.floor(Date.now()/1000);
  const token=await new SignJWT({htm:'POST',htu:origin+machinePath,body_sha256:digest(body)})
   .setProtectedHeader({alg:'ES256',typ:'JWT',kid:keyId}).setIssuer(machineIssuer).setAudience(origin)
   .setSubject(machineId).setJti(randomUUID()).setIssuedAt(now).setExpirationTime(now+30).sign(privateKey);
  return {body,token,expiresAt:(now+30)*1000};
 };
 const send=async request=>{
  const r=await fetch(origin+machinePath,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+request.token,'Content-Type':'application/json'},body:request.body,signal:AbortSignal.timeout(15000)});
  return {status:r.status,data:await r.json()};
 };
 return Object.freeze({proof,send,step:async id=>send(await proof(id))});
}
export function startIndependentLocalWorker({client,delegationId,intervalMs=1000,onEvent=()=>{}}){
 if(!Number.isSafeInteger(intervalMs)||intervalMs<100||intervalMs>60000||typeof onEvent!=='function')throw Error('machine_worker_config_invalid');
 const abort=new AbortController(),state={running:true,phase:'running',ticks:0,retries:0,lastOperation:null};let request,consecutiveFailures=0;
 const finished=(async()=>{try{
  while(!abort.signal.aborted){
   let wait=intervalMs;
   try{
    if(!request||Date.now()>=request.expiresAt)request=await client.proof(delegationId);
    const r=await client.send(request);
    if([401,403].includes(r.status)&&Date.now()>=request.expiresAt){request=null;throw Error('expired_proof_retry');}
    if([401,403,409].includes(r.status)){state.phase='authorization_required';break;}
    if(r.status!==200)throw Error('transient_transport');
    request=null;consecutiveFailures=0;wait=Math.min(30000,Math.max(intervalMs,Date.parse(r.data.next_at)-Date.now()||intervalMs));state.ticks++;state.lastOperation=r.data.operation??null;state.phase='running';
    if(['blocked','complete'].includes(r.data.state)){state.phase=r.data.state;break;}
   }catch{state.retries++;consecutiveFailures++;state.phase='recovering';wait=Math.min(30000,intervalMs*2**Math.min(consecutiveFailures,8));}
   try{onEvent({...state});}catch{}
   await delay(wait,undefined,{signal:abort.signal}).catch(e=>{if(e.name!=='AbortError')throw e;});
  }
 }finally{state.running=false;try{onEvent({...state});}catch{}}})();
 return Object.freeze({status:()=>({...state}),finished,stop:async()=>{abort.abort();await finished;}});
}
