import {setTimeout as delay} from 'node:timers/promises';
import {createLocalMediaCleanup} from './avatar-commands.mjs';
// Opt-in process lifecycle; never imported by the deployed App or an HTTP route.
export function validateCleanupSchedule({intervalMs,maxBackoffMs}){
 if(!Number.isSafeInteger(intervalMs)||intervalMs<100||intervalMs>300000||
  !Number.isSafeInteger(maxBackoffMs)||maxBackoffMs<intervalMs||maxBackoffMs>3600000)
  throw Error('identity_cleanup_configuration_invalid');
}
export function startLocalMediaCleanupWorker({pool,store,intervalMs=30000,maxBackoffMs=300000,onCycle=()=>{}}){
 return startMediaCleanupScheduler({cleanup:createLocalMediaCleanup({pool,store}),intervalMs,maxBackoffMs,onCycle});
}
// Server-only scheduler: the supplied cleanup function owns the authority boundary.
export function startMediaCleanupScheduler({cleanup,intervalMs=30000,maxBackoffMs=300000,onCycle=()=>{}}){
 validateCleanupSchedule({intervalMs,maxBackoffMs});
 if(typeof cleanup!=='function'||typeof onCycle!=='function')throw Error('identity_cleanup_configuration_invalid');
 const abort=new AbortController();
 const state={running:true,cycles:0,consecutiveFailures:0,claimed:0,removed:0,failed:0,lastResult:null,nextDelayMs:0,
  lastCycleAt:null,lastSuccessfulCycleAt:null,lastRemovalAt:null,lastFailure:null};
 const finished=(async()=>{
  try{
   while(!abort.signal.aborted){
    let result;
    try{result=await cleanup({signal:abort.signal});}
    catch{result={claimed:0,removed:0,failed:0,unavailable:true};}
    state.cycles++;state.claimed+=result.claimed;state.removed+=result.removed;state.failed+=result.failed;
    state.lastResult=result;state.lastCycleAt=new Date().toISOString();
    if(result.unavailable||result.failed)state.lastFailure={at:state.lastCycleAt,reason:result.unavailable?'claim_unavailable':'delete_or_ack_failed'};
    else state.lastSuccessfulCycleAt=state.lastCycleAt;
    if(result.removed)state.lastRemovalAt=state.lastCycleAt;
    // These are cycle observations, not proof that every durable lease is drained.
    state.consecutiveFailures=result.unavailable||result.failed?state.consecutiveFailures+1:0;
    state.nextDelayMs=state.consecutiveFailures?Math.min(maxBackoffMs,intervalMs*2**Math.min(state.consecutiveFailures,20)):intervalMs;
    // Observability cannot crash deletion or expose object paths/credentials by default.
    try{onCycle(structuredClone(state));}catch{/* observer is not worker authority */}
    if(!abort.signal.aborted)await delay(state.nextDelayMs,undefined,{signal:abort.signal}).catch(e=>{if(e.name!=='AbortError')throw e;});
   }
  }finally{state.running=false;state.nextDelayMs=0;}
 })();
 return Object.freeze({status:()=>structuredClone(state),stop:async()=>{abort.abort();await finished;}});
}
