import {AsyncLocalStorage} from 'node:async_hooks';
const requestTiming=new AsyncLocalStorage();
import {performance} from 'node:perf_hooks';
const stages=new Set(['rest_probe','rest_request','worker_auth','media_auth','rpc','member_auth','member_call','storage_read','storage_put','storage_remove','identity_http','cleanup_http']);
const code=error=>typeof error?.code==='string'&&/^[A-Z0-9]{5}$/.test(error.code)?error.code:typeof error?.status==='number'?String(error.status):'unavailable';
export function emitDiagnostic(event,write=console.info){
 if(!event||!stages.has(event.stage)||!Number.isFinite(event.elapsedMs))return;
 const clean={event:'FAMO_IDENTITY_DIAGNOSTIC',stage:event.stage,outcome:event.outcome==='ok'?'ok':'failed',elapsedMs:Math.max(0,Math.round(event.elapsedMs))};
 if(event.code&&/^[A-Z0-9_]{1,24}$/.test(event.code))clean.code=event.code;
 if(Number.isInteger(event.status)&&event.status>=100&&event.status<=599)clean.status=event.status;
 if(event.stage==='cleanup_http'&&event.cron===true)clean.cron=true;
 if(event.stage==='cleanup_http'&&typeof event.schedule==='string'&&/^\d{1,2} \d{1,2} \* \* \*$/.test(event.schedule))clean.schedule=event.schedule;
 if(event.stage==='cleanup_http')for(const key of ['claimed','removed','failed'])if(Number.isSafeInteger(event[key])&&event[key]>=0)clean[key]=event[key];
 if(event.stage==='identity_http'&&event.timings){
  clean.timings={};for(const stage of stages){const t=event.timings[stage];if(t&&Number.isSafeInteger(t.count)&&t.count>=0&&t.count<=500&&Number.isFinite(t.totalMs)&&Number.isFinite(t.maxMs))clean.timings[stage]={count:t.count,totalMs:Math.max(0,Math.round(t.totalMs)),maxMs:Math.max(0,Math.round(t.maxMs))};}
 }
 write(JSON.stringify(clean));
}
export function observed(stage,operation,write){
 return async(...args)=>{
  const start=performance.now(),timings=requestTiming.getStore();try{
   const value=await operation(...args),elapsedMs=performance.now()-start;
   if(elapsedMs>=1500)emitDiagnostic({stage,outcome:'ok',elapsedMs},write);
   return value;
  }catch(error){emitDiagnostic({stage,outcome:'failed',elapsedMs:performance.now()-start,code:code(error)},write);throw error;}finally{
   if(timings&&stages.has(stage)){const ms=performance.now()-start,t=timings[stage]||={count:0,totalMs:0,maxMs:0};t.count++;t.totalMs+=ms;t.maxMs=Math.max(t.maxMs,ms);}
  }
 };
}
export function observeIdentityHTTP(handler,write){
 return async(req,res)=>{
  const start=performance.now(),timings=Object.create(null);
  res.once('finish',()=>emitDiagnostic({stage:'identity_http',outcome:res.statusCode<500?'ok':'failed',elapsedMs:performance.now()-start,status:res.statusCode,timings},write));
  await requestTiming.run(timings,()=>handler(req,res));
 };
}
