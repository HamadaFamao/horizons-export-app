import {performance} from 'node:perf_hooks';
import {emitDiagnostic} from './diagnostics.mjs';
import {cleanupRequestAllowed} from './cleanup-authority.mjs';
import {createHostedRESTCleanup} from './hosted-service.mjs';
let service,running=false;
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('CDN-Cache-Control','no-store');
 if(!cleanupRequestAllowed(req,{secret:process.env.CRON_SECRET,deploymentHost:process.env.VERCEL_URL})){res.writeHead(403);res.end();return;}
 if(running){res.writeHead(409);res.end();return;}
 running=true;
 const started=performance.now();let summary;
 res.once('finish',()=>emitDiagnostic({stage:'cleanup_http',outcome:res.statusCode===200?'ok':'failed',status:res.statusCode,elapsedMs:performance.now()-started,cron:req.headers['user-agent']==='vercel-cron/1.0',schedule:req.headers['x-vercel-cron-schedule'],...summary}));
 try{
  if(!service)service=createHostedRESTCleanup(JSON.parse(process.env.FAMO_COMPETITION_IDENTITY_CLEANUP_CONFIG||'null'));
  const result=await service.run({signal:AbortSignal.timeout(50000)});summary=result;
  res.writeHead(result.failed?503:200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
 }catch{res.writeHead(503);res.end();}
 finally{running=false;}
}
