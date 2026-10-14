import {performance} from 'node:perf_hooks';
const stages=new Set(['worker_auth','media_auth','rpc','member_auth','member_call','storage_read','storage_put','storage_remove','identity_http','cleanup_http']);
const code=error=>typeof error?.code==='string'&&/^[A-Z0-9]{5}$/.test(error.code)?error.code:typeof error?.status==='number'?String(error.status):'unavailable';
export function emitDiagnostic(event,write=console.info){
 if(!event||!stages.has(event.stage)||!Number.isFinite(event.elapsedMs))return;
 const clean={event:'FAMO_IDENTITY_DIAGNOSTIC',stage:event.stage,outcome:event.outcome==='ok'?'ok':'failed',elapsedMs:Math.max(0,Math.round(event.elapsedMs))};
 if(event.code&&/^[A-Z0-9_]{1,24}$/.test(event.code))clean.code=event.code;
 if(Number.isInteger(event.status)&&event.status>=100&&event.status<=599)clean.status=event.status;
 if(event.stage==='cleanup_http'&&event.cron===true)clean.cron=true;
 if(event.stage==='cleanup_http'&&typeof event.schedule==='string'&&/^\d{1,2} \d{1,2} \* \* \*$/.test(event.schedule))clean.schedule=event.schedule;
 if(event.stage==='cleanup_http')for(const key of ['claimed','removed','failed'])if(Number.isSafeInteger(event[key])&&event[key]>=0)clean[key]=event[key];
 write(JSON.stringify(clean));
}
export function observed(stage,operation,write){
 return async(...args)=>{
  const start=performance.now();try{
   const value=await operation(...args),elapsedMs=performance.now()-start;
   if(elapsedMs>=1500)emitDiagnostic({stage,outcome:'ok',elapsedMs},write);
   return value;
  }catch(error){emitDiagnostic({stage,outcome:'failed',elapsedMs:performance.now()-start,code:code(error)},write);throw error;}
 };
}
export function observeIdentityHTTP(handler,write){
 return async(req,res)=>{
  const start=performance.now();
  res.once('finish',()=>emitDiagnostic({stage:'identity_http',outcome:res.statusCode<500?'ok':'failed',elapsedMs:performance.now()-start,status:res.statusCode},write));
  await handler(req,res);
 };
}
