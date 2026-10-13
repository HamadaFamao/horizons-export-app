import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createLocalSessionVerifier} from './session-bridge.mjs';
import {createLocalWorkerCommands} from './worker-commands.mjs';
// Opt-in background loop; authorizationProvider belongs to the host, never an HTTP client.
export async function startLocalCompetitionWorker({localOnly,pool,seriesId,issuer,jwks,authorizationProvider,
 intervalMs=1000,maxBackoffMs=30000,onEvent=()=>{}}={}){
 if(localOnly!=='synthetic'||typeof authorizationProvider!=='function'||typeof onEvent!=='function'||
 !Number.isSafeInteger(intervalMs)||intervalMs<100||intervalMs>60000||
 !Number.isSafeInteger(maxBackoffMs)||maxBackoffMs<intervalMs||maxBackoffMs>300000)
 throw Error('competition_worker_configuration_invalid');
 const verify=createLocalSessionVerifier({issuer,jwks});
 const principal=await verify(await authorizationProvider());
 const commands=createLocalWorkerCommands({pool,seriesId,issuer,jwks,principal}),workerId=randomUUID();
 const abort=new AbortController(),state={running:true,phase:'running',ticks:0,progress:0,retries:0,blocked:0,failures:0,lastOperation:null,nextDelayMs:0};
 const emit=()=>{try{onEvent(structuredClone(state));}catch{/* observer cannot authorize or break work */}};
 const done=(async()=>{
  try{
   while(!abort.signal.aborted){
    try{
     const authorization=await authorizationProvider();
     if(abort.signal.aborted)break;
     const result=await commands.step(authorization,workerId);
     state.ticks++;state.failures=0;state.nextDelayMs=intervalMs;
     state.lastOperation=result.operation??null;
     if(result.outcome==='progress')state.progress++;
     if(result.outcome==='retry')state.retries++;
     if(result.outcome==='blocked')state.blocked++;
    }catch(e){
     state.failures++;
     if(e.status===401||e.status===403||e.code==='42501'){
      state.phase='authorization_required';emit();break;
     }
     state.phase='recovering';state.nextDelayMs=Math.min(maxBackoffMs,intervalMs*2**Math.min(state.failures,20));
    }
    if(state.failures===0)state.phase='running';
    emit();
    if(!abort.signal.aborted)await delay(state.nextDelayMs,undefined,{signal:abort.signal}).catch(e=>{if(e.name!=='AbortError')throw e;});
   }
  }finally{state.running=false;state.nextDelayMs=0;if(state.phase!=='authorization_required')state.phase='stopped';emit();}
 })();
 return Object.freeze({status:()=>structuredClone(state),finished:done,stop:async()=>{abort.abort();await done;}});
}
